import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { colorForAffiliation, imageSrc, centerOnFace, shortNameOf, unique } from '../lib/world.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { Avatar, MyAnswers, colorStyle, weekRange } from './WeeklyQuestionPage.jsx'

// 금주의 질문 답변 모아 보기: 지난 주와 이번 주의 답을 질문별·캐릭터별로 골라 본다.
// 답은 weekly_answer_archive()로 누가 썼는지와 함께 받는다(supabase/weekly_archive.sql).
// 질문별 화면에서는 지난 질문에도 내 캐릭터로 답하고, 내 답은 언제든 고치고 지울 수 있다.
// 같은 질문이 다른 주에 또 나오면 question_id(없으면 질문 글)로 한 질문으로 묶는다.

const ALL = '전체'
const questionKeyOf = (r) => r.question_id || `body:${r.question_body}`

function useArchive() {
  const [rows, setRows] = useState(null) // null: 불러오는 중
  const [rounds, setRounds] = useState([])
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([])
      return
    }
    const [answers, weeks] = await Promise.all([
      supabase.rpc('weekly_answer_archive'),
      supabase.from('weekly_rounds').select('week_start, question_id, question_body').order('week_start', { ascending: false }),
    ])
    if (answers.error || weeks.error) {
      console.warn('[답변 모아 보기] 불러오지 못했어요:', answers.error || weeks.error)
      setFailed(true)
      setRows([])
      return
    }
    setRows(answers.data || [])
    setRounds(weeks.data || [])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { rows, rounds, failed, reload: load }
}

export default function WeeklyArchivePage() {
  const { rows, rounds, failed, reload } = useArchive()
  const [params, setParams] = useSearchParams()
  const by = params.get('by') === 'character' ? 'character' : 'question'
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])

  // 질문 목록: 나간 주(rounds)를 질문마다 묶고, 그 질문의 답을 모은다. 가장 최근에 나간 질문이 위.
  const questions = useMemo(() => {
    const map = new Map()
    for (const r of rounds) {
      const key = questionKeyOf(r)
      if (!map.has(key)) map.set(key, { key, body: r.question_body, weeks: [], answers: [] })
      map.get(key).weeks.push(r.week_start)
    }
    for (const a of rows || []) {
      const q = map.get(questionKeyOf(a))
      if (!q) {
        console.warn('[답변 모아 보기] 나간 주가 없는 답', a.id)
        continue
      }
      q.answers.push(a)
    }
    return [...map.values()]
  }, [rounds, rows])

  const switchTo = (next) => setParams(next === 'question' ? {} : { by: next }, { replace: true })

  return (
    <section className="page weekly weekly-archive">
      <p className="weekly-archive-back"><Link to="/weekly">← 금주의 질문</Link></p>
      <h1 className="page-title" data-wm="ARCHIVE">답변 모아 보기</h1>

      <div className="chips weekly-archive-modes" role="group" aria-label="모아 보는 방법">
        {[{ id: 'question', label: '질문별' }, { id: 'character', label: '캐릭터별' }].map((m) => (
          <button key={m.id} type="button" aria-pressed={by === m.id} className={by === m.id ? 'chip chip-btn active' : 'chip chip-btn'} onClick={() => switchTo(m.id)}>
            {m.label}
          </button>
        ))}
      </div>

      {rows === null && <p className="muted">불러오는 중…</p>}
      {failed && <p className="muted">답을 불러오지 못했습니다.</p>}
      {rows !== null && !failed && (
        by === 'question'
          ? <ByQuestion questions={questions} bySlug={bySlug} characters={characters} onChanged={reload} />
          : <ByCharacter rows={rows} questions={questions} bySlug={bySlug} characters={characters} />
      )}
    </section>
  )
}

// 질문별: 질문을 하나 고르면 그 질문의 답이 모두 나온다. 로그인했으면 내 캐릭터로도 답한다.
function ByQuestion({ questions, bySlug, characters, onChanged }) {
  const [params, setParams] = useSearchParams()
  const { member } = useAuth()
  const picked = questions.find((q) => q.key === params.get('q')) || questions[0] || null
  const myCharacters = useMemo(
    () => (member ? characters.filter((c) => c.creatorName === member.creator_name) : []),
    [member, characters],
  )

  if (!picked) return <p className="muted">아직 나간 질문이 없습니다.</p>

  return (
    <>
      <ul className="weekly-archive-questions">
        {questions.map((q) => (
          <li key={q.key}>
            <button
              type="button"
              aria-pressed={q.key === picked.key}
              className={q.key === picked.key ? 'weekly-archive-question is-on' : 'weekly-archive-question'}
              onClick={() => setParams({ q: q.key }, { replace: true })}
            >
              <span className="weekly-archive-question-body">{q.body}</span>
              <span className="weekly-archive-question-meta">{weekRange(q.weeks[0])} · 답 {q.answers.length}개</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="weekly-hero weekly-archive-hero">
        <span className="weekly-hero-q" aria-hidden="true">Q.</span>
        <p className="weekly-question">{picked.body}</p>
        <p className="weekly-meta"><span>{picked.weeks.map(weekRange).join(', ')}</span></p>
      </div>

      {member && myCharacters.length > 0 && (
        <MyAnswers key={picked.key} characters={myCharacters} answers={picked.answers} weekStart={picked.weeks[0]} onChanged={onChanged} />
      )}

      <h2 className="section-heading">답 {picked.answers.length}개</h2>
      {picked.answers.length === 0 && <p className="muted">아직 답이 없습니다.</p>}
      <AnswerList answers={picked.answers} bySlug={bySlug} />
    </>
  )
}

// 캐릭터별: 답을 단 인물만 얼굴 카드로 늘어놓고(이름·소속 찾기, 창작자 고르기), 고르면 누른 카드 줄 바로 아래에 그 인물의 답이 펼쳐진다.
function ByCharacter({ rows, questions, bySlug, characters }) {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [creator, setCreator] = useState(ALL)

  const answered = useMemo(() => {
    const slugs = new Set(rows.map((a) => a.character_slug))
    return characters
      .filter((c) => slugs.has(c.slug))
      .sort((a, b) => shortNameOf(a).localeCompare(shortNameOf(b), 'ko') || a.name.localeCompare(b.name, 'ko'))
  }, [rows, characters])
  const creatorOptions = unique(answered.map((c) => c.creator))

  const list = answered.filter((c) => {
    const q = query.trim()
    if (q && !`${c.name} ${c.affiliation}`.includes(q)) return false
    if (creator !== ALL && c.creator !== creator) return false
    return true
  })

  const slug = params.get('c')
  const picked = slug ? bySlug.get(slug) || null : null
  const bodyOfQuestion = useMemo(() => new Map(questions.map((q) => [q.key, q.body])), [questions])
  const mine = picked ? rows.filter((a) => a.character_slug === picked.slug) : []

  // 카드 격자의 한 줄 칸 수. 화면 너비에 따라 바뀌므로 재어 둔다.
  const gridRef = useRef(null)
  const [cols, setCols] = useState(1)
  const hasCards = list.length > 0
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const measure = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasCards])
  // 고른 인물 카드가 든 줄의 마지막 카드 자리. 그 뒤에 답을 펼친다. 거르기로 카드가 숨으면 격자 아래에 둔다.
  const pickedIndex = picked ? list.findIndex((c) => c.slug === picked.slug) : -1
  const rowEnd = pickedIndex < 0 ? -1 : Math.min(list.length - 1, Math.floor(pickedIndex / cols) * cols + cols - 1)
  // 위쪽 줄에 열려 있던 답이 닫히면 카드가 밀려 올라가므로, 고른 카드가 화면 밖이면 보이는 곳까지만 따라간다.
  useEffect(() => {
    if (!picked) return
    const el = gridRef.current?.querySelector('.weekly-pick-card.is-on')
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [picked])
  const panel = picked && <PersonAnswers character={picked} answers={mine} bodyOfQuestion={bodyOfQuestion} />

  return (
    <>
      <div className="filters">
        <label className="field">
          <span>이름·소속 찾기</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예: 신쥬, 하스바" />
        </label>
        <label className="field">
          <span>창작자</span>
          <select value={creator} onChange={(e) => setCreator(e.target.value)}>
            <option>{ALL}</option>
            {creatorOptions.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
      </div>

      <p className="result-count">{list.length}명</p>
      {list.length === 0 ? (
        <p className="muted">조건에 맞는 인물이 없습니다. 거르기를 풀어 보세요.</p>
      ) : (
        <div className="card-grid" ref={gridRef}>
          {list.map((c, i) => (
            <Fragment key={c.slug}>
              <PickCard character={c} on={picked?.slug === c.slug} onClick={() => setParams(picked?.slug === c.slug ? { by: 'character' } : { by: 'character', c: c.slug }, { replace: true })} />
              {i === rowEnd && panel}
            </Fragment>
          ))}
        </div>
      )}
      {pickedIndex < 0 && panel}
    </>
  )
}

// 고른 인물의 답들 (카드 격자 안에서는 한 줄을 통째로 차지한다)
function PersonAnswers({ character, answers, bodyOfQuestion }) {
  return (
    <div className="weekly-archive-person" style={colorStyle(character)}>
      <div className="weekly-answer-head">
        <Avatar character={character} />
        <span className="weekly-answer-who">
          <Link to={`/characters/${character.slug}`}>{character.name}</Link>
          <span className="weekly-answer-creator">답 {answers.length}개</span>
        </span>
      </div>
      <ul className="weekly-answers">
        {answers.map((a) => (
          <li key={a.id} className="weekly-answer" style={colorStyle(character)}>
            <p className="weekly-archive-q">Q. {bodyOfQuestion.get(questionKeyOf(a)) || a.question_body}</p>
            <p className="weekly-answer-body">{a.body}</p>
            <p className="weekly-archive-date">{weekRange(a.week_start)}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

// 인물 목록과 같은 얼굴 카드. 누르면 그 인물을 고른다(프로필로 가지 않는다).
function PickCard({ character, on, onClick }) {
  const color = character.themeColor || colorForAffiliation(character.affiliation)?.colors.stroke
  const art = character.illustrationSmall || character.illustration
  return (
    <button type="button" className={on ? 'char-card weekly-pick-card is-on' : 'char-card weekly-pick-card'} style={color ? { '--card-color': color } : undefined} title={character.name} aria-label={character.name} aria-pressed={on} onClick={onClick}>
      <span className={art ? 'char-card-art' : 'char-card-art is-placeholder'} aria-hidden="true">
        <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
      </span>
      <span className="char-body">
        <span className="char-name">{shortNameOf(character)}</span>
      </span>
    </button>
  )
}

// 답 목록 (금주의 질문 페이지와 같은 모양, 좋아요는 넣지 않음)
function AnswerList({ answers, bySlug }) {
  const { nameOf } = useAuth()
  return (
    <ul className="weekly-answers">
      {answers.map((a) => {
        const ch = bySlug.get(a.character_slug)
        if (!ch) console.warn('[답변 모아 보기] 없는 인물', a.character_slug)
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
          </li>
        )
      })}
    </ul>
  )
}
