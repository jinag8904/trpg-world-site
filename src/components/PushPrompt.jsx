// 폰 알림 안내 띠 (2026-12-21): 설정까지 들어가지 않아도 폰 알림이 있다는 걸 알게 한다.
// 허용 창은 사용자가 누른 순간에만 띄울 수 있어서(아이폰 규칙), 열자마자 묻지 않고 [켜기] 단추로 묻는다.
// 로그인했고, 이 기기에서 폰 알림이 꺼져 있고, [나중에] 뒤 settings.pushPromptSnoozeDays일이 지났을 때만 뜬다.
// [다시 보지 않기]를 누른 기기에서는 다시 뜨지 않는다(알림 설정에서는 언제든 켤 수 있음).
import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth.jsx'
import { deviceState, turnOn } from '../lib/push.js'
import settings from '../data/settings.json'

const SNOOZE_KEY = 'pushPromptSnoozedAt'
const NEVER_KEY = 'pushPromptNever'
const DAY = 24 * 60 * 60 * 1000

function snoozed() {
  if (localStorage.getItem(NEVER_KEY)) return true
  const days = Number(settings.pushPromptSnoozeDays) || 1
  const at = Number(localStorage.getItem(SNOOZE_KEY))
  return Number.isFinite(at) && at > 0 && Date.now() - at < days * DAY
}

export default function PushPrompt() {
  const { member } = useAuth()
  // 'off' | 'ios_home' 일 때만 띠를 보인다. 'done'은 켜진 뒤 한 줄 안내.
  const [mode, setMode] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!member || snoozed()) return
    let alive = true
    deviceState()
      .then((s) => { if (alive && (s === 'off' || s === 'ios_home')) setMode(s) })
      .catch((e) => console.warn('[폰 알림 안내] 기기 상태를 알 수 없어요:', e))
    return () => { alive = false }
  }, [member])

  // 켜진 뒤 안내는 잠시 보이고 사라진다
  useEffect(() => {
    if (mode !== 'done') return
    const t = setTimeout(() => setMode(null), 4000)
    return () => clearTimeout(t)
  }, [mode])

  if (!member || !mode) return null

  const later = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now()))
    setMode(null)
  }

  const never = () => {
    localStorage.setItem(NEVER_KEY, '1')
    setMode(null)
  }

  const on = async () => {
    setBusy(true)
    setMsg('')
    const err = await turnOn().catch((e) => {
      console.warn('[폰 알림 안내] 켜지 못했어요:', e)
      return '켜지 못했습니다. 내 정보 > 알림 설정에서 다시 해 주세요.'
    })
    setBusy(false)
    if (err) {
      // 차단을 눌렀다면 다시 물을 수 없으니 띠를 접는다
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') later()
      else setMsg(err)
      return
    }
    setMode('done')
  }

  return (
    <div className="push-prompt" role="region" aria-label="폰 알림 안내">
      {mode === 'done' && <p className="push-prompt-text">켜졌습니다. 종류별 설정은 내 정보 &gt; 알림 설정에서 할 수 있어요.</p>}
      {mode === 'off' && (
        <>
          <p className="push-prompt-text">폰 알림을 받아 보세요. 내 캐릭터 소식과 내 글 반응을 바로 알려 드려요.</p>
          {msg && <p className="push-prompt-msg">{msg}</p>}
          <div className="push-prompt-actions">
            <button type="button" className="link-button push-prompt-never" disabled={busy} onClick={never}>다시 보지 않기</button>
            <button type="button" className="link-button" disabled={busy} onClick={later}>나중에</button>
            <button type="button" className="button primary" disabled={busy} onClick={on}>켜기</button>
          </div>
        </>
      )}
      {mode === 'ios_home' && (
        <>
          <p className="push-prompt-text">홈 화면에 추가하면 폰 알림을 받을 수 있어요. 공유 단추 → 홈 화면에 추가</p>
          <div className="push-prompt-actions">
            <button type="button" className="link-button" onClick={later}>나중에</button>
            <button type="button" className="link-button push-prompt-never" onClick={never}>다시 보지 않기</button>
          </div>
        </>
      )}
    </div>
  )
}
