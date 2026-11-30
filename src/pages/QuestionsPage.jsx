import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import world from '../lib/world.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Markdown from '../components/Markdown.jsx'
import Notice from '../components/Notice.jsx'
import AnswerBox from '../components/AnswerBox.jsx'

const stripMd = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s*→\s*$/, '').trim()

export default function QuestionsPage() {
  const { member } = useAuth()
  const [answers, setAnswers] = useState({})
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('answers')
      .select('id, question_key, nickname, body, status, user_id, character_slug, created_at')
      .order('created_at')
    if (error) {
      console.warn('[QuestionsPage] 답을 불러오지 못했어요:', error)
      setLoadError('친구들의 답을 불러오지 못했어요. 잠시 뒤에 새로고침해 주세요.')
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

  return (
    <section className="page">
      <h1 className="page-title">질문함</h1>
      <p className="muted">
        이 세계에서 아직 정해지지 않은 것들이에요. 떠오르는 답이 있으면 남겨 주세요. 인물에 대한 답은 그 인물의 창작자가, 세계 전체에 대한 답은 진이 먼저 승인하고, 진이 검증한 뒤 공식 설정에 반영해요.
      </p>
      {!supabase && (
        <Notice title="답 제출은 아직 준비 중이에요">지금은 질문만 볼 수 있어요.</Notice>
      )}
      {supabase && !member && (
        <Notice title="로그인하면 답할 수 있어요">
          <Link to="/account">로그인하고 창조자로 등록</Link>하면 질문마다 답을 남길 수 있어요.
        </Notice>
      )}
      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      <article className="panel">
        <h2 className="panel-title">큰 질문 {world.openQuestions.length}개</h2>
        <ol className="question-list">
          {world.openQuestions.map((q) => {
            const key = `open:${stripMd(q)}`
            return (
              <li key={q}>
                <Markdown sourceFile="README.md" className="inline">{q}</Markdown>
                <AnswerBox questionKey={key} questionText={stripMd(q)} answers={answers[key]} onSubmitted={load} />
              </li>
            )
          })}
        </ol>
      </article>

      <h2 className="section-heading">인물별 빈칸</h2>
      <div className="section-grid">
        {world.blanks.map((b) => (
          <article key={b.slug} className="panel" id={`s-${b.name}`}>
            <h3 className="panel-title">
              <Link to={`/characters/${b.slug}`}>{b.name}</Link>
              <span className="count">{b.items.length}</span>
            </h3>
            <ul className="blank-list">
              {b.items.map((item, i) => {
                const key = `blank:${b.slug}:${stripMd(item)}`
                return (
                  <li key={i}>
                    <Markdown sourceFile={`characters/${b.slug}.md`} className="inline">{item}</Markdown>
                    <AnswerBox
                      questionKey={key}
                      questionText={`${b.name} — ${stripMd(item)}`}
                      characterSlug={b.slug}
                      answers={answers[key]}
                      onSubmitted={load}
                    />
                  </li>
                )
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
