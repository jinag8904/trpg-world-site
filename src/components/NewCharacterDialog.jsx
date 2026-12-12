import { useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'

// 인물 목록 위 [+ 캐릭터 생성]: 이름만 적어 만든다. 창작자는 로그인한 사람. (supabase/site_characters.sql)
// 만들면 새 인물 페이지로 가서 페이지를 새로 불러온다(인물 목록에 새 인물을 합치려고).
export default function NewCharacterDialog() {
  const { member } = useAuth()
  const dialogRef = useRef(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!member || !supabase) return null

  const open = () => {
    setName('')
    setError('')
    dialogRef.current?.showModal()
  }
  async function create(e) {
    e.preventDefault()
    const v = name.trim().replace(/\s+/g, ' ')
    if (!v) return setError('이름을 적어 주세요.')
    setBusy(true)
    setError('')
    const { data: slug, error: err } = await supabase.rpc('create_site_character', { p_name: v })
    setBusy(false)
    if (err || !slug) {
      console.warn('[NewCharacterDialog] 인물을 만들지 못했어요:', err)
      return setError(friendlyError(err))
    }
    window.location.hash = `#/characters/${encodeURIComponent(slug)}`
    window.location.reload()
  }

  return (
    <>
      <button type="button" className="button new-character-button" onClick={open}>+ 캐릭터 생성</button>
      <dialog ref={dialogRef} className="new-character-dialog" aria-labelledby="new-character-title">
        <form onSubmit={create}>
          <h2 id="new-character-title">캐릭터 생성</h2>
          <label className="field" htmlFor="new-character-name">
            <span>이름</span>
            <input id="new-character-name" type="text" maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 카나메 루카" />
          </label>
          <p className="muted new-character-note">창작자는 {member.creator_name}(으)로 들어갑니다. 나머지 칸은 만든 뒤에 편집 모드로 채웁니다.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="new-character-actions">
            <button type="button" className="link-button" onClick={() => dialogRef.current?.close()} disabled={busy}>닫기</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? "만드는 중…" : "만들기"}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}
