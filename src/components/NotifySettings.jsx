// 내 정보 > 알림 설정 (2026-12-20): 알림 종류마다 켜고 끈다. 처음엔 모두 켜짐.
// 끈 종류는 user_prefs.notify_off에 적고, 창고(private.notify)가 그 종류 알림을 아예 만들지 않는다.
// '사이트 새 기능'만 창고 표에 없어서 화면(useNotifications)에서 거른다.
// 휴대폰 알림을 넣을 때는 같은 표에 '폰' 줄(user_prefs.push_off)을 더한다.
import { useEffect, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { NOTIFY_GROUPS } from '../lib/notifications.js'

export default function NotifySettings({ isAdmin }) {
  const { userId } = useAuth()
  const [off, setOff] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase || !userId) return
    let alive = true
    supabase.from('user_prefs').select('notify_off').eq('user_id', userId).maybeSingle().then(({ data, error: err }) => {
      if (!alive) return
      if (err) {
        console.warn('[알림 설정] 불러오지 못했어요:', err)
        setError(friendlyError(err))
      }
      setOff(Array.isArray(data?.notify_off) ? data.notify_off : [])
    })
    return () => { alive = false }
  }, [userId])

  async function toggle(kind) {
    if (!off) return
    const before = off
    const next = off.includes(kind) ? off.filter((k) => k !== kind) : [...off, kind]
    setOff(next)
    setError('')
    const { error: err } = await supabase.from('user_prefs').upsert({ user_id: userId, notify_off: next })
    if (err) {
      console.warn('[알림 설정] 저장하지 못했어요:', err)
      setError(friendlyError(err))
      setOff(before)
    }
  }

  if (off === null) return <p className="muted">불러오는 중…</p>
  return (
    <div className="notify-settings">
      {NOTIFY_GROUPS.filter((g) => !g.adminOnly || isAdmin).map((g) => (
        <section key={g.label} className="notify-group" aria-label={g.label}>
          <h3 className="notify-group-title">{g.label}</h3>
          <ul className="notify-list">
            {g.kinds.map((k) => {
              const on = !off.includes(k.id)
              return (
                <li key={k.id}>
                  <span className="notify-label">{k.label}</span>
                  <button type="button" role="switch" aria-checked={on} aria-label={`${k.label} 알림`} className={on ? 'notify-switch is-on' : 'notify-switch'} onClick={() => toggle(k.id)}>
                    <span className="notify-knob" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
