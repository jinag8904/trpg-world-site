// 휴대폰 알림: 이 기기 켜기·끄기 (2026-12-20). 보내는 쪽은 supabase/functions/send-push, 표는 supabase/push.sql.
// 아이폰은 사파리에서 '홈 화면에 추가'한 앱에서만 된다(애플 규칙).
import { supabase } from './supabase.js'

const SW_URL = './sw.js'

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

// 서비스 워커는 사이트를 열 때 한 번 등록해 둔다(알림을 누르면 열 페이지를 알려면 필요)
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.register(SW_URL).catch((e) => console.warn('[폰 알림] 서비스 워커를 등록하지 못했어요:', e))
}

// 이 기기 상태: 'unsupported' | 'ios_home' (아이폰인데 홈 화면 앱이 아님) | 'denied' | 'on' | 'off'
export async function deviceState() {
  if (isIos() && !isStandalone()) return 'ios_home'
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration(SW_URL)
  const sub = await reg?.pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

// 'AAAA-_' 꼴 공개 열쇠 → 바이트
function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

// 켜기. 성공하면 null, 아니면 화면에 보일 문장
export async function turnOn() {
  if (!supabase) return '지금은 쓸 수 없습니다.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return '알림을 허용하지 않아 켜지 못했습니다. 기기 설정에서 이 사이트의 알림을 허용해 주세요.'
  const { data, error } = await supabase.functions.invoke('send-push', { body: { action: 'public_key' } })
  if (error || !data?.key) {
    console.warn('[폰 알림] 공개 열쇠를 받지 못했어요:', error || data)
    return '폰 알림 준비에 실패했습니다. 잠시 뒤 다시 해 주세요.'
  }
  const reg = await navigator.serviceWorker.register(SW_URL)
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.key) })
    } catch (e) {
      console.warn('[폰 알림] 기기를 등록하지 못했어요:', e)
      return '이 기기를 등록하지 못했습니다.'
    }
  }
  const j = sub.toJSON()
  const { error: err } = await supabase.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_user_agent: navigator.userAgent })
  if (err) {
    console.warn('[폰 알림] 기기를 저장하지 못했어요:', err)
    return '이 기기를 저장하지 못했습니다.'
  }
  return null
}

// 끄기 (이 기기만)
export async function turnOff() {
  const reg = await navigator.serviceWorker.getRegistration(SW_URL)
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return null
  if (supabase) {
    const { error } = await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
    if (error) console.warn('[폰 알림] 기기를 지우지 못했어요:', error)
  }
  await sub.unsubscribe().catch((e) => console.warn('[폰 알림] 등록을 풀지 못했어요:', e))
  return null
}

// 내 켠 기기 모두에 시험 알림. 보낸 기기 수 또는 null(실패)
export async function sendTest() {
  if (!supabase) return null
  const { data, error } = await supabase.functions.invoke('send-push', { body: { action: 'test' } })
  if (error) {
    console.warn('[폰 알림] 시험 알림 실패:', error)
    return null
  }
  return data?.sent ?? 0
}
