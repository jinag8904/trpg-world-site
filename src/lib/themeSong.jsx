import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import settings from '../data/settings.json'

// 테마곡 플레이어: 사이트 전체에 유튜브 플레이어를 하나만 둔다. 그래서 다른 페이지로 가도
// 멈추거나 다른 곡을 틀 때까지 계속 재생된다.
// - 그 인물 페이지에 있으면: 페이지의 플레이어 자리(slot) 위에 겹쳐 보인다(예전과 같은 자리).
// - 다른 페이지에 있으면: 오른쪽 아래 작은 창(이름·곡 이름, 멈추기, 음량)으로 보인다.
// 플레이어(iframe)를 다른 곳으로 옮기면 영상이 처음부터 다시 불러와지므로, 옮기지 않고 위치만 바꾼다.
//
// 음량: 유튜브 플레이어 안 음량 막대는 작거나(휴대폰은 아예 없음) 쓰기 어려워서, 사이트에 음량 막대를 따로 둔다.
// 유튜브 플레이어에 postMessage로 명령(setVolume)을 보낸다. 소리 없이 시작해서 음량을 맞춘 뒤 소리를 켠다.
// 0일 때는 소리 켜기(unMute)를 보내면 유튜브가 이전 음량으로 되돌리므로 소리 끄기(mute)를 보낸다.
// 처음 음량은 50%(진이 정함). 바꾼 음량은 이 브라우저에 기억해 다른 인물 테마곡에도 쓴다.
const DEFAULT_SONG_VOLUME = 50
const SONG_VOLUME_KEY = 'themeSongVolume'
const savedVolume = () => {
  const raw = localStorage.getItem(SONG_VOLUME_KEY)
  const v = Number(raw)
  return raw !== null && v >= 0 && v <= 100 ? v : DEFAULT_SONG_VOLUME
}

// 플레이리스트(2026-12-12): 곡이 끝나면 목록의 다음 곡을 튼다. 마지막 곡 뒤에는 [반복]이 켜져 있으면 처음으로, 꺼져 있으면 멈춘다.
// [반복]은 처음엔 꺼짐(진이 정함)이고, 바꾸면 이 브라우저에 기억한다.
const REPEAT_KEY = 'playlistRepeat'
const savedRepeat = () => localStorage.getItem(REPEAT_KEY) === '1'

// 영상 크기(2026-12-19): 영상 모서리 손잡이를 끌어 16:9 그대로 늘이고 줄인다. 프로필 자리(page)와 작은 창(mini)의 폭을
// 따로 이 브라우저에 기억한다. 가장 작은 폭과 처음 폭은 settings.json(themeSongMinWidth·PageWidth·MiniWidth).
const SIZE_KEY = 'themeSongWidth'
const savedSizes = () => {
  const base = { page: settings.themeSongPageWidth, mini: settings.themeSongMiniWidth }
  try {
    const s = JSON.parse(localStorage.getItem(SIZE_KEY) || '{}')
    for (const k of ['page', 'mini']) if (Number(s[k]) >= settings.themeSongMinWidth) base[k] = Number(s[k])
  } catch { /* 망가진 값은 처음 폭으로 */ }
  return base
}

const ThemeSongContext = createContext(null)
export const useThemeSong = () => useContext(ThemeSongContext)

export function ThemeSongProvider({ children }) {
  // current: { slug, name, songs, index, hero, heroInk, seq } — 지금 트는 곡. 없으면 null
  // seq: 틀 때마다 늘어나는 번호. 같은 곡을 다시 틀어도(반복) 플레이어를 새로 불러오게 한다.
  const [current, setCurrent] = useState(null)
  // queue: { id, tracks, pos } — 플레이리스트로 틀 때만. tracks는 [{ slug, name, songs, index, hero, heroInk }]
  const [queue, setQueue] = useState(null)
  const [repeat, setRepeatState] = useState(savedRepeat)
  const seq = useRef(0)
  const [volume, setVolumeState] = useState(savedVolume)
  const [sizes, setSizes] = useState(savedSizes)
  const setSongWidth = useCallback((kind, w) => setSizes((s) => {
    const next = { ...s, [kind]: Math.round(w) }
    localStorage.setItem(SIZE_KEY, JSON.stringify(next))
    return next
  }), [])
  const [slot, setSlot] = useState(null) // { slug, el }: 지금 보이는 인물 페이지의 플레이어 자리
  const frame = useRef(null)
  const volumeRef = useRef(volume)

  const command = (func, args = []) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
  }
  const play = useCallback((info, index) => {
    setQueue(null)
    setCurrent({ ...info, index, seq: ++seq.current })
  }, [])
  const stop = useCallback(() => {
    setQueue(null)
    setCurrent(null)
  }, [])
  // 지금 목록은 queueRef로도 들고 있다. 곡이 끝났다는 소식을 받는 곳에서 최신 목록을 읽기 위해서다.
  const queueRef = useRef(null)
  useEffect(() => { queueRef.current = queue }, [queue])
  // 플레이리스트 틀기: id는 어느 목록인지(페이지가 '지금 이 목록을 트는 중'인지 알아보는 데 쓴다)
  const playQueue = useCallback((id, tracks, pos = 0) => {
    if (!tracks?.length) return
    const at = Math.min(Math.max(pos, 0), tracks.length - 1)
    const q = { id, tracks, pos: at }
    queueRef.current = q
    setQueue(q)
    setCurrent({ ...tracks[at], seq: ++seq.current })
  }, [])
  const step = useCallback((by, fromEnd = false) => {
    const q = queueRef.current
    if (!q) return
    let pos = q.pos + by
    if (pos >= q.tracks.length) {
      if (fromEnd && !savedRepeat()) {
        setQueue(null)
        setCurrent(null)
        return
      }
      pos = 0
    }
    if (pos < 0) pos = 0
    const nextQueue = { ...q, pos }
    queueRef.current = nextQueue
    setQueue(nextQueue)
    setCurrent({ ...q.tracks[pos], seq: ++seq.current })
  }, [])
  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])
  const setRepeat = useCallback((on) => {
    setRepeatState(on)
    localStorage.setItem(REPEAT_KEY, on ? '1' : '0')
  }, [])
  const setVolume = useCallback((v) => {
    setVolumeState(v)
    volumeRef.current = v
    localStorage.setItem(SONG_VOLUME_KEY, String(v))
    command('setVolume', [v])
    command(v === 0 ? 'mute' : 'unMute')
  }, [])

  // 플레이어가 준비됐다는 소식이 오면 음량을 맞추고 소리를 켠다.
  // 플레이리스트로 틀 때는 곡이 끝났다는 소식(재생 상태 0)이 오면 다음 곡으로 넘어간다.
  const songKey = current ? `${current.slug}-${current.index}-${current.seq}` : ''
  const inQueue = Boolean(queue)
  useEffect(() => {
    if (!songKey) return
    let ready = false
    let ended = false
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow) return
      let data
      try { data = JSON.parse(e.data) } catch { return }
      if (data.event !== 'onReady' && data.event !== 'infoDelivery' && data.event !== 'onStateChange') return
      if (!ready) {
        ready = true
        command('setVolume', [volumeRef.current])
        command(volumeRef.current === 0 ? 'mute' : 'unMute')
      }
      const state = data.event === 'onStateChange' ? data.info : data.info?.playerState
      if (inQueue && state === 0 && !ended) {
        ended = true
        step(1, true)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [songKey, inQueue, step])

  const value = { current, queue, repeat, volume, play, playQueue, next, prev, stop, setRepeat, setVolume, setSlot, sizes, setSongWidth }
  return (
    <ThemeSongContext.Provider value={value}>
      {children}
      {current && createPortal(<Dock current={current} slot={slot?.slug === current.slug ? slot.el : null} frame={frame} />, document.body)}
    </ThemeSongContext.Provider>
  )
}

// 플레이어 창. 인물 페이지 자리가 있으면 그 위에 겹치고, 없으면 오른쪽 아래 작은 창.
function Dock({ current, slot, frame }) {
  const { volume, setVolume, stop, queue, next, prev, sizes } = useThemeSong()
  const [place, setPlace] = useState(null)

  // 자리 위치를 따라간다(그림이 늦게 떠서 글이 밀리는 경우도 있어서 매 프레임 확인한다).
  useLayoutEffect(() => {
    if (!slot) {
      setPlace(null)
      return
    }
    let raf
    let last = ''
    const follow = () => {
      const r = slot.getBoundingClientRect()
      const next = { top: r.top + window.scrollY, left: r.left + window.scrollX, width: r.width, height: r.height }
      const key = `${next.top}|${next.left}|${next.width}|${next.height}`
      if (key !== last) {
        last = key
        setPlace(next)
      }
      raf = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(raf)
  }, [slot])

  const song = current.songs[current.index]
  if (!song) return null
  // 유튜브가 "듣고 있다"는 말을 받아야 소식(onReady 등)을 보내 준다.
  const onFrameLoad = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
  // 플레이리스트로 틀 때는 목록에 보이는 이름(영상 제목)을 그대로 쓴다.
  const title = (queue && current.label) || song.title || (current.songs.length > 1 ? `테마${current.index + 1}` : '테마곡')
  const inPage = Boolean(slot && place)
  const style = inPage
    ? { top: place.top, left: place.left, width: place.width, height: place.height }
    : { width: sizes.mini }
  return (
    <div className={inPage ? 'song-dock in-page' : 'song-dock mini'} style={{ ...style, '--hero': current.hero, '--hero-ink': current.heroInk }} role={inPage ? undefined : 'region'} aria-label={inPage ? undefined : '재생 중인 테마곡'}>
      {!inPage && (
        <div className="song-dock-head">
          <Link className="song-dock-name" to={`/characters/${current.slug}`}>
            <span className="song-dock-dot" aria-hidden="true" />
            {current.name}
            <span className="song-dock-title"> · {title}</span>
          </Link>
          {queue && (
            <>
              <button type="button" className="song-dock-close" aria-label="이전 곡" disabled={queue.pos === 0} onClick={prev}>⏮</button>
              <button type="button" className="song-dock-close" aria-label="다음 곡" onClick={next}>⏭</button>
            </>
          )}
          <button type="button" className="song-dock-close" aria-label="테마곡 멈추기" onClick={stop}>✕</button>
        </div>
      )}
      <iframe
        key={`${current.slug}-${current.index}-${current.seq}`}
        ref={frame}
        onLoad={onFrameLoad}
        className="song-dock-player"
        src={`https://www.youtube-nocookie.com/embed/${song.videoId}?autoplay=1&mute=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
        title={`${current.name} ${title}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
      {!inPage && <VolumeBar volume={volume} onChange={setVolume} />}
      <ResizeHandle kind={inPage ? 'page' : 'mini'} slot={slot} />
    </div>
  )
}

// 영상 크기 손잡이. 프로필에서는 영상 오른쪽 아래, 작은 창에서는 창 왼쪽 위(창이 화면 오른쪽 아래에 붙어 있어서).
// 끄는 동안에는 유튜브 화면이 마우스를 가로채지 않게 body에 song-resizing을 단다.
function ResizeHandle({ kind, slot }) {
  const { sizes, setSongWidth } = useThemeSong()
  const maxWidth = () => (kind === 'page'
    ? (slot?.closest('.page, main')?.getBoundingClientRect().width || window.innerWidth)
    : window.innerWidth - 32)
  const clamp = (w) => Math.max(settings.themeSongMinWidth, Math.min(maxWidth(), w))
  const onPointerDown = (e) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = kind === 'page' ? (slot?.getBoundingClientRect().width || sizes.page) : sizes.mini
    const sign = kind === 'page' ? 1 : -1
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    document.body.classList.add('song-resizing')
    const move = (ev) => setSongWidth(kind, clamp(startW + sign * (ev.clientX - startX)))
    const up = () => {
      document.body.classList.remove('song-resizing')
      // 프로필 글 칸이 더 넓어지지 못해 실제로는 덜 커졌으면 실제 폭으로 기억한다
      if (kind === 'page' && slot) setSongWidth(kind, clamp(slot.getBoundingClientRect().width))
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }
  // 키보드: 화살표로 20px씩
  const onKeyDown = (e) => {
    const d = { ArrowRight: 20, ArrowUp: 20, ArrowLeft: -20, ArrowDown: -20 }[e.key]
    if (!d) return
    e.preventDefault()
    const now = kind === 'page' ? (slot?.getBoundingClientRect().width || sizes.page) : sizes.mini
    setSongWidth(kind, clamp(now + d))
  }
  return (
    <span
      className={`song-dock-resize ${kind}`}
      role="slider"
      tabIndex={0}
      aria-label="영상 크기"
      aria-valuemin={settings.themeSongMinWidth}
      aria-valuemax={Math.round(maxWidth())}
      aria-valuenow={kind === 'page' ? sizes.page : sizes.mini}
      title="끌어서 영상 크기 바꾸기"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  )
}

// 음량 막대 앞 스피커 그림. 음량에 따라 소리 물결이 0~2줄로 바뀐다 (0이면 X).
function SpeakerIcon({ level }) {
  return (
    <svg className="theme-song-speaker" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        {level === 0 && <path d="M16 9.5l5 5M21 9.5l-5 5" />}
        {level > 0 && <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />}
        {level > 50 && <path d="M18 7a7 7 0 0 1 0 10" />}
      </g>
    </svg>
  )
}

export function VolumeBar({ volume, onChange }) {
  return (
    <label className="theme-song-volume">
      <SpeakerIcon level={volume} />
      <input type="range" min="0" max="100" step="5" value={volume} aria-label="테마곡 음량" onChange={(e) => onChange(Number(e.target.value))} />
      <span className="theme-song-volume-value">{volume}</span>
    </label>
  )
}
