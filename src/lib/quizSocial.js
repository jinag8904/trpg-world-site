import { supabase } from './supabase.js'
import settings from '../data/settings.json'

// 퀴즈 순위와 댓글: 창고(supabase/quiz_social.sql)에서 읽고 쓴다. 로그인 없이 누구나 닉네임을 적어 올린다.

const num = (v, d) => (Number(v) > 0 ? Number(v) : d)
export const RANKING_TOP = num(settings.quizRankingTop, 10)
export const COMMENTS_PER_PAGE = num(settings.quizCommentsPerPage, 20)
export const COMMENT_MAX_LENGTH = num(settings.quizCommentMaxLength, 200)
export const COMMENT_COOLDOWN_SECONDS = num(settings.quizCommentCooldownSeconds, 30)
export const NICKNAME_MAX_LENGTH = 20

// 문제 수 → 순위표 이름. null(전부)은 'all'
export const sizeOf = (count) => (count ? String(count) : 'all')

// 한 번 적은 닉네임은 이 브라우저에 기억해 다음에 자동으로 채운다.
const NICK_KEY = 'quiz-nickname'
export function savedNickname() {
  try {
    return localStorage.getItem(NICK_KEY) || ''
  } catch {
    return ''
  }
}
export function rememberNickname(nickname) {
  try {
    localStorage.setItem(NICK_KEY, nickname)
  } catch {
    // 저장소를 못 쓰는 브라우저면 기억하지 않는다
  }
}

// 주제·문제 수 하나의 순위표(상위 RANKING_TOP명)
export async function loadRanking(topic, size) {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('quiz_rankings')
    .select('id, nickname, correct, total, created_at')
    .eq('topic', topic)
    .eq('size', size)
    .order('correct', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(RANKING_TOP)
  if (error) {
    console.warn('[퀴즈 순위] 불러오지 못했어요:', error)
    return []
  }
  return data || []
}

// 기록을 올린다 → { rank, improved } 또는 null
export async function submitRanking(topic, size, nickname, correct, total) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('submit_quiz_ranking', {
    p_topic: topic, p_size: size, p_nickname: nickname, p_correct: correct, p_total: total,
  })
  if (error) {
    console.warn('[퀴즈 순위] 올리지 못했어요:', error)
    return null
  }
  const row = Array.isArray(data) ? data[0] : data
  return row ? { rank: row.rank, improved: row.improved } : null
}

// 댓글 한 쪽(page는 1부터) → { rows, count }
export async function loadComments(topic, page) {
  if (!supabase) return { rows: [], count: 0 }
  const from = (page - 1) * COMMENTS_PER_PAGE
  const { data, error, count } = await supabase
    .from('quiz_comments')
    .select('id, nickname, body, created_at', { count: 'exact' })
    .eq('topic', topic)
    .order('created_at', { ascending: false })
    .range(from, from + COMMENTS_PER_PAGE - 1)
  if (error) {
    console.warn('[퀴즈 댓글] 불러오지 못했어요:', error)
    return { rows: [], count: 0 }
  }
  return { rows: data || [], count: count || 0 }
}

export async function addComment(topic, nickname, body) {
  if (!supabase) return false
  const { error } = await supabase.from('quiz_comments').insert({ topic, nickname, body })
  if (error) console.warn('[퀴즈 댓글] 남기지 못했어요:', error)
  return !error
}

// 진만 지울 수 있다(창고 규칙). table: 'quiz_rankings' | 'quiz_comments'
export async function removeRow(table, id) {
  if (!supabase) return false
  const { error } = await supabase.from(table).delete().eq('id', id)
  if (error) console.warn('[퀴즈] 지우지 못했어요:', error)
  return !error
}

// 같은 브라우저에서 댓글을 쓴 뒤 COMMENT_COOLDOWN_SECONDS초 동안은 다시 못 쓴다. 남은 초를 돌려준다.
const LAST_KEY = 'quiz-comment-last'
export function cooldownLeft() {
  try {
    const last = Number(localStorage.getItem(LAST_KEY)) || 0
    return Math.max(0, Math.ceil(COMMENT_COOLDOWN_SECONDS - (Date.now() - last) / 1000))
  } catch {
    return 0
  }
}
export function markCommented() {
  try {
    localStorage.setItem(LAST_KEY, String(Date.now()))
  } catch {
    // 저장소를 못 쓰면 기다림 없이 둔다
  }
}
