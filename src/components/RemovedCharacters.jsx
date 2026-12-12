import { useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { removedCharacters } from '../lib/siteCharacters.js'

const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '')

// 지운 인물(정리 전) 목록과 [되살리기]. creatorName을 주면 그 창작자의 인물만 보여 준다(내 정보), 안 주면 전부(관리 화면).
// 되살리면 페이지를 새로 불러와 인물 목록에 다시 합친다.
export default function RemovedCharacters({ creatorName, emptyText }) {
  const list = creatorName ? removedCharacters.filter((c) => c.creatorName === creatorName) : removedCharacters
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  if (list.length === 0) return emptyText ? <p className="muted">{emptyText}</p> : null

  async function restore(c) {
    setBusy(c.slug)
    setError('')
    const { error: err } = await supabase.rpc('restore_character', { p_slug: c.slug })
    setBusy('')
    if (err) {
      console.warn('[RemovedCharacters] 되살리지 못했어요:', err)
      return setError(friendlyError(err))
    }
    window.location.hash = `#/characters/${encodeURIComponent(c.slug)}`
    window.location.reload()
  }

  return (
    <div>
      <ul className="removed-list">
        {list.map((c) => (
          <li key={c.slug}>
            <strong>{c.name}</strong>
            <span className="muted">
              {!creatorName && `${c.creatorName} · `}{when(c.removedAt)}에 {c.nickname}님이 지움{c.siteCreated ? ' · 사이트에서 만든 인물' : ''}
            </span>
            <button type="button" className="link-button" onClick={() => restore(c)} disabled={Boolean(busy)}>{busy === c.slug ? '되살리는 중…' : '되살리기'}</button>
          </li>
        ))}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
