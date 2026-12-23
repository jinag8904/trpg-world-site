import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TOPICS, useWorldcupTopics, deleteTopic, filterLabel } from '../lib/worldcup.js'
import { friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import NewWorldcupTopicDialog from '../components/NewWorldcupTopicDialog.jsx'

// 이상형 월드컵 목록: 진이 정한 주제가 먼저, 그 아래에 친구들이 만든 주제가 최신순. 목록 모양은 퀴즈 목록과 같다.
export default function WorldcupListPage() {
  const { topics, reload } = useWorldcupTopics()
  const { userId, isAdmin, nameOf } = useAuth()
  const [error, setError] = useState('')

  async function remove(topic) {
    if (!window.confirm(`'${topic.label}' 주제를 지울까요?\n우승·승률 기록도 함께 지워지고 되돌릴 수 없습니다.`)) return
    setError('')
    const { error: err } = await deleteTopic(topic.id)
    if (err) return setError(friendlyError(err))
    reload()
  }

  return (
    <section className="page quiz worldcup-list">
      <h1 className="page-title">월드컵</h1>
      <NewWorldcupTopicDialog />
      <ul className="quiz-topics">
        {TOPICS.map((t) => (
          <li key={t.id}>
            <Link className="quiz-topic" to={`/worldcup/${t.id}`}>
              <strong className="quiz-topic-title">{t.label}</strong>
            </Link>
          </li>
        ))}
      </ul>
      {topics === null && <p className="muted">친구들이 만든 주제를 불러오지 못했습니다.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {topics?.length > 0 && (
        <>
          <h2 className="quiz-sub-title">친구들이 만든 주제</h2>
          <ul className="quiz-topics">
            {topics.map((t) => (
              <li key={t.id} className="worldcup-made">
                <Link className="quiz-topic" to={`/worldcup/${t.id}`}>
                  <strong className="quiz-topic-title">{t.label}</strong>
                  <span className="quiz-topic-count">{[filterLabel(t), nameOf(t.user_id, t.nickname)].filter(Boolean).join(' / ')}</span>
                </Link>
                {(isAdmin || (userId && userId === t.user_id)) && (
                  <button type="button" className="link-button" aria-label={`'${t.label}' 지우기`} onClick={() => remove(t)}>지우기</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
