import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { useBalance, optionOf, percents, saveBalanceVote, deleteBalanceQuestion, SIDES } from '../lib/balance.js'
import { Avatar } from './WeeklyQuestionPage.jsx'
import BalanceComments from '../components/BalanceComments.jsx'

// 밸런스 게임 질문 하나: 고르면 비율이 보인다. 다시 고를 수 있다. 아래에 댓글.
export default function BalancePage() {
  const { id } = useParams()
  const { questions, results, reloadResults } = useBalance()
  const question = questions?.find((q) => q.id === id)
  if (!question) {
    return (
      <section className="page">
        {questions === undefined ? <p className="muted">불러오는 중…</p> : (
          <>
            <h1 className="page-title">{questions === null ? '질문을 불러오지 못했습니다' : '없는 질문입니다'}</h1>
            <p className="quiz-back"><Link to="/balance">← 밸런스 게임 목록</Link></p>
          </>
        )}
      </section>
    )
  }
  // 이 질문 다음(더 오래된 것)부터 돌아가며 아직 안 고른 질문을 찾는다
  const at = questions.indexOf(question)
  const next = [...questions.slice(at + 1), ...questions.slice(0, at)].find((q) => !results[q.id]?.mine)
  return <Question key={id} question={question} result={results[id]} next={next} onVoted={reloadResults} />
}

function Question({ question, result, next, onVoted }) {
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rate = percents(result)
  const mine = result?.mine

  async function choose(side) {
    if (busy || side === mine) return
    setBusy(true)
    setError('')
    const ok = await saveBalanceVote(question.id, side)
    if (ok) await onVoted()
    else setError('저장하지 못했어요. 잠시 뒤에 다시 해 주세요.')
    setBusy(false)
  }

  return (
    <section className="page worldcup balance">
      <p className="quiz-back"><Link to="/balance">← 밸런스 게임 목록</Link></p>
      <h1 className="worldcup-title">둘 중 하나만 고른다면?</h1>
      <div className="balance-options">
        {SIDES.map((side) => {
          const { text, slug } = optionOf(question, side)
          return (
            <button
              key={side}
              type="button"
              className={`balance-option is-${side}${mine === side ? ' is-mine' : ''}`}
              style={{ '--rate': `${rate ? rate[side] : 0}%` }}
              aria-pressed={mine === side}
              disabled={busy}
              onClick={() => choose(side)}
            >
              {bySlug.has(slug) && <Avatar character={bySlug.get(slug)} />}
              <strong>{text}</strong>
              {rate && <span className="balance-rate">{rate[side]}%</span>}
            </button>
          )
        })}
      </div>
      <div className="balance-foot">
        <span className="muted">{result ? `${result.total}명이 골랐음` : '아직 아무도 안 골랐음'}</span>
        {next && <Link className="button" to={`/balance/${next.id}`}>다음 질문 →</Link>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <BalanceComments question={question} mine={mine} />
      <DeleteQuestion question={question} />
    </section>
  )
}

// 질문 지우기. 만든 사람과 관리자에게만 보이고, 잘못 누르지 않게 맨 아래에 둔다.
function DeleteQuestion({ question }) {
  const { userId, isAdmin } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  if (!isAdmin && !(userId && userId === question.user_id)) return null

  async function remove() {
    if (!window.confirm('이 질문을 지울까요?\n고른 기록과 댓글도 함께 지워지고 되돌릴 수 없습니다.')) return
    setError('')
    const { error: err } = await deleteBalanceQuestion(question.id)
    if (err) return setError(friendlyError(err))
    navigate('/balance', { replace: true })
  }

  return (
    <div className="worldcup-delete">
      <button type="button" className="link-button" onClick={remove}>이 질문 지우기</button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
