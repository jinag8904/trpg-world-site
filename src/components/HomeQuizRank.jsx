import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadRanking, sizeOf } from '../lib/quizSocial.js'
import { topicOf } from '../lib/quiz.js'
import settings from '../data/settings.json'

// 홈(넓은 화면)의 퀴즈 순위 상위 몇 명. 홈을 열 때마다 분야 하나를 무작위로 고른다(12-20).
// 고를 분야·문제 수·사람 수는 src/data/settings.json에서 읽는다.
const TOPICS = (Array.isArray(settings.homeQuizTopics) ? settings.homeQuizTopics : []).filter((id) => {
  if (topicOf(id)) return true
  console.warn('[홈 퀴즈 순위] 없는 분야', id)
  return false
})
if (TOPICS.length === 0) TOPICS.push('mixed')
const SIZE = Number(settings.homeQuizSize) > 0 ? Number(settings.homeQuizSize) : 10
const TOP = Number(settings.homeQuizTop) > 0 ? Number(settings.homeQuizTop) : 3

export default function HomeQuizRank() {
  const [rows, setRows] = useState(null)
  const [TOPIC] = useState(() => TOPICS[Math.floor(Math.random() * TOPICS.length)])
  const topic = topicOf(TOPIC)

  useEffect(() => {
    let alive = true
    loadRanking(TOPIC, sizeOf(SIZE)).then((data) => alive && setRows((data || []).slice(0, TOP)))
    return () => {
      alive = false
    }
  }, [TOPIC])

  return (
    <section className="home-card home-rank" aria-label="퀴즈 순위">
      <div className="home-card-head">
        <h2 className="home-card-title">퀴즈 순위 <span className="home-card-note">{topic?.label || TOPIC} {SIZE}문제</span></h2>
        <Link className="home-card-link" to={`/quiz/${TOPIC}`}>풀러 가기 →</Link>
      </div>
      {rows === null && <p className="muted">불러오는 중…</p>}
      {rows && rows.length === 0 && <p className="muted">아직 기록이 없습니다.</p>}
      {rows && rows.length > 0 && (
        <ol className="home-rank-list">
          {rows.map((r, i) => (
            <li key={r.id}>
              <span className="home-rank-no">{i + 1}</span>
              <span className="home-rank-name">{r.nickname}</span>
              <span className="home-rank-score">{r.correct}/{r.total}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
