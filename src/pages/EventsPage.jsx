import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'
import EventEditor from '../components/EventEditor.jsx'
import { EditDot } from '../components/CharacterEditor.jsx'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { EVENT_FIELDS, fieldLabel, useEventEdits, editedEvent, splitValue, splitMissions } from '../lib/eventEdits.js'

const FILE = 'timeline.md'
const stripLinks = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
const ORDER_TITLE = (t) => t.startsWith('순서')
const HISTORY_TITLE = (t) => t === '세계 역사'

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

// '## 세계 역사' 칸의 "- [제목](#…)" 줄에서 제목만 모은다.
function parseLinks(md) {
  return (md || '').split('\n').map((l) => /^- \[([^\]]+)\]/.exec(l.trim())?.[1]).filter(Boolean)
}

// 사건 연표: 가로 한 줄에 번호와 제목만 놓고, 누르면 아래에 그 사건의 자세한 설명이 열린다.
// 순서 밖의 사건은 그 아래 따로 한 줄. 주소에 ?s=사건 이름이 있으면 그 사건을 열어 둔다.
export default function EventsPage() {
  const [params] = useSearchParams()
  const target = params.get('s')
  const orderSection = world.events.find((e) => ORDER_TITLE(e.title))
  const historySection = world.events.find((e) => HISTORY_TITLE(e.title))
  const { steps, notes } = parseOrder(orderSection?.markdown)
  const history = parseLinks(historySection?.markdown)
  const byTitle = Object.fromEntries(world.events.map((e) => [e.title, e]))
  const ordered = new Set(steps.map((s) => s.title))
  const isHistory = new Set(history)
  const others = world.events.filter((e) => !ORDER_TITLE(e.title) && !HISTORY_TITLE(e.title) && !ordered.has(e.title) && !isHistory.has(e.title))
  const known = new Set([...steps.map((s) => s.title), ...others.map((e) => e.title), ...history])
  const [selected, setSelected] = useState(target && known.has(target) ? target : null)

  useEffect(() => {
    if (target && known.has(target)) setSelected(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const edits = useEventEdits()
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
        {history.length > 0 && (
          <>
            <h3 className="ev-track-label" id={`s-${historySection.title}`}>세계 역사</h3>
            <ul className="ev-track loose">
              {history.map((t) => (
                <TrackNode key={t} label="◇" title={t} active={selected === t} onClick={() => toggle(t)} />
              ))}
            </ul>
          </>
        )}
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
          event={byTitle[selected]}
          history={isHistory.has(selected)}
          edits={edits}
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

function EventCard({ number, title, note, event, history, edits, onClose }) {
  const { isAdmin } = useAuth()
  const [editing, setEditing] = useState(false)
  const { values, dotKeys } = editedEvent(title, edits.byTitle[title])
  return (
    <article className="ev-card ev-detail threaded" data-thread-section={title}>
      <header className="ev-card-head">
        <h3 className="ev-title"><span className="ev-detail-n">{number ? String(number).padStart(2, '0') : history ? '◇' : '◆'}</span>{title}</h3>
        <button type="button" className="ev-detail-close" onClick={onClose} aria-label="닫기">✕</button>
        <SectionThread sectionTitle={title} targetLabel={`사건 · ${title}`} />
        {supabase && isAdmin && !history && !editing && (
          <button type="button" className="char-edit-button ev-edit-button" onClick={() => setEditing(true)}>✎ 편집</button>
        )}
      </header>
      {note && <p className="ev-note">{note}</p>}
      {history
        ? (event?.markdown ? <EventDetails markdown={event.markdown} /> : <p className="muted ev-empty">아직 이 사건의 내용이 적혀 있지 않습니다.</p>)
        : editing
          ? <EventEditor title={title} values={values} onCancel={() => setEditing(false)} onSaved={async () => { await edits.reload(); setEditing(false) }} />
          : <EventFields values={values} dotKeys={dotKeys} />}
    </article>
  )
}

// 세션 사건: 여덟 칸을 늘 같은 순서로 다 보여 주고, 빈 칸은 "비어 있음"으로 남긴다.
function EventFields({ values, dotKeys }) {
  return (
    <div className="ev-rest">
      {EVENT_FIELDS.map((key) => {
        const f = splitValue(values[key])
        const empty = !f.head && f.children.length === 0
        return (
          <div key={key} className={empty ? 'ev-row empty' : 'ev-row'}>
            <span className="ev-row-label">{fieldLabel(key, values['출처'])}{dotKeys.has(key) && <EditDot />}</span>
            <div className="ev-row-body">
              {empty ? <span className="ev-row-empty">비어 있음</span>
                : key === '관련 인물' ? <CastChips text={f.head} />
                : key === '사명' && /시노비가미/.test(values['출처'] || '') && splitMissions(values[key]).people.length > 0 ? <MissionCards value={values[key]} />
                // 요약: 줄을 바꿔도 들여 쓰지 않고 같은 높이로 한 줄씩
                : key === '요약' ? [f.head, ...f.children.map((l) => l.replace(/^\s*-\s+/, ''))].filter(Boolean).map((l, i) => (
                  <Markdown key={i} sourceFile={FILE} className="inline">{l}</Markdown>
                ))
                : (
                  <>
                    {f.head && <Markdown sourceFile={FILE} className="inline">{f.head}</Markdown>}
                    {f.children.length > 0 && <Markdown sourceFile={FILE} className="ev-row-sub">{f.children.join('\n')}</Markdown>}
                  </>
                )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// 시노비가미 사명: 인물마다 카드 하나. 앞면은 공개 사명, 비밀 사명이 있으면 눌러서 뒤집어 본다.
function MissionCards({ value }) {
  const { head, free, people } = splitMissions(value)
  return (
    <>
      {head && <Markdown sourceFile={FILE} className="inline">{head}</Markdown>}
      {free.length > 0 && <Markdown sourceFile={FILE} className="ev-row-sub">{free.join('\n')}</Markdown>}
      <ul className="ev-missions">
        {people.map((p) => <MissionCard key={p.name} person={p} />)}
      </ul>
    </>
  )
}

function MissionCard({ person }) {
  const [flipped, setFlipped] = useState(false)
  const m = /^\[[^\]]+\]\(characters\/([^)#]+)\.md/.exec(person.label)
  const c = m && characterBySlug(m[1])
  const colors = c && colorForAffiliation(c.affiliation)?.colors
  const style = colors ? { '--f-fill': colors.fill, '--f-stroke': colors.stroke } : undefined
  const canFlip = Boolean(person.secret)
  const flip = (e) => {
    if (!canFlip || e.target.closest('a')) return
    setFlipped((v) => !v)
  }
  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      flip(e)
    }
  }
  const name = c ? <Link to={`/characters/${c.slug}`}>{c.name}</Link> : person.name
  const flipProps = canFlip ? { role: 'button', tabIndex: 0, 'aria-pressed': flipped, 'aria-label': `${person.name} 사명 카드 뒤집기`, onClick: flip, onKeyDown: onKey } : {}
  return (
    <li className={`ev-mission${canFlip ? ' can-flip' : ''}${flipped ? ' flipped' : ''}${colors ? ' has-color' : ''}`} style={style} {...flipProps}>
      <div className="ev-mission-inner">
        <div className="ev-mission-face ev-mission-front" aria-hidden={flipped}>
          <span className="ev-mission-name">{name}</span>
          <span className="ev-mission-kind">공개 사명</span>
          {person.text ? <Markdown sourceFile={FILE} className="inline">{person.text}</Markdown> : <span className="ev-row-empty">비어 있음</span>}
        </div>
        {canFlip && (
          <div className="ev-mission-face ev-mission-back" aria-hidden={!flipped}>
            <span className="ev-mission-name">{name}</span>
            <span className="ev-mission-kind">비밀 사명</span>
            <Markdown sourceFile={FILE} className="inline">{person.secret}</Markdown>
          </div>
        )}
      </div>
    </li>
  )
}

// 관련 인물 줄: 인물 파일 링크는 세력색 점이 달린 버튼, 링크 없는 이름(NPC 등)은 점 없는 이름표.
function CastChips({ text }) {
  const parts = text.split(/,\s*/).map((t) => t.trim()).filter(Boolean)
  return (
    <ul className="ev-cast" aria-label="관련 인물">
      {parts.map((t, i) => {
        const m = /^\[([^\]]+)\]\(characters\/([^)#]+)\.md/.exec(t)
        const c = m && characterBySlug(m[2])
        if (!c) return <li key={i}><span className="ev-chip plain">{stripLinks(t)}</span></li>
        const colors = colorForAffiliation(c.affiliation)?.colors
        const style = colors ? { '--f-fill': colors.fill, '--f-stroke': colors.stroke, '--f-text': colors.text } : undefined
        return <li key={i}><Link className="ev-chip" style={style} to={`/characters/${c.slug}`}>{c.name}</Link></li>
      })}
    </ul>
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
