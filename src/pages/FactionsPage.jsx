import { Link, useParams, useSearchParams } from 'react-router-dom'
import world, { bodyOf, colorForAffiliation, tidyOriginal } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'
import RelationGraph, { RelationLegend } from '../components/RelationGraph.jsx'

const overview = 'factions/_overview.md'

// 세력 페이지의 탭. section: 이 탭이 보여 주는 _overview.md의 '## 제목' (링크의 #제목으로 들어오면 그 탭을 연다)
const TABS = [
  { id: 'list', label: '세력 목록', section: '세력 목록' },
  { id: 'schools', label: '유파', section: '유파' },
  { id: 'map', label: '관계도', section: '관계표' },
  { id: 'conflict', label: '중심 갈등', section: '중심 갈등' },
]

// 카드에 보일 이름: 유파는 원작 이름만, "(이름 [미정])"은 떼고 따로 표시한다.
function cardName(f) {
  const name = tidyOriginal(f.name.replace(/이름 \[미정\] \(원작 이름: (.+)\)/, '$1').replace('유파: ', ''))
  return { name: name.replace(/\s*\(이름 \[미정\]\)/, '').trim(), unnamed: /\(이름 \[미정\]\)/.test(f.name) }
}

// 카드에 보일 한 줄: 묶음 제목과 겹치는 "여섯 유파 중 하나", 태그, 화살표 링크 흔적을 뺀다.
function cardSummary(f) {
  return tidyOriginal(f.summary)
    .replace(/닌자 세력의 여섯 유파 중 하나(로 분류된다)?/, '')
    .replace(/\[(확정|후보|미정)\]/g, '')
    .replace(/\s*→[^.]*/g, '')
    .replace(/\s+([.,])/g, '$1')
    .replace(/^[\s.,]+/, '')
    .trim()
}

export default function FactionsPage() {
  const [params, setParams] = useSearchParams()
  const sections = (world.files[overview]?.markdown || '')
    .split('\n## ')
    .slice(1)
    .map((chunk) => ({ title: chunk.split('\n')[0].trim(), markdown: chunk.split('\n').slice(1).join('\n').trim() }))
  const sectionOf = (title) => sections.find((s) => s.title === title)
  const tab = params.get('tab') || TABS.find((t) => t.section === params.get('s'))?.id || 'list'
  const openTab = (id) => setParams(id === 'list' ? {} : { tab: id }, { replace: true })

  const ninja = world.factions.find((f) => f.name === '닌자 세력')
  const schools = world.factions.filter((f) => f.isSchool)
  const others = world.factions.filter((f) => !f.isSchool && f !== ninja)
  const conflict = sectionOf('중심 갈등')
  const schoolSection = sectionOf('유파')

  return (
    <ThreadProvider pageFile={overview}>
    <section className="page">
      <h1 className="page-title">세력</h1>

      <div className="char-tabs" role="tablist" aria-label="세력 나누어 보기">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? 'char-tab active' : 'char-tab'}
            onClick={() => openTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'list' && (
        <div role="tabpanel" id="panel-list" aria-labelledby="tab-list" className="section-stack">
          <section className="faction-group">
            <h2 className="section-heading">닌자 세력 · 여섯 유파</h2>
            <p className="muted">{ninja ? cardSummary(ninja) + '. ' : ''}유파 이름은 원작 이름이에요.</p>
            <FactionCards factions={schools} />
          </section>
          <section className="faction-group">
            <h2 className="section-heading">그 밖의 세력</h2>
            <FactionCards factions={others} />
          </section>
        </div>
      )}

      {tab === 'map' && (
        <article className="panel threaded" role="tabpanel" id="panel-map" aria-labelledby="tab-map" data-thread-section="관계표">
          <div className="char-section-head">
            <h2 className="panel-title" id="s-관계표">세력 관계도</h2>
            <SectionThread sectionTitle="관계표" targetLabel="세력 · 관계표" />
          </div>
          <RelationLegend thick />
          {world.factionGraph ? (
            <RelationGraph graph={world.factionGraph} hint="세력을 누르면 그 관계만 보여요. 빈 곳을 누르면 돌아가요." />
          ) : (
            <p className="muted">아직 관계도가 없어요.</p>
          )}
        </article>
      )}

      {tab === 'schools' && schoolSection && (
        <article className="panel threaded" role="tabpanel" id="panel-schools" aria-labelledby="tab-schools" data-thread-section="유파">
          <div className="char-section-head">
            <h2 className="panel-title" id="s-유파">유파와 하위 유파</h2>
            <SectionThread sectionTitle="유파" targetLabel="세력 · 유파" />
          </div>
          <Markdown sourceFile={overview}>{schoolSection.markdown}</Markdown>
        </article>
      )}

      {tab === 'conflict' && conflict && (
        <article className="panel threaded" role="tabpanel" id="panel-conflict" aria-labelledby="tab-conflict" data-thread-section="중심 갈등">
          <div className="char-section-head">
            <h2 className="panel-title" id="s-중심 갈등">중심 갈등</h2>
            <SectionThread sectionTitle="중심 갈등" targetLabel="세력 · 중심 갈등" />
          </div>
          <Markdown sourceFile={overview}>{conflict.markdown}</Markdown>
        </article>
      )}
    </section>
    </ThreadProvider>
  )
}

function FactionCards({ factions }) {
  const members = (f) => world.characters.filter((c) => colorForAffiliation(c.affiliation)?.key && f.name.includes(colorForAffiliation(c.affiliation).key.split(' ')[0]))
  return (
    <div className="faction-grid">
      {factions.map((f) => {
        const hit = colorForAffiliation(f.name)
        const style = hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : undefined
        const people = members(f)
        const { name, unnamed } = cardName(f)
        const summary = cardSummary(f)
        const body = (
          <>
            <span className="faction-name">{name}</span>
            {unnamed && <span className="faction-unnamed">이름 미정</span>}
            {summary && <span className="faction-summary">{summary}</span>}
            {people.length > 0 && <span className="faction-people">{people.map((p) => p.name).join(', ')}</span>}
          </>
        )
        return f.slug ? (
          <Link key={f.name} to={`/factions/${f.slug}`} className={hit ? 'faction-card colored' : 'faction-card'} style={style}>{body}</Link>
        ) : (
          <div key={f.name} className={hit ? 'faction-card colored' : 'faction-card'} style={style}>{body}</div>
        )
      })}
    </div>
  )
}

export function FactionDetailPage() {
  const { slug } = useParams()
  const file = `factions/${slug}.md`
  if (!world.files[file]) {
    console.warn(`[FactionDetailPage] 세력 파일을 찾지 못했어요: ${slug}`)
    return (
      <section className="page">
        <h1 className="page-title">이 세력은 아직 기록에 없어요</h1>
        <Link to="/factions">세력 목록으로</Link>
      </section>
    )
  }
  return (
    <ThreadProvider pageFile={file}>
    <section className="page">
      <p className="eyebrow"><Link to="/factions">세력</Link></p>
      <div className="char-section-head">
        <h1 className="page-title">{world.files[file].title}</h1>
        <SectionThread sectionTitle="전체" targetLabel={`세력 · ${world.files[file].title}`} />
      </div>
      <article className="panel prose" data-thread-section="전체">
        <Markdown sourceFile={file}>{bodyOf(file)}</Markdown>
      </article>
    </section>
    </ThreadProvider>
  )
}
