import { createElement } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from 'react-router-dom'
import { resolveLink, sectionId, STATUS, tidyOriginal } from '../lib/world.js'
import Mermaid from './Mermaid.jsx'

// [확정] 같은 상태 표시를 배지로 보이게 하려고, 먼저 `확정` 같은 인라인 코드로 바꾼다.
const STATUS_RE = new RegExp(`\\[(${STATUS.join('|')})\\]`, 'g')
// [확정]은 너무 많아서 보이지 않게 지우고, 나머지(미정·후보 등)만 배지로 보여 준다.
const toBadges = (md) => tidyOriginal(md || '').replace(/[ \t]?\[확정\]/g, '').replace(STATUS_RE, '`$1`')

const textOf = (children) =>
  (Array.isArray(children) ? children : [children])
    .map((c) => (typeof c === 'string' ? c : c?.props?.children ? textOf(c.props.children) : ''))
    .join('')

// sourceFile: 이 마크다운이 들어 있던 세계관 파일. 링크를 사이트 주소로 바꿀 때 쓴다.
export default function Markdown({ children, sourceFile = 'README.md', className = '' }) {
  const heading = (tag) =>
    function Heading({ children: kids }) {
      return createElement(tag, { id: sectionId(textOf(kids)) }, kids)
    }

  return (
    <div className={`md ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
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
            if (link?.to) return <Link to={link.to}>{kids}</Link>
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
        {toBadges(children)}
      </ReactMarkdown>
    </div>
  )
}
