import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import EventEditor, { HistoryEditor, RemoveEvent } from '../components/EventEditor.jsx'
import NewEventDialog from '../components/NewEventDialog.jsx'
import EventOrderEditor from '../components/EventOrderEditor.jsx'
import { EditDot } from '../components/CharacterEditor.jsx'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { EVENT_FIELDS, fieldLabel, useEventEdits, editedEvent, splitValue, splitMissions, splitCast } from '../lib/eventEdits.js'
import { ORDER_TITLE, HISTORY_TITLE, parseOrder, parseLinks, isHistoryEvent } from '../lib/siteEvents.js'

const FILE = 'timeline.md'
const stripLinks = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

// 사건 연표: 기록 색인처럼 한 줄에 사건 하나(큰 번호·이름·요약 한 줄). 누르면 그 사건 문서가 화면 가운데에 바로 열린다.
// 세계 역사와 순서 밖의 사건은 그 아래 따로. 주소에 ?s=사건 이름이 있으면 그 사건 문서를 열어 둔다.
export default function EventsPage() {
  const [params] = useSearchParams()
  const target = params.get('s')
  const orderSection = world.events.find((e) => ORDER_TITLE(e.title))
  const historySection = world.events.find((e) => HISTORY_TITLE(e.title))
  const { steps, notes } = parseOrder(orderSection?.markdown)
  const history = parseLinks(historySection?.markdown)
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
  const { isAdmin } = useAuth()
  const [ordering, setOrdering] = useState(false)
  // 화면에 보이는 이름: 편집 모드의 이름 칸(검증 전)이 있으면 그것, 없으면 처음 이름
  const nameOf = (t) => editedEvent(t, edits.byTitle[t]).values['이름'] || t
  // 색인 줄의 요약 한 줄: 요약 칸 첫 줄(링크는 글자만)
  const summaryOf = (t) => stripLinks(splitValue(editedEvent(t, edits.byTitle[t]).values['요약']).head || '')
  const step = steps.find((s) => s.title === selected)

  return (
    <>
    <section className="page">
      <h1 className="page-title">사건</h1>

      <section className="ev-section">
        <header className="ev-section-head">
          <h2 className="section-heading" id={orderSection ? `s-${orderSection.title}` : undefined}>연표</h2>
          {supabase && isAdmin && !ordering && (
            <div className="ev-admin-actions">
              <NewEventDialog nameOf={nameOf} />
              <button type="button" className="ev-tool-button" onClick={() => { setOrdering(true); setSelected(null) }}><span aria-hidden="true">⇅</span>순서 바꾸기</button>
            </div>
          )}
          {notes.length > 0 && (
            <div className="ev-notes">
              {notes.map((n) => <Markdown key={n} sourceFile={FILE} className="inline">{n}</Markdown>)}
            </div>
          )}
        </header>
        {ordering ? <EventOrderEditor nameOf={nameOf} onCancel={() => setOrdering(false)} /> : (<>
        <ol className="ev-index">
          {steps.map((s) => (
            <IndexRow key={s.n} label={String(s.n).padStart(2, '0')} title={s.title} name={nameOf(s.title)} summary={summaryOf(s.title)} onClick={() => setSelected(s.title)} />
          ))}
        </ol>
        {history.length > 0 && (
          <>
            <h3 className="ev-track-label" id={`s-${historySection.title}`}>세계 역사</h3>
            <ul className="ev-index loose">
              {history.map((t) => (
                <IndexRow key={t} title={t} name={nameOf(t)} summary={summaryOf(t)} onClick={() => setSelected(t)} />
              ))}
            </ul>
          </>
        )}
        {others.length > 0 && (
          <>
            <h3 className="ev-track-label">순서 밖의 사건</h3>
            <ul className="ev-index loose">
              {others.map((e) => (
                <IndexRow key={e.title} title={e.title} name={nameOf(e.title)} summary={summaryOf(e.title)} onClick={() => setSelected(e.title)} />
              ))}
            </ul>
          </>
        )}
        </>)}
      </section>

      {selected && !ordering && (
        <DocModal onClose={() => setSelected(null)}>
        <EventCard
          key={selected}
          number={step?.n}
          title={selected}
          note={step?.note}
          history={isHistoryEvent(world.events.find((e) => e.title === selected))}
          edits={edits}
          onClose={() => setSelected(null)}
        />
        </DocModal>
      )}
    </section>
    </>
  )
}

// 색인 한 줄: 큰 번호(연표만), 이름, 요약 한 줄
function IndexRow({ label, title, name, summary, onClick }) {
  return (
    <li className="ev-index-row" id={`s-${title}`}>
      <button type="button" className="ev-index-button" onClick={onClick}>
        <span className="ev-index-n" aria-hidden={!label}>{label || ''}</span>
        <span className="ev-index-text">
          <span className="ev-index-title">{name || title}</span>
          {summary && <span className="ev-index-sum">{summary}</span>}
        </span>
      </button>
    </li>
  )
}

// 사건 문서를 화면 가운데에 띄운다. 뒤는 어둡게, 바깥·Esc로 닫는다. 애니메이션 없음.
// 본문(.main)에 transform이 걸려 있어 그 안에 두면 화면 고정이 안 되므로 body 바로 아래에 붙인다.
function DocModal({ onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])
  return createPortal(
    <div className="ev-modal" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      {children}
    </div>,
    document.body,
  )
}

function EventCard({ number, title, note, history, edits, onClose }) {
  const { isAdmin } = useAuth()
  const [editing, setEditing] = useState(false)
  const { values, dotKeys } = editedEvent(title, edits.byTitle[title])
  const nameOf = (t) => editedEvent(t, edits.byTitle[t]).values['이름'] || t
  const onSaved = async () => { await edits.reload(); setEditing(false) }
  return (
    <article className={editing ? 'ev-card ev-detail ev-doc ev-doc-editing' : 'ev-card ev-detail ev-doc'}>
      {/* 공문서 머리: 기록부 이름과 문서 번호(연표 사건만) */}
      <div className="ev-doc-top">
        <span className="ev-doc-org">통합세계 · 사건 기록부</span>
        {number && <span className="ev-doc-no">문서 번호 {String(number).padStart(2, '0')}</span>}
      </div>
      <header className="ev-card-head">
        <h3 className="ev-title">{values['이름'] || title}{dotKeys.has('이름') && <EditDot />}</h3>
        <button type="button" className="ev-detail-close" onClick={onClose} aria-label="닫기">✕</button>
        {supabase && isAdmin && !editing && (
          <button type="button" className="char-edit-button ev-edit-button" onClick={() => setEditing(true)}>✎ 편집</button>
        )}
      </header>
      {note && <p className="ev-note">{note}</p>}
      {editing
        ? (history
          ? <HistoryEditor title={title} values={values} nameOf={nameOf} onCancel={() => setEditing(false)} onSaved={onSaved} />
          : <EventEditor title={title} values={values} nameOf={nameOf} onCancel={() => setEditing(false)} onSaved={onSaved} />)
        : history
          ? (values['글'] ? <HistoryText text={values['글']} dot={dotKeys.has('글')} /> : <p className="muted ev-empty">아직 이 사건의 내용이 적혀 있지 않습니다.</p>)
          : <EventFields values={values} dotKeys={dotKeys} />}
      {editing && <RemoveEvent title={title} name={values['이름'] || title} />}
    </article>
  )
}

// 세션 사건: 여덟 칸을 늘 같은 순서로 다 보여 주고, 빈 칸은 "비어 있음"으로 남긴다.
function EventFields({ values, dotKeys }) {
  return (
    <div className="ev-rest">
      {EVENT_FIELDS.filter((key) => key !== '출처').map((key) => {
        const f = splitValue(values[key])
        const empty = !f.head && f.children.length === 0
        return (
          <div key={key} className={empty ? 'ev-row empty' : 'ev-row'}>
            <span className="ev-row-label">{fieldLabel(key, values['출처'])}{dotKeys.has(key) && <EditDot />}</span>
            <div className="ev-row-body">
              {empty ? <span className="ev-row-empty">비어 있음</span>
                : key === '관련 인물' ? <CastField value={values[key]} />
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

// 시노비가미 사명: 인물마다 한 덩어리. 공개 사명은 그대로 보이고, 비밀 사명은 검은 줄로 지워 둔다(가리키거나 누르면 드러남).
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
  const [open, setOpen] = useState(false)
  const m = /^\[[^\]]+\]\(characters\/([^)#]+)\.md/.exec(person.label)
  const c = m && characterBySlug(m[1])
  const name = c ? <Link to={`/characters/${c.slug}`}>{c.name}</Link> : person.name
  const toggle = () => setOpen((v) => !v)
  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      toggle()
    }
  }
  return (
    <li className="ev-mission">
      <span className="ev-mission-name">{name}</span>
      {person.text ? <Markdown sourceFile={FILE} className="inline ev-mission-text">{person.text}</Markdown> : <span className="ev-row-empty">비어 있음</span>}
      {person.secret && (
        <div
          className={open ? 'ev-redact open' : 'ev-redact'}
          role="button" tabIndex={0} aria-pressed={open}
          aria-label={open ? `${person.name} 비밀 사명 다시 가리기` : `${person.name} 비밀 사명 보기`}
          onClick={(e) => { if (!e.target.closest('a')) toggle() }} onKeyDown={onKey}
        >
          <Markdown sourceFile={FILE} className="inline">{person.secret}</Markdown>
        </div>
      )}
    </li>
  )
}

// 관련 인물 칸: 첫 줄은 PC, 그 아래 줄은 앞에 작은 'NPC' 글자를 단 NPC (2026-12-21)
function CastField({ value }) {
  const { pc, npc } = splitCast(value)
  return (
    <>
      {pc && <CastChips text={pc} label="PC" />}
      {npc && (
        <div className="ev-cast-npc">
          <span className="ev-cast-tag">NPC</span>
          <CastChips text={npc} label="NPC" />
        </div>
      )}
    </>
  )
}

// 관련 인물 줄: 인물 파일 링크는 세력색 점이 달린 버튼, 링크 없는 이름(NPC 등)은 점 없는 이름표.
function CastChips({ text, label = '관련 인물' }) {
  const parts = text.split(/,\s*/).map((t) => t.trim()).filter(Boolean)
  return (
    <ul className="ev-cast" aria-label={label}>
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

// 세계 역사 글: 쓴 그대로 보여 준다. 줄마다 한 줄, 빈 줄은 빈 줄, 줄 앞 빈칸만큼 안쪽으로, '- '로 시작하면 점을 붙인다.
function HistoryText({ text, dot }) {
  return (
    <div className="ev-history">
      {dot && <span className="ev-history-dot"><EditDot /> 검증 전 수정</span>}
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} className="ev-history-blank" aria-hidden="true" />
        const indent = /^[ \t]*/.exec(line)[0].replace(/\t/g, '  ').length
        const body = line.trim()
        const bullet = /^- /.test(body)
        return (
          <div key={i} className="ev-history-line" style={indent ? { paddingLeft: `${indent * 0.6}em` } : undefined}>
            {bullet && <span className="ev-history-bullet" aria-hidden="true">•</span>}
            <Markdown sourceFile={FILE} className="inline">{bullet ? body.slice(2) : body}</Markdown>
          </div>
        )
      })}
    </div>
  )
}
