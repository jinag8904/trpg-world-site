// 휴대폰 알림 보내기 (Supabase Edge Function, 2026-12-20). 대시보드 Edge Functions에서 이름 send-push로 올린다.
// "Verify JWT"는 끈다(창고가 부를 때는 암호 x-push-secret로, 친구가 부를 때는 로그인 토큰으로 직접 확인한다).
//
// 부르는 법
// - 창고(private.notify, supabase/push.sql): { user_id, kind, body, link } + 머리글 x-push-secret → 그 사람의 켠 기기 모두에 보낸다
// - 사이트(로그인한 친구): { action: 'public_key' } → 보내기 열쇠의 공개 쪽을 돌려준다(없으면 처음 한 번 만든다)
//                        { action: 'test' } → 내 기기 모두에 시험 알림
//
// 보내기 열쇠(VAPID)는 처음 한 번 여기서 만들어 private.push_config에 둔다. 이 서버 기능은 Supabase가 넣어 주는
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY로 창고를 읽는다(컴퓨터·파일에 열쇠를 두지 않는다).
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SITE = 'https://jinag8904.github.io/trpg-world-site/'
// 관리 열쇠: Supabase가 넣어 주는 값(예전 이름 SUPABASE_SERVICE_ROLE_KEY, 새 이름 SUPABASE_SECRET_KEYS)
function adminKey(): string {
  const old = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (old) return old
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (keys) {
    try {
      const o = JSON.parse(keys)
      return typeof o === 'string' ? o : (Object.values(o)[0] as string)
    } catch {
      return keys
    }
  }
  throw new Error('관리 열쇠가 없음')
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey())
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

type Config = { vapid_public: string | null; vapid_private: string | null; call_secret: string }

async function config(): Promise<Config> {
  const { data, error } = await db.rpc('push_get_config')
  if (error) throw new Error(`설정을 읽지 못함: ${error.message}`)
  let cfg = (Array.isArray(data) ? data[0] : data) as Config
  if (!cfg) throw new Error('private.push_config가 비어 있음')
  if (!cfg.vapid_public || !cfg.vapid_private) {
    const k = webpush.generateVAPIDKeys()
    const r = await db.rpc('push_set_keys', { p_public: k.publicKey, p_private: k.privateKey })
    if (r.error) throw new Error(`열쇠를 저장하지 못함: ${r.error.message}`)
    cfg = (Array.isArray(r.data) ? r.data[0] : r.data) as Config
  }
  return cfg
}

// 한 사람의 켠 기기 모두에 보낸다. 없어진 기기(404·410)는 지운다.
async function sendTo(cfg: Config, userId: string, body: string, link: string | null) {
  webpush.setVapidDetails(SITE, cfg.vapid_public!, cfg.vapid_private!)
  const { data: subs, error } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)
  if (error) throw new Error(`기기 목록을 읽지 못함: ${error.message}`)
  const payload = JSON.stringify({ title: '통합세계', body, link: link || '/' })
  let sent = 0
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) {
        await db.from('push_subscriptions').delete().eq('id', s.id)
      } else {
        console.warn('[send-push] 보내지 못함', code, (e as Error).message)
      }
    }
  }
  return sent
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const input = await req.json().catch(() => ({}))
    const cfg = await config()

    // 창고가 부를 때
    if (!input.action) {
      if (req.headers.get('x-push-secret') !== cfg.call_secret) return json({ error: 'forbidden' }, 403)
      if (!input.user_id || !input.body) return json({ error: 'user_id, body가 필요합니다' }, 400)
      const sent = await sendTo(cfg, input.user_id, String(input.body), input.link ?? null)
      return json({ sent })
    }

    // 사이트(로그인한 친구)가 부를 때
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: u } = await db.auth.getUser(token)
    if (!u?.user) return json({ error: '로그인이 필요합니다' }, 401)
    if (input.action === 'public_key') return json({ key: cfg.vapid_public })
    if (input.action === 'test') {
      const sent = await sendTo(cfg, u.user.id, '시험 알림입니다. 이 기기에서 폰 알림을 받을 수 있어요.', '/account?tab=notify')
      return json({ sent })
    }
    return json({ error: '모르는 action' }, 400)
  } catch (e) {
    console.error('[send-push]', e)
    return json({ error: (e as Error).message }, 500)
  }
})
