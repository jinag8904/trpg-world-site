// 사이트 안 알림 (2026-12-20). 표는 supabase/notifications.sql.
// 창고가 넣은 알림(내 캐릭터·내 글·모두에게·진에게)과, siteNews.json의 새 기능 소식을 한 목록으로 합친다.
// 새 기능 소식은 user_prefs.news_seen_at(마지막으로 본 때)보다 뒤에 올라온 것만 '새것'이다.
// 페이지를 옮길 때와 1분마다 다시 불러온다. 목록을 열면 모두 읽음으로 바꾼다.
import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from './supabase.js'
import { useAuth } from './auth.jsx'
import settings from '../data/settings.json'
import siteNews from '../data/siteNews.json'

// 알림 종류. 내 정보 > 알림 설정에 이 순서로 나온다. id는 supabase/notifications.sql의 kind와 같다.
export const NOTIFY_GROUPS = [
  { label: '내 캐릭터', kinds: [
    { id: 'character_question', label: '내 캐릭터에 자유 질문이 달림' },
    { id: 'edit_applied', label: '내 편집이 반영됨' },
  ] },
  { label: '내 글', kinds: [
    { id: 'question_answered', label: '내 질문에 답이 달림' },
    { id: 'answer_status', label: '내 답이 채택·승인·거절됨' },
    { id: 'proposal_status', label: '내 제안이 승인·거절·반영됨' },
    { id: 'proposal_comment', label: '내 제안에 댓글이 달림' },
    { id: 'weekly_like', label: '금주의 질문 내 답에 하트' },
  ] },
  { label: '새 소식', kinds: [
    { id: 'weekly_new', label: '새 금주의 질문' },
    { id: 'new_character', label: '새 인물' },
    { id: 'site_news', label: '사이트 새 기능' },
  ] },
  { label: '관리', adminOnly: true, kinds: [
    { id: 'admin_new', label: '친구가 올린 답변·제안·편집·질문' },
  ] },
]

const LIST_MAX = settings.notificationListMax || 30
const KEEP_DAYS = settings.notificationKeepDays || 30
const POLL_MS = 60 * 1000

// 날짜만 있는 소식은 그날 한국 시간 낮 12시로 둔다(최근 활동과 같게)
const newsTime = (n) => new Date(`${n.date}T12:00:00+09:00`).getTime()

// '본 때'로 적을 시각: 지금과 가장 최근 소식 시각 중 늦은 쪽.
// 소식은 그날 낮 12시로 치므로, 오전에 보면 지금이 소식보다 앞서 계속 새것으로 남던 문제를 막는다(2026-12-21).
function seenNow() {
  const latest = Array.isArray(siteNews) ? Math.max(0, ...siteNews.filter((n) => n?.date).map(newsTime).filter(Number.isFinite)) : 0
  return new Date(Math.max(Date.now(), latest)).toISOString()
}

function newsItems(seenAt) {
  if (!Array.isArray(siteNews)) {
    console.warn('[알림] siteNews.json이 목록이 아닙니다')
    return []
  }
  const oldest = Date.now() - KEEP_DAYS * 86400000
  const seen = seenAt ? new Date(seenAt).getTime() : 0
  return siteNews
    .filter((n) => n?.date && n?.text && newsTime(n) >= oldest)
    .map((n, i) => ({ id: `news-${n.date}-${i}`, kind: 'site_news', body: `사이트 새 기능: ${n.text}`, link: '/', created_at: new Date(newsTime(n)).toISOString(), read_at: newsTime(n) <= seen ? 'seen' : null }))
}

export function useNotifications() {
  const { userId } = useAuth()
  const location = useLocation()
  const [items, setItems] = useState([])

  const load = useCallback(async () => {
    if (!supabase || !userId) {
      setItems([])
      return
    }
    const [n, p] = await Promise.all([
      supabase.from('notifications').select('id, kind, body, link, created_at, read_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(LIST_MAX),
      supabase.from('user_prefs').select('news_seen_at, notify_off').eq('user_id', userId).maybeSingle(),
    ])
    if (n.error) console.warn('[알림] 알림을 불러오지 못했어요:', n.error)
    if (p.error) console.warn('[알림] 새 기능을 본 때를 불러오지 못했어요:', p.error)
    // 처음 오면(본 때가 없으면) 지난 소식은 모두 본 것으로 치고, 지금부터 올라오는 소식만 새것으로 알린다
    let seenAt = p.data?.news_seen_at
    if (!p.error && !seenAt) {
      seenAt = seenNow()
      const { error } = await supabase.from('user_prefs').upsert({ user_id: userId, news_seen_at: seenAt })
      if (error) console.warn('[알림] 새 기능을 본 때를 처음 저장하지 못했어요:', error)
    }
    // 사이트 새 기능을 껐으면 넣지 않는다(다른 종류는 창고가 아예 만들지 않는다)
    const newsOff = Array.isArray(p.data?.notify_off) && p.data.notify_off.includes('site_news')
    const all = [...(n.data || []), ...(newsOff ? [] : newsItems(seenAt))]
    all.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    setItems(all.slice(0, LIST_MAX))
  }, [userId])

  // 페이지를 옮길 때마다, 그리고 1분마다
  useEffect(() => {
    load()
  }, [load, location.pathname])
  useEffect(() => {
    if (!userId) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [load, userId])

  const unread = items.filter((x) => !x.read_at).length

  // 목록을 열면: 화면에는 새것 표시를 남겨 두고(이번에 연 동안은 밝게), 창고에는 모두 읽음으로 적는다.
  const markAllRead = useCallback(async () => {
    if (!supabase || !userId) return
    const [r, u] = await Promise.all([
      supabase.rpc('mark_notifications_read', { p_keep_days: KEEP_DAYS }),
      supabase.from('user_prefs').upsert({ user_id: userId, news_seen_at: seenNow() }),
    ])
    if (r.error) console.warn('[알림] 읽음으로 바꾸지 못했어요:', r.error)
    if (u.error) console.warn('[알림] 새 기능을 본 때를 저장하지 못했어요:', u.error)
  }, [userId])

  return { items, unread, load, markAllRead }
}

// '3분 전', '2시간 전', '어제', '12. 18.'
export function timeAgo(iso) {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const min = Math.floor((Date.now() - t) / 60000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h}시간 전`
  if (h < 48) return '어제'
  return new Date(t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })
}
