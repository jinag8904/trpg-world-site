// 사용자 설정 (2026-12-19). 지금은 휴대폰 아래 탭 넷.
// 로그인했으면 Supabase user_prefs(내 줄)에, 아니면 이 브라우저에 기억한다. 둘 다 이 브라우저에도 남겨 첫 화면이 빨리 뜨게 한다.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { useAuth } from './auth.jsx'
import { cleanTabs } from './navMenus.js'

const TABS_KEY = 'bottomTabs'
const localTabs = () => {
  try { return cleanTabs(JSON.parse(localStorage.getItem(TABS_KEY) || 'null')) } catch { return cleanTabs(null) }
}

export function useBottomTabs() {
  const { userId } = useAuth()
  const [tabs, setTabsState] = useState(localTabs)

  // 로그인하면 계정에 기억한 탭을 불러온다(없으면 지금 탭 그대로)
  useEffect(() => {
    if (!supabase || !userId) return
    let alive = true
    supabase.from('user_prefs').select('bottom_tabs').eq('user_id', userId).maybeSingle().then(({ data, error }) => {
      if (!alive) return
      if (error) { console.warn('[userPrefs] 탭 설정을 불러오지 못했어요:', error); return }
      if (data?.bottom_tabs) {
        const t = cleanTabs(data.bottom_tabs)
        setTabsState(t)
        localStorage.setItem(TABS_KEY, JSON.stringify(t))
      }
    })
    return () => { alive = false }
  }, [userId])

  const setTabs = useCallback(async (next) => {
    const t = cleanTabs(next)
    setTabsState(t)
    localStorage.setItem(TABS_KEY, JSON.stringify(t))
    if (!supabase || !userId) return
    const { error } = await supabase.from('user_prefs').upsert({ user_id: userId, bottom_tabs: t, updated_at: new Date().toISOString() })
    if (error) console.warn('[userPrefs] 탭 설정을 계정에 저장하지 못했어요(이 기기에는 기억했어요):', error)
  }, [userId])

  return [tabs, setTabs]
}

// PC 왼쪽 메뉴를 접어 두었는지. 이 브라우저에만 기억한다.
const SIDE_KEY = 'sideNavClosed'
export function useSideNavClosed() {
  const [closed, setClosed] = useState(() => {
    try { return localStorage.getItem(SIDE_KEY) === '1' } catch { return false }
  })
  const toggle = useCallback(() => {
    setClosed((c) => {
      const next = !c
      try { localStorage.setItem(SIDE_KEY, next ? '1' : '0') } catch (e) { console.warn('[userPrefs] 메뉴 접기를 기억하지 못했어요:', e) }
      return next
    })
  }, [])
  return [closed, toggle]
}
