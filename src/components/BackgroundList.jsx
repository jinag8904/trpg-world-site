import { useState } from 'react'
import Markdown from './Markdown.jsx'

// 배경 목록 (보기): 한 줄에 배경 하나. 색 점·이름 색으로 장점(파랑)·단점(빨강)을 나누고,
// 공적점은 흐린 작은 칸, 설명은 이름 옆. 줄을 누르면 효과가 펼쳐진다. (src/lib/backgrounds.js)
export default function BackgroundList({ items, file }) {
  const [open, setOpen] = useState(() => new Set())
  if (!items.length) return null
  const toggle = (i) => setOpen((cur) => {
    const next = new Set(cur)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    return next
  })
  return (
    <ul className="bg-list" aria-label="배경">
      {items.map((b, i) => {
        const has = Boolean(b.effect)
        const isOpen = open.has(i)
        return (
          <li key={`${b.name}-${i}`} className={`bg-row ${b.plus ? 'plus' : 'minus'}${isOpen ? ' open' : ''}`}>
            <button type="button" className="bg-row-head" onClick={() => has && toggle(i)} aria-expanded={has ? isOpen : undefined} disabled={!has}>
              <span className="bg-dot" aria-hidden="true" />
              <span className="bg-name">{b.name}<span className="sr-only">{b.plus ? ' (장점)' : ' (단점)'}</span></span>
              {b.points && <span className="bg-points" title="공적점">{b.points}</span>}
              {b.desc && <span className="bg-desc">{b.desc}</span>}
            </button>
            {has && isOpen && (
              <div className="bg-effect">
                {b.effect.split('\n').map((l, j) => <p key={j}><Markdown sourceFile={file} className="inline">{l}</Markdown></p>)}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
