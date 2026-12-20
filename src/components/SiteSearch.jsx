import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import settings from '../data/settings.json'
import { searchSite } from '../lib/siteSearch.js'
import { RelFace } from './RelationMatrix.jsx'

// 사이트 전체 검색 창 (화면 가운데). 인물·사건·세력·장소·자료를 한꺼번에 찾는다.
// 위아래 화살표로 고르고 Enter로 가고, Esc나 바깥을 누르면 닫는다.
const PER_GROUP = Number(settings.siteSearchPerGroup) || 5

// 찾은 글자를 칠한다
function Marked({ text, q }) {
  if (!q || !text) return text || null
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

export function SearchIcon({ size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  )
}

export default function SiteSearch({ onClose }) {
  const [query, setQuery] = useState('')
  const [more, setMore] = useState({})
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const q = query.trim()

  const groups = useMemo(() => searchSite(q), [q])
  const shown = groups.map((g) => ({ ...g, list: more[g.group] ? g.items : g.items.slice(0, PER_GROUP) }))
  const flat = shown.flatMap((g) => g.list)
  const current = Math.min(active, Math.max(flat.length - 1, 0))

  useEffect(() => {
    inputRef.current?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  useEffect(() => {
    listRef.current?.querySelector('.ss-item.on')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const go = (item) => {
    if (!item) return
    onClose()
    navigate(item.to)
  }

  const onKey = (e) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(Math.min(current + 1, flat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(Math.max(current - 1, 0))
    } else if (e.key === 'Enter') go(flat[current])
  }

  let n = -1
  return (
    <div className="ss-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ss-box" role="dialog" aria-label="전체 검색" onKeyDown={onKey}>
        <label className="ss-input-row">
          <SearchIcon />
          <input
            ref={inputRef}
            className="ss-input"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
              setMore({})
            }}
            placeholder="인물·사건·세력·장소·자료 찾기"
            aria-label="전체 검색"
          />
          <button type="button" className="ss-esc" onClick={onClose}>Esc</button>
        </label>
        {q && (
          <div className="ss-results" ref={listRef}>
            {shown.length === 0 && <p className="ss-empty muted">'{q}'가 들어간 것이 없습니다.</p>}
            {shown.map((g) => (
              <section key={g.group} className="ss-group">
                <p className="ss-group-label">{g.group}</p>
                {g.list.map((item) => {
                  n += 1
                  const i = n
                  return (
                    <button
                      key={`${item.group}-${item.title}-${item.to}`}
                      type="button"
                      className={i === current ? 'ss-item on' : 'ss-item'}
                      onMouseMove={() => setActive(i)}
                      onClick={() => go(item)}
                    >
                      {item.character && <RelFace character={item.character} className="rel-face ss-face" />}
                      <span className="ss-text">
                        <span className="ss-title"><Marked text={item.title} q={q} /></span>
                        {item.snippet && <span className="ss-snippet"><Marked text={item.snippet} q={q} /></span>}
                      </span>
                    </button>
                  )
                })}
                {g.items.length > g.list.length && (
                  <button type="button" className="ss-more" onClick={() => setMore({ ...more, [g.group]: true })}>
                    {g.group} {g.items.length - g.list.length}개 더 보기
                  </button>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
