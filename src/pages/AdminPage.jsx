import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import world, { placeOf } from '../lib/world.js'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'
import { useCharacterEdits, overridesOf, EDITABLE_SECTIONS } from '../lib/characterEdits.jsx'
import { useEventEdits, editedEvent, baseValues } from '../lib/eventEdits.js'
import { siteCreatedEvents, removedEvents, changedOrders } from '../lib/siteEvents.js'
import { RemovedEvents } from '../components/EventEditor.jsx'
import { siteCreatedCharacters, removedCharacters } from '../lib/siteCharacters.js'
import RemovedCharacters from '../components/RemovedCharacters.jsx'
import { unfiledGroups } from '../lib/characterGroups.js'

// 긴 칸은 '이전 → 새 값' 한 줄 대신 새 글 전체를 따로 보여 준다. 외면·내면·소속은 인적사항 줄을 뺀 나머지 글.
const isLongKey = (k) => EDITABLE_SECTIONS.includes(k) || k === '관계'
const longLabel = (k) => (['외면', '내면', '소속'].includes(k) ? `${k} (인적사항 줄 아래 글)` : k)

const STATUSES = ['approved', 'rejected', 'accepted']
const FILTERS = ['approved', 'new', 'accepted', 'rejected', 'all']

const characterName = Object.fromEntries(world.characters.map((c) => [c.slug, c.name]))

export default function AdminPage() {
  const { ready, session, isAdmin, members } = useAuth()
  const [tab, setTab] = useState('new')
  const [freshCount, setFreshCount] = useState(null)
  const { bySlug } = useCharacterEdits()
  const editCount = Object.values(bySlug).filter((h) => h.some((r) => !r.verified_at)).length + siteCreatedCharacters.length + removedCharacters.length
  const tabs = [
    { id: 'new', label: '새 의견', count: freshCount },
    { id: 'inbox', label: '받은 글' },
    { id: 'edits', label: '캐릭터 편집', count: editCount },
    { id: 'members', label: '창작자', count: members.length },
    { id: 'weekly', label: '금주의 질문' },
  ]

  return (
    <section className="page">
      <h1 className="page-title" data-wm="ADMIN">관리</h1>
      {!supabase && <Notice title="창고를 연결한 뒤에 열립니다">.env.local에 창고 주소와 공개용 열쇠를 넣으면 쓸 수 있습니다.</Notice>}
      {supabase && !ready && <p className="muted">확인하는 중…</p>}
      {supabase && ready && !session && (
        <p className="login-line"><Link to="/account">로그인</Link> 후 볼 수 있습니다.</p>
      )}
      {supabase && session && !isAdmin && (
        <p className="login-line">관리자 계정이 아닙니다.</p>
      )}
      {supabase && session && isAdmin && (
        <>
          <div className="char-tabs" role="tablist" aria-label="관리 나누어 보기">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'char-tab active' : 'char-tab'} onClick={() => setTab(t.id)}>
                {t.label}
                {t.count != null && t.count > 0 && <span className="char-tab-count">{t.count}</span>}
              </button>
            ))}
          </div>
          {/* 새 의견 수는 탭에 보여야 하므로 숨겨 두고 계속 불러 둔다. */}
          <div role="tabpanel" hidden={tab !== 'new'}><NewOpinions onFresh={setFreshCount} /></div>
          {tab === 'inbox' && <div role="tabpanel"><Inbox /></div>}
          {tab === 'edits' && <div role="tabpanel"><SiteCharactersReview /><CharacterEditsReview /><CharacterGroupsReview /><SiteEventsReview /><EventEditsReview /></div>}
          {tab === 'members' && <div role="tabpanel"><MemberList /></div>}
          {tab === 'weekly' && <div role="tabpanel"><WeeklyQuestionsAdmin /></div>}
        </>
      )}
    </section>
  )
}

// 금주의 질문 목록: 질문을 더하고, 고치고, 순서를 바꾸고, 지우고, 다음 주 질문을 정한다. 정한 질문이 없으면 매주 아직 안 나온 질문 중 하나가 무작위로 나간다(다 나오면 가장 적게 나온 것 중에서, DB 함수 current_weekly_question).
// 이번 주 질문은 그 주 월요일에 정해진다. 순서를 바꾸거나 지워도 이번 주 질문은 그대로이고, 이번 주 질문의 글을 고치면 이번 주 질문도 같이 고쳐진다(DB 트리거).
function WeeklyQuestionsAdmin() {
  const [questions, setQuestions] = useState(null)
  const [current, setCurrent] = useState(null)
  const [pastWeeks, setPastWeeks] = useState({})
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [q, r, past] = await Promise.all([
      supabase.from('weekly_questions').select('*').order('sort_order').order('created_at').order('id'),
      supabase.rpc('current_weekly_question'),
      supabase.from('weekly_rounds').select('week_start, question_id').order('week_start', { ascending: false }),
    ])
    if (q.error) {
      console.warn('[관리] 금주의 질문 목록을 불러오지 못했어요:', q.error)
      setError(friendlyError(q.error))
      setQuestions([])
      return
    }
    if (r.error) console.warn('[관리] 이번 주 질문을 불러오지 못했어요:', r.error)
    if (past.error) console.warn('[관리] 지난 주 질문 기록을 불러오지 못했어요:', past.error)
    const cur = (Array.isArray(r.data) ? r.data[0] : r.data) || null
    // 질문마다 이미 나간 주(이번 주 빼고, 최신 주가 앞)
    const weeks = {}
    for (const row of past.data || []) {
      if (!row.question_id || row.week_start === cur?.week_start) continue
      ;(weeks[row.question_id] ||= []).push(row.week_start)
    }
    setQuestions(q.data || [])
    setCurrent(cur)
    setPastWeeks(weeks)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function run(promise) {
    setBusy(true)
    setError('')
    const { error: err } = await promise
    setBusy(false)
    if (err) {
      console.warn('[관리] 금주의 질문 저장 실패:', err)
      setError(friendlyError(err))
      return false
    }
    await load()
    return true
  }

  async function add(e) {
    e.preventDefault()
    const body = draft.trim()
    if (!body) return
    const last = questions?.length ? questions[questions.length - 1].sort_order : 0
    if (await run(supabase.from('weekly_questions').insert({ body, sort_order: last + 1 }))) setDraft('')
  }

  // 위·아래 질문과 순서 번호를 맞바꾼다. 번호가 같으면 목록 순서대로 다시 매긴다.
  async function move(index, dir) {
    const list = [...questions]
    const j = index + dir
    if (j < 0 || j >= list.length) return
    ;[list[index], list[j]] = [list[j], list[index]]
    setBusy(true)
    const results = await Promise.all(
      list.map((q, i) => (q.sort_order === i + 1 ? null : supabase.from('weekly_questions').update({ sort_order: i + 1 }).eq('id', q.id))).filter(Boolean),
    )
    setBusy(false)
    const failed = results.find((res) => res.error)
    if (failed) {
      console.warn('[관리] 순서 바꾸기 실패:', failed.error)
      setError(friendlyError(failed.error))
    }
    load()
  }

  // 다음 주 질문을 정한다(id가 없으면 무작위로 되돌린다). 표시는 하나만 있을 수 있어서 먼저 모두 풀고 새로 단다.
  function setNext(id) {
    return run((async () => {
      const cleared = await supabase.from('weekly_questions').update({ is_next: false }).eq('is_next', true)
      if (cleared.error || !id) return cleared
      return supabase.from('weekly_questions').update({ is_next: true }).eq('id', id)
    })())
  }

  const next = questions?.find((q) => q.is_next)

  return (
    <div className="weekly-admin">
      <p className="muted">매주 월요일 0시(한국 시간)에 다음 주 질문으로 설정한 질문이 나갑니다. 설정한 질문이 없으면 아직 안 나온 질문 중 하나가 무작위로 나갑니다. 다 한 번씩 나오면 가장 적게 나온 질문 중에서 다시 고르고, 바로 지난주 질문은 피합니다. 목록 순서는 나가는 순서와 상관없습니다.</p>
      {current && <p>이번 주 질문: <strong>{current.question_body}</strong></p>}
      {questions && questions.length > 0 && (
        <p className="weekly-admin-next">
          다음 주 질문: <strong>{next ? next.body : '무작위'}</strong>
          {next && <button type="button" className="button" disabled={busy} onClick={() => setNext(null)}>무작위로 되돌리기</button>}
        </p>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {questions === null && <p className="muted">불러오는 중…</p>}
      {questions && questions.length === 0 && <p className="muted">아직 질문이 없습니다.</p>}
      {questions && questions.length > 0 && (
        <ol className="weekly-admin-list">
          {questions.map((q, i) => (
            <WeeklyQuestionRow
              key={q.id}
              question={q}
              isCurrent={current?.question_id === q.id}
              pastWeeks={pastWeeks[q.id] || []}
              busy={busy}
              onSetNext={() => setNext(q.id)}
              onUp={i > 0 ? () => move(i, -1) : null}
              onDown={i < questions.length - 1 ? () => move(i, 1) : null}
              onSave={(body) => run(supabase.from('weekly_questions').update({ body }).eq('id', q.id))}
              onDelete={() => window.confirm('이 질문을 목록에서 지울까요? 이미 나간 주의 질문과 답은 남습니다.') && run(supabase.from('weekly_questions').delete().eq('id', q.id))}
            />
          ))}
        </ol>
      )}
      <form className="mini-form" onSubmit={add}>
        <label className="field">
          <span>새 질문</span>
          <textarea rows={2} maxLength={300} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <div className="form-actions">
          <button type="submit" className="button primary" disabled={busy || !draft.trim()}>목록 끝에 더하기</button>
        </div>
      </form>
    </div>
  )
}

// '2026-12-01' → '12월 1일 주'
function weekLabel(weekStart) {
  const [, m, d] = String(weekStart).split('-').map(Number)
  return m && d ? `${m}월 ${d}일 주` : String(weekStart)
}

function WeeklyQuestionRow({ question, isCurrent, pastWeeks, busy, onSetNext, onUp, onDown, onSave, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(question.body)

  async function save(e) {
    e.preventDefault()
    if (!body.trim()) return
    if (await onSave(body.trim())) setEditing(false)
  }

  return (
    <li className="weekly-admin-row">
      {editing ? (
        <form className="mini-form" onSubmit={save}>
          <textarea rows={2} maxLength={300} value={body} aria-label="질문 고치기" onChange={(e) => setBody(e.target.value)} />
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={busy}>저장</button>
            <button type="button" className="button" onClick={() => { setEditing(false); setBody(question.body) }}>닫기</button>
          </div>
        </form>
      ) : (
        <div className="weekly-admin-line">
          <span className="weekly-admin-body">{question.body}{isCurrent && <span className="weekly-admin-current"> · 이번 주</span>}{question.is_next && <span className="weekly-admin-current"> · 다음 주</span>}
            {pastWeeks.length > 0 && (
              <span className="weekly-admin-past" title={pastWeeks.map(weekLabel).join(', ')}>
                {' '}· {weekLabel(pastWeeks[0])}에 나감{pastWeeks.length > 1 ? ` (모두 ${pastWeeks.length}번)` : ''}
              </span>
            )}
          </span>
          <span className="weekly-admin-actions">
            {!question.is_next && <button type="button" className="button" disabled={busy} onClick={onSetNext}>다음 주 질문으로 설정</button>}
            <button type="button" className="button" disabled={busy || !onUp} onClick={onUp} aria-label="위로">↑</button>
            <button type="button" className="button" disabled={busy || !onDown} onClick={onDown} aria-label="아래로">↓</button>
            <button type="button" className="button" disabled={busy} onClick={() => setEditing(true)}>고치기</button>
            <button type="button" className="button" disabled={busy} onClick={onDelete}>지우기</button>
          </span>
        </div>
      )}
    </li>
  )
}

const SEEN_KEY = 'trpg-admin-seen-at'
// '모두 확인'한 시각은 창고(members.opinions_seen_at)에 둔다. 어느 기기에서 눌러도 같이 맞춰진다.
// 창고에 칸이 없거나 읽지 못하면 이 브라우저에 저장한 값을 쓴다.

// 새 의견: 항목에 달린 댓글과 수정 제안을 최신순으로 모으고, 어디에 달렸는지와 그 자리로 가는 링크를 보여 준다.
function NewOpinions({ onFresh }) {
  const { nameOf, userId } = useAuth()
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [seenAt, setSeenAt] = useState(() => localStorage.getItem(SEEN_KEY) || '')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (!userId) return
    ;(async () => {
      const { data, error } = await supabase.from('members').select('opinions_seen_at').eq('user_id', userId).maybeSingle()
      if (error) {
        console.warn('[AdminPage] 확인한 시각을 불러오지 못했어요:', error)
        return
      }
      if (data?.opinions_seen_at) setSeenAt((local) => (local > data.opinions_seen_at ? local : data.opinions_seen_at))
    })()
  }, [userId])

  useEffect(() => {
    ;(async () => {
      const [c, p] = await Promise.all([
        supabase.from('section_comments').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('proposals').select('*').order('created_at', { ascending: false }).limit(100),
      ])
      if (c.error || p.error) {
        console.warn('[AdminPage] 새 의견을 불러오지 못했어요:', c.error || p.error)
        setError('새 의견을 불러오지 못했습니다.')
        return
      }
      const list = [
        ...(c.data || []).map((x) => ({ ...x, kind: '댓글' })),
        ...(p.data || []).map((x) => ({ ...x, kind: '수정 제안' })),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at))
      setItems(list)
    })()
  }, [])

  const isNew = (x) => !seenAt || x.created_at > seenAt
  const fresh = items.filter(isNew)
  const shown = showAll ? items : fresh
  useEffect(() => {
    onFresh?.(fresh.length)
  }, [fresh.length, onFresh])

  async function markSeen() {
    const now = new Date().toISOString()
    localStorage.setItem(SEEN_KEY, now)
    setSeenAt(now)
    if (!userId) return
    const { error } = await supabase.from('members').update({ opinions_seen_at: now }).eq('user_id', userId)
    if (error) {
      console.warn('[AdminPage] 확인한 시각을 창고에 저장하지 못했어요:', error)
      setError('확인한 시각을 저장하지 못했습니다. 이 브라우저에서만 확인함으로 보입니다.')
    }
  }

  return (
    <div className="new-opinions">
      <div className="acc-links adm-actions">
        <button type="button" className="link-button" onClick={() => setShowAll((v) => !v)}>{showAll ? '새 것만 보기' : `전체 보기 (${items.length})`}</button>
        {fresh.length > 0 && <button type="button" className="link-button" onClick={markSeen}>모두 확인</button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {shown.length === 0 && <p className="muted">{showAll ? '아직 의견이 없습니다.' : '마지막으로 본 뒤에 새로 올라온 의견이 없습니다.'}</p>}
      <ul className="new-op-list">
        {shown.map((x) => {
          const place = placeOf(x.page_file, x.section_title)
          return (
            <li key={x.kind + x.id} className={isNew(x) ? 'new-op is-new' : 'new-op'}>
              <div className="new-op-meta">
                <span className={x.kind === '댓글' ? 'thread-kind' : 'thread-kind proposal'}>{x.kind}</span>
                {isNew(x) && <span className="new-dot">새</span>}
                <span className="new-op-where">{place ? place.label : x.target || '설정 제안하기'}</span>
                <span className="muted">{nameOf(x.user_id, x.nickname)} · {new Date(x.created_at).toLocaleString('ko-KR')}</span>
                {x.status && x.status !== 'new' && <span className={`state state-${x.status}`}>{STATUS_LABEL[x.status]}</span>}
              </div>
              {x.title && !x.page_file && <p className="new-op-title">{x.title}</p>}
              {x.quote && <blockquote className="thread-quote">{x.quote}</blockquote>}
              <p className="new-op-body">{x.body}</p>
              {place?.to ? <Link to={place.to} className="new-op-go">그 자리로 가기 →</Link> : <Link to="/proposals" className="new-op-go">설정 제안하기에서 보기 →</Link>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Inbox() {
  const { nameOf } = useAuth()
  const [answers, setAnswers] = useState([])
  const [proposals, setProposals] = useState([])
  const [freeAnswers, setFreeAnswers] = useState([])
  const [filter, setFilter] = useState('approved')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      supabase.from('answers').select('*').order('created_at', { ascending: false }),
      supabase.from('proposals').select('*').order('created_at', { ascending: false }),
    ])
    if (a.error || p.error) {
      console.warn('[AdminPage] 불러오지 못했어요:', a.error || p.error)
      setMessage('목록을 불러오지 못했습니다.')
      return
    }
    setAnswers(a.data || [])
    setProposals(p.data || [])
    // 자유 질문의 공식 답(창작자 답변·채택). 표가 아직 없어도 다른 목록은 보이게 따로 불러온다.
    const u = await supabase.from('user_question_answers').select('*, user_questions(target, body, character_slug)').order('created_at', { ascending: false })
    if (u.error) {
      console.warn('[AdminPage] 자유 질문 답을 불러오지 못했어요:', u.error)
      setFreeAnswers([])
      return
    }
    setFreeAnswers((u.data || []).filter((x) => x.by_creator || x.adopted_at || x.status === 'accepted'))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function setStatus(kind, id, status) {
    const { error } = await supabase.rpc('set_status', { p_kind: kind, p_id: id, p_status: status })
    if (error) {
      console.warn('[AdminPage] 상태를 바꾸지 못했어요:', error)
      setMessage(friendlyError(error))
      return
    }
    load()
  }

  async function saveNote(kind, id, note) {
    const { error } = await supabase.from(kind).update({ admin_note: note.trim() || null }).eq('id', id)
    if (error) {
      console.warn('[AdminPage] 메모를 저장하지 못했어요:', error)
      setMessage('메모를 저장하지 못했습니다.')
    }
  }

  const shownAnswers = answers.filter((a) => filter === 'all' || a.status === filter)
  const shownProposals = proposals.filter((p) => filter === 'all' || p.status === filter)
  const shownFree = freeAnswers.filter((x) => filter === 'all' || x.status === filter)
  const freeHeading = (x) => `${x.user_questions?.target || '자유 질문'} · ${x.user_questions?.body || ''}`
  const freeMark = (x) => (x.by_creator ? '창작자 답변' : '창작자 채택')
  const who = (item) => nameOf(item.user_id, item.nickname)
  const about = (item) => (item.character_slug ? ` (인물: ${characterName[item.character_slug] || item.character_slug})` : '')

  // 반영할 것들을 Claude에게 넘기기 좋게 한 덩어리 글로 모은다.
  function exportText() {
    const lines = ['# 들어온 답변과 제안', '']
    for (const a of shownAnswers) lines.push(`- [답변] ${a.question_text}${about(a)}\n  - ${who(a)}: ${a.body} (${STATUS_LABEL[a.status]})`)
    for (const x of shownFree) lines.push(`- [자유 질문] ${freeHeading(x)}\n  - ${who(x)} (${freeMark(x)}): ${x.body} (${STATUS_LABEL[x.status]})`)
    for (const p of shownProposals) lines.push(`- [제안] ${p.target} · ${p.title}${about(p)}\n  - ${who(p)}: ${p.body} (${STATUS_LABEL[p.status]})`)
    return lines.join('\n')
  }

  async function copyExport() {
    try {
      await navigator.clipboard.writeText(exportText())
      setMessage('복사했습니다. Claude에게 붙여 넣으면 검증하고 하나씩 반영해 줍니다.')
    } catch {
      setMessage('복사하지 못했습니다. 아래 글상자에서 직접 선택해서 복사해 주세요.')
    }
  }

  return (
    <div className="section-stack">
      <div className="admin-bar">
        <div className="q-people" role="group" aria-label="상태로 거르기">
          {FILTERS.map((s) => (
            <button key={s} type="button" aria-pressed={filter === s} className={filter === s ? 'q-person on' : 'q-person'} onClick={() => setFilter(s)}>
              {s === 'all' ? '전체' : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <button type="button" className="link-button" onClick={copyExport}>지금 보이는 것 복사</button>
      </div>
      {message && <p className="form-ok" role="status">{message}</p>}

      <h2 className="section-heading">답변 {shownAnswers.length}개</h2>
      {shownAnswers.map((a) => (
        <InboxItem key={a.id} kind="answers" item={a} who={who(a)} heading={`${a.question_text}${about(a)}`} onStatus={setStatus} onNote={saveNote} />
      ))}

      <h2 className="section-heading">자유 질문 답변 {shownFree.length}개</h2>
      {shownFree.map((x) => (
        <InboxItem key={x.id} kind="user_question_answers" item={x} who={`${who(x)} · ${freeMark(x)}`} heading={freeHeading(x)} onStatus={setStatus} onNote={saveNote} />
      ))}

      <h2 className="section-heading">제안 {shownProposals.length}개</h2>
      {shownProposals.map((p) => (
        <InboxItem key={p.id} kind="proposals" item={p} who={who(p)} heading={`${p.target} · ${p.title}`} onStatus={setStatus} onNote={saveNote} />
      ))}

      <details className="adm-export">
        <summary>복사용 글 보기</summary>
        <textarea className="export-box" readOnly rows={8} value={exportText()} />
      </details>
    </div>
  )
}

function InboxItem({ kind, item, who, heading, onStatus, onNote }) {
  const [note, setNote] = useState(item.admin_note || '')
  return (
    <article className="inbox-item">
      <p className="proposal-meta">{who} · {new Date(item.created_at).toLocaleString('ko-KR')}</p>
      <h3 className="proposal-title">{heading}</h3>
      <p className="proposal-body">{item.body}</p>
      <div className="status-row" role="group" aria-label="처리 상태">
        {STATUSES.map((s) => (
          <button key={s} type="button" className={item.status === s ? `state-button active state-${s}` : 'state-button'} aria-pressed={item.status === s} onClick={() => onStatus(kind, item.id, item.status === s ? 'new' : s)}>
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <label className="field" htmlFor={`note-${item.id}`}>
        <span>메모 (친구들에게도 보입니다)</span>
        <input id={`note-${item.id}`} type="text" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => onNote(kind, item.id, note)} />
      </label>
    </article>
  )
}

// 창작자 명단: 창작자 이름은 관리자만 바꿀 수 있다.
function MemberList() {
  const { members, refreshMembers } = useAuth()
  const [message, setMessage] = useState('')

  async function changeCreator(userId, creatorName) {
    const { error } = await supabase.from('members').update({ creator_name: creatorName }).eq('user_id', userId)
    if (error) {
      console.warn('[AdminPage] 창작자 이름을 바꾸지 못했어요:', error)
      setMessage('창작자 이름을 바꾸지 못했습니다.')
      return
    }
    setMessage('바꿨습니다.')
    refreshMembers()
  }

  return (
    <div>
      {members.length === 0 && <p className="muted">아직 등록한 창작자가 없습니다.</p>}
      <ul className="member-list">
        {members.map((m) => (
          <li key={m.user_id} className="member-row">
            <span>{m.display_name}</span>
            <label className="field inline-field" htmlFor={`creator-${m.user_id}`}>
              <span>창작자 이름</span>
              <select id={`creator-${m.user_id}`} value={m.creator_name} onChange={(e) => changeCreator(m.user_id, e.target.value)}>
                {!world.creators.includes(m.creator_name) && <option value={m.creator_name}>{m.creator_name}</option>}
                {world.creators.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
      {message && <p className="form-ok" role="status">{message}</p>}
    </div>
  )
}

// 검증 전 캐릭터 편집: 인물마다 파일 값 → 사이트 값을 모아 보고, Claude에게 넘길 글로 복사한다.
// 세계관 파일에 옮겨 적고 배포한 뒤 '모두 검증함'을 누르면 점이 사라진다.
function CharacterEditsReview() {
  const { bySlug, reload, loadError } = useCharacterEdits()
  const [loadedAt, setLoadedAt] = useState(() => new Date().toISOString())
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    reload().then(() => setLoadedAt(new Date().toISOString()))
  }, [reload])

  const items = Object.entries(bySlug)
    .map(([slug, history]) => {
      const c = world.characters.find((x) => x.slug === slug)
      const pending = history.filter((r) => !r.verified_at)
      if (pending.length === 0) return null
      const base = c?.editable || {}
      const overrides = overridesOf(history)
      const changes = Object.keys(overrides)
        .filter((k) => (overrides[k] || '') !== (base[k] || ''))
        .map((k) => ({ key: k, from: base[k] || '', to: overrides[k] }))
      const who = [...new Set(pending.map((r) => r.nickname))].join(', ')
      return { slug, name: c?.name || slug, changes, who, count: pending.length, last: pending[0].created_at }
    })
    .filter(Boolean)
    .sort((a, b) => b.last.localeCompare(a.last))

  function exportText() {
    const lines = ['# 사이트에서 고친 캐릭터 칸 (검증 전)', '']
    for (const it of items) {
      lines.push(`## ${it.name} (characters/${it.slug}.md) — ${it.who}`)
      if (it.changes.length === 0) lines.push('- (파일과 같은 값으로 되돌림. 고칠 것 없음)')
      for (const ch of it.changes.filter((c) => !isLongKey(c.key))) lines.push(`- ${ch.key}: ${ch.from || '(빈 줄)'} → ${ch.to || '(빈 줄)'}`)
      for (const ch of it.changes.filter((c) => isLongKey(c.key))) {
        lines.push('', `### ${longLabel(ch.key)} — 새 글 전체`, '', ch.to || '(빈 글)')
      }
      lines.push('')
    }
    return lines.join('\n')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(exportText())
      setMessage('복사했습니다. Claude에게 붙여 넣으면 세계관 파일에 옮겨 적어 줍니다.')
    } catch {
      setMessage('복사하지 못했습니다. 아래 글상자에서 직접 선택해서 복사해 주세요.')
    }
  }

  async function markVerified() {
    if (!window.confirm('세계관 파일에 옮겨 적고 배포한 뒤에 누르세요. 지금 목록을 모두 검증함으로 표시하시겠습니까?')) return
    setBusy(true)
    const { error } = await supabase.rpc('mark_character_edits_verified', { p_before: loadedAt })
    setBusy(false)
    if (error) {
      console.warn('[AdminPage] 검증함으로 표시하지 못했어요:', error)
      setMessage(friendlyError(error))
      return
    }
    await reload()
    setMessage('검증함으로 표시했습니다.')
  }

  return (
    <div className="section-stack">
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {items.length === 0 && <p className="muted">검증 전 편집이 없습니다.</p>}
      {items.length > 0 && (
        <div className="acc-links adm-actions">
          <button type="button" className="link-button" onClick={copy}>지금 보이는 것 복사</button>
          <button type="button" className="link-button" disabled={busy} onClick={markVerified}>모두 검증함</button>
        </div>
      )}
      {message && <p className="form-ok" role="status">{message}</p>}
      <ul className="new-op-list">
        {items.map((it) => (
          <li key={it.slug} className="new-op">
            <div className="new-op-meta">
              <Link to={`/characters/${it.slug}`} className="new-op-where">{it.name}</Link>
              <span className="muted">{it.who} · 저장 {it.count}번 · {new Date(it.last).toLocaleString('ko-KR')}</span>
            </div>
            {it.changes.length === 0 && <p className="muted">파일과 같은 값으로 되돌렸습니다.</p>}
            <ul className="edit-row-changes">
              {it.changes.filter((ch) => !isLongKey(ch.key)).map((ch) => (
                <li key={ch.key}>
                  <span className="edit-key">{ch.key}</span> <span className="muted">{ch.from || '(빈 줄)'}</span> → {ch.to || '(빈 줄)'}
                </li>
              ))}
            </ul>
            {it.changes.filter((ch) => isLongKey(ch.key)).map((ch) => (
              <div key={ch.key} className="edit-long">
                <span className="edit-key">{longLabel(ch.key)}</span>
                <div className="edit-long-pair">
                  <pre className="edit-long-text muted">{ch.from || '(빈 글)'}</pre>
                  <pre className="edit-long-text">{ch.to || '(빈 글)'}</pre>
                </div>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <details className="adm-export">
          <summary>복사용 글 보기</summary>
          <textarea className="export-box" readOnly rows={8} value={exportText()} />
        </details>
      )}
    </div>
  )
}

// 검증 전 사건 편집: 사건마다 바뀐 칸의 파일 글 → 사이트 글. timeline.md에 옮겨 적고 배포한 뒤 '모두 검증함'.
function EventEditsReview() {
  const { byTitle, reload } = useEventEdits()
  const [loadedAt, setLoadedAt] = useState(() => new Date().toISOString())
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    reload().then(() => setLoadedAt(new Date().toISOString()))
  }, [reload])

  const items = Object.entries(byTitle)
    .map(([title, history]) => {
      const pending = history.filter((r) => !r.verified_at)
      if (pending.length === 0) return null
      const base = baseValues(title)
      const { values, dotKeys } = editedEvent(title, history)
      const changes = [...dotKeys].map((k) => ({ key: k, from: base[k] || '', to: values[k] || '' }))
      return { title, changes, who: [...new Set(pending.map((r) => r.nickname))].join(', '), count: pending.length, last: pending[0].created_at }
    })
    .filter(Boolean)
    .sort((a, b) => b.last.localeCompare(a.last))

  async function markVerified() {
    if (!window.confirm('timeline.md에 옮겨 적고 배포한 뒤에 누르세요. 지금 사건 편집 목록을 모두 검증함으로 표시하시겠습니까?')) return
    setBusy(true)
    const { error } = await supabase.rpc('mark_event_edits_verified', { p_before: loadedAt })
    setBusy(false)
    if (error) {
      console.warn('[AdminPage] 사건 편집을 검증함으로 표시하지 못했어요:', error)
      setMessage(friendlyError(error))
      return
    }
    await reload()
    setMessage('사건 편집을 검증함으로 표시했습니다.')
  }

  return (
    <div className="section-stack adm-event-edits">
      <h3 className="section-heading">사건 편집</h3>
      {items.length === 0 && <p className="muted">검증 전 사건 편집이 없습니다.</p>}
      {items.length > 0 && (
        <div className="acc-links adm-actions">
          <button type="button" className="link-button" disabled={busy} onClick={markVerified}>사건 편집 모두 검증함</button>
        </div>
      )}
      {message && <p className="form-ok" role="status">{message}</p>}
      <ul className="new-op-list">
        {items.map((it) => (
          <li key={it.title} className="new-op">
            <div className="new-op-meta">
              <Link to={`/events?s=${encodeURIComponent(it.title)}`} className="new-op-where">사건 · {it.title}</Link>
              <span className="muted">{it.who} · 저장 {it.count}번 · {new Date(it.last).toLocaleString('ko-KR')}</span>
            </div>
            {it.changes.length === 0 && <p className="muted">파일과 같은 값으로 되돌렸습니다.</p>}
            {it.changes.map((ch) => (
              <div key={ch.key} className="edit-long">
                <span className="edit-key">{ch.key}</span>
                <div className="edit-long-pair">
                  <pre className="edit-long-text muted">{ch.from || '(빈 칸)'}</pre>
                  <pre className="edit-long-text">{ch.to || '(빈 칸)'}</pre>
                </div>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}

// 사이트에서 만든 사건·지운 사건·바꾼 순서 (정리 전). 정리 때 Claude가 timeline.md에 옮기고 배포한 뒤 '사건 파일에 옮김'으로 표시한다.
// (supabase/site_events.sql)
// 인물 목록 무리: 확인 전 줄(새 무리·바뀐 이름·지운 무리). supabase/character_groups.sql
function CharacterGroupsReview() {
  const [loadedAt] = useState(() => new Date().toISOString())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const rows = unfiledGroups()
  if (rows.length === 0) return null

  async function markFiled() {
    if (!window.confirm('무리에 맞춰 characters/_index.md 등을 고치고 배포까지 마쳤나요?')) return
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc('mark_character_groups_filed', { p_before: loadedAt })
    setBusy(false)
    if (err) {
      console.warn('[AdminPage] 무리를 확인함으로 표시하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setMsg(`${data ?? 0}개를 확인함으로 표시했습니다. 새로고침하면 목록에서 사라집니다.`)
  }

  return (
    <section className="section-stack admin-site-characters">
      <h2>인물 목록 무리·하위 유파 {rows.length}</h2>
      <ul className="removed-list">
        {rows.map((g) => (
          <li key={g.key}>
            <strong>{g.label}</strong>
            <span className="muted">
              {g.parent ? `${g.parent}의 하위 유파 · ` : ''}
              {g.removed_at ? '지움' : g.builtin ? `처음 이름 '${g.key}' · 고침` : g.label !== g.key ? `새로 만듦 · 처음 이름 '${g.key}'` : '새로 만듦'}
              {g.description ? ` · 설명: ${g.description}` : ''}
              {' · '}{when(g.updated_at)} · {g.nickname}님
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
      {msg && <p className="muted">{msg}</p>}
      <button type="button" className="button" onClick={markFiled} disabled={busy}>{busy ? '표시하는 중…' : '무리 확인함으로 표시'}</button>
    </section>
  )
}

function SiteEventsReview() {
  const [loadedAt] = useState(() => new Date().toISOString())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  if (siteCreatedEvents.length === 0 && removedEvents.length === 0 && changedOrders.length === 0) return null

  async function markFiled() {
    if (!window.confirm('새 사건·순서는 timeline.md에 옮기고, 지운 사건은 timeline.md에서 지운 뒤 배포까지 마쳤나요?\n지운 사건은 이 뒤로 되살릴 수 없습니다.')) return
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc('mark_site_events_filed', { p_before: loadedAt })
    setBusy(false)
    if (err) {
      console.warn('[AdminPage] 사건을 파일에 옮김으로 표시하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setMsg(`${data ?? 0}개를 파일에 옮김으로 표시했습니다. 새로고침하면 목록에서 사라집니다.`)
  }

  return (
    <section className="section-stack admin-site-characters">
      <h2>사이트에서 만든·지운 사건, 바꾼 순서</h2>
      {siteCreatedEvents.length > 0 && (
        <>
          <h3>새 사건 {siteCreatedEvents.length}</h3>
          <ul className="removed-list">
            {siteCreatedEvents.map((ev) => (
              <li key={ev.title}>
                <Link to={`/events?s=${encodeURIComponent(ev.title)}`}><strong>{ev.title}</strong></Link>
                <span className="muted">{ev.kind === 'history' ? '세계 역사' : '세션 사건'} · {when(ev.createdAt)}에 {ev.nickname}님이 만듦</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {changedOrders.length > 0 && (
        <>
          <h3>바뀐 순서</h3>
          <ul className="removed-list">
            {changedOrders.map((o) => (
              <li key={o.kind}>
                <strong>{o.kind === '순서' ? '연표 순서' : '세계 역사'}</strong>
                <span className="muted">{when(o.createdAt)} · {o.titles.join(' → ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {removedEvents.length > 0 && (
        <>
          <h3>지운 사건 {removedEvents.length}</h3>
          <RemovedEvents />
        </>
      )}
      <div>
        <button type="button" className="button" onClick={markFiled} disabled={busy}>{busy ? '표시하는 중…' : '사건 파일에 옮김으로 표시'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {msg && <p className="form-ok" role="status">{msg}</p>}
    </section>
  )
}

// 사이트에서 만든 인물·지운 인물 (정리 전). 정리 때 Claude가 인물 파일을 만들거나 지우고 배포한 뒤 '파일에 옮김'으로 표시한다.
// (supabase/site_characters.sql)
const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '')
function SiteCharactersReview() {
  // 이 화면을 불러온 때. 표시는 이 때까지 들어온 것만 한다.
  const [loadedAt] = useState(() => new Date().toISOString())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  if (siteCreatedCharacters.length === 0 && removedCharacters.length === 0) return null

  async function markFiled() {
    if (!window.confirm('새 인물은 인물 파일을 만들고, 지운 인물은 인물 파일을 지운 뒤 배포까지 마쳤나요?\n지운 인물은 이 뒤로 되살릴 수 없습니다.')) return
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc('mark_site_characters_filed', { p_before: loadedAt })
    setBusy(false)
    if (err) {
      console.warn('[AdminPage] 파일에 옮김으로 표시하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setMsg(`${data ?? 0}개를 파일에 옮김으로 표시했습니다. 새로고침하면 목록에서 사라집니다.`)
  }

  return (
    <section className="section-stack admin-site-characters">
      <h2>사이트에서 만든·지운 인물</h2>
      {siteCreatedCharacters.length > 0 && (
        <>
          <h3>새 인물 {siteCreatedCharacters.length}</h3>
          <ul className="removed-list">
            {siteCreatedCharacters.map((c) => (
              <li key={c.slug}>
                <Link to={`/characters/${c.slug}`}><strong>{c.name}</strong></Link>
                <span className="muted">{c.creatorName} · {when(c.createdAt)}에 {c.nickname}님이 만듦 · 파일 이름 {c.slug}.md</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {removedCharacters.length > 0 && (
        <>
          <h3>지운 인물 {removedCharacters.length}</h3>
          <RemovedCharacters />
        </>
      )}
      <div>
        <button type="button" className="button" onClick={markFiled} disabled={busy}>{busy ? '표시하는 중…' : '파일에 옮김으로 표시'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {msg && <p className="form-ok" role="status">{msg}</p>}
    </section>
  )
}
