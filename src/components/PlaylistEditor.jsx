import { useEffect, useMemo, useRef, useState } from 'react'
import { PLAYLIST_COLORS, TITLE_MAX, MAX_TRACKS } from '../lib/playlists.js'

// 재생목록 만들기·편집 창 (2026-12-19)
// 이름·색(정해 둔 색 + 자유 색)·공개 여부, 찾기로 곡 넣기, 끌어서 순서 바꾸기, ✕로 빼기.
// allTracks: 테마곡 페이지의 '전체' 곡 줄들 ({ key, slug, videoId, name, label, character, hero })
// initial: 고칠 재생목록(없으면 새로 만들기). onSave(p) → { id } | { error }, onDelete() → {} | { error }
export default function PlaylistEditor({ open, initial, allTracks, onSave, onDelete, onClose }) {
  const dialogRef = useRef(null)
  const [title, setTitle] = useState('')
  const [color, setColor] = useState(PLAYLIST_COLORS[0])
  const [isPublic, setIsPublic] = useState(true)
  const [picked, setPicked] = useState([]) // 곡 줄들
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(null) // { from, over, after }
  const [confirmDelete, setConfirmDelete] = useState(false) // 지우기를 한 번 더 묻는 중

  const byKey = useMemo(() => new Map(allTracks.map((t) => [`${t.slug}|${t.videoId}`, t])), [allTracks])

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (open) {
      setTitle(initial?.title || '')
      setColor(initial?.color || PLAYLIST_COLORS[0])
      setIsPublic(initial ? initial.isPublic : true)
      setPicked((initial?.tracks || []).map((t) => byKey.get(`${t.slug}|${t.videoId}`)).filter(Boolean))
      setQuery('')
      setError('')
      setBusy(false)
      setConfirmDelete(false)
      if (!d.open) d.showModal()
    } else if (d.open) {
      d.close()
    }
  }, [open, initial, byKey])

  const pickedKeys = new Set(picked.map((t) => t.key))
  const q = query.trim().toLowerCase()
  const results = q
    ? allTracks.filter((t) => `${t.name} ${t.label}`.toLowerCase().includes(q)).slice(0, 30)
    : []

  const add = (t) => {
    if (pickedKeys.has(t.key)) return
    if (picked.length >= MAX_TRACKS) return setError(`곡은 ${MAX_TRACKS}곡까지 넣을 수 있어요.`)
    setPicked([...picked, t])
  }
  const removeAt = (i) => setPicked(picked.filter((_, j) => j !== i))

  const onDragOver = (e, i) => {
    if (!drag) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    const after = e.clientY > r.top + r.height / 2
    if (drag.over !== i || drag.after !== after) setDrag({ ...drag, over: i, after })
  }
  const onDrop = (e) => {
    e.preventDefault()
    if (!drag || drag.over == null) return setDrag(null)
    const list = [...picked]
    const [moved] = list.splice(drag.from, 1)
    let to = drag.over + (drag.after ? 1 : 0)
    if (drag.from < to) to -= 1
    list.splice(to, 0, moved)
    setPicked(list)
    setDrag(null)
  }

  async function submit(e) {
    e.preventDefault()
    if (!title.trim()) return setError('이름을 적어 주세요.')
    setBusy(true)
    setError('')
    const res = await onSave({ id: initial?.id, title, color, isPublic, tracks: picked.map(({ slug, videoId }) => ({ slug, videoId })) })
    setBusy(false)
    if (res?.error) setError(res.error)
  }

  // 지우기: 브라우저 확인 창(confirm) 대신 창 안에서 한 번 더 묻는다(확인 창을 막는 브라우저가 있다).
  async function del() {
    if (!initial?.id) return
    setBusy(true)
    const res = await onDelete()
    setBusy(false)
    if (res?.error) setError(res.error)
  }

  return (
    <dialog ref={dialogRef} className="new-character-dialog playlist-editor" aria-labelledby="playlist-editor-title" onClose={onClose} style={{ '--pl-color': color }}>
      <form onSubmit={submit}>
        <h2 id="playlist-editor-title">{initial ? '재생목록 편집' : '새 재생목록'}</h2>

        <label className="field" htmlFor="pl-title">
          <span>이름</span>
          <input id="pl-title" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </label>

        <div className="pl-colors" role="radiogroup" aria-label="색">
          {PLAYLIST_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color.toLowerCase() === c.toLowerCase()} aria-label={c} className="pl-swatch" style={{ background: c }} onClick={() => setColor(c)} />
          ))}
          {(() => {
            const free = !PLAYLIST_COLORS.some((c) => c.toLowerCase() === color.toLowerCase())
            return (
              <label className={free ? 'pl-swatch pl-swatch-free is-on' : 'pl-swatch pl-swatch-free'} style={free ? { background: color } : undefined} title="색 직접 고르기">
                {!free && (
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                )}
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="색 직접 고르기" />
              </label>
            )
          })()}
        </div>

        <div className="pl-public" role="radiogroup" aria-label="공개 여부">
          <button type="button" role="radio" aria-checked={isPublic} className={isPublic ? 'is-on' : ''} onClick={() => setIsPublic(true)}>공개</button>
          <button type="button" role="radio" aria-checked={!isPublic} className={!isPublic ? 'is-on' : ''} onClick={() => setIsPublic(false)}>나만 보기</button>
        </div>

        <p className="pl-sub">곡 {picked.length}</p>
        {picked.length > 0 && (
          <ol className="pl-picked" onDrop={onDrop} onDragOver={(e) => drag && e.preventDefault()}>
            {picked.map((t, i) => {
              const cls = ['pl-row', drag?.from === i && 'is-dragging', drag?.over === i && (drag.after ? 'drop-after' : 'drop-before')].filter(Boolean).join(' ')
              return (
                <li key={t.key} className={cls} draggable onDragStart={() => setDrag({ from: i, over: null, after: false })} onDragEnd={() => setDrag(null)} onDragOver={(e) => onDragOver(e, i)}>
                  <span className="pl-handle" aria-hidden="true">⠿</span>
                  <span className="pl-row-text"><strong>{t.name}</strong><span>{t.label}</span></span>
                  <button type="button" className="pl-row-x" onClick={() => removeAt(i)} aria-label={`${t.name} 곡 빼기`} title="빼기">✕</button>
                </li>
              )
            })}
          </ol>
        )}

        <label className="field" htmlFor="pl-search">
          <span>곡 넣기</span>
          <input id="pl-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="인물 이름이나 곡 제목" autoComplete="off" />
        </label>
        {q && (
          <ul className="pl-results">
            {results.length === 0 && <li className="muted">맞는 곡이 없어요.</li>}
            {results.map((t) => {
              const has = pickedKeys.has(t.key)
              return (
                <li key={t.key}>
                  <button type="button" className="pl-row pl-result" onClick={() => add(t)} disabled={has}>
                    <span className="pl-row-text"><strong>{t.name}</strong><span>{t.label}</span></span>
                    <span className="pl-add" aria-hidden="true">{has ? '✓' : '+'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
        {confirmDelete ? (
          <div className="new-character-actions pl-confirm">
            <span className="pl-confirm-text">이 재생목록을 지울까요? 되돌릴 수 없어요.</span>
            <button type="button" className="link-button" onClick={() => setConfirmDelete(false)} disabled={busy}>그만두기</button>
            <button type="button" className="button pl-delete-yes" onClick={del} disabled={busy}>{busy ? '지우는 중…' : '지우기'}</button>
          </div>
        ) : (
          <div className="new-character-actions">
            {initial && <button type="button" className="link-button pl-delete" onClick={() => setConfirmDelete(true)} disabled={busy}>지우기</button>}
            <button type="button" className="link-button" onClick={() => dialogRef.current?.close()} disabled={busy}>닫기</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
          </div>
        )}
      </form>
    </dialog>
  )
}
