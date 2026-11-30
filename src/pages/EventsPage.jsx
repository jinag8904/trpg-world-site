import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation, resolveLink } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

const FILE = 'timeline.md'
const stripLinks = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
const ORDER_TITLE = (t) => t.startsWith('순서')

// '## 순서' 칸의 "1. [제목](#…) — 메모" 줄을 { n, title, note, link }로 바꾼다.
function parseOrder(md) {
  const steps = []
  const notes = []
  for (const line of (md || '').split('\n')) {
    const m = /^(\d+)\.\s+(.*)$/.exec(line.trim())
    if (m) {
      const [head, ...rest] = m[2].split(/\s+—\s+/)
      const outer = /→\s*\[([^\]]+)\]\(([^)]+)\)/.exec(head)
      steps.push({
        n: Number(m[1]),
        title: stripLinks(head.replace(/\s*→.*$/, '')).trim(),
        note: rest.join(' — ').trim(),
        place: outer ? { label: outer[1], href: outer[2] } : null,
      })
    } else if (line.startsWith('- ')) {
      notes.push(line.slice(2))
    }
  }
  return { steps, notes }
}

// 사건 본문에 나온 인물 링크를 모아 이름표로 쓴다.
function castOf(md) {
  const seen = new Set()
  const cast = []
  for (const m of (md || '').matchAll(/\]\(characters\/([^)#]+)\.md/g)) {
    const c = characterBySlug(m[1])
    if (c && !seen.has(c.slug)) {
      seen.add(c.slug)
      cast.push(c)
    }
  }
  return cast
}

// 본문에서 '출처'와 '무슨 일' 줄은 카드 머리에 따로 보여 주므로 뺀다.
function splitBody(md) {
  const lines = (md || '').split('\n')
  const pick = (key) => lines.find((l) => l.startsWith(`- ${key}:`))
  const source = pick('출처')
  const what = pick('무슨 일') || pick('무엇')
  const rest = lines.filter((l) => l !== source && l !== what).join('\n').trim()
  const clean = (l) => (l ? l.replace(/^- [^:]+:\s*/, '').replace(/\s*→\s*\[원작 용어 대응표\]\([^)]*\)/, '') : '')
  return { source: clean(source), what: clean(what), rest }
}

export default function EventsPage() {
  const [params] = useSearchParams()
  const target = params.get('s')
  const orderSection = world.events.find((e) => ORDER_TITLE(e.title))
  const { steps, notes } = parseOrder(orderSection?.markdown)
  const byTitle = Object.fromEntries(world.events.map((e) => [e.title, e]))
  const ordered = new Set(steps.map((s) => s.title))
  const others = world.events.filter((e) => !ORDER_TITLE(e.title) && !ordered.has(e.title))

  return (
    <ThreadProvider pageFile={FILE}>
    <section className="page">
      <h1 className="page-title">사건</h1>
      <p className="muted">세션에서 일어난 사건과 세계의 큰 일들이에요. 카드를 누르면 자세한 내용이 펼쳐져요.</p>

      <section className="ev-section">
        <header className="ev-section-head">
          <h2 className="section-heading" id={orderSection ? `s-${orderSection.title}` : undefined}>시노비가미 쪽 연표</h2>
          {notes.length > 0 && (
            <div className="ev-notes">
              {notes.map((n) => <Markdown key={n} sourceFile={FILE} className="inline">{n}</Markdown>)}
            </div>
          )}
        </header>
        <ol className="ev-line">
          {steps.map((s) => (
            <EventCard key={s.n} number={s.n} title={s.title} note={s.note} place={s.place} event={byTitle[s.title]} open={target === s.title} />
          ))}
        </ol>
      </section>

      {others.length > 0 && (
        <section className="ev-section">
          <header className="ev-section-head">
            <h2 className="section-heading">순서 밖의 사건</h2>
            <p className="muted">먼 과거의 일이거나, 연표에서 어디쯤인지 아직 정해지지 않은 사건이에요.</p>
          </header>
          <ul className="ev-line loose">
            {others.map((e) => (
              <EventCard key={e.title} title={e.title} event={e} open={target === e.title} />
            ))}
          </ul>
        </section>
      )}
      <OrphanThreads known={world.events.map((e) => e.title)} />
    </section>
    </ThreadProvider>
  )
}

function EventCard({ number, title, note, place, event, open }) {
  const { source, what, rest } = splitBody(event?.markdown)
  const cast = castOf(event?.markdown)
  const placeLink = place ? resolveLink(FILE, place.href) : null
  return (
    <li className={number ? 'ev-item' : 'ev-item loose'} id={`s-${title}`}>
      <span className="ev-dot" aria-hidden="true">{number || '·'}</span>
      <article className="ev-card threaded" data-thread-section={title}>
        <header className="ev-card-head">
          <h3 className="ev-title">{title}</h3>
          <SectionThread sectionTitle={title} targetLabel={`사건 · ${title}`} />
          {source && <span className="ev-source">{stripLinks(source).replace(/\[미정\]/g, '미정').replace(/\[(확정|후보|제안|보류)\]/g, '').trim()}</span>}
        </header>
        {(what || note) && <Markdown sourceFile={FILE} className="inline ev-what">{what || note}</Markdown>}
        {what && note && <p className="ev-note">{note}</p>}
        {cast.length > 0 && (
          <ul className="ev-cast" aria-label="나온 인물">
            {cast.map((c) => {
              const colors = colorForAffiliation(c.affiliation)?.colors
              const style = colors ? { '--f-fill': colors.fill, '--f-stroke': colors.stroke, '--f-text': colors.text } : undefined
              return (
                <li key={c.slug}>
                  <Link className={colors ? 'ev-chip has-color' : 'ev-chip'} style={style} to={`/characters/${c.slug}`}>{c.name}</Link>
                </li>
              )
            })}
          </ul>
        )}
        {placeLink?.to && <Link className="ev-place" to={placeLink.to}>{place.label} 보기</Link>}
        {rest && (
          <details className="ev-more" open={open}>
            <summary>자세히</summary>
            <Markdown sourceFile={FILE}>{rest}</Markdown>
          </details>
        )}
        {!event && !placeLink && <p className="muted ev-empty">아직 이 사건의 내용이 적혀 있지 않아요.</p>}
      </article>
    </li>
  )
}
