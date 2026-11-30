import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

const FILE = 'places.md'
// 카드로 따로 그리지 않고, 맨 위에 넓은 안내 상자로 보여 주는 항목
const OVERVIEW = '구역끼리 서로 아는가'

// 장소 본문을 나눈다: '무엇'은 카드 머리, '연관 인물'은 이름표, '이름'은 작은 표시, 나머지는 '자세히' 안으로.
function splitPlace(md) {
  const lines = (md || '').split('\n')
  const top = (key) => lines.findIndex((l) => l.startsWith(`- ${key}`))
  const take = (i) => (i >= 0 ? lines[i] : '')
  const what = take(top('무엇'))
  const people = take(top('연관 인물'))
  const nameLine = take(top('이름'))
  const nameUnset = /^- 이름:\s*\[미정\]\s*$/.test(nameLine)
  const skip = new Set([what, people, nameUnset ? nameLine : null].filter(Boolean))
  const rest = lines.filter((l) => !skip.has(l)).join('\n').trim()
  const cast = []
  for (const m of people.matchAll(/\]\(characters\/([^)#]+)\.md[^)]*\)([^,[]*)/g)) {
    const c = characterBySlug(m[1])
    if (c) cast.push({ c, note: m[2].replace(/[()]/g, '').trim() })
  }
  return { what: what.replace(/^- 무엇:\s*/, ''), cast, nameUnset, rest }
}

export default function PlacesPage() {
  const [params] = useSearchParams()
  const target = params.get('s')
  const intro = (world.files[FILE]?.markdown || '').split('\n## ')[0].replace(/^# .*\n?/, '').trim()
  const overview = world.places.find((p) => p.title === OVERVIEW)
  const places = world.places.filter((p) => p.title !== OVERVIEW)

  return (
    <ThreadProvider pageFile={FILE}>
      <section className="page">
        <h1 className="page-title">장소</h1>
        {intro && (
          <div className="lead-box">
            <Markdown sourceFile={FILE}>{intro}</Markdown>
          </div>
        )}

        <nav className="chips" aria-label="장소 바로가기">
          {places.map((p) => (
            <Link key={p.title} to={`/places?s=${encodeURIComponent(p.title)}`} className="chip">{p.title}</Link>
          ))}
        </nav>

        {overview && (
          <article className="panel threaded pl-overview" id={`s-${overview.title}`} data-thread-section={overview.title}>
            <div className="char-section-head">
              <h2 className="panel-title">{overview.title}</h2>
              <SectionThread sectionTitle={overview.title} targetLabel={`장소 · ${overview.title}`} />
            </div>
            <Markdown sourceFile={FILE}>{overview.markdown}</Markdown>
          </article>
        )}

        <div className="pl-grid">
          {places.map((p) => (
            <PlaceCard key={p.title} place={p} open={target === p.title} />
          ))}
        </div>

        <OrphanThreads known={world.places.map((p) => p.title)} />
      </section>
    </ThreadProvider>
  )
}

function PlaceCard({ place, open }) {
  const { what, cast, nameUnset, rest } = splitPlace(place.markdown)
  return (
    <article className="pl-card threaded" id={`s-${place.title}`} data-thread-section={place.title}>
      <div className="char-section-head">
        <h2 className="pl-title">
          {place.title}
          {nameUnset && <span className="pl-name-note">이 세계 이름 미정</span>}
        </h2>
        <SectionThread sectionTitle={place.title} targetLabel={`장소 · ${place.title}`} />
      </div>
      {what && <Markdown sourceFile={FILE} className="inline pl-what">{what}</Markdown>}
      {cast.length > 0 && (
        <ul className="ev-cast" aria-label="관련 인물">
          {cast.map(({ c, note }) => {
            const colors = colorForAffiliation(c.affiliation)?.colors
            const style = colors ? { '--f-fill': colors.fill, '--f-stroke': colors.stroke } : undefined
            return (
              <li key={c.slug}>
                <Link className={colors ? 'ev-chip has-color' : 'ev-chip'} style={style} to={`/characters/${c.slug}`} title={note || undefined}>
                  {c.name}{note && <span className="pl-chip-note"> · {note}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {rest && (
        <details className="ev-more" open={open}>
          <summary>자세히</summary>
          <Markdown sourceFile={FILE}>{rest}</Markdown>
        </details>
      )}
    </article>
  )
}
