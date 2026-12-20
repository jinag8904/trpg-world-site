import { useState } from 'react'

// 테마곡 페이지 왼쪽 보관함 (2026-12-19)
// 묶음: 전체 / 세력 / 무리 / 창작자(자동) / 재생목록(친구들이 만든 것). 줄마다 작은 색 네모, 이름, 곡 수.
// 휴대폰에서는 지금 고른 목록 이름만 보이고, 누르면 보관함이 펼쳐진다.
export default function PlaylistLibrary({ sections, current, onPick, canCreate, onCreate }) {
  const [open, setOpen] = useState(false)
  const pick = (id) => {
    onPick(id)
    setOpen(false)
  }
  return (
    <aside className={open ? 'pl-library is-open' : 'pl-library'} aria-label="보관함">
      <button type="button" className="pl-library-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="pl-dot" style={{ background: current?.color }} aria-hidden="true" />
        <span className="pl-library-current">{current?.label}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      <div className="pl-library-body">
        {canCreate && (
          <button type="button" className="pl-new" onClick={() => { setOpen(false); onCreate() }}>
            <span aria-hidden="true">+</span> 새 재생목록
          </button>
        )}
        {sections.map((s) => (
          <div key={s.title || 'top'} className="pl-section">
            {s.title && <p className="pl-section-title">{s.title}</p>}
            <ul>
              {s.items.map((g) => (
                <li key={g.id}>
                  <button type="button" className={g.id === current?.id ? 'pl-item is-on' : 'pl-item'} aria-current={g.id === current?.id || undefined} onClick={() => pick(g.id)}>
                    <span className="pl-dot" style={{ background: g.color }} aria-hidden="true" />
                    <span className="pl-item-text">
                      <span className="pl-item-label">{g.label}</span>
                      {g.sub && <span className="pl-item-sub">{g.sub}</span>}
                    </span>
                    <span className="pl-item-count">{g.tracks.length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </aside>
  )
}
