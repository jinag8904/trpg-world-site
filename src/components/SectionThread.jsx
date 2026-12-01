// 뷰 페이지의 항목(## 제목)마다 붙는 의견 버튼과 의견 목록.
// 페이지 하나에 ThreadProvider를 한 번 두면, 그 안의 SectionThread들이 같은 데이터를 나눠 쓴다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import StatusControls from './StatusControls.jsx'

const ThreadContext = createContext(null)

export function ThreadProvider({ pageFile, children }) {
  const [comments, setComments] = useState([])
  const [proposals, setProposals] = useState([])
  const [loadError, setLoadError] = useState('')
  // 문장을 드래그해 "이 부분에 의견"을 누르면, 그 항목의 SectionThread가 이 요청을 보고 열린다.
  const [quoteReq, setQuoteReq] = useState(null)
  const requestQuote = useCallback((section, text) => setQuoteReq({ section, text, at: Date.now() }), [])

  const reload = useCallback(async () => {
    if (!supabase || !pageFile) return
    const [c, p] = await Promise.all([
      supabase.from('section_comments').select('*').eq('page_file', pageFile).order('created_at'),
      supabase.from('proposals').select('*').eq('page_file', pageFile).order('created_at'),
    ])
    if (c.error || p.error) {
      console.warn('[ThreadProvider] 의견을 불러오지 못했어요:', c.error || p.error)
      setLoadError('의견을 불러오지 못했어요.')
      return
    }
    setComments(c.data || [])
    setProposals(p.data || [])
    setLoadError('')
  }, [pageFile])

  useEffect(() => {
    reload()
  }, [reload])

  const value = useMemo(
    () => ({ pageFile, comments, proposals, reload, loadError, quoteReq, requestQuote }),
    [pageFile, comments, proposals, reload, loadError, quoteReq, requestQuote],
  )
  return (
    <ThreadContext.Provider value={value}>
      {children}
      {supabase && <SelectionPopover onPick={requestQuote} />}
    </ThreadContext.Provider>
  )
}

const QUOTE_MAX = 500

// 항목(data-thread-section이 붙은 곳) 안의 글을 드래그하면 그 근처에 작은 버튼을 띄운다.
function SelectionPopover({ onPick }) {
  const [pick, setPick] = useState(null)

  useEffect(() => {
    function check() {
      const sel = window.getSelection()
      const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : ''
      if (!sel || sel.isCollapsed || text.length < 2) return setPick(null)
      const holderOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-thread-section]')
      const a = holderOf(sel.anchorNode)
      const b = holderOf(sel.focusNode)
      const inForm = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.thread-panel, textarea, input')
      if (!a || a !== b || inForm(sel.anchorNode)) return setPick(null)
      const rect = sel.getRangeAt(0).getBoundingClientRect()
      setPick({
        section: a.getAttribute('data-thread-section'),
        text: text.length > QUOTE_MAX ? `${text.slice(0, QUOTE_MAX - 1)}…` : text,
        x: Math.min(Math.max(rect.left + rect.width / 2, 90), window.innerWidth - 90),
        y: rect.bottom + 8,
      })
    }
    const later = () => setTimeout(check, 0)
    const hide = () => setPick(null)
    document.addEventListener('mouseup', later)
    document.addEventListener('keyup', later)
    document.addEventListener('touchend', later)
    window.addEventListener('scroll', hide, true)
    return () => {
      document.removeEventListener('mouseup', later)
      document.removeEventListener('keyup', later)
      document.removeEventListener('touchend', later)
      window.removeEventListener('scroll', hide, true)
    }
  }, [])

  if (!pick) return null
  return (
    <button
      type="button"
      className="quote-pop"
      style={{ left: pick.x, top: pick.y }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onPick(pick.section, pick.text)
        window.getSelection()?.removeAllRanges()
        setPick(null)
      }}
    >
      💬 이 부분에 의견
    </button>
  )
}

function useThreads() {
  return useContext(ThreadContext)
}

// 항목 하나의 의견 목록. 섞어서 쓴 순서대로 보여 준다.
function itemsFor(ctx, sectionTitle) {
  if (!ctx) return []
  return [
    ...ctx.comments.filter((c) => c.section_title === sectionTitle).map((c) => ({ ...c, kind: 'comment' })),
    ...ctx.proposals.filter((p) => p.section_title === sectionTitle).map((p) => ({ ...p, kind: 'proposal' })),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

// sectionTitle: 항목 제목 / targetLabel: 제안함에 보일 대상 이름 / characterSlug: 인물 페이지면 그 인물(창작자가 승인할 수 있게)
export default function SectionThread({ sectionTitle, targetLabel, characterSlug = null }) {
  const ctx = useThreads()
  const [open, setOpen] = useState(false)
  const [quote, setQuote] = useState('')
  const panelRef = useRef(null)
  const req = ctx?.quoteReq

  // 드래그한 문장이 이 항목 것이면 패널을 열고 인용을 채운다.
  useEffect(() => {
    if (!req || req.section !== sectionTitle) return
    setOpen(true)
    setQuote(req.text)
    setTimeout(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      panelRef.current?.querySelector('textarea')?.focus()
    }, 50)
  }, [req, sectionTitle])

  if (!supabase || !ctx) return null
  // 반영된 수정 제안은 진행 중인 것처럼 보이지 않게, 개수에서 빼고 아래에 접어 둔다.
  const all = itemsFor(ctx, sectionTitle)
  const done = all.filter((it) => it.kind === 'proposal' && it.status === 'accepted')
  const items = all.filter((it) => !done.includes(it))

  return (
    <div className="thread-wrap">
      <button
        type="button"
        className={items.length ? 'thread-toggle has' : 'thread-toggle'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        💬 {items.length ? `의견 ${items.length}` : '의견 남기기'}
      </button>
      {open && (
        <div className="thread-panel" ref={panelRef}>
          {ctx.loadError && <p className="form-error" role="alert">{ctx.loadError}</p>}
          {items.length > 0 && (
            <ul className="thread-list">
              {items.map((it) => <ThreadItem key={it.kind + it.id} item={it} onChanged={ctx.reload} />)}
            </ul>
          )}
          {done.length > 0 && (
            <details className="thread-done">
              <summary>반영된 의견 {done.length}개</summary>
              <ul className="thread-list">
                {done.map((it) => <ThreadItem key={it.kind + it.id} item={it} onChanged={ctx.reload} />)}
              </ul>
            </details>
          )}
          <ThreadForm sectionTitle={sectionTitle} targetLabel={targetLabel} characterSlug={characterSlug} quote={quote} onClearQuote={() => setQuote('')} onDone={() => { setQuote(''); ctx.reload() }} />
        </div>
      )}
    </div>
  )
}

function ThreadItem({ item, onChanged }) {
  const { userId, nameOf } = useAuth()
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(item.body)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = Boolean(userId) && item.user_id === userId
  const isComment = item.kind === 'comment'

  async function run(fn, args) {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc(fn, args)
    setBusy(false)
    if (err) {
      console.warn(`[ThreadItem] ${fn} 실패:`, err)
      setError(friendlyError(err))
      return false
    }
    onChanged?.()
    return true
  }

  async function save(e) {
    e.preventDefault()
    if (!body.trim()) return setError('내용을 적어 주세요.')
    if (await run('update_my_section_comment', { p_id: item.id, p_body: body })) setEditing(false)
  }

  async function remove() {
    if (!window.confirm('이 댓글을 삭제할까요? 삭제하면 되돌릴 수 없어요.')) return
    await run('delete_my_section_comment', { p_id: item.id })
  }

  return (
    <li className={mine ? 'answer-item thread-item mine' : 'answer-item thread-item'}>
      <div className="answer-head">
        <span>
          <span className={isComment ? 'thread-kind' : 'thread-kind proposal'}>{isComment ? '댓글' : '수정 제안'}</span>
          <span className="answer-who">{nameOf(item.user_id, item.nickname)}</span>
          {mine && <span className="answer-me"> (나)</span>}
        </span>
        {!isComment && item.status !== 'new' && <span className={`state state-${item.status}`}>{STATUS_LABEL[item.status]}</span>}
      </div>
      {item.quote && <blockquote className="thread-quote">{item.quote}</blockquote>}
      {editing ? (
        <form className="answer-edit" onSubmit={save}>
          <textarea rows={3} maxLength={2000} value={body} aria-label="댓글 수정" onChange={(e) => setBody(e.target.value)} />
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
            <button type="button" className="button" onClick={() => { setEditing(false); setBody(item.body); setError('') }}>취소</button>
          </div>
        </form>
      ) : (
        <p className="answer-body">{item.body}</p>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="answer-foot">
        {isComment && mine && !editing ? (
          <span className="answer-actions">
            <button type="button" className="link-button" onClick={() => setEditing(true)} disabled={busy}>수정</button>
            <button type="button" className="link-button danger" onClick={remove} disabled={busy}>삭제</button>
          </span>
        ) : (
          <span />
        )}
        {!isComment && <StatusControls kind="proposals" item={item} onChanged={onChanged} />}
      </div>
    </li>
  )
}

function ThreadForm({ sectionTitle, targetLabel, characterSlug, quote, onClearQuote, onDone }) {
  const { member } = useAuth()
  const ctx = useThreads()
  const location = useLocation()
  const [kind, setKind] = useState('comment')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState('')

  if (!member) {
    return <Link className="button answer-open" to="/account" state={{ back: location.pathname + location.search }}>로그인하고 의견 남기기</Link>
  }

  async function submit(e) {
    e.preventDefault()
    setDone('')
    if (!body.trim()) return setError('내용을 적어 주세요.')
    setSaving(true)
    setError('')
    const { error: err } =
      kind === 'comment'
        ? await supabase.rpc('submit_section_comment', { p_page_file: ctx.pageFile, p_section_title: sectionTitle, p_body: body, p_quote: quote || null })
        : await supabase.rpc('submit_proposal', {
            p_target: targetLabel,
            p_title: `${sectionTitle}에 대한 수정 제안`,
            p_body: body,
            p_character_slug: characterSlug,
            p_page_file: ctx.pageFile,
            p_section_title: sectionTitle,
            p_quote: quote || null,
          })
    setSaving(false)
    if (err) {
      console.warn('[ThreadForm] 의견을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setBody('')
    setDone(kind === 'comment' ? '댓글을 남겼어요.' : '수정 제안을 남겼어요. 설정 제안하기 페이지에도 올라가요.')
    onDone?.()
  }

  const fieldId = `thread-${encodeURIComponent(sectionTitle).slice(0, 40)}`
  return (
    <form className="mini-form thread-form" onSubmit={submit}>
      <div className="thread-kinds" role="radiogroup" aria-label="의견 종류">
        <label className={kind === 'comment' ? 'thread-kind-pick active' : 'thread-kind-pick'}>
          <input type="radio" name={`${fieldId}-kind`} value="comment" checked={kind === 'comment'} onChange={() => setKind('comment')} />
          댓글 <span className="muted">감상·질문·의견</span>
        </label>
        <label className={kind === 'proposal' ? 'thread-kind-pick active' : 'thread-kind-pick'}>
          <input type="radio" name={`${fieldId}-kind`} value="proposal" checked={kind === 'proposal'} onChange={() => setKind('proposal')} />
          수정 제안 <span className="muted">설정을 바꾸거나 더하자는 글</span>
        </label>
      </div>
      {quote && (
        <div className="thread-quote-pick">
          <blockquote className="thread-quote">{quote}</blockquote>
          <button type="button" className="link-button" onClick={onClearQuote}>인용 빼기</button>
        </div>
      )}
      <label className="field" htmlFor={fieldId}>
        <span className="sr-only">{kind === 'comment' ? '댓글' : '수정 제안'} 내용</span>
        <textarea
          id={fieldId}
          rows={3}
          maxLength={kind === 'comment' ? 2000 : 4000}
          placeholder={kind === 'comment' ? `${member.display_name}의 생각을 남겨 주세요.` : '어떻게 바꾸거나 더하면 좋을지, 이유와 함께 적어 주세요.'}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-ok" role="status">{done}</p>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>{saving ? '남기는 중…' : kind === 'comment' ? '댓글 남기기' : '수정 제안 남기기'}</button>
      </div>
    </form>
  )
}

// 세계관 파일이 바뀌어 항목이 사라졌을 때, 그 항목에 달렸던 의견을 페이지 아래에 모아 보여 준다.
export function OrphanThreads({ known }) {
  const ctx = useThreads()
  if (!supabase || !ctx) return null
  const set = new Set(known)
  const titles = [...new Set([...ctx.comments, ...ctx.proposals].map((x) => x.section_title).filter((t) => t && !set.has(t)))]
  if (titles.length === 0) return null
  return (
    <aside className="panel orphan-threads">
      <h2 className="panel-title">예전 항목에 달린 의견</h2>
      <p className="muted">설정이 바뀌어 지금은 없는 항목에 달렸던 의견이에요.</p>
      {titles.map((t) => (
        <div key={t} className="orphan-thread">
          <h3>{t}</h3>
          <ul className="thread-list">
            {itemsFor(ctx, t).map((it) => <ThreadItem key={it.kind + it.id} item={it} onChanged={ctx.reload} />)}
          </ul>
        </div>
      ))}
    </aside>
  )
}
