import { useCallback, useEffect, useState } from 'react'
import settings from '../data/settings.json'
import { supabase } from './supabase.js'
import { voterId } from './worldcup.js'
import { COMMENTS_PER_PAGE } from './quizSocial.js'

// 밸런스 게임 (2026-12-25 진이 정함, supabase/balance.sql)
// - 로그인한 친구가 선택지 둘(a, b)을 적어 올리면 바로 보인다. 선택지마다 인물을 한 명 붙일 수 있다.
// - 누구나 하나를 고르고, 한 사람당 마지막 선택만 센다. 비율은 고른 뒤에만 보인다.
// - 같은 사람인지는 월드컵과 같은 브라우저 번호나 로그인 계정으로 본다.
export const OPTION_MAX_LENGTH = Number(settings.balanceOptionMaxLength) > 0 ? Number(settings.balanceOptionMaxLength) : 60
// 홈 화면에 보여 줄 최신 질문 수
export const HOME_QUESTIONS = Number(settings.balanceHomeQuestions) > 0 ? Number(settings.balanceHomeQuestions) : 2
export const SIDES = ['a', 'b']
export const optionOf = (q, side) => ({ text: q[`option_${side}`], slug: q[`slug_${side}`] })

// 질문 전부(최신순)와 질문마다의 결과 { 질문 id: { total, count_a, mine } }.
// questions: undefined = 불러오는 중, null = 못 불러옴. count_a는 내가 고른 질문에만 있다.
export function useBalance() {
  const [questions, setQuestions] = useState(supabase ? undefined : [])
  const [results, setResults] = useState({})
  const reloadResults = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.rpc('balance_results', { p_voter: voterId() })
    if (error) return console.warn('[밸런스 게임] 결과를 불러오지 못했어요:', error)
    setResults(Object.fromEntries((data || []).map((r) => [r.question_id, r])))
  }, [])
  useEffect(() => {
    if (!supabase) return undefined
    let alive = true
    Promise.all([
      supabase.from('balance_questions').select('id, option_a, option_b, slug_a, slug_b, user_id, created_at').order('created_at', { ascending: false }),
      reloadResults(),
    ]).then(([{ data, error }]) => {
      if (error) console.warn('[밸런스 게임] 질문을 불러오지 못했어요:', error)
      if (alive) setQuestions(error ? null : data || [])
    })
    return () => { alive = false }
  }, [reloadResults])
  return { questions, results, reloadResults }
}

// a, b의 비율(%). 둘을 더하면 늘 100
export function percents(result) {
  if (!result?.total || result.count_a == null) return null
  const a = Math.round((result.count_a / result.total) * 100)
  return { a, b: 100 - a }
}

// 고르기. 되면 true
export async function saveBalanceVote(id, side) {
  const voter = voterId()
  if (!supabase || !voter) return false
  const { error } = await supabase.rpc('save_balance_vote', { p_question: id, p_voter: voter, p_side: side })
  if (error) console.warn('[밸런스 게임] 고른 것을 저장하지 못했어요:', error)
  return !error
}

// a, b = { text, slug }. 만든 질문의 id를 돌려준다. 실패하면 error
export async function createBalanceQuestion(a, b) {
  const { data, error } = await supabase.rpc('create_balance_question', {
    p_option_a: a.text, p_option_b: b.text, p_slug_a: a.slug || null, p_slug_b: b.slug || null,
  })
  if (error) console.warn('[밸런스 게임] 질문을 만들지 못했어요:', error)
  return { id: data, error }
}

export async function deleteBalanceQuestion(id) {
  const { error } = await supabase.rpc('delete_balance_question', { p_id: id })
  if (error) console.warn('[밸런스 게임] 질문을 지우지 못했어요:', error)
  return { error }
}

// ── 댓글 ── 월드컵 댓글(loadWorldcupComments)과 같은 모양이고, 1위 대신 고른 쪽(side)이 붙는다.
async function loadComments(id, page) {
  if (!supabase) return null
  const from = (page - 1) * COMMENTS_PER_PAGE
  const me = { p_question: id, p_voter: voterId() }
  const [list, mine, likes] = await Promise.all([
    supabase
      .from('balance_comments')
      .select('id, side, nickname, body, created_at, updated_at', { count: 'exact' })
      .eq('question_id', id)
      .order('created_at', { ascending: false })
      .range(from, from + COMMENTS_PER_PAGE - 1),
    supabase.rpc('my_balance_comments', me),
    supabase.rpc('balance_comment_likes_of', me),
  ])
  if (list.error) {
    console.warn('[밸런스 게임 댓글] 불러오지 못했어요:', list.error)
    return null
  }
  if (mine.error) console.warn('[밸런스 게임 댓글] 내 글을 확인하지 못했어요:', mine.error)
  if (likes.error) console.warn('[밸런스 게임 댓글] 하트를 불러오지 못했어요:', likes.error)
  const ids = new Set(mine.data || [])
  const likeOf = new Map((likes.data || []).map((l) => [l.comment_id, l]))
  return { rows: (list.data || []).map((r) => ({ ...r, mine: ids.has(r.id), likes: likeOf.get(r.id)?.likes || 0, liked: Boolean(likeOf.get(r.id)?.liked) })), count: list.count || 0 }
}
async function sendComment(name, args) {
  if (!supabase) return false
  const { error } = await supabase.rpc(name, { ...args, p_voter: voterId() })
  if (error) console.warn(`[밸런스 게임 댓글] ${name}:`, error)
  return !error
}
export const balanceCommentApi = {
  load: loadComments,
  add: (id, nickname, body) => sendComment('add_balance_comment', { p_question: id, p_nickname: nickname, p_body: body }),
  update: (id, body) => sendComment('update_balance_comment', { p_id: id, p_body: body }),
  remove: (id) => sendComment('delete_balance_comment', { p_id: id }),
  toggleLike: (id) => supabase.rpc('toggle_balance_comment_like', { p_id: id, p_voter: voterId() }),
}
