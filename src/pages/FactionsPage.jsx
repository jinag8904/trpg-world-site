import { Link, useParams } from 'react-router-dom'
import world, { bodyOf, colorForAffiliation, tidyOriginal } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'

const overview = 'factions/_overview.md'

export default function FactionsPage() {
  const sections = (world.files[overview]?.markdown || '')
    .split('\n## ')
    .slice(1)
    .map((chunk) => ({ title: chunk.split('\n')[0].trim(), markdown: chunk.split('\n').slice(1).join('\n').trim() }))
    .filter((s) => s.title !== '세력 목록')
  const members = (f) => world.characters.filter((c) => colorForAffiliation(c.affiliation)?.key && f.name.includes(colorForAffiliation(c.affiliation).key.split(' ')[0]))

  return (
    <ThreadProvider pageFile={overview}>
    <section className="page">
      <h1 className="page-title">세력</h1>
      <p className="muted">닌자 세력의 여섯 유파와, 그 밖의 세력들이에요. 유파 이름은 원작 이름이고, 이 세계에서 쓸 이름은 아직 정하는 중이에요.</p>

      <div className="faction-grid">
        {world.factions.map((f) => {
          const hit = colorForAffiliation(f.name)
          const style = hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : undefined
          const people = members(f)
          const body = (
            <>
              <span className="faction-kind">{f.isSchool ? '유파' : '세력'}</span>
              <span className="faction-name">{tidyOriginal(f.name.replace(/이름 \[미정\] \(원작 이름: (.+)\)/, '$1').replace('유파: ', ''))}</span>
              <span className="faction-summary">{tidyOriginal(f.summary).replace(/\[(확정|후보|미정)\]/g, '').trim()}</span>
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

      <div className="section-stack">
        {sections.map((s) => (
          <article key={s.title} className="panel threaded" id={`s-${s.title}`} data-thread-section={s.title}>
            <div className="char-section-head">
              <h2 className="panel-title">{s.title}</h2>
              <SectionThread sectionTitle={s.title} targetLabel={`세력 · ${s.title}`} />
            </div>
            <Markdown sourceFile={overview}>{s.markdown}</Markdown>
          </article>
        ))}
      </div>
    </section>
    </ThreadProvider>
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
