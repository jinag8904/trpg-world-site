import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { imageSrc } from '../lib/world.js'
import { parseIllustration, writeIllustration, isUploadedArt } from '../lib/characterEdits.jsx'

// 편집 창의 '일러스트' 칸: 한 화면에서 얼굴 틀 맞추기 · 자르기 · 배경 지우기 · 그림자로 바꾸기를 한다.
// 그림을 바꾸면 편집 창의 저장을 누를 때 브라우저에서 줄여 그림 저장소(character-art)에 올린다. 작은 카드는 얼굴 틀 안을 칸에 꽉 차게 보여 준다.
// 모든 처리는 브라우저 안에서 하고 바깥 서비스는 쓰지 않는다.
// value: 일러스트 칸 글("그림 주소 (얼굴 50% 22% 30%)"), onChange(글): 칸 글을 바꾼다. 저장은 편집 창의 저장 버튼으로 한다.
// 그림 크기: 큰 그림은 긴 쪽 BIG_SIDE, 카드용 작은 그림은 긴 쪽 SMALL_SIDE (px)
const BIG_SIDE = 1600
const SMALL_SIDE = 480
const QUALITY = 0.85
// 고를 수 있는 원본 그림의 최대 크기 (줄이기 전)
const MAX_SOURCE_MB = 30
// 배경 지우기: 누른 곳과 이만큼 비슷한 색까지 함께 지운다(색 값 차이, 0~255). 막대로 바꿀 수 있다.
const DEFAULT_TOLERANCE = 40
// 되돌리기를 몇 번까지 기억할지
const MAX_UNDO = 10
// 자르기 틀: 그림 전체에 대한 비율(0~1). 처음에는 가장자리를 조금 남긴 틀(틀이 보이게), 가로·세로는 그림의 이만큼보다 작게 줄지 않는다.
const START_CROP = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 }
const MIN_CROP = 0.05
const CROP_HANDLES = ['nw', 'ne', 'sw', 'se']
// 얼굴 틀(정사각형): 한 변은 그림 짧은 쪽에 대한 비율. 처음 누를 때의 크기와 가장 작은 크기.
const DEFAULT_FACE_SIZE = 0.35
// 얼굴을 아직 안 골랐을 때 틀을 처음 둘 자리(가운데 위쪽)
const DEFAULT_FACE = { cx: 0.5, cy: 0.25, s: DEFAULT_FACE_SIZE }
const MIN_FACE_SIZE = 0.08
// 편집 화면 확대 단계(1 = 칸에 맞춤)
const ZOOMS = [1, 1.5, 2, 3, 4, 6, 8]

// 저장소 파일 이름에는 한글을 못 쓴다. 인물 파일 이름을 16진수로 바꿔 폴더 이름으로 쓴다(SQL 정책이 다시 풀어 읽는다).
const hexOf = (text) => [...new TextEncoder().encode(text)].map((b) => b.toString(16).padStart(2, '0')).join('')
const TYPE_OF = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' }

// 큰 그림 주소 → 같이 올린 원본 그림 주소들(원본은 webp, 안 되는 브라우저는 png로 올린다)
const originalUrlsOf = (url) => ['webp', 'png'].map((ext) => url.replace(/.(webp|png|jpg)$/i, `-original.${ext}`))

function copyCanvas(source) {
  const canvas = newCanvas(source.width, source.height)
  canvas.getContext('2d').drawImage(source, 0, 0)
  return canvas
}

// 원본은 손실 없이 둔다: webp가 안 되면 png
async function encodeOriginal(source) {
  const toBlob = (type, q) => new Promise((resolve) => source.toBlob(resolve, type, q))
  const webp = await toBlob('image/webp', 0.92)
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  return { blob: await toBlob('image/png'), ext: 'png' }
}

// 그림 파일(blob)을 큰 그림 크기 이하로 줄인 캔버스로 연다.
async function canvasFrom(blob) {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, BIG_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = newCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas
}

function newCanvas(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

// 누른 점과 이어져 있고 색이 비슷한 부분을 투명하게 만든다(그림판의 페인트통처럼).
function eraseFrom(canvas, x, y, tolerance) {
  const ctx = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const start = (y * w + x) * 4
  if (d[start + 3] === 0) return false
  const [r0, g0, b0] = [d[start], d[start + 1], d[start + 2]]
  const seen = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let top = 0
  stack[top++] = y * w + x
  seen[y * w + x] = 1
  while (top > 0) {
    const p = stack[--top]
    const i = p * 4
    d[i + 3] = 0
    const px = p % w
    const neighbors = [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w]
    for (const q of neighbors) {
      if (q < 0 || q >= w * h || seen[q]) continue
      const j = q * 4
      if (d[j + 3] === 0) continue
      if (Math.abs(d[j] - r0) > tolerance || Math.abs(d[j + 1] - g0) > tolerance || Math.abs(d[j + 2] - b0) > tolerance) continue
      seen[q] = 1
      stack[top++] = q
    }
  }
  ctx.putImageData(img, 0, 0)
  return true
}

// 보이는 부분을 모두 검게 칠한다(투명한 정도는 그대로).
function toShadow(source) {
  const canvas = newCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(source, 0, 0)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 0
    d[i + 1] = 0
    d[i + 2] = 0
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

function hasTransparency(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true
  return false
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

// 자르기 틀을 끈 만큼 옮기거나(move) 모서리(nw·ne·sw·se)를 당긴다. dx·dy는 그림 크기에 대한 비율.
function dragCrop(start, kind, dx, dy) {
  let left = start.x
  let top = start.y
  let right = start.x + start.w
  let bottom = start.y + start.h
  if (kind === 'move') {
    const mx = clamp(dx, -left, 1 - right)
    const my = clamp(dy, -top, 1 - bottom)
    return { x: left + mx, y: top + my, w: start.w, h: start.h }
  }
  if (kind.includes('w')) left = clamp(left + dx, 0, right - MIN_CROP)
  if (kind.includes('e')) right = clamp(right + dx, left + MIN_CROP, 1)
  if (kind.includes('n')) top = clamp(top + dy, 0, bottom - MIN_CROP)
  if (kind.includes('s')) bottom = clamp(bottom + dy, top + MIN_CROP, 1)
  return { x: left, y: top, w: right - left, h: bottom - top }
}

// 얼굴 틀 { cx, cy, s }: 가운데(그림 가로·세로 비율)와 한 변(그림 짧은 쪽 비율). ratio = 그림 가로/세로.
// 틀 한 변이 그림 가로·세로의 몇 배인지
const faceSpan = (ratio) => ({ kx: Math.min(1, 1 / ratio), ky: Math.min(ratio, 1) })

// 틀이 그림 밖으로 나가지 않게 가운데를 막는다.
function fitFace(box, ratio) {
  const { kx, ky } = faceSpan(ratio)
  const s = clamp(box.s, MIN_FACE_SIZE, 1)
  return { s, cx: clamp(box.cx, (s * kx) / 2, 1 - (s * kx) / 2), cy: clamp(box.cy, (s * ky) / 2, 1 - (s * ky) / 2) }
}

// 얼굴 틀을 끈 만큼 옮기거나(move) 모서리를 당긴다. 모서리를 당기면 맞은편 모서리는 그대로 있다. dx·dy는 그림 크기에 대한 비율.
function dragFace(start, kind, dx, dy, ratio) {
  if (kind === 'move') return fitFace({ ...start, cx: start.cx + dx, cy: start.cy + dy }, ratio)
  const { kx, ky } = faceSpan(ratio)
  const sx = kind.includes('e') ? 1 : -1
  const sy = kind.includes('s') ? 1 : -1
  const oppX = start.cx - (sx * start.s * kx) / 2
  const oppY = start.cy - (sy * start.s * ky) / 2
  const cornerX = start.cx + (sx * start.s * kx) / 2 + dx
  const cornerY = start.cy + (sy * start.s * ky) / 2 + dy
  const roomX = (sx > 0 ? 1 - oppX : oppX) / kx
  const roomY = (sy > 0 ? 1 - oppY : oppY) / ky
  const wanted = Math.max((sx * (cornerX - oppX)) / kx, (sy * (cornerY - oppY)) / ky)
  const s = clamp(wanted, MIN_FACE_SIZE, Math.min(roomX, roomY, 1))
  return { s, cx: oppX + (sx * s * kx) / 2, cy: oppY + (sy * s * ky) / 2 }
}

// 일러스트 칸의 얼굴 글('50% 22% 30%') ↔ 얼굴 틀. 틀 크기가 없는 옛 글은 기본 크기로 보여 준다.
function faceBoxOf(face) {
  if (!face) return null
  const [cx, cy, s] = face.split(' ').map((v) => parseFloat(v) / 100)
  return { cx, cy, s: s > 0 ? s : DEFAULT_FACE_SIZE }
}
const faceTextOf = (box) => [box.cx, box.cy, box.s].map((v) => `${Math.round(v * 100)}%`).join(' ')

// 그림을 긴 쪽 side px 이하로 줄여 파일로 만든다. webp가 안 되는 브라우저는 투명한 곳이 있으면 png, 없으면 jpg.
async function encode(source, side, transparent) {
  const scale = Math.min(1, side / Math.max(source.width, source.height))
  const canvas = newCanvas(Math.round(source.width * scale), Math.round(source.height * scale))
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  const toBlob = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY))
  const webp = await toBlob('image/webp')
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  if (transparent) return { blob: await toBlob('image/png'), ext: 'png' }
  return { blob: await toBlob('image/jpeg'), ext: 'jpg' }
}


// 바꾼 그림을 올리다 실패했을 때 편집 창이 보여 줄 말을 붙인 오류
function uploadError(err) {
  const e = new Error(err?.message?.includes('row-level security') ? '이 인물의 그림을 올릴 권한이 없습니다.' : friendlyError(err) || '그림을 올리지 못했습니다.')
  e.userMessage = e.message
  return e
}

// uploaderRef: 편집 창이 저장할 때 부르는 { pending(), upload() }를 여기에 둔다. canvas()는 저장 전 새 그림(테마색 스포이드가 씀).
// 그림을 바꿨으면(새 그림·지우기·자르기·그림자) 저장할 때 upload()가 올리고 새 칸 글을 돌려준다. 얼굴 틀만 바꾸면 칸 글만 바로 바꾼다.
export default function IllustrationUpload({ slug, value, onChange, uploaderRef }) {
  const { file, face } = parseIllustration(value)
  // 그림 주소: 올린 그림은 그 주소, 세계관 폴더 그림은 사이트 안 images/ 경로
  const src = !file ? null : isUploadedArt(file) ? file : /^https?:/i.test(file) ? null : imageSrc(`images/${encodeURIComponent(file)}`)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  // 작업 그림: 큰 그림 크기의 캔버스, 되돌리기 기록({ data, face }), 바꾼 횟수, 새로 고른 그림인지, 어느 주소에서 열었는지
  const workRef = useRef(null)
  const [version, setVersion] = useState(0)
  const redraw = () => setVersion((v) => v + 1)
  const [shadow, setShadow] = useState(false)
  const shadowRef = useRef(null)
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE)
  // 탭: 'crop'(프로필 이미지: 인물 페이지에 나올 부분 남기기, 배경 지우기·그림자) · 'face'(얼굴 카드: 얼굴 틀)
  const [tool, setTool] = useState('crop')
  // 프로필 이미지 탭에서 배경 지우기를 켰는지. 켜면 자르기 틀 대신 누른 곳을 지우고, 확대할 수 있다.
  const [erasing, setErasing] = useState(false)
  const erasingNow = tool === 'crop' && erasing
  const [crop, setCrop] = useState(START_CROP)
  const [faceBox, setFaceBox] = useState(null)
  // 틀 끌기: { what: 'crop' | 'face', kind, x0, y0, start, last }
  const dragRef = useRef(null)
  const frameRef = useRef(null)
  const viewRef = useRef(null)
  const cardRef = useRef(null)
  // 확대: zoom 배율과 1배일 때 그림이 칸에 맞는 크기(px). 확대하면 칸 안에서 스크롤로 움직인다.
  const stageRef = useRef(null)
  const [zoom, setZoom] = useState({ level: 1, fitW: 0, fitH: 0 })
  const zoomCenterRef = useRef(null)
  // 확대했을 때 그림을 끌어 옮기기. 조금만 움직였으면 누른 것으로 보고(배경 지우기 등), 많이 움직였으면 누른 것을 무시한다.
  const panRef = useRef(null)
  const pannedRef = useRef(false)

  const work = workRef.current
  const ratio = work ? work.canvas.width / work.canvas.height : null
  const dirty = Boolean(work && (work.picked || work.changes > 0 || shadow))

  // original: 처음 고른 그림(원본으로 되돌리기에 씀). 새로 고르면 그 그림, 올린 그림을 열면 같이 올린 원본을 따로 받아 온다.
  async function openWork(blob, from, box, picked) {
    const canvas = await canvasFrom(blob)
    const work = { canvas, undo: [], changes: 0, picked, loadedFrom: from, original: picked ? copyCanvas(canvas) : null }
    workRef.current = work
    if (!picked && from) loadOriginal(work, from)
    setShadow(false)
    setCrop(START_CROP)
    setTool('crop')
    setErasing(false)
    setZoom((z) => ({ ...z, level: 1 }))
    setFaceBox(fitFace(box || DEFAULT_FACE, canvas.width / canvas.height))
    redraw()
  }

  // 올린 그림과 같이 올린 원본을 받아 둔다. 원본이 없는 옛 그림이면 되돌리기 버튼이 안 보인다.
  async function loadOriginal(work, from) {
    for (const url of originalUrlsOf(from)) {
      try {
        const res = await fetch(url)
        // 없는 파일에 개발 서버가 페이지(html)를 돌려줄 때도 건너뛴다
        if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) continue
        const canvas = await canvasFrom(await res.blob())
        if (workRef.current !== work) return
        work.original = canvas
        redraw()
        return
      } catch (err) {
        console.warn('[IllustrationUpload] 원본 그림을 받지 못했어요:', err)
      }
    }
  }

  // 처음 고른 원본으로 되돌린다(자르기·배경 지우기·그림자를 모두 뺀다). 되돌리기로 돌아갈 수 있다.
  function restoreOriginal() {
    const w = workRef.current
    if (!w?.original) return
    remember(w)
    const { original } = w
    w.canvas.width = original.width
    w.canvas.height = original.height
    w.canvas.getContext('2d').drawImage(original, 0, 0)
    setShadow(false)
    setFaceBox(fitFace(faceBox || DEFAULT_FACE, original.width / original.height))
    setCrop(START_CROP)
    setZoom((z) => ({ ...z, level: 1 }))
    redraw()
  }

  // 확대·축소: 기준점(at: 화면 좌표, 없으면 칸 가운데) 아래의 그림 자리를 그대로 두고 배율을 바꾼다.
  function zoomBy(step, at) {
    const stage = stageRef.current
    const canvas = workRef.current?.canvas
    if (!stage || !canvas) return
    const i = ZOOMS.indexOf(zoom.level)
    const level = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + step))]
    if (level === zoom.level) return
    // 1배 크기: 칸 안쪽(여백 14px씩)에 그림이 다 들어가는 크기
    const fit = Math.min((stage.clientWidth - 28) / canvas.width, (stage.clientHeight - 28) / canvas.height)
    const r = stage.getBoundingClientRect()
    const ox = at ? at.x - r.left : stage.clientWidth / 2
    const oy = at ? at.y - r.top : stage.clientHeight / 2
    zoomCenterRef.current = {
      x: (stage.scrollLeft + ox) / Math.max(1, stage.scrollWidth),
      y: (stage.scrollTop + oy) / Math.max(1, stage.scrollHeight),
      ox,
      oy,
    }
    setZoom({ level, fitW: canvas.width * fit, fitH: canvas.height * fit })
  }

  useLayoutEffect(() => {
    const stage = stageRef.current
    const center = zoomCenterRef.current
    if (!stage || !center) return
    zoomCenterRef.current = null
    stage.scrollLeft = center.x * stage.scrollWidth - center.ox
    stage.scrollTop = center.y * stage.scrollHeight - center.oy
  }, [zoom])

  // 배경 지우기에서 마우스 휠로 확대·축소(휠 한 칸에 한 단계). 페이지가 같이 스크롤되지 않게 막는다(passive가 아닌 리스너가 필요).
  const wheelRef = useRef(null)
  wheelRef.current = (e) => {
    if (!workRef.current || !erasingNow) return
    e.preventDefault()
    const now = Date.now()
    if (now - (wheelRef.last || 0) < 60) return
    wheelRef.last = now
    zoomBy(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY })
  }
  const hasWork = Boolean(work)
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (e) => wheelRef.current?.(e)
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [hasWork])

  function startPan(e) {
    const stage = stageRef.current
    if (!stage || zoom.level <= 1 || e.button !== 0) return
    pannedRef.current = false
    panRef.current = { x0: e.clientX, y0: e.clientY, left: stage.scrollLeft, top: stage.scrollTop, id: e.pointerId, moving: false }
  }

  function movePan(e) {
    const pan = panRef.current
    const stage = stageRef.current
    if (!pan || !stage) return
    const dx = e.clientX - pan.x0
    const dy = e.clientY - pan.y0
    if (!pan.moving) {
      if (Math.hypot(dx, dy) < 4) return
      pan.moving = true
      pannedRef.current = true
      stage.setPointerCapture(pan.id)
    }
    stage.scrollLeft = pan.left - dx
    stage.scrollTop = pan.top - dy
  }

  function endPan() {
    panRef.current = null
  }

  // 그림을 끌어 옮긴 뒤에는 그 손 떼기를 '누르기'로 치지 않는다.
  const unlessPanned = (handler) => (e) => {
    if (pannedRef.current) {
      pannedRef.current = false
      return
    }
    handler(e)
  }

  // 칸의 그림이 바뀌면(처음 열 때, 수정 기록 되돌리기 등) 그 그림을 받아 작업 그림으로 연다.
  useEffect(() => {
    if (!src) {
      workRef.current = null
      setFaceBox(null)
      redraw()
      return
    }
    if (workRef.current?.loadedFrom === src) return
    let cancelled = false
    setOpening(true)
    setError('')
    fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error(`그림을 받지 못함 (${res.status})`)
        return res.blob()
      })
      .then((blob) => !cancelled && openWork(blob, src, faceBoxOf(face), false))
      .catch((err) => {
        console.warn('[IllustrationUpload] 그림을 열지 못했어요:', err)
        if (!cancelled) setError('그림을 열지 못했습니다. 다른 그림을 골라 주세요.')
      })
      .finally(() => !cancelled && setOpening(false))
    return () => {
      cancelled = true
    }
    // 얼굴 글은 그림을 처음 열 때만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  // 작업 그림을 화면에 그린다(그림자를 켜면 그림자 모양으로).
  useEffect(() => {
    const canvas = workRef.current?.canvas
    shadowRef.current = canvas && shadow ? toShadow(canvas) : null
    const view = viewRef.current
    if (!canvas || !view) return
    view.width = canvas.width
    view.height = canvas.height
    const ctx = view.getContext('2d')
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.drawImage(shadowRef.current || canvas, 0, 0)
  }, [version, shadow])

  // 카드 미리보기: 얼굴 틀 안을 동그라미에 꽉 차게 그린다(사이트 카드와 같은 모양).
  useEffect(() => {
    const canvas = workRef.current?.canvas
    const card = cardRef.current
    if (!canvas || !card || !faceBox) return
    const side = faceBox.s * Math.min(canvas.width, canvas.height)
    card.width = 176
    card.height = 176
    const ctx = card.getContext('2d')
    ctx.clearRect(0, 0, 176, 176)
    ctx.drawImage(shadowRef.current || canvas, faceBox.cx * canvas.width - side / 2, faceBox.cy * canvas.height - side / 2, side, side, 0, 0, 176, 176)
  }, [version, shadow, faceBox, tool])

  // 편집 창의 저장 버튼이 부를 수 있게 둔다.
  useEffect(() => {
    if (uploaderRef) uploaderRef.current = { pending: () => dirty, upload, canvas: () => (dirty ? workRef.current?.canvas : null) }
  })

  async function pick(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    if (!chosen.type.startsWith('image/')) return setError('그림 파일만 올릴 수 있습니다.')
    if (chosen.size > MAX_SOURCE_MB * 1024 * 1024) return setError(`${MAX_SOURCE_MB}MB보다 작은 그림을 골라 주세요.`)
    setError('')
    try {
      await openWork(chosen, src, null, true)
    } catch (err) {
      console.warn('[IllustrationUpload] 그림을 열지 못했어요:', err)
      setError('이 그림을 열지 못했습니다. 다른 그림을 골라 주세요.')
    }
  }

  function removeArt() {
    workRef.current = null
    setFaceBox(null)
    setShadow(false)
    redraw()
    onChange('')
  }

  // 그림을 바꾸기 전 상태를 되돌리기 기록에 넣는다.
  function remember(w) {
    const data = w.canvas.getContext('2d').getImageData(0, 0, w.canvas.width, w.canvas.height)
    w.undo = [...w.undo, { data, face: faceBox }].slice(-MAX_UNDO)
    w.changes += 1
  }

  // 얼굴 틀을 정한다. 그림을 바꾸지 않았으면 칸 글에 바로 적고, 바꿨으면 저장할 때 함께 적는다.
  function commitFace(box) {
    setFaceBox(box)
    if (!dirty && file) onChange(writeIllustration(file, faceTextOf(box)))
  }

  // 배경 지우기 도구에서 누른 곳의 배경을 지운다.
  function erase(e) {
    const w = workRef.current
    if (!w) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) / box.width) * w.canvas.width)
    const y = Math.floor(((e.clientY - box.top) / box.height) * w.canvas.height)
    if (x < 0 || y < 0 || x >= w.canvas.width || y >= w.canvas.height) return
    const ctx = w.canvas.getContext('2d')
    const before = ctx.getImageData(0, 0, w.canvas.width, w.canvas.height)
    if (!eraseFrom(w.canvas, x, y, tolerance)) return
    w.undo = [...w.undo, { data: before, face: faceBox }].slice(-MAX_UNDO)
    w.changes += 1
    redraw()
  }

  // 얼굴 도구에서 그림을 누르면 그 자리로 얼굴 틀을 옮긴다.
  function moveFaceTo(e) {
    if (!ratio || !faceBox) return
    const box = e.currentTarget.getBoundingClientRect()
    commitFace(fitFace({ ...faceBox, cx: (e.clientX - box.left) / box.width, cy: (e.clientY - box.top) / box.height }, ratio))
  }

  // 틀 끌기: 모서리를 잡으면 크기를, 틀 안을 잡으면 자리를 바꾼다.
  function startDrag(what) {
    return (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { what, kind: e.target.dataset.handle || 'move', x0: e.clientX, y0: e.clientY, start: what === 'crop' ? crop : faceBox }
    }
  }

  function moveDrag(e) {
    const drag = dragRef.current
    const frame = frameRef.current
    if (!drag || !frame) return
    const r = frame.getBoundingClientRect()
    const dx = (e.clientX - drag.x0) / r.width
    const dy = (e.clientY - drag.y0) / r.height
    if (drag.what === 'crop') return setCrop(dragCrop(drag.start, drag.kind, dx, dy))
    // 손을 뗄 때 적을 수 있게 마지막 틀을 ref에도 둔다(state는 이벤트 사이에 아직 안 바뀌었을 수 있음).
    drag.last = dragFace(drag.start, drag.kind, dx, dy, ratio)
    setFaceBox(drag.last)
  }

  function endDrag() {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    if (drag.what === 'face' && drag.last) commitFace(drag.last)
  }

  // 탭을 바꾸면 배경 지우기를 끄고 맞춤 크기로 돌아간다(확대는 배경 지우기에서만 쓴다).
  function chooseTool(next) {
    setTool(next)
    setCrop(START_CROP)
    setErasing(false)
    setZoom((z) => ({ ...z, level: 1 }))
  }

  function toggleErasing(on) {
    setErasing(on)
    setCrop(START_CROP)
    if (!on) setZoom((z) => ({ ...z, level: 1 }))
  }

  // 틀 밖을 잘라 낸다. 얼굴 틀은 그림의 같은 자리를 따라간다. 되돌리기로 자르기 전으로 돌아갈 수 있다.
  function applyCrop() {
    const w = workRef.current
    if (!w) return
    const { canvas } = w
    const sx = Math.round(crop.x * canvas.width)
    const sy = Math.round(crop.y * canvas.height)
    const sw = Math.max(1, Math.round(crop.w * canvas.width))
    const sh = Math.max(1, Math.round(crop.h * canvas.height))
    if (sw === canvas.width && sh === canvas.height) return
    remember(w)
    const ctx = canvas.getContext('2d')
    const kept = ctx.getImageData(sx, sy, sw, sh)
    const oldMin = Math.min(canvas.width, canvas.height)
    const oldW = canvas.width
    const oldH = canvas.height
    canvas.width = sw
    canvas.height = sh
    ctx.putImageData(kept, 0, 0)
    if (faceBox) {
      const moved = {
        cx: (faceBox.cx * oldW - sx) / sw,
        cy: (faceBox.cy * oldH - sy) / sh,
        s: (faceBox.s * oldMin) / Math.min(sw, sh),
      }
      setFaceBox(fitFace(moved, sw / sh))
    }
    setCrop(START_CROP)
    setZoom((z) => ({ ...z, level: 1 }))
    redraw()
  }

  function undo() {
    const w = workRef.current
    const last = w?.undo.at(-1)
    if (!last) return
    // 자르기를 되돌릴 때는 그림 크기도 자르기 전으로 돌린다.
    if (w.canvas.width !== last.data.width || w.canvas.height !== last.data.height) {
      w.canvas.width = last.data.width
      w.canvas.height = last.data.height
      setZoom((z) => ({ ...z, level: 1 }))
    }
    w.canvas.getContext('2d').putImageData(last.data, 0, 0)
    w.undo = w.undo.slice(0, -1)
    w.changes = Math.max(0, w.changes - 1)
    if (last.face) setFaceBox(last.face)
    redraw()
  }

  // 편집 창이 저장할 때 부른다: 작업 그림을 줄여 큰 그림·카드용 작은 그림으로 올리고 새 칸 글을 돌려준다.
  async function upload() {
    const w = workRef.current
    if (!w) return ''
    try {
      const final = shadow ? toShadow(w.canvas) : w.canvas
      const transparent = hasTransparency(final)
      const big = await encode(final, BIG_SIDE, transparent)
      const small = await encode(final, SMALL_SIDE, transparent)
      const name = `${hexOf(slug)}/${Date.now()}`
      const bucket = supabase.storage.from('character-art')
      const up1 = await bucket.upload(`${name}.${big.ext}`, big.blob, { contentType: TYPE_OF[big.ext], cacheControl: '31536000' })
      if (up1.error) throw up1.error
      const up2 = await bucket.upload(`${name}-small.${small.ext}`, small.blob, { contentType: TYPE_OF[small.ext], cacheControl: '31536000' })
      if (up2.error) throw up2.error
      if (w.original) {
        const original = await encodeOriginal(w.original)
        const up3 = await bucket.upload(`${name}-original.${original.ext}`, original.blob, { contentType: TYPE_OF[original.ext], cacheControl: '31536000' })
        if (up3.error) throw up3.error
      }
      const url = bucket.getPublicUrl(`${name}.${big.ext}`).data.publicUrl
      // 올린 그림을 새 작업 그림으로 삼는다(그림자는 그림에 들어갔으니 끈다).
      w.canvas = final === w.canvas ? w.canvas : copyCanvas(final)
      w.undo = []
      w.changes = 0
      w.picked = false
      w.loadedFrom = url
      setShadow(false)
      redraw()
      return writeIllustration(url, faceTextOf(faceBox || fitFace(DEFAULT_FACE, final.width / final.height)))
    } catch (err) {
      console.warn('[IllustrationUpload] 그림을 올리지 못했어요:', err)
      throw uploadError(err)
    }
  }

  const foot = (
    <div className="art-panel-foot">
      <label className={work ? 'art-btn' : 'art-btn primary'}>
        {work ? '다른 그림으로 바꾸기' : '그림 고르기'}
        <input type="file" accept="image/*" hidden onChange={pick} />
      </label>
      {(work || file) && <button type="button" className="art-btn" onClick={removeArt}>그림 빼기</button>}
    </div>
  )

  if (!work) {
    return (
      <div className="art-stage is-empty">
        <p className="art-empty">{opening ? '그림을 여는 중…' : file ? '그림을 찾지 못했습니다. 다시 골라 주세요.' : <>비워 두면 실루엣이 나옵니다.<br />위와 양옆이 잘리지 않은 이미지를 사용하는 것이 좋습니다.</>}</p>
        {foot}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    )
  }

  const { kx, ky } = faceSpan(ratio)
  const box = tool === 'crop' ? (erasing ? null : crop) : faceBox
    ? { x: faceBox.cx - (faceBox.s * kx) / 2, y: faceBox.cy - (faceBox.s * ky) / 2, w: faceBox.s * kx, h: faceBox.s * ky }
    : null
  const canUndo = work.undo.length > 0
  const zoomed = zoom.level > 1 && zoom.fitW > 0
  return (
    <div className="art-studio">
      <div className="art-stage-col">
      <div
        ref={stageRef}
        className={zoomed ? 'art-stage is-checker is-zoomed' : 'art-stage is-checker'}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <span ref={frameRef} className={box ? 'art-stage-frame is-crop' : 'art-stage-frame'}>
          <canvas
            ref={viewRef}
            style={zoomed ? { width: `${zoom.fitW * zoom.level}px`, height: `${zoom.fitH * zoom.level}px`, maxWidth: 'none', maxHeight: 'none' } : undefined}
            className={erasingNow ? 'art-stage-pic is-erase' : tool === 'face' ? 'art-stage-pic is-face' : 'art-stage-pic'}
            onClick={erasingNow ? unlessPanned(erase) : tool === 'face' ? unlessPanned(moveFaceTo) : undefined}
            aria-label={erasingNow ? '배경 지우기: 지울 배경을 누른다' : '그림'}
          />
          {box && (
            <span
              className={tool === 'face' ? 'art-crop is-face' : 'art-crop'}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
              onPointerDown={startDrag(tool)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {CROP_HANDLES.map((h) => <span key={h} className={`art-crop-handle is-${h}`} data-handle={h} />)}
            </span>
          )}
        </span>
      </div>
      {erasingNow && (
      <div className="art-zoom" role="group" aria-label="확대">
        <button type="button" className="art-zoom-btn" aria-label="축소" disabled={zoom.level === ZOOMS[0]} onClick={() => zoomBy(-1)}>−</button>
        <span className="art-zoom-value">{Math.round(zoom.level * 100)}%</span>
        <button type="button" className="art-zoom-btn" aria-label="확대" disabled={zoom.level === ZOOMS.at(-1)} onClick={() => zoomBy(1)}>+</button>
        <span className="art-zoom-hint">{zoomed ? '그림을 끌어서 옮길 수 있습니다.' : '마우스 휠로도 확대할 수 있습니다.'}</span>
      </div>
      )}
      </div>
      <div className="art-panel">
        <div className="art-tools" role="tablist" aria-label="그림 맞추기">
          {[['crop', '프로필 이미지'], ['face', '얼굴 카드']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tool === key} className={tool === key ? 'art-tool active' : 'art-tool'} onClick={() => chooseTool(key)}>{label}</button>
          ))}
        </div>
        {tool === 'crop' && (
          <>
            {erasing ? (
              <p className="art-tip">지울 배경을 누르면 비슷한 색으로 이어진 부분이 지워집니다.</p>
            ) : (
              <>
                <div className="art-tips">
                  <p className="art-tip">인물 페이지에 나올 대표 이미지입니다.</p>
                  <p className="art-tip">위와 양옆이 잘리지 않은 이미지를 사용하는 것이 좋습니다.</p>
                </div>
                <button type="button" className="art-btn art-crop-apply" onClick={applyCrop}>이대로 자르기</button>
              </>
            )}
            <label className="art-row art-switch">
              <span className="art-row-label">배경 지우기</span>
              <input type="checkbox" role="switch" checked={erasing} onChange={(e) => toggleErasing(e.target.checked)} />
              <span className="art-switch-track" aria-hidden="true" />
            </label>
            {erasing && (
              <label className="art-field">
                <span className="art-row">
                  <span className="art-row-label">함께 지울 색 범위</span>
                  <span className="art-row-value">{tolerance}</span>
                </span>
                <input type="range" min={5} max={120} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} />
                <span className="art-help">클수록 조금 다른 색까지 함께 지워집니다.</span>
              </label>
            )}
            <label className="art-row art-switch">
              <span className="art-row-label">그림자로 바꾸기</span>
              <input type="checkbox" role="switch" checked={shadow} onChange={(e) => setShadow(e.target.checked)} />
              <span className="art-switch-track" aria-hidden="true" />
            </label>
          </>
        )}
        {tool === 'face' && (
          <>
            <p className="art-tip">틀을 끌어 얼굴에 맞춰 주세요. 모서리를 끌면 크기가 바뀝니다.</p>
            <div className="art-card-row">
              <span className="art-card" aria-hidden="true"><canvas ref={cardRef} /></span>
              <span className="art-help">틀에 맞춰 이미지를 자릅니다.<br />인물 목록 카드, 다른 인물의 관계 카드에 사용됩니다.</span>
            </div>
          </>
        )}
        <span className="art-ghost-row">
          <button type="button" className="art-ghost" disabled={!canUndo} onClick={undo}>↶ 되돌리기</button>
          {work.original && <button type="button" className="art-ghost" onClick={restoreOriginal}>원본으로 되돌리기</button>}
        </span>
        {foot}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </div>
  )
}
