import { Link } from 'react-router-dom'
import { TOPICS } from '../lib/worldcup.js'

// 이상형 월드컵 목록: 주제를 고르면 시작 화면으로 간다. 목록 모양은 퀴즈 목록과 같다.
export default function WorldcupListPage() {
  return (
    <section className="page quiz">
      <h1 className="page-title">월드컵</h1>
      <ul className="quiz-topics">
        {TOPICS.map((t) => (
          <li key={t.id}>
            <Link className="quiz-topic" to={`/worldcup/${t.id}`}>
              <strong className="quiz-topic-title">{t.label}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
