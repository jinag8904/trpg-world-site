import { useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { currentOrder, currentHistory } from '../lib/siteEvents.js'

// [순서 바꾸기] (진만): 연표 순서와 세계 역사 목록에 ↑·↓ 버튼을 두고, [저장]하면 바뀐 목록만 창고에 쌓는다. (supabase/site_events.sql)
// 저장하면 페이지를 새로 불러와 새 순서로 다시 그린다.
export default function EventOrderEditor({ nameOf, onCancel }) {
  const [start] = useState(() => ({ 순서: currentOrder(), '세계 역사': currentHistory() }))
  const [lists, setLists] = useState(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const move = (kind, i, d) => {
    const list = [...lists[kind]]
    const j = i + d
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    setLists({ ...lists, [kind]: list })
  }
  const changed = Object.keys(lists).filter((k) => lists[k].join('\n') !== start[k].join('\n'))

  async function save() {
    if (changed.length === 0) return onCancel()
    setBusy(true)
    setError('')
    for (const kind of changed) {
      const { error: err } = await supabase.rpc('save_event_order', { p_kind: kind, p_titles: lists[kind] })
      if (err) {
        setBusy(false)
        console.warn('[EventOrderEditor] 순서를 저장하지 못했어요:', err)
        return setError(friendlyError(err))
      }
    }
    window.location.reload()
  }

  return (
    <div className="ev-order-editor">
      {Object.keys(lists).map((kind) => lists[kind].length > 0 && (
        <section key={kind}>
          <h3 className="ev-track-label">{kind === '순서' ? '연표 순서' : '세계 역사'}</h3>
          <ol className="ev-order-list">
            {lists[kind].map((t, i) => (
              <li key={t}>
                <span className="ev-node-n">{kind === '순서' ? String(i + 1).padStart(2, '0') : '◇'}</span>
                <span className="ev-order-name">{nameOf(t)}</span>
                <button type="button" className="link-button" onClick={() => move(kind, i, -1)} disabled={busy || i === 0} aria-label={`${nameOf(t)} 위로`}>↑</button>
                <button type="button" className="link-button" onClick={() => move(kind, i, 1)} disabled={busy || i === lists[kind].length - 1} aria-label={`${nameOf(t)} 아래로`}>↓</button>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <div className="char-edit-bar">
        <span className="char-edit-bar-note">순서 바꾸기{changed.length > 0 ? ' · 바뀜' : ''}</span>
        {error && <span className="form-error" role="alert">{error}</span>}
        <button type="button" className="button" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="button primary" onClick={save} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  )
}
