import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { colorForAffiliation, imageSrc, centerOnFace, shortNameOf } from '../lib/world.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import settings from '../data/settings.json'
import LikeButton from '../components/LikeButton.jsx'

// 금주의 질문: 이번 주 질문, 내 캐릭터로 답 쓰기, 이번 주 답 목록.
// 질문은 매주 월요일 0시(한국 시간)에 바뀐다(supabase/weekly_questions.sql). 지난 답은 답변 모아 보기(WeeklyArchivePage)에서 본다.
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
  const { member, nameOf, userId } = useAuth()
  const likes = useWeeklyLikes(round?.week_start, answers, userId)
  const location = useLocation()
  // 사이트 편집 모드로 고친 칸(검증 전 그림 등)을 덮은 인물 목록
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])

  const myCharacters = useMemo(
    () => (member ? characters.filter((c) => c.creatorName === member.creator_name) : []),
    [member, characters],
  )

  return (
    <section className="page weekly">
      <h1 className="page-title" data-wm="WEEKLY">금주의 질문</h1>
      {round === undefined && <p className="muted">불러오는 중…</p>}
      {round === null && !failed && <p className="muted">이번 주 질문이 아직 없습니다.</p>}
      {failed && <p className="muted">질문을 불러오지 못했습니다.</p>}
      {round && (
        <>
          <div className="weekly-hero">
            <span className="weekly-hero-q" aria-hidden="true">Q.</span>
            <p className="weekly-question">{round.question_body}</p>
            <p className="weekly-meta">
              <span>{weekRange(round.week_start)}</span>
              <span className="weekly-meta-dot" aria-hidden="true">·</span>
              <span>{untilNext(round.week_start)}</span>
            </p>
            <p className="weekly-note">캐릭터가 되어 답해 주세요. 그 주 안에는 답을 고칠 수 있고, 답은 프로필에 남지 않습니다.</p>
            {supabase && !member && (
              <Link className="button primary weekly-login" to="/account" state={{ back: location.pathname }}>로그인하고 답하기</Link>
            )}
            <Link className="weekly-archive-link" to="/weekly/archive">답변 모아 보기 →</Link>
          </div>
          {member && myCharacters.length > 0 && (
            <MyAnswers characters={myCharacters} answers={answers} onChanged={reload} />
          )}

          <h2 className="section-heading">이번 주 답 {answers.length}개</h2>
          {answers.length === 0 && <p className="muted">아직 답이 없습니다.</p>}
          <ul className="weekly-answers">
            {answers.map((a) => {
              const ch = bySlug.get(a.character_slug)
              if (!ch) console.warn('[금주의 질문] 없는 인물', a.character_slug)
              return (
                <li key={a.id} className="weekly-answer" style={colorStyle(ch)}>
                  <div className="weekly-answer-head">
                    <Avatar character={ch} />
                    <span className="weekly-answer-who">
                      {ch ? <Link to={`/characters/${a.character_slug}`}>{ch.name}</Link> : a.character_slug}
                      <span className="weekly-answer-creator">{nameOf(a.user_id, a.nickname)}</span>
                    </span>
                  </div>
                  <p className="weekly-answer-body">{a.body}</p>
                  <LikeButton
                    answerId={a.id}
                    likes={likes.of(a.id).likes}
                    liked={likes.of(a.id).liked}
                    canLike={Boolean(member) && a.user_id !== userId}
                    onChange={(v) => likes.set(a.id, v)}
                  />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

// 답변마다 좋아요 수와 내가 눌렀는지 (supabase/weekly_likes.sql). 표가 아직 없으면 조용히 0으로 둔다.
function useWeeklyLikes(weekStart, answers, userId) {
  const [byId, setById] = useState({})
  useEffect(() => {
    if (!supabase || !weekStart || answers.length === 0) return
    let alive = true
    supabase.rpc('weekly_like_counts', { p_week: weekStart }).then(({ data, error }) => {
      if (!alive) return
      if (error) {
        if (error.code !== 'PGRST202') console.warn('[좋아요] 숫자를 불러오지 못했어요:', error)
        return
      }
      const next = {}
      for (const r of data || []) next[r.answer_id] = { likes: Number(r.likes) || 0, liked: Boolean(r.liked) }
      setById(next)
    })
    return () => { alive = false }
  }, [weekStart, answers, userId])
  return {
    of: (id) => byId[id] || { likes: 0, liked: false },
    set: (id, v) => setById((m) => ({ ...m, [id]: v })),
  }
}

// 그 주 날짜: "12월 7일 – 12월 13일"
// eslint-disable-next-line react-refresh/only-export-components
export function weekRange(weekStart) {
  const start = new Date(`${weekStart}T00:00:00+09:00`)
  if (Number.isNaN(start.getTime())) return ''
  const end = new Date(start.getTime() + 6 * 86400000)
  const f = (d) => d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })
  return `${f(start)} – ${f(end)}`
}

// 다음 질문까지 남은 때: 다음 월요일 0시(한국 시간)까지
function untilNext(weekStart) {
  const next = new Date(`${weekStart}T00:00:00+09:00`).getTime() + 7 * 86400000
  const left = next - Date.now()
  if (Number.isNaN(left)) return ''
  if (left <= 0) return '곧 새 질문'
  const days = Math.floor(left / 86400000)
  return days >= 1 ? `새 질문까지 ${days}일` : `새 질문까지 ${Math.max(1, Math.ceil(left / 3600000))}시간`
}

// eslint-disable-next-line react-refresh/only-export-components
export const colorStyle = (ch) => {
  const color = ch?.themeColor || colorForAffiliation(ch?.affiliation)?.colors.stroke
  return color ? { '--weekly-color': color } : undefined
}

// 동그란 얼굴 그림(없으면 실루엣). 얼굴 자리를 가운데에 둔다.
export function Avatar({ character }) {
  const art = character?.illustrationSmall || character?.illustration
  return (
    <span className={art ? 'weekly-avatar' : 'weekly-avatar is-placeholder'} aria-hidden="true">
      <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
    </span>
  )
}

// 내 캐릭터로 답하기: 얼굴 동그라미를 한 줄로 늘어놓고, 고른 캐릭터 하나의 답 칸만 아래에 연다.
// 답한 캐릭터는 테마색 테두리와 ✓가 붙는다.
// weekStart를 주면 그 주의 지난 질문에 답한다(답변 모아 보기). 없으면 이번 주 질문.
export function MyAnswers({ characters, answers, onChanged, weekStart }) {
  const [selected, setSelected] = useState(null)
  const answeredCount = characters.filter((c) => answers.some((a) => a.character_slug === c.slug)).length
  const current = characters.find((c) => c.slug === selected) || null

  return (
    <div className="weekly-mine">
      <div className="weekly-mine-head">
        <h2 className="section-heading">내 캐릭터로 답하기</h2>
        <span className="weekly-mine-count">답한 캐릭터 {answeredCount}/{characters.length}</span>
      </div>
      <div className="weekly-picks" role="listbox" aria-label="답할 캐릭터 고르기">
        {characters.map((c) => {
          const answered = answers.some((a) => a.character_slug === c.slug)
          const cls = ['weekly-pick', answered && 'is-answered', selected === c.slug && 'is-selected'].filter(Boolean).join(' ')
          return (
            <button
              key={c.slug}
              type="button"
              role="option"
              aria-selected={selected === c.slug}
              className={cls}
              style={colorStyle(c)}
              title={c.name}
              onClick={() => setSelected((s) => (s === c.slug ? null : c.slug))}
            >
              <Avatar character={c} />
              {answered && <span className="weekly-pick-check" aria-label="답함">✓</span>}
              <span className="weekly-pick-name">{shortNameOf(c)}</span>
            </button>
          )
        })}
      </div>
      {current && (
        <MyAnswer
          key={current.slug}
          character={current}
          answer={answers.find((a) => a.character_slug === current.slug)}
          weekStart={weekStart}
          onChanged={onChanged}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}

// 고른 캐릭터 하나의 답 칸: 답이 없으면 바로 쓰기, 있으면 보기·고치기·지우기
function MyAnswer({ character, answer, onChanged, onClose, weekStart }) {
  // 지난 질문: 이미 단 답이 있으면 그 답의 주, 없으면 받은 주. 이번 주 질문은 주를 보내지 않는다.
  const week = answer?.week_start || weekStart
  const weekArg = weekStart ? { p_week_start: week } : {}
  const [editing, setEditing] = useState(!answer)
  const [body, setBody] = useState(answer?.body || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!editing) setBody(answer?.body || '')
  }, [answer, editing])

  async function save(e) {
    e.preventDefault()
    const text = body.trim()
    if (!text || text.length > MAX_LENGTH) return setError(ERRORS.bad_body)
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('save_weekly_answer', { ...weekArg, p_character_slug: character.slug, p_body: text })
    setBusy(false)
    if (err) {
      console.warn('[금주의 질문] 답을 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setEditing(false)
    onChanged?.()
  }

  async function remove() {
    if (!window.confirm(`${character.name}의 답을 지울까요?`)) return
    setBusy(true)
    const { error: err } = await supabase.rpc('delete_weekly_answer', { ...weekArg, p_character_slug: character.slug })
    setBusy(false)
    if (err) {
      console.warn('[금주의 질문] 답을 지우지 못했어요:', err)
      return setError(friendlyError(err))
    }
    setEditing(true)
    setBody('')
    onChanged?.()
  }

  return (
    <div className="weekly-my" style={colorStyle(character)}>
      <div className="weekly-my-head">
        <Avatar character={character} />
        <strong>{character.name}</strong>
        <button type="button" className="weekly-my-close" onClick={onClose} aria-label="닫기">✕</button>
      </div>
      {editing ? (
        <form className="mini-form" onSubmit={save}>
          <label className="field">
            <span>{character.name}의 답 <span className="muted">{body.trim().length}/{MAX_LENGTH}</span></span>
            <textarea rows={3} maxLength={MAX_LENGTH} value={body} autoFocus onChange={(e) => setBody(e.target.value)} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
            {answer && <button type="button" className="button" onClick={() => setEditing(false)}>그만 고치기</button>}
          </div>
        </form>
      ) : (
        <>
          <p className="weekly-answer-body">{answer?.body}</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="button" onClick={() => setEditing(true)} disabled={busy}>고치기</button>
            <button type="button" className="button" onClick={remove} disabled={busy}>지우기</button>
          </div>
        </>
      )}
    </div>
  )
}
