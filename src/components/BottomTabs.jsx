import { NavLink, useLocation } from 'react-router-dom'
import { tabOrder, isNew, isActive } from '../lib/navMenus.js'
import { MenuIcon } from './SideNav.jsx'

// 휴대폰 아래 탭 막대 (2026-12-19): 앞 둘 | 홈(가운데) | 뒤 둘 | ☰(가장 좁게). 탭은 각자 고른다(☰ → 탭 편집).
export default function BottomTabs({ tabs, onMore, moreOpen, moreNew }) {
  const { pathname } = useLocation()
  return (
    <nav className="bottom-tabs" aria-label="아래 메뉴">
      {tabOrder(tabs).map((m) => (
        <NavLink key={m.id} to={m.to} end={m.end} className={() => `bottom-tab${isActive(m, pathname) ? ' on' : ''}`}>
          <MenuIcon d={m.icon} size={22} />
          <span className="bottom-tab-label">{m.label}</span>
          {isNew(m) && <span className="bottom-tab-dot" aria-label="새 메뉴" />}
        </NavLink>
      ))}
      <button type="button" className={`bottom-tab bottom-more${moreOpen ? ' on' : ''}`} aria-label="더보기" aria-expanded={moreOpen} onClick={onMore}>
        <MenuIcon d="M4 7h16M4 12h16M4 17h16" size={22} />
        {moreNew && <span className="bottom-tab-dot" aria-label="새 메뉴 있음" />}
      </button>
    </nav>
  )
}
