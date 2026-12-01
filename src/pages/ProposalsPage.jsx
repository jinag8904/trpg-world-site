import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import world from '../lib/world.js'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'
import StatusControls from '../components/StatusControls.jsx'

const TARGET_KINDS = ['인물', '세력', '장소', '사건', '능력·기술', '종족', '그 밖']

export default function ProposalsPage() {
  const { member } = useAuth()
  const location = useLocation()
  const [proposals, setProposals] = useState([])
  const [comments, setComments] = useState({})
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    if (!supabase) return
    const [p, c] = await Promise.all([
      supabase.from('proposals').select('*').order('created_at', { ascending: false }),
      supabase.from('comments').select('*').order('created_at'),
    ])
    if (p.error || c.error) {
      console.warn('[ProposalsPage] 불러오지 못했어요:', p.error || c.error)
      setLoadError('제안을 불러오지 못했어요. 잠시 뒤에 새로고침해 주세요.')
      return
    }
    const grouped = {}
    for (const row of c.data || []) (grouped[row.proposal_id] ||= []).push(row)
    setProposals(p.data || [])
    setComments(grouped)
    setLoadError('')
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <section className="page">
      <h1 className="page-title">설정 제안하기</h1>
      <p className="muted">설정을 고치거나 새로 더하고 싶을 때 남기는 곳이에요. 제안마다 아래에서 다 같이 토론할 수 있어요.</p>
      {!supabase && <Notice title="제안과 토론은 아직 준비 중이에요">지금은 진행 방식만 볼 수 있어요.</Notice>}

      <article className="panel">
        <h2 className="panel-title">이렇게 진행돼요</h2>
        <ol className="steps">
          <li><strong>제안</strong> 고치거나 더하고 싶은 설정과 이유를 적어요.</li>
          <li><strong>토론</strong> 다른 친구들이 댓글로 의견을 나눠요.</li>
          <li><strong>승인</strong> 인물에 대한 제안은 그 인물의 창작자가, 세계 전체에 대한 제안은 관리자가 승인해요.</li>
          <li><strong>검증과 반영</strong> 관리자가 기존 설정과 부딪히지 않는지 확인하고, 공식 설정에 넣은 뒤 반영됨으로 표시해요.</li>
        </ol>
      </article>

      {supabase && member && <ProposalForm onSubmitted={load} />}
      {supabase && !member && (
        <Notice title="로그인하면 제안할 수 있어요">
          <Link to="/account" state={{ back: location.pathname + location.search }}>로그인하고 창작자로 등록</Link>하면 제안과 댓글을 남길 수 있어요.
        </Notice>
      )}
      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      {supabase && (
        <div className="section-stack">
          {/* 반영된 제안은 진행 중인 것과 섞이지 않게 아래에 접어 둔다. */}
          <h2 className="section-heading">진행 중인 제안 {proposals.filter((p) => p.status !== 'accepted').length}개</h2>
          {proposals.filter((p) => p.status !== 'accepted').length === 0 && <p className="muted">지금 진행 중인 제안이 없어요.</p>}
          {proposals.filter((p) => p.status !== 'accepted').map((p) => (
            <ProposalCard key={p.id} proposal={p} comments={comments[p.id] || []} onChanged={load} />
          ))}
          {proposals.some((p) => p.status === 'accepted') && (
            <details className="panel thread-done">
              <summary>반영된 제안 {proposals.filter((p) => p.status === 'accepted').length}개</summary>
              <div className="section-stack">
                {proposals.filter((p) => p.status === 'accepted').map((p) => (
                  <ProposalCard key={p.id} proposal={p} comments={comments[p.id] || []} onChanged={load} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  )
}

function ProposalForm({ onSubmitted }) {
  const [kind, setKind] = useState(TARGET_KINDS[0])
  const [slug, setSlug] = useState('')
  const [targetName, setTargetName] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const isCharacter = kind === '인물'

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    if (isCharacter && !slug) return setError('어느 인물에 대한 제안인지 골라 주세요.')
    if (!title.trim()) return setError('제목을 적어 주세요.')
    if (!body.trim()) return setError('제안 내용을 적어 주세요.')
    setSaving(true)
    setError('')
    const character = world.characters.find((c) => c.slug === slug)
    const name = isCharacter ? character?.name : targetName.trim()
    const target = name ? `${kind} · ${name}` : kind
    const { error: err } = await supabase.rpc('submit_proposal', {
      p_target: target,
      p_title: title,
      p_body: body,
      p_character_slug: isCharacter ? slug : null,
    })
    setSaving(false)
    if (err) {
      console.warn('[ProposalForm] 제안을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setTitle('')
    setBody('')
    setTargetName('')
    setDone(true)
    onSubmitted?.()
  }

  return (
    <form className="panel form-panel" onSubmit={submit}>
      <h2 className="panel-title">제안하기</h2>
      <div className="form-row">
        <label className="field" htmlFor="prop-kind">
          <span>무엇에 대한 제안인가요</span>
          <select id="prop-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {TARGET_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        {isCharacter ? (
          <label className="field" htmlFor="prop-char">
            <span>인물</span>
            <select id="prop-char" value={slug} onChange={(e) => setSlug(e.target.value)}>
              <option value="">고르기</option>
              {world.characters.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
        ) : (
          <label className="field" htmlFor="prop-target">
            <span>이름 (선택)</span>
            <input id="prop-target" type="text" maxLength={80} value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="예: 하스바 닌군" />
          </label>
        )}
      </div>
      <label className="field" htmlFor="prop-title">
        <span>제목</span>
        <input id="prop-title" type="text" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="한 줄로 요약해 주세요" />
      </label>
      <label className="field" htmlFor="prop-body">
        <span>내용과 이유</span>
        <textarea id="prop-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-ok" role="status">제안을 남겼어요. 아래 목록에서 토론할 수 있어요.</p>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>{saving ? '내는 중…' : '제안 내기'}</button>
      </div>
    </form>
  )
}

function ProposalCard({ proposal, comments, onChanged }) {
  const { member, nameOf } = useAuth()
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const fieldId = `cmt-${proposal.id.slice(0, 8)}`

  async function submit(e) {
    e.preventDefault()
    if (!body.trim()) return setError('댓글을 적어 주세요.')
    setSaving(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_comment', { p_proposal_id: proposal.id, p_body: body })
    setSaving(false)
    if (err) {
      console.warn('[ProposalCard] 댓글을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setBody('')
    onChanged?.()
  }

  return (
    <article className="panel proposal">
      <header className="proposal-head">
        <span className="tag">{proposal.target}</span>
        <span className={`state state-${proposal.status}`}>{STATUS_LABEL[proposal.status] || proposal.status}</span>
      </header>
      <h3 className="proposal-title">{proposal.title}</h3>
      <p className="proposal-meta">{nameOf(proposal.user_id, proposal.nickname)} · {new Date(proposal.created_at).toLocaleDateString('ko-KR')}</p>
      <p className="proposal-body">{proposal.body}</p>
      {proposal.admin_note && <p className="admin-note">관리자 메모: {proposal.admin_note}</p>}
      <StatusControls kind="proposals" item={proposal} onChanged={onChanged} />

      <div className="thread">
        <p className="thread-title">토론 {comments.length}</p>
        {comments.map((c) => (
          <div key={c.id} className="comment">
            <span className="answer-who">{nameOf(c.user_id, c.nickname)}</span>
            <span className="answer-body">{c.body}</span>
          </div>
        ))}
        {member && !open && (
          <button type="button" className="link-button" onClick={() => setOpen(true)}>댓글 달기</button>
        )}
        {member && open && (
          <form className="mini-form" onSubmit={submit}>
            <label className="field" htmlFor={fieldId}>
              <span>{member.display_name}의 댓글</span>
              <textarea id={fieldId} rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="submit" className="button primary" disabled={saving}>{saving ? '다는 중…' : '댓글 달기'}</button>
              <button type="button" className="button" onClick={() => setOpen(false)}>닫기</button>
            </div>
          </form>
        )}
      </div>
    </article>
  )
}
