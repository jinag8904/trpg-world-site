import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import StatusControls from './StatusControls.jsx'

// 질문 하나에 대한 친구들의 답 목록과, 답을 내는 양식.
// characterSlug: 인물 빈칸이면 그 인물. 큰 질문이면 비워 둔다 (세계 전체 → 진이 처리).
export default function AnswerBox({ questionKey, questionText, characterSlug = null, answers = [], onSubmitted }) {
  const { member, nameOf } = useAuth()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const fieldId = `ans-${encodeURIComponent(questionKey).slice(0, 40)}`

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    if (!body.trim()) return setError('답을 적어 주세요.')
    setSaving(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_answer', {
      p_question_key: questionKey,
      p_question_text: questionText,
      p_body: body,
      p_character_slug: characterSlug,
    })
    setSaving(false)
    if (err) {
      console.warn('[AnswerBox] 답을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setBody('')
    setDone(true)
    setOpen(false)
    onSubmitted?.()
  }

  return (
    <div className="answer-box">
      {answers.length > 0 && (
        <ul className="answer-list">
          {answers.map((a) => (
            <li key={a.id}>
              <span className="answer-who">{nameOf(a.user_id, a.nickname)}</span>
              <span className="answer-body">{a.body}</span>
              {a.status !== 'new' && <span className={`state state-${a.status}`}>{STATUS_LABEL[a.status]}</span>}
              <StatusControls kind="answers" item={a} onChanged={onSubmitted} />
            </li>
          ))}
        </ul>
      )}
      {done && <p className="form-ok" role="status">답을 냈어요. 창작자와 진이 확인한 뒤 반영해요.</p>}
      {supabase && !member && (
        <Link className="link-button" to="/account">로그인하고 답하기</Link>
      )}
      {supabase && member && !open && (
        <button type="button" className="link-button" onClick={() => setOpen(true)}>답하기</button>
      )}
      {supabase && member && open && (
        <form className="mini-form" onSubmit={submit}>
          <label className="field" htmlFor={fieldId}>
            <span>{member.display_name}의 생각</span>
            <textarea id={fieldId} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={saving}>{saving ? '내는 중…' : '답 내기'}</button>
            <button type="button" className="button" onClick={() => setOpen(false)}>닫기</button>
          </div>
        </form>
      )}
    </div>
  )
}
