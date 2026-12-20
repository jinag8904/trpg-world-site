import { useEffect, useId, useState } from 'react'
import mermaid from 'mermaid'
import { useTheme } from '../lib/theme.js'

let readyFor = null
function setup(theme) {
  if (readyFor === theme) return
  mermaid.initialize({
    startOnLoad: false,
    theme: theme === 'dark' ? 'dark' : 'default',
    fontFamily: '"SUIT Variable", "SUIT", sans-serif',
    flowchart: { curve: 'basis', nodeSpacing: 26, rankSpacing: 50, padding: 12 },
  })
  readyFor = theme
}

// mermaid 코드를 그림으로 그린다. 실패하면 코드 대신 짧은 안내를 보여 준다. 밝게/어둡게가 바뀌면 다시 그린다.
export default function Mermaid({ code }) {
  const id = useId().replace(/:/g, '')
  const theme = useTheme()
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setup(theme)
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
  }, [code, id, theme])

  if (failed) return <p className="muted">관계도를 그리지 못했습니다.</p>
  if (!svg) return <p className="muted">관계도를 그리는 중…</p>
  return <div className="mermaid-wrap" dangerouslySetInnerHTML={{ __html: svg }} />
}
