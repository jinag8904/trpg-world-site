import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { characterBySlug } from '../lib/world.js'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import CharacterPicker from './CharacterPicker.jsx'
import EditableText from './EditableText.jsx'
import { RelFace } from './RelationMatrix.jsx'

// 자유 질문: 가입한 친구가 직접 올린 질문과 그 답.
// 누구나 답을 달고, 창작자(세계 질문은 진)가 직접 답하거나 다른 답을 채택한다(여러 개 가능).
// characterSlug: 인물 페이지에서 쓰면 그 인물의 질문만 보이고, 질문도 그 인물에 대해 올린다.
const TARGET_KINDS = ['인물', '세력', '장소', '사건', '능력·기술', '종족', '그 밖']

export default function UserQuestions({ characterSlug = null }) {
  const [questions, setQuestions] = useState([])
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    if (!supabase) return
    let query = supabase.from('user_questions').select('*, user_question_answers(*)').order('created_at', { ascending: false })
    if (characterSlug) query = query.eq('character_slug', characterSlug)
    const { data, error } = await query
    if (error) {
      console.warn('[UserQuestions] 자유 질문을 불러오지 못했어요:', error)
      setLoadError('자유 질문을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.')
      return
    }
    setQuestions(data || [])
    setLoadError('')
  }, [characterSlug])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="uq">
      <QuestionForm characterSlug={characterSlug} onSubmitted={load} />
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {!loadError && questions.length === 0 && <p className="muted">아직 올라온 질문이 없습니다.</p>}
      {characterSlug ? (
        <div className="q-list">
          {questions.map((q) => (
            <UserQuestionCard key={q.id} question={q} showTarget={false} onChanged={load} />
          ))}
        </div>
      ) : (
        // 설정 채우기의 자유 질문 탭: 인물별 탭처럼 무엇에 대한 질문인지(인물·세력…)로 묶는다. 최근 질문이 있는 묶음이 위로.
        <div className="q-groups">
          {groupByTarget(questions).map((g) => (
            <article key={g.key} className="q-group">
              <header className="q-group-head">
                {g.character && <RelFace character={g.character} className="rel-face q-group-face" />}
                {g.character ? (
                  <Link to={`/characters/${g.character.slug}`} className="q-group-name">{g.character.name}</Link>
                ) : (
                  <span className="q-group-name">{g.name}</span>
                )}
                <span className="count">{g.questions.length}</span>
              </header>
              <div className="q-list">
                {g.questions.map((q) => (
                  <UserQuestionCard key={q.id} question={q} showTarget={false} onChanged={load} />
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

// 질문을 대상(인물이면 그 인물, 아니면 '세력 · 사신 연합' 같은 대상 글)으로 묶는다.
function groupByTarget(questions) {
  const groups = []
  const byKey = {}
  for (const q of questions) {
    const character = q.character_slug ? characterBySlug(q.character_slug) : null
    const key = character ? `c:${character.slug}` : `t:${q.target || '그 밖'}`
    if (!byKey[key]) {
      byKey[key] = { key, character, name: q.target || '그 밖', questions: [] }
      groups.push(byKey[key])
    }
    byKey[key].questions.push(q)
  }
  return groups
}

function QuestionForm({ characterSlug, onSubmitted }) {
  const { member } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState(TARGET_KINDS[0])
  const [slug, setSlug] = useState('')
  const [targetName, setTargetName] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const isCharacter = Boolean(characterSlug) || kind === '인물'

  if (!supabase) return null
  if (!member) {
    return (
      <p className="login-line">
        <Link to="/account" state={{ back: location.pathname + location.search }}>로그인</Link> 후 질문을 올릴 수 있습니다.
      </p>
    )
  }

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    const pickedSlug = characterSlug || (isCharacter ? slug : '')
    if (isCharacter && !pickedSlug) return setError('어느 인물에 대한 질문인지 골라 주세요.')
    if (!body.trim()) return setError('질문을 적어 주세요.')
    const character = pickedSlug ? characterBySlug(pickedSlug) : null
    if (pickedSlug && !character) {
      console.warn(`[QuestionForm] 인물을 찾지 못했어요: ${pickedSlug}`)
      return setError('그 인물을 찾지 못했습니다. 새로고침해 주세요.')
    }
    const name = character ? character.name : targetName.trim()
    const target = name ? `${character ? '인물' : kind} · ${name}` : kind
    setSaving(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_user_question', {
      p_target: target,
      p_body: body,
      p_character_slug: pickedSlug || null,
    })
    setSaving(false)
    if (err) {
      console.warn('[QuestionForm] 질문을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setBody('')
    setTargetName('')
    setDone(true)
    setOpen(false)
    onSubmitted?.()
  }

  if (!open) {
    return (
      <div className="uq-open">
        {done && <p className="form-ok" role="status">질문을 올렸습니다.</p>}
        <button type="button" className="button answer-open" onClick={() => { setOpen(true); setDone(false) }}>질문 올리기</button>
      </div>
    )
  }

  return (
    <form className="mini-form uq-form" onSubmit={submit}>
      {!characterSlug && (
        <div className="form-row">
          <label className="field" htmlFor="uq-kind">
            <span>질문 대상</span>
            <select id="uq-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {TARGET_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          {isCharacter ? (
            <label className="field" htmlFor="uq-char">
              <span>인물</span>
              <CharacterPicker id="uq-char" ariaLabel="인물" value={slug} onChange={setSlug} />
            </label>
          ) : (
            <label className="field" htmlFor="uq-target">
              <span>이름 (선택)</span>
              <input id="uq-target" type="text" maxLength={80} value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="예: 캐피톨" />
            </label>
          )}
        </div>
      )}
      <label className="field" htmlFor="uq-body">
        <span>{member.display_name}의 질문</span>
        <textarea id="uq-body" rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>{saving ? '올리는 중…' : '질문 올리기'}</button>
        <button type="button" className="button" onClick={() => { setOpen(false); setError('') }}>닫기</button>
      </div>
    </form>
  )
}

function UserQuestionCard({ question, showTarget, onChanged }) {
  const { member, userId, nameOf, isAdmin, canModerate } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // 다른 사람이 채택한 답과 반영된 답은 공식 내용이라 잠근다.
  const answers = [...(question.user_question_answers || [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
  // 채택할 수 있는 사람: 인물 질문은 그 인물의 창작자와 진, 세계 질문은 진
  const isOwner = question.character_slug ? canModerate(question.character_slug) : isAdmin
  const fieldId = `uqa-${question.id.slice(0, 8)}`
  const myQuestion = Boolean(userId) && question.user_id === userId
  const hasOfficial = answers.some((a) => a.by_creator || a.adopted_at || a.status === 'accepted')

  async function submit(e) {
    e.preventDefault()
    if (!body.trim()) return setError('답변을 적어 주세요.')
    setSaving(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_user_question_answer', { p_question_id: question.id, p_body: body })
    setSaving(false)
    if (err) {
      console.warn('[UserQuestionCard] 답변을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setBody('')
    setOpen(false)
    onChanged?.()
  }

  async function adopt(answer, on) {
    setError('')
    const { error: err } = await supabase.rpc('adopt_user_question_answer', { p_answer_id: answer.id, p_adopt: on })
    if (err) {
      console.warn('[UserQuestionCard] 채택을 바꾸지 못했어요:', err)
      return setError(friendlyError(err))
    }
    onChanged?.()
  }

  return (
    <div className="q-card uq-card">
      <div className="q-card-head">
        <div className="q-body">
          <EditableText
            text={question.body}
            canEdit={myQuestion}
            // 공식 답(창작자 답변·채택·반영됨)이 달린 질문은 지우지 못한다.
            canDelete={myQuestion && !hasOfficial}
            textClass="q-text"
            label="질문 수정"
            maxLength={1000}
            onSave={(body) => supabase.rpc('update_my_user_question', { p_id: question.id, p_body: body })}
            onDelete={() => supabase.rpc('delete_my_user_question', { p_id: question.id })}
            deleteConfirm={answers.length ? '이 질문을 삭제하시겠습니까? 달린 답변도 함께 지워지고, 되돌릴 수 없습니다.' : '이 질문을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.'}
            onSaved={onChanged}
          />
          {/* 다른 탭의 '관련 설정' 줄처럼: 누가·언제 · 어디에 대한 질문인지 */}
          <p className="uq-meta">
            {nameOf(question.user_id, question.nickname)} · {new Date(question.created_at).toLocaleDateString('ko-KR')}
            {showTarget && (
              <>
                {' · '}
                {question.character_slug && characterBySlug(question.character_slug) ? (
                  <Link className="uq-target" to={`/characters/${question.character_slug}?tab=blanks`}>{question.target}</Link>
                ) : (
                  <span className="uq-target">{question.target}</span>
                )}
              </>
            )}
          </p>
        </div>
        <span className={answers.length ? 'q-answers has' : 'q-answers'}>답변 {answers.length}</span>
      </div>
      <div className="answer-box">
        {answers.length > 0 && (
          <ul className="answer-list">
            {answers.map((a) => {
              const mine = Boolean(userId) && a.user_id === userId
              const canChange = mine && a.status !== 'accepted' && !(a.adopted_at && !a.by_creator)
              return (
                <li key={a.id} className={`answer-item${mine ? ' mine' : ''}${a.by_creator || a.adopted_at ? ' uq-official' : ''}`}>
                  <div className="answer-head">
                    <span className="answer-who">{nameOf(a.user_id, a.nickname)}{mine && <span className="answer-me"> (나)</span>}</span>
                    <span className="uq-marks">
                      {a.by_creator && <span className="state uq-mark">창작자 답변</span>}
                      {a.adopted_at && <span className="state uq-mark">창작자 채택</span>}
                      {a.status === 'accepted' && <span className="state state-accepted">{STATUS_LABEL.accepted}</span>}
                    </span>
                  </div>
                  <EditableText
                    text={a.body}
                    canEdit={canChange}
                    canDelete={canChange}
                    textClass="answer-body"
                    label="답변 수정"
                    maxLength={2000}
                    onSave={(body) => supabase.rpc('update_my_user_question_answer', { p_id: a.id, p_body: body })}
                    onDelete={() => supabase.rpc('delete_my_user_question_answer', { p_id: a.id })}
                    deleteConfirm="이 답변을 삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다."
                    onSaved={onChanged}
                  />
                  {isOwner && !a.by_creator && (
                    <div className="answer-foot">
                      <span />
                      <button type="button" className="link-button" onClick={() => adopt(a, !a.adopted_at)}>
                        {a.adopted_at ? '채택 취소' : '채택하기'}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {supabase && !member && (
          <Link className="button answer-open" to="/account" state={{ back: location.pathname + location.search }}>로그인하고 답변하기</Link>
        )}
        {supabase && member && !open && (
          <button type="button" className="button answer-open" onClick={() => setOpen(true)}>답변하기</button>
        )}
        {supabase && member && open && (
          <form className="mini-form" onSubmit={submit}>
            <label className="field" htmlFor={fieldId}>
              <span>{member.display_name}의 생각</span>
              <textarea id={fieldId} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <div className="form-actions">
              <button type="submit" className="button primary" disabled={saving}>{saving ? '내는 중…' : '답변 남기기'}</button>
              <button type="button" className="button" onClick={() => setOpen(false)}>닫기</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
