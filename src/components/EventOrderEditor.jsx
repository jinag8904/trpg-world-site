import { useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { currentOrder, currentHistory, currentOthers } from '../lib/siteEvents.js'

// [순서 바꾸기] (진만): 연표 화면(기록 색인) 모양 그대로 세 목록(연표·세계 역사·순서 밖의 사건)을 보여 주고,
// 사건을 끌어다 놓아 자리를 바꾸거나 다른 줄로 옮긴다(2026-12-16). 다 옮기면 [저장].
// 사건은 늘 세 줄 중 한 곳에만 있다. 순서 밖은 따로 저장하지 않고, 연표와 세계 역사에 없는 사건이 그대로 순서 밖이 된다.
// 저장하면 바뀐 목록만 창고에 쌓고(supabase/site_events.sql) 페이지를 새로 불러와 다시 그린다.
// 세계 역사 사건을 연표에 넣어도 글 모양(자유 글)은 그대로다.
const LISTS = [
  { key: '순서', label: '연표', mark: null, loose: false },
  { key: '세계 역사', label: '세계 역사', mark: '', loose: true },
  { key: '순서 밖', label: '순서 밖의 사건', mark: '', loose: true },
]

export default function EventOrderEditor({ nameOf, onCancel }) {
  const [start] = useState(() => ({ 순서: currentOrder(), '세계 역사': currentHistory(), '순서 밖': currentOthers() }))
  const [lists, setLists] = useState(start)
  const [dragging, setDragging] = useState(null)   // 끄는 사건 이름
  const [drop, setDrop] = useState(null)           // { key, index }: 놓일 자리(그 줄의 index번째 앞)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // 사건 위에 올렸을 때: 사건 가운데보다 위면 그 앞, 아래면 그 뒤
  const overNode = (e, key, i) => {
    e.preventDefault()
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    const index = e.clientY < r.top + r.height / 2 ? i : i + 1
    if (drop?.key !== key || drop?.index !== index) setDrop({ key, index })
  }
  // 줄의 빈 곳에 올렸을 때: 맨 끝
  const overList = (e, key) => {
    e.preventDefault()
    const index = lists[key].length
    if (drop?.key !== key || drop?.index !== index) setDrop({ key, index })
  }
  const finish = () => { setDragging(null); setDrop(null) }
  const onDrop = (e) => {
    e.preventDefault()
    if (!dragging || !drop) return finish()
    const from = Object.keys(lists).find((k) => lists[k].includes(dragging))
    if (!from) return finish()
    let index = drop.index
    // 같은 줄 안에서 뒤로 옮기면 자기 자리가 빠지는 만큼 한 칸 당긴다
    if (from === drop.key && lists[from].indexOf(dragging) < index) index -= 1
    const next = { ...lists, [from]: lists[from].filter((t) => t !== dragging) }
    const target = [...next[drop.key]]
    target.splice(index, 0, dragging)
    next[drop.key] = target
    setLists(next)
    finish()
  }

  const changed = ['순서', '세계 역사'].filter((k) => lists[k].join('\n') !== start[k].join('\n'))
  const moved = changed.length > 0 || lists['순서 밖'].join('\n') !== start['순서 밖'].join('\n')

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
      {LISTS.map(({ key, label, mark, loose }) => (
        <section key={key}>
          {/* 연표 목록은 위에 이미 '연표' 제목이 있어 이름을 다시 달지 않는다 */}
          {key !== '순서' && <h3 className="ev-track-label">{label}</h3>}
          <ol
            className={`ev-index ev-drag-list${loose ? ' loose' : ''}${drop?.key === key ? ' drop-target' : ''}`}
            onDragOver={(e) => overList(e, key)}
            onDrop={onDrop}
          >
            {lists[key].map((t, i) => {
              const before = dragging && drop?.key === key && drop.index === i
              const after = dragging && drop?.key === key && drop.index === lists[key].length && i === lists[key].length - 1
              return (
                <li
                  key={t}
                  className={`ev-index-row ev-drag-row${t === dragging ? ' dragging' : ''}${before ? ' drop-before' : ''}${after ? ' drop-after' : ''}`}
                  draggable={!busy}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t); setDragging(t) }}
                  onDragEnd={finish}
                  onDragOver={(e) => overNode(e, key, i)}
                  onDrop={onDrop}
                >
                  <div className="ev-index-button">
                    <span className="ev-index-n">{mark ?? String(i + 1).padStart(2, '0')}</span>
                    <span className="ev-index-text"><span className="ev-index-title">{nameOf(t)}</span></span>
                    <span className="ev-drag-handle" aria-hidden="true">⠿</span>
                  </div>
                </li>
              )
            })}
            {lists[key].length === 0 && <li className="ev-drag-empty">여기로 끌어 놓기</li>}
          </ol>
        </section>
      ))}
      <div className="char-edit-bar">
        <span className="char-edit-bar-note">순서 바꾸기{moved ? ' · 바뀜' : ''}</span>
        {error && <span className="form-error" role="alert">{error}</span>}
        <button type="button" className="button" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="button primary" onClick={save} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  )
}
