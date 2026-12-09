import { Link, useParams } from 'react-router-dom'
import world from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

// 자료 페이지(/about/탭): 종족, 능력·기술, 용어, 빈칸 지도를 탭으로 묶는다.
// 탭은 주소로 고른다. 예전 주소 /about/races, /about/abilities도 그대로 열린다.
const TABS = [
  { id: 'races', label: '종족', file: 'races.md', key: 'races' },
  { id: 'abilities', label: '능력·기술', file: 'abilities.md', key: 'abilities' },
  { id: 'glossary', label: '용어', file: 'README.md', section: '용어' },
  { id: 'blanks', label: '빈칸 지도', file: 'README.md', section: '빈칸 지도' },
]

export default function AboutPage() {
  const { doc } = useParams()
  const tab = TABS.find((t) => t.id === doc) || TABS[0]
  if (doc && !TABS.some((t) => t.id === doc)) console.warn(`[AboutPage] 없는 탭이에요: ${doc}`)

  return (
    <ThreadProvider pageFile={tab.file}>
      <section className="page">
        <h1 className="page-title" data-wm="ARCHIVE">자료</h1>
        <div className="char-tabs" role="tablist" aria-label="자료 나누어 보기">
          {TABS.map((t) => (
            <Link
              key={t.id}
              to={`/about/${t.id}`}
              role="tab"
              aria-selected={t === tab}
              className={t === tab ? 'char-tab active' : 'char-tab'}
              replace
            >
              {t.label}
            </Link>
          ))}
        </div>
        {tab.key && <DocSections tab={tab} />}
        {tab.id === 'glossary' && (
          <article className="panel threaded" id="s-용어" data-thread-section="용어">
            <div className="char-section-head">
              <h2 className="panel-title">용어</h2>
              <SectionThread sectionTitle="용어" targetLabel="용어" />
            </div>
            <Markdown sourceFile="README.md">{world.readme.glossary}</Markdown>
          </article>
        )}
        {tab.id === 'blanks' && (
          <div id="s-빈칸 지도">
            <BlankMap md={world.readme.blankMap} />
          </div>
        )}
      </section>
    </ThreadProvider>
  )
}

// 종족·능력 문서: '## 제목'마다 칸 하나
function DocSections({ tab }) {
  const sections = world[tab.key] || []
  return (
    <>
      <div className="section-stack">
        {sections.map((s) => (
          <article key={s.title} className="panel threaded" id={`s-${s.title}`} data-thread-section={s.title}>
            <div className="char-section-head">
              <h2 className="panel-title">{s.title}</h2>
              <SectionThread sectionTitle={s.title} targetLabel={`${tab.label} · ${s.title}`} />
            </div>
            <Markdown sourceFile={tab.file}>{s.markdown}</Markdown>
          </article>
        ))}
      </div>
      <OrphanThreads known={sections.map((s) => s.title)} />
    </>
  )
}

// 빈칸 지도 표(영역 | 정해진 것 | 빈칸)를 영역별 카드로 바꾼다.
// 정해진 것 끝의 "→ [링크]"는 '바로 가기' 버튼으로, 빈칸은 쉼표로 나눠 이름표로 보여 준다.
function BlankMap({ md }) {
  const rows = (md || '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .slice(2)
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
    .filter((c) => c.length >= 3)
  if (rows.length === 0) return <Markdown sourceFile="README.md">{md}</Markdown>

  return (
    <div className="bm-grid">
      {rows.map(([area, known, blanks]) => {
        const title = area.replace(/\s*\(.*\)\s*$/, '')
        const sub = (/\((.*)\)/.exec(area) || [])[1]
        const links = [...known.matchAll(/→\s*(\[[^\]]+\]\([^)]+\))/g)].map((m) => m[1])
        const text = known.replace(/\s*→\s*\[[^\]]+\]\([^)]+\)/g, '').replace(/\s*·\s*$/, '').trim()
        const holes = blanks.split(/,\s*/).map((b) => b.trim()).filter(Boolean)
        return (
          <article key={area} className="bm-card threaded" data-thread-section={`빈칸 지도 · ${title}`}>
            <div className="char-section-head">
              <h3 className="bm-title">
                {title}
                {sub && <span className="muted"> {sub}</span>}
              </h3>
              <SectionThread sectionTitle={`빈칸 지도 · ${title}`} targetLabel={`빈칸 지도 · ${title}`} />
            </div>
            <div className="bm-known">
              <span className="bm-label">정해진 것</span>
              <Markdown sourceFile="README.md" className="inline">{text}</Markdown>
            </div>
            {holes.length > 0 && (
              <div className="bm-holes">
                <span className="bm-label">아직 빈칸</span>
                <ul>
                  {holes.map((h) => <li key={h}>{h}</li>)}
                </ul>
              </div>
            )}
            {links.length > 0 && (
              <div className="bm-links">
                {links.map((l) => <Markdown key={l} sourceFile="README.md" className="inline bm-link">{l}</Markdown>)}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
