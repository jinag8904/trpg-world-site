import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { timeAgo, useNotifications } from '../lib/notifications.js'

// 종 그림
function BellIcon({ size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  )
}

// 알림 종 단추와 목록 (2026-12-20). 로그인한 사람만 보인다.
// PC는 왼쪽 메뉴의 '찾기' 옆, 휴대폰은 위쪽 줄 돋보기 옆. 안 읽은 알림이 있으면 금색 숫자.
// 누르면 단추 옆(휴대폰은 아래)에 목록이 뜨고, 그때 모두 읽음으로 적는다. 이번에 연 동안은 새것을 밝게 남겨 둔다.
export default function NotificationBell({ className = '' }) {
  const { userId } = useAuth()
  const { items, unread, load, markAllRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const [freshIds, setFreshIds] = useState(() => new Set())
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const panelRef = useRef(null)
  const navigate = useNavigate()

  // 바깥을 누르거나 Esc를 누르면 닫는다
  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!userId) return null

  const toggle = async () => {
    if (open) {
      setOpen(false)
      return
    }
    const r = btnRef.current?.getBoundingClientRect()
    if (r) {
      // 넓은 화면(왼쪽 메뉴)은 단추 오른쪽 아래로, 좁은 화면은 단추 아래, 화면 오른쪽 끝에 맞춘다
      const wide = window.matchMedia('(min-width: 900px)').matches
      setPos(wide ? { left: r.right + 8, top: r.top } : { right: 8, top: r.bottom + 8 })
    }
    setFreshIds(new Set(items.filter((x) => !x.read_at).map((x) => x.id)))
    setOpen(true)
    // 열 때마다 다시 불러온다(알림 설정을 바꾼 뒤에도 바로 맞게)
    if (unread > 0) await markAllRead()
    load()
  }

  const go = (link) => {
    setOpen(false)
    if (link) navigate(link)
  }

  return (
    <>
      <button ref={btnRef} type="button" className={`notif-bell ${className}`.trim()} onClick={toggle} aria-label={unread ? `알림 ${unread}개 새로 옴` : '알림'} title="알림" aria-expanded={open}>
        <BellIcon />
        {unread > 0 && <span className="notif-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && pos && createPortal(
        <div ref={panelRef} className="notif-panel" style={pos} role="dialog" aria-label="알림">
          <div className="notif-head">
            <span>알림</span>
            <button type="button" className="link-button notif-settings" onClick={() => go('/account?tab=notify')}>설정</button>
          </div>
          {items.length === 0 ? (
            <p className="notif-empty">아직 알림이 없습니다.</p>
          ) : (
            <ul className="notif-list">
              {items.map((x) => (
                <li key={x.id}>
                  <button type="button" className={freshIds.has(x.id) ? 'notif-item is-new' : 'notif-item'} onClick={() => go(x.link)}>
                    <span className="notif-body">{x.body}</span>
                    <span className="notif-time">{timeAgo(x.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}
