// 창작자가 승인한(approved) 답변과 제안을 창고에서 가져와 화면에 찍는다.
// 쓰는 법: npm run inbox            → 승인된 것만
//          npm run inbox -- all     → 상태와 상관없이 전부
// .env.local의 주소와 공개용 열쇠만 쓴다. (누구나 읽을 수 있는 내용만 가져온다)
import { readFileSync, existsSync } from 'node:fs'

function readEnv() {
  const env = {}
  if (!existsSync('.env.local')) {
    console.warn('[inbox] .env.local이 없어요. 사이트 폴더에서 실행해 주세요.')
    return env
  }
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return env
}

const env = readEnv()
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.warn('[inbox] 창고 주소나 공개용 열쇠가 비어 있어요. .env.local을 확인해 주세요.')
  process.exit(0)
}

const wantAll = process.argv[2] === 'all'
const filter = wantAll ? '' : '&status=eq.approved'
// 새 공개용 열쇠(sb_publishable_)는 apikey 머리말로만 보낸다. (Bearer로 보내면 401)
const headers = { apikey: key }

async function get(path) {
  const res = await fetch(`${url}/rest/v1/${path}`, { headers })
  if (!res.ok) {
    console.warn(`[inbox] ${path.split('?')[0]}을(를) 가져오지 못했어요: ${res.status}`)
    return []
  }
  return res.json()
}

const [answers, proposals, members, characters] = await Promise.all([
  get(`answers?select=*${filter}&order=created_at`),
  get(`proposals?select=*${filter}&order=created_at`),
  get('members?select=user_id,display_name,creator_name'),
  get('characters?select=slug,name'),
])

const nameOf = (item) => members.find((m) => m.user_id === item.user_id)?.display_name || item.nickname || '누군가'
const charName = (slug) => characters.find((c) => c.slug === slug)?.name || slug
const about = (item) => (item.character_slug ? ` (인물: ${charName(item.character_slug)})` : '')

const lines = [`# ${wantAll ? '들어온 답변과 제안 전부' : '창작자가 승인한 답변과 제안'}`, '']
lines.push(`## 답변 ${answers.length}개`, '')
for (const a of answers) lines.push(`- [${a.status}] ${a.question_text}${about(a)}`, `  - ${nameOf(a)}: ${a.body}`, `  - id: ${a.id}`)
lines.push('', `## 제안 ${proposals.length}개`, '')
for (const p of proposals) lines.push(`- [${p.status}] ${p.target} · ${p.title}${about(p)}`, `  - ${nameOf(p)}: ${p.body}`, `  - id: ${p.id}`)
console.log(lines.join('\n'))
