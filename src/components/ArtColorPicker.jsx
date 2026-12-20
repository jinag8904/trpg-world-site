import { useEffect, useRef, useState } from 'react'

// 테마색 스포이드 (2026-12-20): 캐릭터 일러스트를 크게 띄우고, 누른 자리의 색을 고른다.
// 마우스는 움직이는 동안 그 자리 색을 미리 보여 주고, 누르면 정한다. 폰은 누른 채 끌면 미리 보고, 손을 떼면 정한다.
// 투명한 곳(배경을 지운 자리)은 찍히지 않는다. [이 색으로]를 누르면 onPick('#RRGGBB')으로 넘긴다.
// src: 그림 주소, source: 편집 중에 새로 고른 그림(캔버스). source가 있으면 그것을 쓴다.

const hexOf = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`

export default function ArtColorPicker({ open, src, source, onPick, onClose }) {
  const dialogRef = useRef(null)
  const canvasRef = useRef(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [hover, setHover] = useState(null)
  const [chosen, setChosen] = useState(null)

  // 열고 닫기
  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  // 그림을 캔버스에 옮겨 둔다(색을 읽으려고). 다른 곳에 있는 그림은 crossOrigin으로 받아야 읽을 수 있다.
  useEffect(() => {
    if (!open) return
    let alive = true
    setError('')
    setReady(false)
    setHover(null)
    setChosen(null)
    const draw = (img, w, h) => {
      const c = canvasRef.current
      if (!c || !alive) return
      c.width = w
      c.height = h
      const ctx = c.getContext('2d', { willReadFrequently: true })
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      try {
        ctx.getImageData(0, 0, 1, 1)
        setReady(true)
      } catch (e) {
        console.warn('[스포이드] 그림 색을 읽을 수 없어요:', e)
        setError('이 그림에서는 색을 찍을 수 없습니다. 색 네모를 눌러 직접 골라 주세요.')
      }
    }
    if (source?.width) {
      draw(source, source.width, source.height)
      return () => { alive = false }
    }
    if (!src) {
      setError('일러스트가 없습니다.')
      return () => { alive = false }
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => draw(img, img.naturalWidth, img.naturalHeight)
    img.onerror = () => alive && setError('그림을 불러오지 못했습니다.')
    img.src = src
    return () => { alive = false }
  }, [open, src, source])

  // 화면에서 누른 자리 → 그림 픽셀 색. 투명하면 null
  const colorAt = (e) => {
    const c = canvasRef.current
    if (!c || !ready) return null
    const r = c.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * c.width)
    const y = Math.floor(((e.clientY - r.top) / r.height) * c.height)
    if (x < 0 || y < 0 || x >= c.width || y >= c.height) return null
    const [R, G, B, A] = c.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data
    return A < 128 ? null : hexOf(R, G, B)
  }

  const onMove = (e) => {
    if (e.pointerType === 'mouse' || e.buttons) setHover(colorAt(e))
  }
  const onDown = (e) => {
    // 폰에서 끄는 동안 그림 밖으로 나가도 이어서 받게 한다(안 되면 그냥 넘어간다)
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* 잡을 수 없는 포인터 */ }
    const col = colorAt(e)
    setHover(col)
    if (e.pointerType === 'mouse' && col) setChosen(col)
  }
  const onUp = (e) => {
    if (e.pointerType === 'mouse') return
    const col = colorAt(e)
    if (col) setChosen(col)
  }

  const shown = hover || chosen
  return (
    <dialog ref={dialogRef} className="new-character-dialog art-color-picker" aria-labelledby="art-color-title" onClose={onClose}>
      <h2 id="art-color-title">그림에서 테마색 고르기</h2>
      <div className="acp-stage">
        <canvas
          ref={canvasRef}
          className={ready ? 'acp-canvas' : 'acp-canvas is-loading'}
          onPointerMove={onMove}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        />
      </div>
      {error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : (
        <div className="acp-readout">
          <span className="acp-swatch" style={{ background: shown || 'transparent' }} aria-hidden="true" />
          <span className="acp-hex">{shown || '그림을 눌러 색을 고르세요'}</span>
          {chosen && hover && hover !== chosen && (
            <span className="acp-chosen">
              고른 색 <span className="acp-swatch is-small" style={{ background: chosen }} aria-hidden="true" /> {chosen}
            </span>
          )}
        </div>
      )}
      <div className="new-character-actions">
        <button type="button" className="link-button" onClick={() => dialogRef.current?.close()}>닫기</button>
        <button type="button" className="button primary" disabled={!chosen} onClick={() => { onPick(chosen); dialogRef.current?.close() }}>이 색으로</button>
      </div>
    </dialog>
  )
}
