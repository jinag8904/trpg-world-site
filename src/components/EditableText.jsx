import { useState } from 'react'
import { friendlyError } from '../lib/supabase.js'

// 내가 쓴 글 한 덩어리와 그 아래 '수정 · 삭제'. 할 수 있는 사람에게만 버튼이 보인다.
// onSave(body, title): 저장 요청을 보내고 { error }를 돌려준다. onDelete(): 삭제 요청을 보내고 { error }를 돌려준다.
// title: 제목도 함께 고치는 글(설정 제안)이면 지금 제목. 비워 두면 본문만 고친다.
// onEditingChange(on): 수정 칸을 열고 닫을 때 부른다(바깥의 제목을 숨길 때 씀).
export default function EditableText({
  text,
  textClass,
  label,
  maxLength,
  canEdit = false,
  canDelete = false,
  onSave,
  onDelete,
  deleteConfirm = '이 글을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.',
  onSaved,
  title = null,
  titleMax = 100,
  onEditingChange,
}) {
  const [editing, setEditingState] = useState(false)
  const setEditing = (on) => {
    setEditingState(on)
    onEditingChange?.(on)
  }
  const [body, setBody] = useState(text)
  const [titleText, setTitleText] = useState(title || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(request) {
    setBusy(true)
    setError('')
    const { error: err } = await request()
    setBusy(false)
    if (err) {
      console.warn(`[EditableText] ${label} 실패:`, err)
      setError(friendlyError(err))
      return false
    }
    return true
  }

  async function save(e) {
    e.preventDefault()
    if (title !== null && !titleText.trim()) return setError('제목을 적어 주세요.')
    if (!body.trim()) return setError('내용을 적어 주세요.')
    if (await send(() => onSave(body, title !== null ? titleText : null))) {
      setEditing(false)
      onSaved?.()
    }
  }

  async function remove() {
    if (!window.confirm(deleteConfirm)) return
    if (await send(onDelete)) onSaved?.()
  }

  function startEdit() {
    setBody(text)
    setTitleText(title || '')
    setError('')
    setEditing(true)
  }

  if (editing) {
    return (
      <form className="answer-edit" onSubmit={save}>
        {title !== null && (
          <input type="text" maxLength={titleMax} value={titleText} aria-label={`${label} 제목`} onChange={(e) => setTitleText(e.target.value)} />
        )}
        <textarea rows={3} maxLength={maxLength} value={body} aria-label={label} onChange={(e) => setBody(e.target.value)} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
          <button type="button" className="button" onClick={() => { setEditing(false); setError('') }}>취소</button>
        </div>
      </form>
    )
  }
  return (
    <>
      <p className={textClass}>{text}</p>
      {(canEdit || canDelete) && (
        <span className="answer-actions my-post-actions">
          {canEdit && <button type="button" className="link-button" onClick={startEdit} disabled={busy}>수정</button>}
          {canDelete && <button type="button" className="link-button danger" onClick={remove} disabled={busy}>삭제</button>}
        </span>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  )
}
