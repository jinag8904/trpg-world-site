import { Link } from 'react-router-dom'
import { useWeeklyQuestion, Avatar } from '../pages/WeeklyQuestionPage.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'

// 홈 맨 위 큰 카드: 금주의 질문, 답을 단 캐릭터 얼굴 몇 개와 수, "답하러 가기".
// 질문이 없으면 아무것도 보이지 않는다.
const FACES = 5

export default function WeeklyQuestionTeaser() {
  const { round, answers } = useWeeklyQuestion()
  const characters = useEditedCharacters()
  if (!round) return null
  const bySlug = Object.fromEntries(characters.map((c) => [c.slug, c]))
  const faces = []
  for (const a of answers) {
    const c = bySlug[a.character_slug]
    if (!c) {
      console.warn('[금주의 질문 카드] 없는 인물', a.character_slug)
      continue
    }
    if (!faces.includes(c)) faces.push(c)
    if (faces.length >= FACES) break
  }
  return (
    <section className="home-card home-weekly" aria-label="금주의 질문">
      <div className="home-card-head">
        <span className="home-weekly-label">금주의 질문</span>
        <Link className="home-card-link" to="/weekly/archive">지난 답변 모아 보기 →</Link>
      </div>
      <Link className="home-weekly-question" to="/weekly">{round.question_body}</Link>
      <div className="home-weekly-foot">
        <div className="home-weekly-faces">
          {faces.map((c) => <Avatar key={c.slug} character={c} />)}
          <span className="home-weekly-count">답변을 남긴 캐릭터 {answers.length}명</span>
        </div>
        <Link className="button primary" to="/weekly">답하러 가기</Link>
      </div>
    </section>
  )
}
