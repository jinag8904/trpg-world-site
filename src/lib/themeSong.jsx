import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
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

// [셔플](2026-12-21 진이 정함): 반복처럼 켜고 끄는 모드이고, 이 브라우저가 기억한다.
// 켜져 있으면 고른 곡을 먼저 틀고 나머지는 섞어서 잇는다. 한 바퀴를 다 돌 때까지 같은 곡은 다시 안 나오고,
// [반복]이 켜져 있으면 다 들은 뒤 새로 섞어 다시 돈다. 듣는 중에 켜고 꺼도 지금 곡은 끊기지 않는다.
const SHUFFLE_KEY = 'playlistShuffle'
const savedShuffle = () => localStorage.getItem(SHUFFLE_KEY) === '1'
const shuffleList = (list) => {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
// 셔플 순서: base의 first번째 곡을 맨 앞에, 나머지는 섞어서 뒤에
const shuffledFrom = (base, first) => [base[first], ...shuffleList(base.filter((_, i) => i !== first))]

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

// 작은 창 자리(2026-12-21): 머리 줄을 잡고 끌어 옮기고, 화면 왼쪽·오른쪽 끝(themeSongTuckEdge px 안)에 놓으면
// 가장자리로 숨는다. 숨은 동안에는 ♪ 동그라미만 끝에 남고, 누르면 다시 나온다. 영상은 끄지 않고 화면 밖으로만 민다.
// 자리는 화면 오른쪽·아래에서 떨어진 거리(right·bottom)로 기억한다. 크기 손잡이가 창 왼쪽 위에 있어서,
// 오른쪽 아래를 붙잡아 두어야 크기를 바꿀 때 창이 손잡이 쪽으로 자란다.
const PLACE_KEY = 'themeSongDockPlace'
const savedPlace = () => {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE_KEY) || 'null')
    if (!p || !Number.isFinite(p.right) || !Number.isFinite(p.bottom)) return null
    return { right: p.right, bottom: p.bottom, tucked: p.tucked === 'left' || p.tucked === 'right' ? p.tucked : null }
  } catch {
    return null
  }
}
// 화면 크기는 스크롤 막대를 뺀 크기를 쓴다(fixed 창의 right·bottom이 그 안에서 재진다).
const viewW = () => document.documentElement.clientWidth
const viewH = () => document.documentElement.clientHeight
const DOCK_GAP = 8 // 숨었다 다시 나올 때 화면 끝과 띄우는 거리
// 휴대폰 아래 메뉴(.bottom-tabs)가 보이면 그 높이만큼은 창과 ♪ 동그라미를 내려보내지 않는다.
const bottomMenuHeight = () => {
  const nav = document.querySelector('.bottom-tabs')
  return nav ? nav.getBoundingClientRect().height : 0 // 숨겨진(display: none) 메뉴는 0
}

const PIP_KEY = 'themeSongPip'

const ThemeSongContext = createContext(null)
export const useThemeSong = () => useContext(ThemeSongContext)

export function ThemeSongProvider({ children }) {
  // current: { slug, name, songs, index, hero, heroInk, seq } — 지금 트는 곡. 없으면 null
  // seq: 틀 때마다 늘어나는 번호. 같은 곡을 다시 틀어도(반복) 영상을 처음부터 다시 불러오게 한다.
  const [current, setCurrent] = useState(null)
  // queue: { id, tracks, pos } — 플레이리스트로 틀 때만. tracks는 [{ slug, name, songs, index, hero, heroInk }]
  const [queue, setQueue] = useState(null)
  const [repeat, setRepeatState] = useState(savedRepeat)
  const [shuffle, setShuffleState] = useState(savedShuffle)
  const seq = useRef(0)
  const [volume, setVolumeState] = useState(savedVolume)
  const [sizes, setSizes] = useState(savedSizes)
  const setSongWidth = useCallback((kind, w) => setSizes((s) => {
    const next = { ...s, [kind]: Math.round(w) }
    localStorage.setItem(SIZE_KEY, JSON.stringify(next))
    return next
  }), [])
  const [slot, setSlot] = useState(null) // { slug, el }: 지금 보이는 인물 페이지의 플레이어 자리
  // 프로필에서 작은 창으로(2026-12-21): pipped = ⧉ 단추로 내보냄(스크롤해도 안 돌아옴). 진이 정함: 이 브라우저가 계속 기억하고,
  // 되돌리기(빈 자리 단추·⤓)를 누를 때만 풀린다. 다른 페이지·다른 곡·다음 방문에도 이어진다.
  // away = 지금 영상이 프로필 자리 대신 작은 창에 있음(단추로 내보냈거나, 자리가 화면 밖으로 나가서 자동으로).
  const [pipped, setPippedState] = useState(() => localStorage.getItem(PIP_KEY) === '1')
  const setPipped = useCallback((on) => {
    setPippedState(on)
    localStorage.setItem(PIP_KEY, on ? '1' : '0')
  }, [])
  const [away, setAway] = useState(false)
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
  // 플레이리스트 틀기: id는 어느 목록인지(페이지가 '지금 이 목록을 트는 중'인지 알아보는 데 쓴다).
  // base는 목록 순서 그대로, tracks는 실제로 트는 순서(셔플이면 섞인 순서). pos가 'random'이면 아무 곡부터.
  const playQueue = useCallback((id, base, pos = 0) => {
    if (!base?.length) return
    const at = pos === 'random'
      ? Math.floor(Math.random() * base.length)
      : Math.min(Math.max(pos, 0), base.length - 1)
    const on = savedShuffle()
    const q = { id, base, tracks: on ? shuffledFrom(base, at) : base, pos: on ? 0 : at }
    queueRef.current = q
    setQueue(q)
    setCurrent({ ...base[at], seq: ++seq.current })
  }, [])
  const step = useCallback((by, fromEnd = false) => {
    const q = queueRef.current
    if (!q) return
    let pos = q.pos + by
    let tracks = q.tracks
    if (pos >= tracks.length) {
      if (fromEnd && !savedRepeat()) {
        setQueue(null)
        setCurrent(null)
        return
      }
      pos = 0
      // 셔플 중에 한 바퀴를 다 돌았으면 새로 섞는다
      if (savedShuffle() && q.base) tracks = shuffleList(q.base)
    }
    if (pos < 0) pos = 0
    const nextQueue = { ...q, tracks, pos }
    queueRef.current = nextQueue
    setQueue(nextQueue)
    setCurrent({ ...nextQueue.tracks[pos], seq: ++seq.current })
  }, [])
  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])
  // 듣는 중에 셔플을 켜고 끄면 지금 곡은 그대로 두고 다음 순서만 바꾼다.
  const setShuffle = useCallback((on) => {
    setShuffleState(on)
    localStorage.setItem(SHUFFLE_KEY, on ? '1' : '0')
    const q = queueRef.current
    if (!q?.base) return
    const at = Math.max(0, q.base.indexOf(q.tracks[q.pos]))
    const nextQueue = on
      ? { ...q, tracks: shuffledFrom(q.base, at), pos: 0 }
      : { ...q, tracks: q.base, pos: at }
    queueRef.current = nextQueue
    setQueue(nextQueue)
  }, [])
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
  const videoId = current?.songs[current.index]?.videoId
  const inQueue = Boolean(queue)
  // 곡이 바뀌어도 플레이어(iframe)는 새로 만들지 않고 loadVideoById로 영상만 바꾼다(2026-12-25).
  // 다른 탭·앱을 보는 동안에는 브라우저가 새 플레이어의 재생을 막아서, 새로 만들면 다음 곡이 시작되지 않는다.
  // player: 지금 플레이어(el), 거기에 불러온 곡(key), 명령을 받을 준비가 됐는지(ready)
  const player = useRef({ el: null, key: '', ready: false })
  useEffect(() => {
    if (!songKey) return
    const load = () => {
      player.current.key = songKey
      command('loadVideoById', [videoId])
    }
    if (player.current.el !== frame.current) player.current = { el: frame.current, key: songKey, ready: false }
    else if (player.current.key !== songKey && player.current.ready) load()
    let ready = false
    let started = false // 앞 곡의 '끝남' 소식이 늦게 와도 새 곡이 끝난 것으로 보지 않게, 재생이 시작된 뒤에만 센다
    let ended = false
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow) return
      let data
      try { data = JSON.parse(e.data) } catch { return }
      if (data.event !== 'onReady' && data.event !== 'infoDelivery' && data.event !== 'onStateChange') return
      if (!ready) {
        ready = true
        player.current.ready = true
        if (player.current.key !== songKey) load() // 준비되기 전에 곡을 바꿨으면 이제 바꾼다
        command('setVolume', [volumeRef.current])
        command(volumeRef.current === 0 ? 'mute' : 'unMute')
      }
      const state = data.event === 'onStateChange' ? data.info : data.info?.playerState
      if (state === 1) started = true
      if (inQueue && state === 0 && started && !ended) {
        ended = true
        step(1, true)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [songKey, videoId, inQueue, step])

  const value = { current, queue, repeat, shuffle, volume, play, playQueue, next, prev, stop, setRepeat, setShuffle, setVolume, setSlot, sizes, setSongWidth, pipped, setPipped, away }
  return (
    <ThemeSongContext.Provider value={value}>
      {children}
      {current && createPortal(<Dock current={current} slot={slot?.slug === current.slug ? slot.el : null} frame={frame} onAway={setAway} />, document.body)}
    </ThemeSongContext.Provider>
  )
}

// 플레이어 창. 인물 페이지 자리가 있으면 그 위에 겹치고, 없으면 오른쪽 아래 작은 창.
function Dock({ current, slot, frame, onAway }) {
  const { volume, setVolume, stop, queue, next, prev, sizes, pipped, setPipped } = useThemeSong()
  const navigate = useNavigate()
  const [place, setPlace] = useState(null)
  const [slotOff, setSlotOff] = useState(false) // 프로필 자리가 화면 밖으로 완전히 나갔는지

  // 자리 위치를 따라간다(그림이 늦게 떠서 글이 밀리는 경우도 있어서 매 프레임 확인한다).
  useLayoutEffect(() => {
    if (!slot) {
      setPlace(null)
      setSlotOff(false)
      return
    }
    let raf
    let last = ''
    const follow = () => {
      const r = slot.getBoundingClientRect()
      setSlotOff(r.bottom <= 0 || r.top >= window.innerHeight)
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

  // 작은 창 자리. 창 크기가 바뀌면(화면 돌리기 등) 다시 그려서 화면 안으로 맞춘다.
  const dockRef = useRef(null)
  const [dockPlace, setDockPlace] = useState(savedPlace)
  const [, setViewport] = useState(0)
  useEffect(() => {
    const onResize = () => setViewport((n) => n + 1)
    window.addEventListener('resize', onResize)
    // 창 자체 크기가 바뀌어도(처음 그려질 때, 크기 손잡이, 곡 이름 길이) 다시 맞춘다.
    const ro = new ResizeObserver(onResize)
    if (dockRef.current) ro.observe(dockRef.current)
    return () => {
      window.removeEventListener('resize', onResize)
      ro.disconnect()
    }
  }, [])
  const saveDockPlace = (p) => {
    setDockPlace(p)
    localStorage.setItem(PLACE_KEY, JSON.stringify(p))
  }
  // 창이 화면 밖으로 나가지 않게 오른쪽·아래 거리를 맞춘다.
  const fit = (right, bottom) => {
    const w = dockRef.current?.offsetWidth || sizes.mini
    const h = dockRef.current?.offsetHeight || 0
    return {
      right: Math.max(0, Math.min(viewW() - w, right)),
      bottom: Math.max(bottomMenuHeight(), Math.min(viewH() - h, bottom)),
    }
  }
  // 창 끌기(12-21 진: 머리 줄만으로는 잡을 곳이 좁다): 영상·단추·음량 막대·크기 손잡이를 뺀 창 어디든 잡는다.
  // 5px 넘게 움직여야 끌기로 보고, 그때는 이름 링크 누르기를 막는다.
  const dragged = useRef(false)
  const onDockPointerDown = (e) => {
    dragged.current = false
    if (e.button !== 0 || e.target.closest('button, input, label, iframe, .song-dock-resize') || !dockRef.current) return
    const r = dockRef.current.getBoundingClientRect()
    const startX = e.clientX
    const startY = e.clientY
    const startRight = viewW() - r.right
    const startBottom = viewH() - r.bottom
    const placeAt = (ev) => fit(startRight - (ev.clientX - startX), startBottom - (ev.clientY - startY))
    const move = (ev) => {
      if (!dragged.current) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return
        dragged.current = true
        document.body.classList.add('song-moving')
      }
      setDockPlace({ ...placeAt(ev), tucked: null })
    }
    const up = (ev) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.body.classList.remove('song-moving')
      if (!dragged.current) return
      // 화면 왼쪽·오른쪽 끝 가까이에서 놓으면 그쪽으로 숨는다.
      const edge = settings.themeSongTuckEdge
      const tucked = ev.type !== 'pointerup' ? null
        : ev.clientX <= edge ? 'left'
          : ev.clientX >= viewW() - edge ? 'right' : null
      saveDockPlace({ ...placeAt(ev), tucked })
    }
    // 포인터를 붙잡지(setPointerCapture) 않고 창 전체에서 듣는다. 붙잡으면 그냥 누르기도 이름 링크에 닿지 않는다.
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const onDockClickCapture = (e) => {
    if (!dragged.current) return
    e.preventDefault()
    e.stopPropagation()
    dragged.current = false
  }
  // ♪ 동그라미 끌기(12-21 진 요청): 끄는 동안은 손가락을 따라다니고, 놓으면 가까운 쪽(왼쪽·오른쪽) 끝 그 높이에 붙는다.
  const [tuckDrag, setTuckDrag] = useState(null) // { left, top }: 끄는 중인 동그라미 자리
  const tuckDragged = useRef(false)
  const onTuckPointerDown = (e) => {
    tuckDragged.current = false
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const size = r.width
    const offX = e.clientX - r.left
    const offY = e.clientY - r.top
    const startX = e.clientX
    const startY = e.clientY
    const at = (ev) => ({
      left: Math.max(0, Math.min(viewW() - size, ev.clientX - offX)),
      top: Math.max(0, Math.min(viewH() - size, ev.clientY - offY)),
    })
    const move = (ev) => {
      if (!tuckDragged.current) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return
        tuckDragged.current = true
        document.body.classList.add('song-moving')
      }
      setTuckDrag(at(ev))
    }
    const up = (ev) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.body.classList.remove('song-moving')
      setTuckDrag(null)
      if (!tuckDragged.current) return
      const p = at(ev)
      const side = p.left + size / 2 < viewW() / 2 ? 'left' : 'right'
      saveDockPlace({ ...dockPlace, bottom: viewH() - p.top - size, tucked: side })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  // ♪ 동그라미를 누르면 숨었던 쪽 끝에 붙여서 다시 보인다.
  // 작게 줄이기 단추: 창 가운데가 가까운 쪽 화면 끝으로 숨는다.
  const tuckNow = () => {
    const r = dockRef.current?.getBoundingClientRect()
    if (!r) return
    const side = r.left + r.width / 2 < viewW() / 2 ? 'left' : 'right'
    saveDockPlace({ ...fit(viewW() - r.right, viewH() - r.bottom), tucked: side })
  }
  const untuck = () => {
    if (tuckDragged.current) {
      tuckDragged.current = false
      return
    }
    const w = dockRef.current?.offsetWidth || sizes.mini
    const right = dockPlace.tucked === 'right' ? DOCK_GAP : viewW() - w - DOCK_GAP
    saveDockPlace({ ...fit(right, dockPlace.bottom), tucked: null })
  }

  // 프로필 페이지에 영상이 지금 작은 창에 나가 있다고 알린다(빈 칸에 되돌리기 단추를 보이려고).
  const awayNow = Boolean(slot) && (pipped || slotOff)
  useEffect(() => { onAway(awayNow) }, [awayNow, onAway])
  useEffect(() => () => onAway(false), [onAway])
  // ⤓ 프로필 자리로 되돌리기. 스크롤 때문에 나와 있었으면 그 자리로 화면을 옮긴다.
  const backToSlot = () => {
    setPipped(false)
    if (slotOff) slot?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  // 작은 창 모서리 크기 손잡이(12-21 진: 네 모서리 모두). 끄는 모서리의 반대쪽 모서리를 제자리에 둔다.
  // 자리는 오른쪽·아래 거리로 기억하므로, 오른쪽(r) 모서리를 끌면 right를, 아래(b) 모서리를 끌면 bottom을 늘어난 만큼 줄인다.
  // 영상은 16:9라서 폭이 dw 늘면 높이는 dw × 9/16 는다(머리 줄·음량 줄 높이는 그대로).
  const resizeFromCorner = (corner, start, newW, done) => {
    const dw = newW - start.width
    const right = corner.includes('r') ? start.right - dw : start.right
    const bottom = corner.includes('b') ? start.bottom - (dw * 9) / 16 : start.bottom
    const p = { right, bottom, tucked: null }
    if (done) saveDockPlace(p)
    else setDockPlace(p)
  }

  const song = current.songs[current.index]
  // 플레이어 주소는 처음 튼 곡으로 고정한다. 주소를 바꾸면 플레이어가 새로 불러와진다(곡 바꾸기는 loadVideoById).
  const [firstVideoId] = useState(song?.videoId)
  if (!song) return null
  // 유튜브가 "듣고 있다"는 말을 받아야 소식(onReady 등)을 보내 준다.
  const onFrameLoad = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
  // 플레이리스트로 틀 때는 목록에 보이는 이름(영상 제목)을 그대로 쓴다.
  const title = (queue && current.label) || song.title || (current.songs.length > 1 ? `테마${current.index + 1}` : '테마곡')
  const inPage = Boolean(slot && place && !pipped && !slotOff)
  const tucked = !inPage && dockPlace?.tucked
  let style = { width: sizes.mini }
  if (inPage) style = { top: place.top, left: place.left, width: place.width, height: place.height }
  else if (dockPlace) {
    const at = fit(dockPlace.right, dockPlace.bottom)
    // 숨을 때는 창을 그쪽 화면 밖으로 40px 더 민다(그림자까지 안 보이게).
    const w = dockRef.current?.offsetWidth || sizes.mini
    const right = tucked === 'right' ? -(w + 40) : tucked === 'left' ? viewW() + 40 : at.right
    style = { width: sizes.mini, right, bottom: at.bottom }
  }
  const tuckSize = settings.themeSongTuckSize
  const colors = { '--hero': current.hero, '--hero-ink': current.heroInk }
  return (
    <>
      <div ref={dockRef} className={`song-dock ${inPage ? 'in-page' : 'mini'}${tucked ? ' tucked' : ''}`} style={{ ...style, ...colors }} role={inPage ? undefined : 'region'} aria-label={inPage ? undefined : '재생 중인 테마곡'} aria-hidden={tucked ? true : undefined}
        onPointerDown={inPage ? undefined : onDockPointerDown} onClickCapture={inPage ? undefined : onDockClickCapture}
        title={inPage ? undefined : '끌어서 옮기기 · 화면 옆 끝에 놓으면 작게 줄이기'}>
        {!inPage && (
          <div className="song-dock-head">
            <Link className="song-dock-name" to={`/characters/${current.slug}`} draggable={false}>
              <span className="song-dock-dot" aria-hidden="true" />
              {current.name}
              <span className="song-dock-title"> · {title}</span>
            </Link>
            {queue && (
              <>
                <button type="button" className="song-dock-close" aria-label="이전 곡" disabled={queue.pos === 0} onClick={prev}>⏮</button>
                <button type="button" className="song-dock-close" aria-label="다음 곡" onClick={next}>⏭</button>
              {/* 재생목록으로 돌아가기(12-21 진): 지금 트는 묶음을 고른 채로 테마곡 페이지를 연다 */}
              <button type="button" className="song-dock-close" aria-label="재생목록으로" title="재생목록으로" onClick={() => navigate('/playlist', { state: { group: queue.id.slice(0, queue.id.lastIndexOf('|')) } })}>☰</button>
              </>
            )}
            {slot && <button type="button" className="song-dock-close" aria-label="프로필 자리로 되돌리기" title="프로필 자리로 되돌리기" onClick={backToSlot}>⤓</button>}
            <button type="button" className="song-dock-close" aria-label="작게 줄이기" title="작게 줄이기" onClick={tuckNow}>—</button>
            <button type="button" className="song-dock-close" aria-label="테마곡 멈추기" onClick={stop}>✕</button>
          </div>
        )}
        <iframe
          ref={frame}
          onLoad={onFrameLoad}
          className="song-dock-player"
          src={`https://www.youtube-nocookie.com/embed/${firstVideoId}?autoplay=1&mute=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
          title={`${current.name} ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
        {!inPage && <VolumeBar volume={volume} onChange={setVolume} />}
        {inPage
          ? <ResizeHandle kind="page" slot={slot} />
          : MINI_CORNERS.map((c) => <ResizeHandle key={c} kind="mini" corner={c} onCornerResize={resizeFromCorner} />)}
      </div>
      {tucked && (
        <button
          type="button"
          className={`song-dock-tuck ${tucked}`}
          style={{
            ...colors,
            width: tuckSize,
            height: tuckSize,
            ...(tuckDrag
              ? { left: tuckDrag.left, top: tuckDrag.top, right: 'auto', bottom: 'auto' }
              : { bottom: Math.max(bottomMenuHeight() + DOCK_GAP, Math.min(viewH() - tuckSize - DOCK_GAP, dockPlace.bottom)) }),
          }}
          onPointerDown={onTuckPointerDown}
          aria-label={`${current.name} 테마곡 창 다시 보이기`}
          title={`${current.name} · ${title} — 누르면 다시 보이기, 끌어서 옮기기`}
          onClick={untuck}
        >
          ♪
        </button>
      )}
    </>
  )
}

// 영상 크기 손잡이. 프로필에서는 영상 오른쪽 아래, 작은 창에서는 창 왼쪽 위(창이 화면 오른쪽 아래에 붙어 있어서).
// 끄는 동안에는 유튜브 화면이 마우스를 가로채지 않게 body에 song-resizing을 단다.
const MINI_CORNERS = ['tl', 'tr', 'bl', 'br']
const CORNER_NAMES = { tl: '왼쪽 위', tr: '오른쪽 위', bl: '왼쪽 아래', br: '오른쪽 아래' }

function ResizeHandle({ kind, slot, corner, onCornerResize }) {
  const { sizes, setSongWidth } = useThemeSong()
  const maxWidth = () => (kind === 'page'
    ? (slot?.closest('.page, main')?.getBoundingClientRect().width || window.innerWidth)
    : window.innerWidth - 32)
  const clamp = (w) => Math.max(settings.themeSongMinWidth, Math.min(maxWidth(), w))
  const onPointerDown = (e) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = kind === 'page' ? (slot?.getBoundingClientRect().width || sizes.page) : sizes.mini
    // 왼쪽 모서리는 왼쪽으로 끌어야 커지고, 오른쪽 모서리는 오른쪽으로 끌어야 커진다.
    const sign = kind === 'page' || corner?.includes('r') ? 1 : -1
    const el = e.currentTarget
    const dock = el.closest('.song-dock')?.getBoundingClientRect()
    const start = dock && {
      width: startW,
      right: document.documentElement.clientWidth - dock.right,
      bottom: document.documentElement.clientHeight - dock.bottom,
    }
    el.setPointerCapture(e.pointerId)
    document.body.classList.add('song-resizing')
    const widthAt = (ev) => clamp(startW + sign * (ev.clientX - startX))
    const move = (ev) => {
      const w = widthAt(ev)
      setSongWidth(kind, w)
      if (start) onCornerResize?.(corner, start, w, false)
    }
    const up = (ev) => {
      if (start && ev.type === 'pointerup') onCornerResize?.(corner, start, widthAt(ev), true)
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
      className={`song-dock-resize ${kind}${corner ? ` ${corner}` : ''}`}
      role="slider"
      tabIndex={0}
      aria-label={corner ? `영상 크기 (${CORNER_NAMES[corner]})` : '영상 크기'}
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
