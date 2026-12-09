import { useEffect, useState } from 'react'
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

// 본문에서 '출처'와 '무슨 일' 줄은 사건 머리에, '나온 인물' 줄은 이름표로 따로 보여 주므로 뺀다.
// ('나온 인물' 줄에 [미정]이나 링크 없는 이름이 섞여 있으면 이름표로 다 못 보여 주므로 남긴다)
function splitBody(md) {
  const lines = (md || '').split('\n')
  const pick = (key) => lines.find((l) => l.startsWith(`- ${key}:`))
  const source = pick('출처')
  const what = pick('무슨 일') || pick('무엇')
  const castLine = pick('나온 인물')
  const castOnlyLinks = castLine && !castLine.replace(/^- 나온 인물:\s*/, '').replace(/\[[^\]]+\]\(characters\/[^)]+\)/g, '').replace(/[,\s·]/g, '')
  const rest = lines.filter((l) => l !== source && l !== what && !(castOnlyLinks && l === castLine)).join('\n').trim()
  const clean = (l) => (l ? l.replace(/^- [^:]+:\s*/, '').replace(/\s*→\s*\[원작 용어 대응표\]\([^)]*\)/, '') : '')
  return { source: clean(source), what: clean(what), rest }
}

// 사건 연표: 가로 한 줄에 번호와 제목만 놓고, 누르면 아래에 그 사건의 자세한 설명이 열린다.
// 순서 밖의 사건은 그 아래 따로 한 줄. 주소에 ?s=사건 이름이 있으면 그 사건을 열어 둔다.
export default function EventsPage() {
  const [params] = useSearchParams()
  const target = params.get('s')
  const orderSection = world.events.find((e) => ORDER_TITLE(e.title))
  const { steps, notes } = parseOrder(orderSection?.markdown)
  const byTitle = Object.fromEntries(world.events.map((e) => [e.title, e]))
  const ordered = new Set(steps.map((s) => s.title))
  const others = world.events.filter((e) => !ORDER_TITLE(e.title) && !ordered.has(e.title))
  const known = new Set([...steps.map((s) => s.title), ...others.map((e) => e.title)])
  const [selected, setSelected] = useState(target && known.has(target) ? target : null)

  useEffect(() => {
    if (target && known.has(target)) setSelected(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const toggle = (title) => setSelected((cur) => (cur === title ? null : title))
  const step = steps.find((s) => s.title === selected)

  return (
    <ThreadProvider pageFile={FILE}>
    <section className="page">
      <h1 className="page-title" data-wm="EVENTS">사건</h1>

      <section className="ev-section">
        <header className="ev-section-head">
          <h2 className="section-heading" id={orderSection ? `s-${orderSection.title}` : undefined}>연표</h2>
          {notes.length > 0 && (
            <div className="ev-notes">
              {notes.map((n) => <Markdown key={n} sourceFile={FILE} className="inline">{n}</Markdown>)}
            </div>
          )}
        </header>
        <ol className="ev-track">
          {steps.map((s) => (
            <TrackNode key={s.n} label={String(s.n).padStart(2, '0')} title={s.title} active={selected === s.title} onClick={() => toggle(s.title)} />
          ))}
        </ol>
        {others.length > 0 && (
          <>
            <h3 className="ev-track-label">순서 밖의 사건</h3>
            <ul className="ev-track loose">
              {others.map((e) => (
                <TrackNode key={e.title} label="◆" title={e.title} active={selected === e.title} onClick={() => toggle(e.title)} />
              ))}
            </ul>
          </>
        )}
      </section>

      {selected && (
        <EventCard
          key={selected}
          number={step?.n}
          title={selected}
          note={step?.note}
          place={step?.place}
          event={byTitle[selected]}
          onClose={() => setSelected(null)}
        />
      )}
      <OrphanThreads known={world.events.map((e) => e.title)} />
    </section>
    </ThreadProvider>
  )
}

// 연표의 점 하나: 번호(순서 밖은 ◆), 점, 제목
function TrackNode({ label, title, active, onClick }) {
  return (
    <li className="ev-node-wrap" id={`s-${title}`}>
      <button type="button" className={active ? 'ev-node active' : 'ev-node'} aria-pressed={active} onClick={onClick}>
        <span className="ev-node-n">{label}</span>
        <span className="ev-node-dot" aria-hidden="true" />
        <span className="ev-node-title">{title}</span>
      </button>
    </li>
  )
}

function EventCard({ number, title, note, place, event, onClose }) {
  const { source, what, rest } = splitBody(event?.markdown)
  const cast = castOf(event?.markdown)
  const placeLink = place ? resolveLink(FILE, place.href) : null
  return (
    <article className="ev-card ev-detail threaded" data-thread-section={title}>
        <header className="ev-card-head">
          <h3 className="ev-title"><span className="ev-detail-n">{number ? String(number).padStart(2, '0') : '◆'}</span>{title}</h3>
          <button type="button" className="ev-detail-close" onClick={onClose} aria-label="닫기">✕</button>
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
                  <Link className="ev-chip" style={style} to={`/characters/${c.slug}`}>{c.name}</Link>
                </li>
              )
            })}
          </ul>
        )}
        {placeLink?.to && <Link className="ev-place" to={placeLink.to}>{place.label} 보기</Link>}
        {rest && <EventDetails markdown={rest} />}
        {!event && !placeLink && <p className="muted ev-empty">아직 이 사건의 내용이 적혀 있지 않습니다.</p>}
    </article>
  )
}

// 자세한 내용: 맨 위 줄마다 한 칸. "이름: 내용" 줄은 왼쪽에 이름을 작게 두고, 그냥 문장은 칸 전체에.
// 들여 쓴 아래 줄은 그 칸 안에 가는 세로줄과 함께 붙인다.
const LABEL_LINE = /^([^:[\]()]{1,24}):(?:\s+(.*))?$/
function EventDetails({ markdown }) {
  const items = []
  for (const line of markdown.split('\n')) {
    if (/^- /.test(line)) items.push({ head: line.slice(2), children: [] })
    else if (items.length && /^\s+\S/.test(line)) items[items.length - 1].children.push(line.replace(/^ {2}/, ''))
    else if (line.trim()) items.push({ head: line.trim(), children: [] })
  }
  return (
    <div className="ev-rest">
      {items.map((it, i) => {
        const m = LABEL_LINE.exec(it.head)
        return (
          <div key={i} className={m ? 'ev-row' : 'ev-row plain'}>
            {m && <span className="ev-row-label">{m[1]}</span>}
            <div className="ev-row-body">
              {(m ? m[2] : it.head) && <Markdown sourceFile={FILE} className="inline">{m ? m[2] : it.head}</Markdown>}
              {it.children.length > 0 && <Markdown sourceFile={FILE} className="ev-row-sub">{it.children.join('\n')}</Markdown>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
