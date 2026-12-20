import { createElement } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from 'react-router-dom'
import { resolveLink, sectionId, STATUS, tidyOriginal } from '../lib/world.js'
import Mermaid from './Mermaid.jsx'
import world from '../lib/world.js'
import { Avatar } from '../pages/WeeklyQuestionPage.jsx'

// [확정] 같은 상태 표시를 배지로 보이게 하려고, 먼저 `확정` 같은 인라인 코드로 바꾼다.
const STATUS_RE = new RegExp(`\\[(${STATUS.join('|')})\\]`, 'g')
// [확정]은 너무 많아서 보이지 않게 지우고, 나머지(미정·후보 등)만 배지로 보여 준다.
const toBadges = (md) => tidyOriginal(md || '').replace(/[ \t]?\[확정\]/g, '').replace(STATUS_RE, '`$1`')

// 줄바꿈 한 번도 화면에서 줄을 바꾼다. 마크다운은 원래 줄바꿈 한 번을 띄어쓰기로 보는데,
// 창작자가 편집 모드에 쓴 글은 빈 줄 없이 줄만 바꾸는 일이 많다(2026-12-11).
// 다음 줄이 이어지는 줄 끝에 띄어쓰기 두 칸(마크다운의 줄바꿈 표시)을 붙인다. 코드 블록(관계도 등) 안은 건드리지 않는다.
function keepLineBreaks(md) {
  const lines = md.split('\n')
  let inCode = false
  return lines
    .map((line, i) => {
      if (/^\s*```/.test(line)) {
        inCode = !inCode
        return line
      }
      const next = lines[i + 1]
      if (inCode || !line.trim() || next === undefined || !next.trim()) return line
      return line.replace(/\s*$/, '  ')
    })
    .join('\n')
}

const textOf = (children) =>
  (Array.isArray(children) ? children : [children])
    .map((c) => (typeof c === 'string' ? c : c?.props?.children ? textOf(c.props.children) : ''))
    .join('')

// 찾은 글자를 <mark>로 감싸는 remark 플러그인. 코드(배지) 안은 건드리지 않는다.
function remarkHighlight(query) {
  const q = query.toLowerCase()
  const split = (value) => {
    const out = []
    let rest = value
    for (;;) {
      const i = rest.toLowerCase().indexOf(q)
      if (i < 0) break
      if (i > 0) out.push({ type: 'text', value: rest.slice(0, i) })
      out.push({ type: 'highlight', data: { hName: 'mark' }, children: [{ type: 'text', value: rest.slice(i, i + q.length) }] })
      rest = rest.slice(i + q.length)
    }
    if (rest) out.push({ type: 'text', value: rest })
    return out
  }
  const walk = (node) => {
    if (!node.children) return
    node.children = node.children.flatMap((c) => {
      if (c.type === 'text' && c.value.toLowerCase().includes(q)) return split(c.value)
      if (c.type !== 'code' && c.type !== 'inlineCode') walk(c)
      return [c]
    })
  }
  return () => walk
}

// sourceFile: 이 마크다운이 들어 있던 세계관 파일. 링크를 사이트 주소로 바꿀 때 쓴다.
// faces: 인물 링크 앞에 작은 얼굴을 붙인다(세력 상세의 주요 인물 표 등).
// highlight: 이 글자를 찾은 글자로 칠한다(자료 찾기).
export default function Markdown({ children, sourceFile = 'README.md', className = '', faces = false, highlight = '' }) {
  const heading = (tag) =>
    function Heading({ children: kids }) {
      return createElement(tag, { id: sectionId(textOf(kids)) }, kids)
    }

  return (
    <div className={`md ${className}`}>
      <ReactMarkdown
        remarkPlugins={highlight ? [remarkGfm, remarkHighlight(highlight)] : [remarkGfm]}
        components={{
          h2: heading('h2'),
          h3: heading('h3'),
          a({ href, children: kids }) {
            const link = resolveLink(sourceFile, href)
            if (link?.external) {
              return (
                <a href={link.external} target="_blank" rel="noreferrer">
                  {kids}
                </a>
              )
            }
            if (link?.to) {
              const m = faces && link.to.match(/^\/characters\/([^/?#]+)$/)
              const ch = m && world.characters.find((c) => c.slug === decodeURIComponent(m[1]))
              if (ch) return <Link to={link.to} className="md-person"><Avatar character={ch} />{kids}</Link>
              return <Link to={link.to}>{kids}</Link>
            }
            return <span className="dead-link">{kids}</span>
          },
          code({ className: cls, children: kids }) {
            const text = textOf(kids)
            if (cls === 'language-mermaid') return <Mermaid code={text} />
            if (STATUS.includes(text)) return <span className={`badge badge-${text}`}>{text}</span>
            return <code className={cls}>{kids}</code>
          },
          pre({ children: kids }) {
            return <>{kids}</>
          },
          table({ children: kids }) {
            return (
              <div className="table-wrap">
                <table>{kids}</table>
              </div>
            )
          },
        }}
      >
        {keepLineBreaks(toBadges(children))}
      </ReactMarkdown>
    </div>
  )
}
