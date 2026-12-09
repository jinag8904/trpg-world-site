import { NavLink, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import world from '../lib/world.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { setTheme, useTheme } from '../lib/theme.js'

const NAV = [
  { to: '/', label: '홈', end: true },
  { to: '/characters', label: '인물' },
  { to: '/factions', label: '세력' },
  { to: '/places', label: '장소' },
  { to: '/events', label: '사건' },
  { to: '/relations', label: '관계도' },
  { to: '/about', label: '자료' },
  { to: '/questions', label: '설정 채우기' },
  { to: '/proposals', label: '설정 제안하기' },
  { to: '/weekly', label: '금주의 질문' },
]

export default function Layout({ children }) {
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const { member, session } = useAuth()
  const theme = useTheme()

  // 페이지가 바뀌면 메뉴를 닫고, ?s=제목이 있으면 그 칸으로 내려간다.
  useEffect(() => {
    setOpen(false)
    const s = new URLSearchParams(location.search).get('s')
    if (!s) {
      window.scrollTo(0, 0)
      return
    }
    const timer = setTimeout(() => {
      const el = document.getElementById(`s-${s}`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
    return () => clearTimeout(timer)
  }, [location.pathname, location.search])

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">◆</span>
            {world.worldTitle.replace(' (임시 이름)', '')}
          </NavLink>
          <button
            className="menu-button"
            type="button"
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen((v) => !v)}
          >
            메뉴
          </button>
          <nav id="main-nav" className={open ? 'nav open' : 'nav'}>
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                {item.label}
              </NavLink>
            ))}
            {supabase && (
              <NavLink to="/account" className="nav-link account-link">
                {member ? member.display_name : session ? '창작자 등록' : '로그인'}
              </NavLink>
            )}
          </nav>
          <button
            className="theme-toggle"
            type="button"
            aria-label={theme === 'dark' ? '밝게 보기' : '어둡게 보기'}
            title={theme === 'dark' ? '밝게 보기' : '어둡게 보기'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
        </div>
      </header>
      {/* 주소가 바뀌면 key가 바뀌어 새 페이지가 전환 애니메이션과 함께 나타난다. */}
      <main key={location.pathname} className="main page-enter">{children}</main>
      <footer className="footer">
        <span>설정 원본: 진의 세계관 폴더 · 마지막 갱신 {new Date(world.generatedAt).toLocaleDateString('ko-KR')}</span>
        <NavLink to="/admin" className="footer-link">관리</NavLink>
      </footer>
    </div>
  )
}
