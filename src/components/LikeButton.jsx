import { useState } from 'react'
import { supabase } from '../lib/supabase.js'

// ♥ 숫자 버튼. 다시 누르면 취소. canLike가 아니면 숫자만 보인다.
// 금주의 질문 답변(supabase/weekly_likes.sql)은 로그인한 친구만, 월드컵 댓글(supabase/worldcup.sql)은 누구나 누른다. 자기 글에는 못 누른다.
// send(id): 창고에 누르기·취소를 보내고 { data: [{ likes, liked }], error }를 돌려준다. 없으면 금주의 질문 답변

const ERRORS = {
  not_member: '로그인한 친구만 누를 수 있어요.',
  own_answer: '자기 답변에는 좋아요를 누를 수 없어요.',
  no_answer: '이번 주 답변이 아니에요.',
  own_comment: '내 댓글에는 하트를 누를 수 없어요.',
  no_comment: '지워진 댓글이에요.',
}
const sendWeekly = (id) => supabase.rpc('toggle_weekly_like', { p_answer_id: id })

export default function LikeButton({ answerId, likes = 0, liked = false, canLike, onChange, send = sendWeekly }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const count = Number.isFinite(likes) ? likes : 0

  async function toggle() {
    if (!canLike || busy || !supabase || !answerId) return
    setBusy(true)
    setError('')
    // 누르자마자 바꿔 보여 주고, 실패하면 되돌린다
    const before = { likes: count, liked }
    onChange?.({ likes: Math.max(0, count + (liked ? -1 : 1)), liked: !liked })
    const { data, error: err } = await send(answerId)
    setBusy(false)
    const row = Array.isArray(data) ? data[0] : data
    if (err || !row) {
      console.warn('[좋아요] 저장하지 못했어요:', err)
      onChange?.(before)
      const key = Object.keys(ERRORS).find((k) => String(err?.message || '').includes(k))
      setError(key ? ERRORS[key] : '저장하지 못했어요. 잠시 뒤 다시 해 주세요.')
      return
    }
    onChange?.({ likes: Number(row.likes) || 0, liked: Boolean(row.liked) })
  }

  const label = liked ? `좋아요 취소 (${count})` : `좋아요 (${count})`
  return (
    <div className="like">
      {canLike ? (
        <button type="button" className={`like-button${liked ? ' is-liked' : ''}`} onClick={toggle} disabled={busy} aria-pressed={liked} aria-label={label}>
          <span aria-hidden="true">{liked ? '♥' : '♡'}</span> {count}
        </button>
      ) : (
        <span className="like-button is-static" aria-label={`좋아요 ${count}`}>
          <span aria-hidden="true">{liked ? '♥' : '♡'}</span> {count}
        </span>
      )}
      {error && <span className="like-error" role="alert">{error}</span>}
    </div>
  )
}
