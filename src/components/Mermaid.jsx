import { useEffect, useId, useState } from 'react'
import mermaid from 'mermaid'

let ready = false
function setup() {
  if (ready) return
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  mermaid.initialize({
    startOnLoad: false,
    theme: dark ? 'dark' : 'default',
    fontFamily: '"Noto Sans KR", sans-serif',
    flowchart: { curve: 'basis', nodeSpacing: 26, rankSpacing: 50, padding: 12 },
  })
  ready = true
}

// mermaid 코드를 그림으로 그린다. 실패하면 코드 대신 짧은 안내를 보여 준다.
export default function Mermaid({ code }) {
  const id = useId().replace(/:/g, '')
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setup()
    mermaid
      .render(`m${id}`, code)
      .then(({ svg: out }) => alive && setSvg(out))
      .catch((err) => {
        console.warn('[Mermaid] 그림을 그리지 못했어요:', err)
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [code, id])

  if (failed) return <p className="muted">관계도를 그리지 못했어요.</p>
  if (!svg) return <p className="muted">관계도를 그리는 중…</p>
  return <div className="mermaid-wrap" dangerouslySetInnerHTML={{ __html: svg }} />
}
