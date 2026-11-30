import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import world, { placeOf } from '../lib/world.js'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'

const STATUSES = ['approved', 'rejected', 'accepted']
const FILTERS = ['approved', 'new', 'accepted', 'rejected', 'all']

const characterName = Object.fromEntries(world.characters.map((c) => [c.slug, c.name]))

export default function AdminPage() {
  const { ready, session, isAdmin } = useAuth()

  return (
    <section className="page">
      <h1 className="page-title">관리</h1>
      <p className="muted">
        관리자 전용 화면이에요. 창작자가 승인한 답변과 제안을 모아 보고, Claude와 검증해서 세계관 파일에 적은 뒤 반영됨으로 표시해요.
      </p>
      {!supabase && <Notice title="창고를 연결한 뒤에 열려요">.env.local에 창고 주소와 공개용 열쇠를 넣으면 쓸 수 있어요.</Notice>}
      {supabase && !ready && <p className="muted">확인하는 중…</p>}
      {supabase && ready && !session && (
        <Notice title="먼저 로그인해 주세요">
          <Link to="/account">계정 페이지</Link>에서 로그인하면 이 화면이 열려요.
        </Notice>
      )}
      {supabase && session && !isAdmin && (
        <Notice title="관리자 계정이 아니에요">
          이 계정은 관리자로 등록되어 있지 않아요. schema.sql 맨 아래의 관리자 등록 줄을 실행했는지 확인해 주세요.
        </Notice>
      )}
      {supabase && session && isAdmin && (
        <>
          <NewOpinions />
          <Inbox />
          <MemberList />
        </>
      )}
    </section>
  )
}

const SEEN_KEY = 'trpg-admin-seen-at'

// 새 의견: 항목에 달린 댓글과 수정 제안을 최신순으로 모으고, 어디에 달렸는지와 그 자리로 가는 링크를 보여 준다.
function NewOpinions() {
  const { nameOf } = useAuth()
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [seenAt, setSeenAt] = useState(() => localStorage.getItem(SEEN_KEY) || '')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    ;(async () => {
      const [c, p] = await Promise.all([
        supabase.from('section_comments').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('proposals').select('*').order('created_at', { ascending: false }).limit(100),
      ])
      if (c.error || p.error) {
        console.warn('[AdminPage] 새 의견을 불러오지 못했어요:', c.error || p.error)
        setError('새 의견을 불러오지 못했어요.')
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

  function markSeen() {
    const now = new Date().toISOString()
    localStorage.setItem(SEEN_KEY, now)
    setSeenAt(now)
  }

  return (
    <article className="panel new-opinions">
      <header className="new-op-head">
        <h2 className="panel-title">새 의견 <span className="count">{fresh.length}</span></h2>
        <div className="form-actions">
          <button type="button" className="button" onClick={() => setShowAll((v) => !v)}>{showAll ? '새 것만 보기' : `전체 보기 (${items.length})`}</button>
          {fresh.length > 0 && <button type="button" className="button" onClick={markSeen}>모두 봤어요</button>}
        </div>
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}
      {shown.length === 0 && <p className="muted">{showAll ? '아직 의견이 없어요.' : '마지막으로 본 뒤에 새로 올라온 의견이 없어요.'}</p>}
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
    </article>
  )
}

function Inbox() {
  const { nameOf } = useAuth()
  const [answers, setAnswers] = useState([])
  const [proposals, setProposals] = useState([])
  const [filter, setFilter] = useState('approved')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      supabase.from('answers').select('*').order('created_at', { ascending: false }),
      supabase.from('proposals').select('*').order('created_at', { ascending: false }),
    ])
    if (a.error || p.error) {
      console.warn('[AdminPage] 불러오지 못했어요:', a.error || p.error)
      setMessage('목록을 불러오지 못했어요.')
      return
    }
    setAnswers(a.data || [])
    setProposals(p.data || [])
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
      setMessage('메모를 저장하지 못했어요.')
    }
  }

  const shownAnswers = answers.filter((a) => filter === 'all' || a.status === filter)
  const shownProposals = proposals.filter((p) => filter === 'all' || p.status === filter)
  const who = (item) => nameOf(item.user_id, item.nickname)
  const about = (item) => (item.character_slug ? ` (인물: ${characterName[item.character_slug] || item.character_slug})` : '')

  // 반영할 것들을 Claude에게 넘기기 좋게 한 덩어리 글로 모은다.
  function exportText() {
    const lines = ['# 들어온 답변과 제안', '']
    for (const a of shownAnswers) lines.push(`- [답변] ${a.question_text}${about(a)}\n  - ${who(a)}: ${a.body} (${STATUS_LABEL[a.status]})`)
    for (const p of shownProposals) lines.push(`- [제안] ${p.target} · ${p.title}${about(p)}\n  - ${who(p)}: ${p.body} (${STATUS_LABEL[p.status]})`)
    return lines.join('\n')
  }

  async function copyExport() {
    try {
      await navigator.clipboard.writeText(exportText())
      setMessage('복사했어요. Claude에게 붙여 넣으면 검증하고 하나씩 반영해 줄 거예요.')
    } catch {
      setMessage('복사하지 못했어요. 아래 글상자에서 직접 선택해서 복사해 주세요.')
    }
  }

  return (
    <div className="section-stack">
      <div className="admin-bar">
        <div className="map-tabs" role="tablist" aria-label="상태로 거르기">
          {FILTERS.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={filter === s} className={filter === s ? 'map-tab active' : 'map-tab'} onClick={() => setFilter(s)}>
              {s === 'all' ? '전체' : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="form-actions">
          <button type="button" className="button" onClick={copyExport}>지금 보이는 것 복사</button>
        </div>
      </div>
      {message && <p className="form-ok" role="status">{message}</p>}

      <h2 className="section-heading">답변 {shownAnswers.length}개</h2>
      {shownAnswers.map((a) => (
        <InboxItem key={a.id} kind="answers" item={a} who={who(a)} heading={`${a.question_text}${about(a)}`} onStatus={setStatus} onNote={saveNote} />
      ))}

      <h2 className="section-heading">제안 {shownProposals.length}개</h2>
      {shownProposals.map((p) => (
        <InboxItem key={p.id} kind="proposals" item={p} who={who(p)} heading={`${p.target} · ${p.title}`} onStatus={setStatus} onNote={saveNote} />
      ))}

      <details className="panel">
        <summary>복사용 글 보기</summary>
        <textarea className="export-box" readOnly rows={8} value={exportText()} />
      </details>
    </div>
  )
}

function InboxItem({ kind, item, who, heading, onStatus, onNote }) {
  const [note, setNote] = useState(item.admin_note || '')
  return (
    <article className="panel inbox-item">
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
        <span>메모 (친구들에게도 보여요)</span>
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
      setMessage('창작자 이름을 바꾸지 못했어요.')
      return
    }
    setMessage('바꿨어요.')
    refreshMembers()
  }

  return (
    <article className="panel">
      <h2 className="panel-title">창작자 명단 {members.length}명</h2>
      {members.length === 0 && <p className="muted">아직 등록한 창작자가 없어요.</p>}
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
    </article>
  )
}
