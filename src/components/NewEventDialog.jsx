import { useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import world from '../lib/world.js'
import { currentOrder, currentHistory } from '../lib/siteEvents.js'

const BAD_CHARS = /[[\]()#|]/

// 사건 페이지 위 [+ 사건 추가] (진만): 종류(세션 사건/세계 역사), 이름, 들어갈 자리를 골라 만든다. (supabase/site_events.sql)
// 만들면 그 사건을 열어 둔 채 페이지를 새로 불러온다(사건 목록에 새 사건을 합치려고).
export default function NewEventDialog({ nameOf }) {
  const dialogRef = useRef(null)
  const [kind, setKind] = useState('session')
  const [name, setName] = useState('')
  const [after, setAfter] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!supabase) return null

  const list = kind === 'history' ? currentHistory() : currentOrder()
  const last = list[list.length - 1] || ''
  const open = () => {
    setKind('session')
    setName('')
    setAfter(currentOrder().at(-1) || '')
    setError('')
    dialogRef.current?.showModal()
  }
  const pickKind = (k) => {
    setKind(k)
    setAfter((k === 'history' ? currentHistory() : currentOrder()).at(-1) || '')
  }

  async function create(e) {
    e.preventDefault()
    const v = name.trim().replace(/\s+/g, ' ')
    if (!v) return setError('이름을 적어 주세요.')
    if (BAD_CHARS.test(v)) return setError('사건 이름에는 [ ] ( ) # | 를 쓸 수 없습니다.')
    const taken = world.events.some((ev) => ev.title === v || nameOf(ev.title) === v)
    if (taken) return setError('같은 이름의 사건이 이미 있습니다.')
    // 고른 사건 바로 뒤에 넣는다. 빈 값('')은 맨 앞.
    const i = after ? list.indexOf(after) + 1 : 0
    const titles = [...list.slice(0, i), v, ...list.slice(i)]
    setBusy(true)
    setError('')
    const { data: title, error: err } = await supabase.rpc('create_site_event', { p_kind: kind, p_title: v, p_titles: titles })
    setBusy(false)
    if (err || !title) {
      console.warn('[NewEventDialog] 사건을 만들지 못했어요:', err)
      return setError(friendlyError(err))
    }
    window.location.hash = `#/events?s=${encodeURIComponent(title)}`
    window.location.reload()
  }

  return (
    <>
      <button type="button" className="ev-tool-button" onClick={open}><span aria-hidden="true">+</span>사건 추가</button>
      <dialog ref={dialogRef} className="new-character-dialog" aria-labelledby="new-event-title">
        <form onSubmit={create}>
          <h2 id="new-event-title">사건 추가</h2>
          <fieldset className="field new-event-kind">
            <legend>종류</legend>
            <label><input type="radio" name="new-event-kind" checked={kind === 'session'} onChange={() => pickKind('session')} /> 세션 사건</label>
            <label><input type="radio" name="new-event-kind" checked={kind === 'history'} onChange={() => pickKind('history')} /> 세계 역사</label>
          </fieldset>
          <label className="field" htmlFor="new-event-name">
            <span>이름</span>
            <input id="new-event-name" type="text" maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'history' ? '예: 봉인문 사건' : '예: 시나리오 제목'} />
          </label>
          <label className="field" htmlFor="new-event-after">
            <span>자리 ({kind === 'history' ? '세계 역사' : '연표 순서'})</span>
            <select id="new-event-after" value={after} onChange={(e) => setAfter(e.target.value)}>
              <option value="">맨 앞</option>
              {list.map((t, i) => (
                <option key={t} value={t}>{kind === 'history' ? '' : `${i + 1}. `}{nameOf(t)} 다음{t === last ? ' (맨 뒤)' : ''}</option>
              ))}
            </select>
          </label>
          <p className="muted new-character-note">{kind === 'history' ? '글은 만든 뒤에 편집에서 글 상자 하나로 채웁니다.' : '여덟 칸은 빈 채로 만들어지고, 만든 뒤에 편집에서 채웁니다.'}</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="new-character-actions">
            <button type="button" className="link-button" onClick={() => dialogRef.current?.close()} disabled={busy}>닫기</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? '만드는 중…' : '만들기'}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}
