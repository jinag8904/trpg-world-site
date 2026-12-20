import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import world from '../lib/world.js'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'
import StatusControls from '../components/StatusControls.jsx'
import CharacterPicker from '../components/CharacterPicker.jsx'
import EditableText from '../components/EditableText.jsx'

const TARGET_KINDS = ['인물', '새 캐릭터', '세력', '장소', '사건', '능력·기술', '종족', '그 밖']

export default function ProposalsPage() {
  const { member } = useAuth()
  const location = useLocation()
  const [proposals, setProposals] = useState([])
  const [comments, setComments] = useState({})
  const [loadError, setLoadError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const [p, c] = await Promise.all([
      supabase.from('proposals').select('*').order('created_at', { ascending: false }),
      supabase.from('comments').select('*').order('created_at'),
    ])
    if (p.error || c.error) {
      console.warn('[ProposalsPage] 불러오지 못했어요:', p.error || c.error)
      setLoadError('제안을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.')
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
      {!supabase && <Notice title="제안과 토론은 아직 준비 중입니다">지금은 진행 방식만 볼 수 있습니다.</Notice>}

      {/* 제안 쓰는 칸은 '제안하기' 단추를 눌러야 펼쳐진다. */}
      {supabase && member && !formOpen && (
        <div className="uq-open">
          {submitted && <p className="form-ok" role="status">제안을 남겼습니다. 아래 목록에서 토론할 수 있습니다.</p>}
          <button type="button" className="button answer-open" onClick={() => { setFormOpen(true); setSubmitted(false) }}>제안하기</button>
        </div>
      )}
      {supabase && member && formOpen && (
        <ProposalForm
          onSubmitted={() => { setFormOpen(false); setSubmitted(true); load() }}
          onClose={() => setFormOpen(false)}
        />
      )}
      {supabase && !member && (
        <p className="login-line">
          <Link to="/account" state={{ back: location.pathname + location.search }}>로그인</Link> 후 제안과 댓글을 남길 수 있습니다.
        </p>
      )}
      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      {supabase && (
        <div className="section-stack">
          {/* 반영된 제안은 진행 중인 것과 섞이지 않게 아래에 접어 둔다. */}
          <h2 className="section-heading">진행 중인 제안 {proposals.filter((p) => p.status !== 'accepted').length}개</h2>
          {proposals.filter((p) => p.status !== 'accepted').length === 0 && <p className="muted">진행 중인 제안이 없습니다.</p>}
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

function ProposalForm({ onSubmitted, onClose }) {
  const [kind, setKind] = useState(TARGET_KINDS[0])
  const [slug, setSlug] = useState('')
  const [targetName, setTargetName] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const isCharacter = kind === '인물'
  const isNewCharacter = kind === '새 캐릭터'

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    if (isCharacter && !slug) return setError('어느 인물에 대한 제안인지 골라 주세요.')
    if (isNewCharacter && !targetName.trim()) return setError('새 캐릭터의 이름을 적어 주세요.')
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
          <span>제안 대상</span>
          <select id="prop-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {TARGET_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        {isCharacter ? (
          <label className="field" htmlFor="prop-char">
            <span>인물</span>
            <CharacterPicker id="prop-char" ariaLabel="인물" value={slug} onChange={setSlug} />
          </label>
        ) : (
          <label className="field" htmlFor="prop-target">
            <span>{isNewCharacter ? '캐릭터 이름' : '이름 (선택)'}</span>
            <input id="prop-target" type="text" maxLength={80} value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder={isNewCharacter ? '예: 한동우' : '예: 하스바 닌군'} />
          </label>
        )}
      </div>
      <label className="field" htmlFor="prop-title">
        <span>제목</span>
        <input id="prop-title" type="text" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="한 줄 요약" />
      </label>
      <label className="field" htmlFor="prop-body">
        <span>{isNewCharacter ? '캐릭터 정보 (소속, 외모, 성격, 배경 등 아는 만큼)' : '내용과 이유'}</span>
        <textarea id="prop-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-ok" role="status">제안을 남겼습니다. 아래 목록에서 토론할 수 있습니다.</p>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>{saving ? '내는 중…' : '제안 내기'}</button>
        <button type="button" className="button" onClick={onClose}>닫기</button>
      </div>
    </form>
  )
}

function ProposalCard({ proposal, comments, onChanged }) {
  const { member, nameOf, userId } = useAuth()
  const [editingProposal, setEditingProposal] = useState(false)
  // 처리 전(새 의견)인 내 제안만 수정·삭제할 수 있다.
  const canChange = Boolean(userId) && proposal.user_id === userId && proposal.status === 'new'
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
      {!editingProposal && <h3 className="proposal-title">{proposal.title}</h3>}
      <p className="proposal-meta">
        {nameOf(proposal.user_id, proposal.nickname)} · {new Date(proposal.created_at).toLocaleDateString('ko-KR')} · {proposal.target}
        {proposal.status !== 'new' && <> · <span className={`proposal-state state-${proposal.status}`}>{STATUS_LABEL[proposal.status] || proposal.status}</span></>}
      </p>
      <EditableText
        text={proposal.body}
        title={proposal.title}
        textClass="proposal-body"
        label="제안 수정"
        maxLength={4000}
        canEdit={canChange}
        canDelete={canChange}
        onEditingChange={setEditingProposal}
        onSave={(body, title) => supabase.rpc('update_my_proposal', { p_id: proposal.id, p_body: body, p_title: title })}
        onDelete={() => supabase.rpc('delete_my_proposal', { p_id: proposal.id })}
        deleteConfirm={comments.length ? '이 제안을 삭제하시겠습니까? 달린 댓글도 함께 지워지고, 되돌릴 수 없습니다.' : '이 제안을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.'}
        onSaved={onChanged}
      />
      {proposal.admin_note && <p className="admin-note">관리자 메모: {proposal.admin_note}</p>}
      <StatusControls kind="proposals" item={proposal} onChanged={onChanged} />

      <div className="thread">
        <p className="thread-title">토론 {comments.length}</p>
        {comments.map((c) => (
          <div key={c.id} className="comment">
            <span className="answer-who">{nameOf(c.user_id, c.nickname)}</span>
            <EditableText
              text={c.body}
              textClass="answer-body"
              label="댓글 수정"
              maxLength={1000}
              canEdit={Boolean(userId) && c.user_id === userId}
              canDelete={Boolean(userId) && c.user_id === userId}
              onSave={(body) => supabase.rpc('update_my_comment', { p_id: c.id, p_body: body })}
              onDelete={() => supabase.rpc('delete_my_comment', { p_id: c.id })}
              deleteConfirm="이 댓글을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다."
              onSaved={onChanged}
            />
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
