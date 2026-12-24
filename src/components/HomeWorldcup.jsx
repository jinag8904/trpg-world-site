import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOPICS, loadRanking, useWorldcupTopics } from '../lib/worldcup.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { shortNameOf } from '../lib/world.js'
import { shuffle } from '../lib/quiz.js'
import { Avatar } from '../pages/WeeklyQuestionPage.jsx'

// 홈의 이상형 월드컵: 진이 정한 주제마다 지금 우승 1위를 보여 준다. 친구들이 만든 주제는 '전체' 수에만 넣는다.
export default function HomeWorldcup() {
  const characters = useEditedCharacters()
  const { topics: made } = useWorldcupTopics()
  const bySlug = useMemo(() => Object.fromEntries(characters.map((c) => [c.slug, c])), [characters])

  return (
    <section className="home-card home-worldcup" aria-label="이상형 월드컵">
      <div className="home-card-head">
        <h2 className="home-card-title">이상형 월드컵</h2>
        <Link className="home-card-link" to="/worldcup">전체 {made ? `${TOPICS.length + made.length} ` : ''}→</Link>
      </div>
      <ul className="home-worldcup-list">
        {TOPICS.map((t) => (
          <li key={t.id}>
            <Link className="home-worldcup-topic" to={`/worldcup/${t.id}`}>
              <strong>{t.label}</strong>
              <Top topic={t.id} bySlug={bySlug} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

// 주제 하나의 우승 1위. 홈과 월드컵 주제 목록이 함께 쓴다. 공동 1위면 얼굴을 겹쳐 FACES명까지 보여 주고, 누구를 보여 줄지는 화면을 열 때마다 무작위로 고른다.
const FACES = 3
export function Top({ topic, bySlug }) {
  // undefined = 불러오는 중, null = 못 불러옴
  const [rows, setRows] = useState(undefined)
  useEffect(() => {
    let alive = true
    loadRanking(topic).then((r) => alive && setRows(r))
    return () => {
      alive = false
    }
  }, [topic])
  const order = useMemo(() => shuffle((rows || []).filter((r) => r.place === 1).map((r) => r.character_slug)), [rows])
  if (rows === undefined) return <span className="home-worldcup-top">불러오는 중…</span>
  if (rows === null) return <span className="home-worldcup-top">순위를 불러오지 못했습니다</span>
  const firsts = order.map((slug) => bySlug[slug]).filter(Boolean)
  if (firsts.length === 0) return <span className="home-worldcup-top">첫 우승을 기다리는 중</span>
  const names = firsts.length <= 2 ? firsts.map(shortNameOf).join(', ') : `${firsts.length}명`
  return (
    <span className="home-worldcup-top">
      <span className="home-worldcup-faces">
        {firsts.slice(0, FACES).map((c) => <Avatar key={c.slug} character={c} />)}
      </span>
      <span>{firsts.length > 1 ? '공동 1위' : '1위'} {names}</span>
    </span>
  )
}
