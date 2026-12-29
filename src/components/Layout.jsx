import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import world from '../lib/world.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { setTheme, useTheme } from '../lib/theme.js'
import { MENUS, isNew } from '../lib/navMenus.js'
import { useBottomTabs, useSideNavClosed } from '../lib/userPrefs.js'
import SideNav, { MenuIcon, SideToggleIcon } from './SideNav.jsx'
import BottomTabs from './BottomTabs.jsx'
import MoreSheet from './MoreSheet.jsx'
import SiteSearch, { SearchIcon } from './SiteSearch.jsx'
import NotificationBell from './NotificationBell.jsx'
import PushPrompt from './PushPrompt.jsx'

// 틀 (2026-12-19): PC(넓은 화면)는 왼쪽 세로 메뉴, 휴대폰(좁은 화면)은 얇은 위쪽 줄 + 아래 탭 + ☰ 더보기 + 좌우 쓸어 넘기기.
// 메뉴 목록은 src/lib/navMenus.js 한 곳에 있다. 넓고 좁은 기준(900px)은 CSS와 같다.
const WIDE = '(min-width: 900px)'

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

export default function Layout({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)
  const { member, session } = useAuth()
  const theme = useTheme()
  const [tabs, setTabs] = useBottomTabs()
  const wide = useWide()
  const [sideClosed, toggleSide] = useSideNavClosed()
  const [searchOpen, setSearchOpen] = useState(false)

  // Ctrl+K(맥은 ⌘K)로 전체 검색 창을 연다.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 페이지가 바뀌면 더보기를 닫고, ?s=제목이 있으면 그 칸으로 내려간다.
  // 같은 페이지에서 거르기·고르기로 주소 뒤쪽(?tab=, ?c= 등)만 바뀌면 보던 자리를 그대로 둔다.
  const lastPath = useRef(null)
  useEffect(() => {
    setMoreOpen(false)
    const samePage = lastPath.current === location.pathname
    lastPath.current = location.pathname
    const s = new URLSearchParams(location.search).get('s')
    if (!s) {
      if (!samePage) window.scrollTo(0, 0)
      return
    }
    const timer = setTimeout(() => {
      const el = document.getElementById(`s-${s}`)
      // data-scroll="narrow"인 칸(장소 글)은 좁은 화면에서만 내려 준다. 넓은 화면은 지도가 보이게 그대로.
      if (el && !(el.dataset.scroll === 'narrow' && !window.matchMedia('(max-width: 720px)').matches)) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
    return () => clearTimeout(timer)
  }, [location.pathname, location.search])

  const account = supabase ? (
    <NavLink to="/account" className="account-link" onClick={() => setMoreOpen(false)}>
      {member ? member.display_name : session ? '창작자 등록' : '로그인'}
    </NavLink>
  ) : null
  const themeButton = (
    <button
      className="theme-toggle"
      type="button"
      aria-label={theme === 'dark' ? '밝게 보기' : '어둡게 보기'}
      title={theme === 'dark' ? '밝게 보기' : '어둡게 보기'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
    </button>
  )
  // 뒤로가기·새로고침 (2026-12-29). 앱으로 설치하면 브라우저 버튼이 없어서 사이트 안에 둔다.
  // 라우터가 history.state.idx에 몇 번째 화면인지 적어 둔다. 0이면 돌아갈 화면이 없어 뒤로가기를 막는다.
  const historyButtons = (
    <span className="history-buttons">
      <button type="button" onClick={() => navigate(-1)} disabled={!(window.history.state?.idx > 0)} aria-label="뒤로가기" title="뒤로가기">
        <MenuIcon d="M15 5l-7 7 7 7" size={18} />
      </button>
      <button type="button" onClick={() => window.location.reload()} aria-label="새로고침" title="새로고침">
        <MenuIcon d="M20 12a8 8 0 1 1-2.4-5.7M20 3.5V8h-4.5" size={18} />
      </button>
    </span>
  )
  const moreNew = MENUS.some((m) => !tabs.includes(m.id) && isNew(m))

  return (
    <div className={wide && sideClosed ? 'shell side-closed' : 'shell'}>
      {wide && !sideClosed && <SideNav tabs={tabs} account={account} themeButton={themeButton} historyButtons={historyButtons} onClose={toggleSide} onSearch={() => setSearchOpen(true)} />}
      {wide && sideClosed && (
        <div className="side-closed-tools">
          <button type="button" className="side-open" onClick={toggleSide} aria-label="메뉴 열기" title="메뉴 열기">
            <SideToggleIcon />
          </button>
          {historyButtons}
        </div>
      )}
      <div className="shell-body">
        {!wide && (
          <header className="topbar">
            <div className="topbar-inner">
              {historyButtons}
              <NavLink to="/" className="brand">
                <span className="brand-mark" aria-hidden="true">◆</span>
                {world.worldTitle.replace(' (임시 이름)', '')}
              </NavLink>
              <span className="topbar-end">
                <NotificationBell className="topbar-bell" />
                <button type="button" className="topbar-search" onClick={() => setSearchOpen(true)} aria-label="전체 검색" title="전체 검색">
                  <SearchIcon />
                </button>
                {account}
                {themeButton}
              </span>
            </div>
          </header>
        )}
        {/* 주소가 바뀌면 key가 바뀌어 새 페이지가 전환 애니메이션과 함께 나타난다. */}
        <main key={location.pathname} className="main page-enter">{children}</main>
        <footer className="footer">
          <span>설정 원본: 진의 세계관 폴더 · 마지막 갱신 {new Date(world.generatedAt).toLocaleDateString('ko-KR')}</span>
          <NavLink to="/admin" className="footer-link">관리</NavLink>
        </footer>
      </div>
      {searchOpen && <SiteSearch onClose={() => setSearchOpen(false)} />}
      <PushPrompt />
      {!wide && <BottomTabs tabs={tabs} onMore={() => setMoreOpen((v) => !v)} moreOpen={moreOpen} moreNew={moreNew} />}
      {!wide && (
        <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} tabs={tabs} setTabs={setTabs} account={account} themeButton={themeButton} />
      )}
    </div>
  )
}
