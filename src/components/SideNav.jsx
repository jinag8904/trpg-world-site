import { NavLink, useLocation } from 'react-router-dom'
import world from '../lib/world.js'
import { HOME, MENUS, menuById, isNew, isActive } from '../lib/navMenus.js'
import { SearchIcon } from './SiteSearch.jsx'
import NotificationBell from './NotificationBell.jsx'

// 메뉴 그림 하나 (src/lib/navMenus.js의 icon 선 그림)
export function MenuIcon({ d, size = 20 }) {
  return (
    <svg className="menu-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

// PC 왼쪽 세로 메뉴 (2026-12-19). 위: 홈 + 내가 고른 탭 넷, 아래: '더보기' 묶음(나머지), 맨 아래: 계정·밝게/어둡게.
// 메뉴 열고 닫기 그림 (네모 안 왼쪽 칸)
export function SideToggleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15" />
    </svg>
  )
}

export default function SideNav({ tabs, account, themeButton, historyButtons, onClose, onSearch }) {
  const { pathname } = useLocation()
  const top = [HOME, ...tabs.map(menuById)]
  const rest = MENUS.filter((m) => !tabs.includes(m.id))
  const item = (m) => (
    <NavLink key={m.id} to={m.to} end={m.end} className={() => `side-link${isActive(m, pathname) ? ' on' : ''}`}>
      <MenuIcon d={m.icon} size={18} />
      <span>{m.label}</span>
      {isNew(m) && <span className="nav-new" aria-label="새 메뉴">NEW</span>}
    </NavLink>
  )
  return (
    <aside className="side-nav" aria-label="메뉴">
      <div className="side-head">
        <NavLink to="/" className="side-brand">
          <span className="brand-mark" aria-hidden="true">◆</span>
          {world.worldTitle.replace(' (임시 이름)', '')}
        </NavLink>
        {historyButtons}
        <button type="button" className="side-close" onClick={onClose} aria-label="메뉴 닫기" title="메뉴 닫기">
          <SideToggleIcon />
        </button>
      </div>
      <div className="side-tools">
        <button type="button" className="side-search" onClick={onSearch}>
          <SearchIcon size={16} />
          <span>찾기</span>
          <kbd>Ctrl K</kbd>
        </button>
        <NotificationBell />
      </div>
      <nav className="side-group">{top.map(item)}</nav>
      <p className="side-cap">더보기</p>
      <nav className="side-group">{rest.map(item)}</nav>
      <div className="side-foot">
        {account}
        {themeButton}
      </div>
    </aside>
  )
}
