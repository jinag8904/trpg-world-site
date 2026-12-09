import { useEffect, useState } from 'react'

// 밝게/어둡게. 고른 값은 이 기기에 저장하고(<html data-theme>), 고르지 않았으면 기기 설정을 따른다.
// index.html의 짧은 스크립트가 첫 화면 전에 data-theme을 먼저 달아 깜빡임을 막는다.
const KEY = 'theme'
const EVENT = 'themechange'
const media = () => window.matchMedia?.('(prefers-color-scheme: dark)')

export function currentTheme() {
  const chosen = document.documentElement.dataset.theme
  if (chosen === 'light' || chosen === 'dark') return chosen
  return media()?.matches ? 'dark' : 'light'
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // 저장이 막힌 브라우저면 이번 방문에만 적용한다.
  }
  window.dispatchEvent(new Event(EVENT))
}

// 지금 테마('light' | 'dark')를 돌려주고, 바뀌면 다시 그린다.
export function useTheme() {
  const [theme, setState] = useState(currentTheme)
  useEffect(() => {
    const update = () => setState(currentTheme())
    const mq = media()
    window.addEventListener(EVENT, update)
    mq?.addEventListener('change', update)
    return () => {
      window.removeEventListener(EVENT, update)
      mq?.removeEventListener('change', update)
    }
  }, [])
  return theme
}
