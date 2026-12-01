import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation, routeForFile } from '../lib/world.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Markdown from '../components/Markdown.jsx'
import Notice from '../components/Notice.jsx'
import AnswerBox from '../components/AnswerBox.jsx'

const stripMd = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s*→\s*$/, '').trim()
const ALL = '전체'

// 질문 하나: 화면에 보일 글, 답변을 모으는 열쇠, 답변을 낼 때 함께 보낼 설명
const worldQuestions = world.openQuestions.map((q) => ({ key: `open:${stripMd(q)}`, md: q, text: stripMd(q), file: 'README.md' }))
export const characterGroups = world.blanks.map((b) => {
  const c = characterBySlug(b.slug)
  return {
    slug: b.slug,
    name: b.name,
    colors: colorForAffiliation(c?.affiliation)?.colors || null,
    questions: b.items.map((item) => ({
      key: `blank:${b.slug}:${stripMd(item)}`,
      md: item,
      ask: world.asks?.[`characters/${b.slug}.md::${item}`] || null,
      text: `${b.name} — ${stripMd(item)} ${world.asks?.[`characters/${b.slug}.md::${item}`] || ''}`,
      file: `characters/${b.slug}.md`,
    })),
  }
})
const characterCount = characterGroups.reduce((n, g) => n + g.questions.length, 0)

// 인물 밖 파일(장소·사건·세력·종족·능력)의 빈칸. 쪽(page)별로 고를 수 있다.
const otherGroups = (world.otherBlanks || []).map((g) => ({
  id: `${g.file}#${g.section}`,
  page: g.page,
  file: g.file,
  section: g.section,
  to: routeForFile(g.file),
  questions: g.items.map((item) => ({
    key: `blank:${g.file}:${g.section}:${stripMd(item)}`,
    md: item,
    ask: world.asks?.[`${g.file} › ${g.section}::${item}`] || null,
    text: `${g.page} › ${g.section} — ${stripMd(item)} ${world.asks?.[`${g.file} › ${g.section}::${item}`] || ''}`,
    file: g.file,
  })),
}))
const otherCount = otherGroups.reduce((n, g) => n + g.questions.length, 0)
const otherPages = [...new Set(otherGroups.map((g) => g.page))]

export default function QuestionsPage() {
  const { member } = useAuth()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [answers, setAnswers] = useState({})
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [onlyEmpty, setOnlyEmpty] = useState(false)

  // 인물 페이지의 "설정 채우기에서 보기"는 ?s=인물이름 으로 들어온다 → 인물별 탭에서 그 인물만 보여 준다.
  const linked = characterGroups.find((g) => g.name === params.get('s'))
  const tab = params.get('tab') || (linked ? 'characters' : 'world')
  const person = params.get('who') || linked?.slug || ALL
  const pageFilter = params.get('page') || ALL

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('answers')
      .select('id, question_key, nickname, body, status, user_id, character_slug, created_at')
      .order('created_at')
    if (error) {
      console.warn('[QuestionsPage] 답변을 불러오지 못했어요:', error)
      setLoadError('친구들의 답변을 불러오지 못했어요. 잠시 뒤에 새로고침해 주세요.')
      return
    }
    const grouped = {}
    for (const a of data || []) (grouped[a.question_key] ||= []).push(a)
    setAnswers(grouped)
    setLoadError('')
  }, [])

  // 처음 열 때 한 번 불러온다.
  useEffect(() => {
    load()
  }, [load])

  const keep = useCallback(
    (q) => {
      if (onlyEmpty && (answers[q.key]?.length || 0) > 0) return false
      const text = query.trim()
      return !text || q.text.includes(text)
    },
    [onlyEmpty, answers, query],
  )

  const shownWorld = useMemo(() => worldQuestions.filter(keep), [keep])
  const shownGroups = useMemo(
    () =>
      characterGroups
        .filter((g) => person === ALL || g.slug === person)
        .map((g) => ({ ...g, questions: g.questions.filter(keep) }))
        .filter((g) => g.questions.length),
    [person, keep],
  )
  const shownOthers = useMemo(
    () =>
      otherGroups
        .filter((g) => pageFilter === ALL || g.page === pageFilter)
        .map((g) => ({ ...g, questions: g.questions.filter(keep) }))
        .filter((g) => g.questions.length),
    [pageFilter, keep],
  )

  const setParam = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v && v !== ALL)), { replace: true })
  const openTab = (id) => setParam(id === 'world' ? {} : id === 'characters' ? { tab: id, who: person } : { tab: id, page: pageFilter })

  return (
    <section className="page">
      <h1 className="page-title">설정 채우기</h1>
      <p className="muted">
        이 세계에서 아직 정해지지 않은 것들이에요. 떠오르는 생각이 있으면 남겨 주세요. 인물에 대한 답변은 그 인물의 창작자가, 세계 전체에 대한 답변은 관리자가 먼저 승인하고, 관리자가 검증한 뒤 공식 설정에 반영해요.
      </p>
      {!supabase && <Notice title="답변 제출은 아직 준비 중이에요">지금은 질문만 볼 수 있어요.</Notice>}
      {supabase && !member && (
        <Notice title="로그인하면 답변할 수 있어요">
          <Link to="/account" state={{ back: location.pathname + location.search }}>로그인하고 창작자로 등록</Link>하면 질문마다 답변을 남길 수 있어요.
        </Notice>
      )}
      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      <div className="char-tabs" role="tablist" aria-label="질문 나누어 보기">
        <button type="button" role="tab" aria-selected={tab === 'world'} className={tab === 'world' ? 'char-tab active' : 'char-tab'} onClick={() => openTab('world')}>
          세계 전체 <span className="count">{worldQuestions.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'characters'} className={tab === 'characters' ? 'char-tab active' : 'char-tab'} onClick={() => openTab('characters')}>
          인물별 <span className="count">{characterCount}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'others'} className={tab === 'others' ? 'char-tab active' : 'char-tab'} onClick={() => openTab('others')}>
          장소·사건·세력 등 <span className="count">{otherCount}</span>
        </button>
      </div>

      <div className="q-toolbar">
        <input className="q-search" type="search" aria-label="질문 찾기" placeholder="질문 찾기 (예: 능력, 레나)" value={query} onChange={(e) => setQuery(e.target.value)} />
        {tab === 'characters' && (
          <select className="q-who" aria-label="인물 고르기" value={person} onChange={(e) => setParam({ tab: 'characters', who: e.target.value })}>
            <option value={ALL}>모든 인물</option>
            {characterGroups.map((g) => <option key={g.slug} value={g.slug}>{g.name} ({g.questions.length})</option>)}
          </select>
        )}
        {tab === 'others' && (
          <select className="q-who" aria-label="쪽 고르기" value={pageFilter} onChange={(e) => setParam({ tab: 'others', page: e.target.value })}>
            <option value={ALL}>모든 쪽</option>
            {otherPages.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        {supabase && (
          <label className="q-check">
            <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
            아직 답변이 없는 것만
          </label>
        )}
      </div>

      {tab === 'world' && (
        <div className="q-list" role="tabpanel">
          {shownWorld.length === 0 && <p className="muted">맞는 질문이 없어요.</p>}
          {shownWorld.map((q) => (
            <QuestionCard key={q.key} q={q} number={worldQuestions.indexOf(q) + 1} answers={answers[q.key]} onSubmitted={load} />
          ))}
        </div>
      )}

      {tab === 'characters' && (
        <div className="q-groups" role="tabpanel">
          {shownGroups.length === 0 && <p className="muted">맞는 질문이 없어요.</p>}
          {shownGroups.map((g) => {
            const style = g.colors ? { '--f-fill': g.colors.fill, '--f-stroke': g.colors.stroke } : undefined
            return (
              <article key={g.slug} className={g.colors ? 'q-group has-color' : 'q-group'} style={style} id={`s-${g.name}`}>
                <header className="q-group-head">
                  <Link to={`/characters/${g.slug}`} className="q-group-name">{g.name}</Link>
                  <span className="count">{g.questions.length}</span>
                </header>
                <div className="q-list">
                  {g.questions.map((q) => (
                    <QuestionCard key={q.key} q={q} characterSlug={g.slug} answers={answers[q.key]} onSubmitted={load} />
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      )}
      {tab === 'others' && (
        <div className="q-groups" role="tabpanel">
          {shownOthers.length === 0 && <p className="muted">맞는 질문이 없어요.</p>}
          {shownOthers.map((g) => (
            <article key={g.id} className="q-group">
              <header className="q-group-head">
                {g.to ? (
                  <Link to={g.section === '(소개)' ? g.to : `${g.to}?s=${encodeURIComponent(g.section)}`} className="q-group-name">{g.page} › {g.section}</Link>
                ) : (
                  <span className="q-group-name">{g.page} › {g.section}</span>
                )}
                <span className="count">{g.questions.length}</span>
              </header>
              <div className="q-list">
                {g.questions.map((q) => (
                  <QuestionCard key={q.key} q={q} answers={answers[q.key]} onSubmitted={load} />
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

// 질문 끝의 "→ [링크](…)"는 질문 글에서 떼어, 아래에 '관련 설정'으로 따로 보여 준다.
const RELATED = /\s*→\s*((?:\[[^\]]+\]\([^)]+\)[,\s·]*)+)$/

export function QuestionCard({ q, number, characterSlug = null, answers = [], onSubmitted }) {
  const count = answers?.length || 0
  const m = RELATED.exec(q.md)
  const question = m ? q.md.slice(0, m.index) : q.md
  const related = m ? [...m[1].matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((x) => x[0]) : []
  return (
    <div className="q-card">
      <div className="q-card-head">
        {number && <span className="q-num">{number}</span>}
        <div className="q-body">
          {q.ask ? (
            <>
              <p className="q-text q-ask">{q.ask}</p>
              <Markdown sourceFile={q.file} className="inline q-origin">{question}</Markdown>
            </>
          ) : (
            <Markdown sourceFile={q.file} className="inline q-text">{question}</Markdown>
          )}
          {related.length > 0 && (
            <div className="q-related">
              <span>관련 설정</span>
              {related.map((link) => (
                <Markdown key={link} sourceFile={q.file} className="inline q-related-link">{link}</Markdown>
              ))}
            </div>
          )}
        </div>
        <span className={count ? 'q-answers has' : 'q-answers'}>답변 {count}</span>
      </div>
      <AnswerBox questionKey={q.key} questionText={q.text} characterSlug={characterSlug} answers={answers} onSubmitted={onSubmitted} />
    </div>
  )
}
