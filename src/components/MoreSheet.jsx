import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { MENUS, TAB_COUNT, menuById, isNew } from '../lib/navMenus.js'
import { MenuIcon } from './SideNav.jsx'

// 휴대폰 ☰ 더보기 (2026-12-19): 아래에서 올라오는 나머지 메뉴 목록 + [탭 편집].
// 탭 편집: 메뉴를 누르는 순서대로 아래 탭 넷이 된다(앞 둘 | 홈 | 뒤 둘). 넷을 다 고르면 저장할 수 있다.
export default function MoreSheet({ open, onClose, tabs, setTabs, account, themeButton }) {
  const [editing, setEditing] = useState(false)
  const [pick, setPick] = useState(tabs)

  useEffect(() => {
    if (!open) return
    setEditing(false)
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const rest = MENUS.filter((m) => !tabs.includes(m.id))
  const toggle = (id) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < TAB_COUNT ? [...p, id] : p))
  const save = () => {
    setTabs(pick)
    setEditing(false)
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={editing ? '탭 편집' : '더보기'} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        {!editing ? (
          <>
            <nav className="sheet-grid">
              {rest.map((m) => (
                <NavLink key={m.id} to={m.to} className="sheet-item" onClick={onClose}>
                  <MenuIcon d={m.icon} size={22} />
                  <span>{m.label}</span>
                  {isNew(m) && <span className="bottom-tab-dot" aria-label="새 메뉴" />}
                </NavLink>
              ))}
            </nav>
            <div className="sheet-row">
              {account}
              {themeButton}
            </div>
            <button type="button" className="sheet-edit" onClick={() => { setPick(tabs); setEditing(true) }}>
              아래 탭 편집
            </button>
          </>
        ) : (
          <>
            <div className="tab-preview" aria-label="미리보기">
              {[0, 1, 'home', 2, 3].map((k) => {
                const m = k === 'home' ? menuById('home') : menuById(pick[k])
                return (
                  <span key={k} className={`tab-preview-slot${m ? '' : ' empty'}`}>
                    {m ? <MenuIcon d={m.icon} size={18} /> : null}
                    <span>{m ? m.label : '·'}</span>
                  </span>
                )
              })}
            </div>
            <div className="sheet-grid">
              {MENUS.map((m) => {
                const n = pick.indexOf(m.id)
                return (
                  <button key={m.id} type="button" className={`sheet-item pick${n >= 0 ? ' on' : ''}`} aria-pressed={n >= 0} onClick={() => toggle(m.id)}>
                    {n >= 0 && <span className="pick-no">{n + 1}</span>}
                    <MenuIcon d={m.icon} size={22} />
                    <span>{m.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="sheet-actions">
              <button type="button" className="button" onClick={() => setEditing(false)}>취소</button>
              <button type="button" className="button primary" disabled={pick.length !== TAB_COUNT} onClick={save}>
                {pick.length === TAB_COUNT ? '저장' : `${TAB_COUNT - pick.length}개 더 고르기`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
