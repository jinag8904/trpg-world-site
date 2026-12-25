import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useBalance, optionOf, percents, SIDES } from '../lib/balance.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { Avatar } from './WeeklyQuestionPage.jsx'
import NewBalanceDialog from '../components/NewBalanceDialog.jsx'

// 밸런스 게임 목록: 질문을 최신순으로. 내가 고른 질문은 비율까지, 안 고른 질문은 고른 사람 수만 보여 준다.
export default function BalanceListPage() {
  const { questions, results } = useBalance()
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])

  return (
    <section className="page quiz worldcup-list">
      <h1 className="page-title">밸런스 게임</h1>
      <NewBalanceDialog />
      {questions === undefined && <p className="muted">불러오는 중…</p>}
      {questions === null && <p className="muted">질문을 불러오지 못했습니다.</p>}
      {questions?.length === 0 && <p className="muted">아직 질문이 없습니다.</p>}
      {questions?.length > 0 && (
        <ul className="quiz-topics">
          {questions.map((q) => {
            const result = results[q.id]
            const rate = percents(result)
            return (
              <li key={q.id}>
                <Link className="quiz-topic balance-card" to={`/balance/${q.id}`}>
                  {SIDES.map((side) => {
                    const { text, slug } = optionOf(q, side)
                    return (
                      <span key={side} className={`balance-row is-${side}${result?.mine === side ? ' is-mine' : ''}`}>
                        {bySlug.has(slug) && <Avatar character={bySlug.get(slug)} />}
                        <strong>{text}</strong>
                        {rate && <span className="balance-rate">{rate[side]}%</span>}
                      </span>
                    )
                  })}
                  <span className="balance-count">{result ? `${result.total}명이 골랐음` : '아직 아무도 안 골랐음'}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
