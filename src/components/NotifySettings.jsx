// 내 정보 > 알림 설정 (2026-12-20): 알림 종류마다 사이트·폰을 따로 켜고 끈다. 처음엔 모두 켜짐.
// 사이트에서 끈 종류는 user_prefs.notify_off, 폰에서 끈 종류는 user_prefs.push_off에 적고,
// 창고(private.notify, supabase/push.sql)가 그 종류를 만들지·보내지 않는다.
// '사이트 새 기능'은 창고 표에 없어서 사이트 쪽은 화면(useNotifications)에서 거르고, 폰 쪽은 배포 때 private.push_site_news가 push_off를 본다.
// 맨 위: 이 기기에서 폰 알림 켜기·끄기(src/lib/push.js).
import { useEffect, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { NOTIFY_GROUPS } from '../lib/notifications.js'
import { deviceState, turnOn, turnOff, sendTest } from '../lib/push.js'

const DEVICE_TEXT = {
  unsupported: '이 브라우저는 폰 알림을 받을 수 없습니다.',
  ios_home: '아이폰은 사파리에서 공유 단추 → \'홈 화면에 추가\'로 앱을 만든 뒤, 그 앱에서 켤 수 있습니다.',
  denied: '이 기기에서 알림을 막아 두었습니다. 기기(브라우저) 설정에서 이 사이트의 알림을 허용하면 켤 수 있습니다.',
  off: '이 기기에서는 폰 알림을 받지 않습니다.',
  on: '이 기기에서 폰 알림을 받습니다.',
}

function Switch({ on, label, onClick }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={on ? 'notify-switch is-on' : 'notify-switch'} onClick={onClick}>
      <span className="notify-knob" aria-hidden="true" />
    </button>
  )
}

export default function NotifySettings({ isAdmin }) {
  const { userId } = useAuth()
  const [prefs, setPrefs] = useState(null)
  const [error, setError] = useState('')
  const [device, setDevice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deviceMsg, setDeviceMsg] = useState('')

  useEffect(() => {
    if (!supabase || !userId) return
    let alive = true
    supabase.from('user_prefs').select('notify_off, push_off').eq('user_id', userId).maybeSingle().then(({ data, error: err }) => {
      if (!alive) return
      if (err) {
        console.warn('[알림 설정] 불러오지 못했어요:', err)
        setError(friendlyError(err))
      }
      setPrefs({
        notify_off: Array.isArray(data?.notify_off) ? data.notify_off : [],
        push_off: Array.isArray(data?.push_off) ? data.push_off : [],
      })
    })
    deviceState().then((s) => alive && setDevice(s)).catch((e) => {
      console.warn('[알림 설정] 기기 상태를 알 수 없어요:', e)
      if (alive) setDevice('unsupported')
    })
    return () => { alive = false }
  }, [userId])

  async function toggle(col, kind) {
    if (!prefs) return
    const before = prefs
    const list = prefs[col]
    const next = { ...prefs, [col]: list.includes(kind) ? list.filter((k) => k !== kind) : [...list, kind] }
    setPrefs(next)
    setError('')
    const { error: err } = await supabase.from('user_prefs').upsert({ user_id: userId, [col]: next[col] })
    if (err) {
      console.warn('[알림 설정] 저장하지 못했어요:', err)
      setError(friendlyError(err))
      setPrefs(before)
    }
  }

  async function changeDevice(on) {
    setBusy(true)
    setDeviceMsg('')
    const msg = await (on ? turnOn() : turnOff()).catch((e) => {
      console.warn('[알림 설정] 폰 알림을 바꾸지 못했어요:', e)
      return '바꾸지 못했습니다. 잠시 뒤 다시 해 주세요.'
    })
    if (msg) setDeviceMsg(msg)
    setDevice(await deviceState().catch(() => 'unsupported'))
    setBusy(false)
  }

  async function test() {
    setBusy(true)
    setDeviceMsg('')
    const sent = await sendTest()
    setDeviceMsg(sent === null ? '시험 알림을 보내지 못했습니다.' : sent === 0 ? '알림을 켠 기기가 없습니다.' : `시험 알림을 보냈습니다(기기 ${sent}개).`)
    setBusy(false)
  }

  if (prefs === null) return <p className="muted">불러오는 중…</p>
  return (
    <div className="notify-settings">
      <section className="notify-device" aria-label="이 기기에서 폰 알림">
        <p className="notify-device-text">{device ? DEVICE_TEXT[device] : '확인하는 중…'}</p>
        <div className="notify-device-actions">
          {device === 'off' && <button type="button" className="button primary" disabled={busy} onClick={() => changeDevice(true)}>이 기기에서 폰 알림 받기</button>}
          {device === 'on' && (
            <>
              <button type="button" className="link-button" disabled={busy} onClick={test}>시험 알림 보내기</button>
              <button type="button" className="link-button" disabled={busy} onClick={() => changeDevice(false)}>이 기기 끄기</button>
            </>
          )}
        </div>
        {deviceMsg && <p className="notify-device-msg" role="status">{deviceMsg}</p>}
      </section>

      {NOTIFY_GROUPS.filter((g) => !g.adminOnly || isAdmin).map((g) => (
        <section key={g.label} className="notify-group" aria-label={g.label}>
          <div className="notify-group-head">
            <h3 className="notify-group-title">{g.label}</h3>
            <span className="notify-col">사이트</span>
            <span className="notify-col">폰</span>
          </div>
          <ul className="notify-list">
            {g.kinds.map((k) => (
              <li key={k.id}>
                <span className="notify-label">{k.label}</span>
                <Switch on={!prefs.notify_off.includes(k.id)} label={`${k.label} 사이트 알림`} onClick={() => toggle('notify_off', k.id)} />
                <Switch on={!prefs.push_off.includes(k.id)} label={`${k.label} 폰 알림`} onClick={() => toggle('push_off', k.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
