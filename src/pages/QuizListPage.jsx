import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOPICS, QUIZ_COUNTS, useQuizPools } from '../lib/quiz.js'
import { loadRanking, sizeOf } from '../lib/quizSocial.js'
import { MenuIcon } from '../components/SideNav.jsx'

// 카드에 1위를 보여 줄 문제 수: 시작 화면에서 고르는 것 가운데 첫 번째(10문제)
const SIZE = QUIZ_COUNTS[0]

// 퀴즈 목록: 주제 카드. 카드마다 주제 그림, 낼 수 있는 문제 수, 지금 1위를 적는다. 문제가 없는 주제는 누를 수 없다.
export default function QuizListPage() {
  const { pools } = useQuizPools()

  return (
    <section className="page quiz">
      <h1 className="page-title">퀴즈</h1>
      <ul className="quiz-topics">
        {TOPICS.map((t) => {
          const pool = pools[t.id]
          const count = pool === null ? null : pool.length
          const empty = count === 0
          return (
            <li key={t.id}>
              {empty ? (
                <div className="quiz-topic is-empty" aria-disabled="true">
                  <TopicBody topic={t} note={t.id === 'answer' ? '지난주 답이 생기면 열립니다' : '문제가 없습니다'} />
                </div>
              ) : (
                <Link className="quiz-topic" to={`/quiz/${t.id}`}>
                  <TopicBody topic={t} note={count === null ? '불러오는 중…' : `문제 ${count}개`} />
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function TopicBody({ topic, note }) {
  // undefined = 불러오는 중, null = 아직 기록 없음
  const [first, setFirst] = useState(undefined)
  useEffect(() => {
    let alive = true
    loadRanking(topic.id, sizeOf(SIZE)).then((rows) => alive && setFirst(rows[0] || null))
    return () => {
      alive = false
    }
  }, [topic.id])
  return (
    <>
      <MenuIcon d={topic.icon} size={28} />
      <strong className="quiz-topic-title">{topic.label}</strong>
      <span className="quiz-topic-count">{note}</span>
      <span className="quiz-topic-desc">
        {first ? `1위 ${first.nickname} ${first.correct}/${first.total}` : first === null ? '첫 1위를 기다리는 중' : ''}
      </span>
    </>
  )
}
