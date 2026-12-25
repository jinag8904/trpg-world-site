import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { TOPICS, useWorldcupTopics } from '../lib/worldcup.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { Top } from '../components/HomeWorldcup.jsx'
import NewWorldcupTopicDialog from '../components/NewWorldcupTopicDialog.jsx'

// 이상형 월드컵 목록: 모든 주제를 최신순으로 한 줄기에 둔다. 진이 정한 주제는 가장 먼저 만든 것이라 맨 뒤에 온다. 주제마다 지금 우승 1위를 보여 준다.
export default function WorldcupListPage() {
  const { topics } = useWorldcupTopics()
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => Object.fromEntries(characters.map((c) => [c.slug, c])), [characters])

  return (
    <section className="page quiz worldcup-list">
      <h1 className="page-title">월드컵</h1>
      <NewWorldcupTopicDialog />
      {topics === null && <p className="muted">친구들이 만든 주제를 불러오지 못했습니다.</p>}
      {/* 불러오는 동안 기본 주제만 먼저 나왔다가 아래로 밀리지 않게, 다 모인 뒤에 보여 준다 */}
      {topics === undefined ? <p className="muted">불러오는 중…</p> : (
        <ul className="quiz-topics">
          {[...(topics || []), ...TOPICS].map((t) => (
            <li key={t.id}>
              <Link className="quiz-topic" to={`/worldcup/${t.id}`}>
                <strong className="quiz-topic-title">{t.label}</strong>
                <Top topic={t.id} bySlug={bySlug} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
