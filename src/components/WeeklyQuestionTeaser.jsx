import { Link } from 'react-router-dom'
import { useWeeklyQuestion } from '../pages/WeeklyQuestionPage.jsx'

// 홈의 금주의 질문 한 줄과 "답하러 가기" 버튼. 질문이 없으면 아무것도 보이지 않는다.
export default function WeeklyQuestionTeaser() {
  const { round } = useWeeklyQuestion({ withAnswers: false })
  if (!round) return null
  return (
    <Link className="weekly-teaser" to="/weekly">
      <span className="weekly-teaser-label">금주의 질문</span>
      <span className="weekly-teaser-question">{round.question_body}</span>
      <span className="weekly-teaser-go">답하러 가기 →</span>
    </Link>
  )
}
