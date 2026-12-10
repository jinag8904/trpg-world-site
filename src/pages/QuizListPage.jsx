import { Link } from 'react-router-dom'
import { TOPICS, useQuizPools } from '../lib/quiz.js'

// 퀴즈 목록: 주제 카드. 카드마다 낼 수 있는 문제 수를 적는다. 문제가 없는 주제는 누를 수 없다.
export default function QuizListPage() {
  const { pools } = useQuizPools()

  return (
    <section className="page quiz">
      <h1 className="page-title" data-wm="QUIZ">퀴즈</h1>
      <p className="muted">누구인지 이름을 맞혀 보세요. 로그인하지 않아도 풀 수 있습니다.</p>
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
  return (
    <>
      <strong className="quiz-topic-title">{topic.label}</strong>
      <span className="quiz-topic-desc">{topic.desc}</span>
      <span className="quiz-topic-count">{note}</span>
    </>
  )
}
