import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import CharacterPicker from './CharacterPicker.jsx'
import { createBalanceQuestion, OPTION_MAX_LENGTH, SIDES } from '../lib/balance.js'

const EMPTY = { a: { text: '', slug: '' }, b: { text: '', slug: '' } }
const LABELS = { a: '첫 번째 선택지', b: '두 번째 선택지' }

// 밸런스 게임 목록 위 [질문 만들기]: 선택지 둘을 적고, 원하면 인물을 한 명씩 붙인다. 만들면 그 질문으로 간다.
export default function NewBalanceDialog() {
  const { member } = useAuth()
  const navigate = useNavigate()
  const dialogRef = useRef(null)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!supabase) return null

  const set = (side, patch) => setForm((f) => ({ ...f, [side]: { ...f[side], ...patch } }))
  const close = () => dialogRef.current?.close()
  const open = () => {
    setForm(EMPTY)
    setError('')
    dialogRef.current?.showModal()
  }
  async function create(e) {
    e.preventDefault()
    const [a, b] = SIDES.map((s) => ({ ...form[s], text: form[s].text.trim().replace(/\s+/g, ' ') }))
    if (!a.text || !b.text) return setError('선택지를 둘 다 적어 주세요.')
    setBusy(true)
    setError('')
    const { id, error: err } = await createBalanceQuestion(a, b)
    setBusy(false)
    if (err || !id) return setError(friendlyError(err))
    close()
    navigate(`/balance/${id}`)
  }

  return (
    <>
      <button type="button" className="button worldcup-new" onClick={open}>+ 질문 만들기</button>
      <dialog ref={dialogRef} className="new-character-dialog balance-dialog" aria-labelledby="new-balance-title">
        <h2 id="new-balance-title">질문 만들기</h2>
        {member ? (
          <form onSubmit={create}>
            <div className="worldcup-form">
              {SIDES.map((side) => (
                <div key={side} className="balance-field">
                  <label className="field" htmlFor={`new-balance-${side}`}>
                    <span>{LABELS[side]}</span>
                    <input id={`new-balance-${side}`} type="text" maxLength={OPTION_MAX_LENGTH} autoFocus={side === 'a'} value={form[side].text} onChange={(e) => set(side, { text: e.target.value })} />
                  </label>
                  <CharacterPicker value={form[side].slug} onChange={(slug) => set(side, { slug })} ariaLabel={`${LABELS[side]}에 붙일 캐릭터 (안 골라도 됨)`} />
                </div>
              ))}
            </div>
            <p className="muted new-character-note">캐릭터는 안 붙여도 됩니다. 만든 뒤에는 고칠 수 없습니다.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="new-character-actions">
              <button type="button" className="link-button" onClick={close} disabled={busy}>닫기</button>
              <button type="submit" className="button primary" disabled={busy}>{busy ? '만드는 중…' : '만들기'}</button>
            </div>
          </form>
        ) : (
          <>
            <p className="muted">로그인한 뒤에 만들 수 있습니다.</p>
            <div className="new-character-actions">
              <button type="button" className="link-button" onClick={close}>닫기</button>
              <Link className="button primary" to="/account">로그인하기</Link>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
