import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { HOME_QUESTIONS, useBalance } from '../lib/balance.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { QuestionCard } from '../pages/BalanceListPage.jsx'

// 홈의 밸런스 게임: 최신 질문 HOME_QUESTIONS개. 비율은 목록과 같이 내가 고른 질문에만 보인다.
export default function HomeBalance() {
  const { questions, results } = useBalance()
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])

  return (
    <section className="home-card home-balance" aria-label="밸런스 게임">
      <div className="home-card-head">
        <h2 className="home-card-title">밸런스 게임</h2>
        <Link className="home-card-link" to="/balance">전체 {questions?.length ? `${questions.length} ` : ''}→</Link>
      </div>
      {questions === undefined && <p className="muted">불러오는 중…</p>}
      {questions === null && <p className="muted">질문을 불러오지 못했습니다.</p>}
      {questions?.length === 0 && <p className="muted">아직 질문이 없습니다.</p>}
      {questions?.length > 0 && (
        <ul className="home-balance-list">
          {questions.slice(0, HOME_QUESTIONS).map((q) => (
            <li key={q.id}><QuestionCard question={q} result={results[q.id]} bySlug={bySlug} /></li>
          ))}
        </ul>
      )}
    </section>
  )
}
