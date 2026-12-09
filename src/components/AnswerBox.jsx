import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import StatusControls from './StatusControls.jsx'

// 질문 하나에 대한 친구들의 답변 목록과, 답변을 내는 양식.
// characterSlug: 인물 빈칸이면 그 인물. 큰 질문이면 비워 둔다 (세계 전체 → 관리자가 처리).
export default function AnswerBox({ questionKey, questionText, characterSlug = null, answers = [], onSubmitted }) {
  const { member, userId, nameOf } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const fieldId = `ans-${encodeURIComponent(questionKey).slice(0, 40)}`

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    if (!body.trim()) return setError('답변을 적어 주세요.')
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
      console.warn('[AnswerBox] 답변을 저장하지 못했어요:', err)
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
            <AnswerItem key={a.id} answer={a} mine={Boolean(userId) && a.user_id === userId} who={nameOf(a.user_id, a.nickname)} onChanged={onSubmitted} />
          ))}
        </ul>
      )}
      {done && <p className="form-ok" role="status">답변을 남겼습니다. 창작자와 관리자가 확인한 뒤 반영합니다.</p>}
      {supabase && !member && (
        <Link className="button answer-open" to="/account" state={{ back: location.pathname + location.search }}>로그인하고 답변하기</Link>
      )}
      {supabase && member && !open && (
        <button type="button" className="button answer-open" onClick={() => setOpen(true)}>✎ 답변하기</button>
      )}
      {supabase && member && open && (
        <form className="mini-form" onSubmit={submit}>
          <label className="field" htmlFor={fieldId}>
            <span>{member.display_name}의 생각</span>
            <textarea id={fieldId} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={saving}>{saving ? '내는 중…' : '답변 남기기'}</button>
            <button type="button" className="button" onClick={() => setOpen(false)}>닫기</button>
          </div>
        </form>
      )}
    </div>
  )
}

// 답변 한 줄. 내 답변이고 아직 '새로 들어옴'이면 수정·삭제를 보여 준다.
function AnswerItem({ answer, mine, who, onChanged }) {
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(answer.body)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const editable = mine && answer.status === 'new'

  async function run(fn, args) {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc(fn, args)
    setBusy(false)
    if (err) {
      console.warn(`[AnswerItem] ${fn} 실패:`, err)
      setError(friendlyError(err))
      return false
    }
    onChanged?.()
    return true
  }

  async function save(e) {
    e.preventDefault()
    if (!body.trim()) return setError('답변을 적어 주세요.')
    if (await run('update_my_answer', { p_id: answer.id, p_body: body })) setEditing(false)
  }

  async function remove() {
    if (!window.confirm('이 답변을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.')) return
    await run('delete_my_answer', { p_id: answer.id })
  }

  return (
    // 위: 쓴 사람과 처리 상태 / 가운데: 본문 / 아래: 왼쪽은 내 답변 수정·삭제, 오른쪽은 승인 버튼
    <li className={mine ? 'answer-item mine' : 'answer-item'}>
      <div className="answer-head">
        <span className="answer-who">{who}{mine && <span className="answer-me"> (나)</span>}</span>
        {answer.status !== 'new' && <span className={`state state-${answer.status}`}>{STATUS_LABEL[answer.status]}</span>}
      </div>
      {editing ? (
        <form className="answer-edit" onSubmit={save}>
          <textarea rows={3} maxLength={2000} value={body} aria-label="답변 수정" onChange={(e) => setBody(e.target.value)} />
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
            <button type="button" className="button" onClick={() => { setEditing(false); setBody(answer.body); setError('') }}>취소</button>
          </div>
        </form>
      ) : (
        <p className="answer-body">{answer.body}</p>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="answer-foot">
        {editable && !editing ? (
          <span className="answer-actions">
            <button type="button" className="link-button" onClick={() => setEditing(true)} disabled={busy}>수정</button>
            <button type="button" className="link-button danger" onClick={remove} disabled={busy}>삭제</button>
          </span>
        ) : (
          <span />
        )}
        <StatusControls kind="answers" item={answer} onChanged={onChanged} />
      </div>
    </li>
  )
}
