import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import world, { characterBySlug } from '../lib/world.js'
import settings from '../data/settings.json'

// 금주의 질문: 이번 주 질문, 내 캐릭터로 답 쓰기, 이번 주 답 목록.
// 질문은 매주 월요일 0시(한국 시간)에 바뀐다(supabase/weekly_questions.sql). 지난 답은 보여 주지 않는다.
// 답은 프로필에 기록하지 않는다.

const MAX_LENGTH = Number(settings.weeklyAnswerMaxLength) > 0 ? Number(settings.weeklyAnswerMaxLength) : 200

const ERRORS = {
  not_member: '로그인한 창작자만 답할 수 있습니다.',
  not_your_character: '자기 캐릭터로만 답할 수 있습니다.',
  no_question: '이번 주 질문이 아직 없습니다.',
  bad_body: `답은 1자 이상 ${MAX_LENGTH}자 이하로 써 주세요.`,
}
function friendlyError(err) {
  const key = Object.keys(ERRORS).find((k) => String(err?.message || '').includes(k))
  return key ? ERRORS[key] : '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.'
}

// 이번 주 질문과 답을 불러온다. 홈의 미리보기도 같이 쓴다.
// eslint-disable-next-line react-refresh/only-export-components
export function useWeeklyQuestion({ withAnswers = true } = {}) {
  const [round, setRound] = useState(undefined) // undefined: 불러오는 중, null: 질문 없음
  const [answers, setAnswers] = useState([])
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) {
      setRound(null)
      return
    }
    const { data, error } = await supabase.rpc('current_weekly_question')
    if (error) {
      console.warn('[금주의 질문] 질문을 불러오지 못했어요:', error)
      setFailed(true)
      setRound(null)
      return
    }
    const r = (Array.isArray(data) ? data[0] : data) || null
    setRound(r)
    if (!r || !withAnswers) return
    const res = await supabase
      .from('weekly_answers')
      .select('id, character_slug, body, nickname, user_id, updated_at')
      .eq('week_start', r.week_start)
      .order('updated_at', { ascending: false })
    if (res.error) {
      console.warn('[금주의 질문] 답을 불러오지 못했어요:', res.error)
      setFailed(true)
      return
    }
    setAnswers(res.data || [])
  }, [withAnswers])

  useEffect(() => {
    load()
  }, [load])

  return { round, answers, failed, reload: load }
}

export default function WeeklyQuestionPage() {
  const { round, answers, failed, reload } = useWeeklyQuestion()
  const { member, nameOf } = useAuth()
  const location = useLocation()

  const myCharacters = useMemo(
    () => (member ? world.characters.filter((c) => c.creatorName === member.creator_name) : []),
    [member],
  )

  return (
    <section className="page weekly">
      <p className="eyebrow">금주의 질문</p>
      {round === undefined && <p className="muted">불러오는 중…</p>}
      {round === null && !failed && <p className="muted">이번 주 질문이 아직 없습니다.</p>}
      {failed && <p className="muted">질문을 불러오지 못했습니다.</p>}
      {round && (
        <>
          <h1 className="weekly-question">{round.question_body}</h1>
          <p className="muted weekly-note">캐릭터가 되어 답해 주세요. 매주 월요일 0시에 새 질문으로 바뀌고, 그 주 안에는 답을 고칠 수 있습니다. 답은 프로필에 남지 않습니다.</p>

          {supabase && !member && (
            <Link className="button" to="/account" state={{ back: location.pathname }}>로그인하고 답하기</Link>
          )}
          {member && myCharacters.length > 0 && (
            <div className="weekly-mine">
              <h2 className="section-heading">내 캐릭터로 답하기</h2>
              {myCharacters.map((c) => (
                <MyAnswer key={c.slug} character={c} answer={answers.find((a) => a.character_slug === c.slug)} onChanged={reload} />
              ))}
            </div>
          )}

          <h2 className="section-heading">이번 주 답 {answers.length}개</h2>
          {answers.length === 0 && <p className="muted">아직 답이 없습니다.</p>}
          <ul className="weekly-answers">
            {answers.map((a) => {
              const ch = characterBySlug(a.character_slug)
              if (!ch) console.warn('[금주의 질문] 없는 인물', a.character_slug)
              return (
                <li key={a.id} className="weekly-answer" style={ch?.themeColor ? { '--weekly-color': ch.themeColor } : undefined}>
                  <p className="weekly-answer-body">{a.body}</p>
                  <p className="weekly-answer-who">
                    {ch ? <Link to={`/characters/${a.character_slug}`}>{ch.name}</Link> : a.character_slug}
                    <span className="muted"> · {nameOf(a.user_id, a.nickname)}</span>
                  </p>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

// 내 캐릭터 하나의 답 칸: 답이 없으면 쓰기, 있으면 보기·고치기·지우기
function MyAnswer({ character, answer, onChanged }) {
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState(answer?.body || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) setBody(answer?.body || '')
  }, [answer, open])

  async function save(e) {
    e.preventDefault()
    const text = body.trim()
    if (!text || text.length > MAX_LENGTH) return setError(ERRORS.bad_body)
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('save_weekly_answer', { p_character_slug: character.slug, p_body: text })
    setBusy(false)
    if (err) {
      console.warn('[금주의 질문] 답을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setOpen(false)
    onChanged?.()
  }

  async function remove() {
    if (!window.confirm(`${character.name}의 답을 지울까요?`)) return
    setBusy(true)
    const { error: err } = await supabase.rpc('delete_weekly_answer', { p_character_slug: character.slug })
    setBusy(false)
    if (err) {
      console.warn('[금주의 질문] 답을 지우지 못했어요:', err)
      return setError(friendlyError(err))
    }
    onChanged?.()
  }

  return (
    <div className="weekly-my">
      <div className="weekly-my-head">
        <strong>{character.name}</strong>
        {!open && answer && <span className="weekly-my-preview">{answer.body}</span>}
        {!open && (
          <span className="weekly-my-actions">
            <button type="button" className="button" onClick={() => setOpen(true)} disabled={busy}>{answer ? '고치기' : '✎ 답하기'}</button>
            {answer && <button type="button" className="button" onClick={remove} disabled={busy}>지우기</button>}
          </span>
        )}
      </div>
      {open && (
        <form className="mini-form" onSubmit={save}>
          <label className="field">
            <span>{character.name}의 답 <span className="muted">{body.trim().length}/{MAX_LENGTH}</span></span>
            <textarea rows={3} maxLength={MAX_LENGTH} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
            <button type="button" className="button" onClick={() => setOpen(false)}>닫기</button>
          </div>
        </form>
      )}
      {!open && error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
