import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOPICS, useWorldcupTopics, deleteTopic } from '../lib/worldcup.js'
import { friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { Top } from '../components/HomeWorldcup.jsx'
import NewWorldcupTopicDialog from '../components/NewWorldcupTopicDialog.jsx'

// 이상형 월드컵 목록: 모든 주제를 최신순으로 한 줄기에 둔다. 진이 정한 주제는 가장 먼저 만든 것이라 맨 뒤에 온다. 주제마다 지금 우승 1위를 보여 준다.
export default function WorldcupListPage() {
  const { topics, reload } = useWorldcupTopics()
  const { userId, isAdmin } = useAuth()
  const [error, setError] = useState('')
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => Object.fromEntries(characters.map((c) => [c.slug, c])), [characters])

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
      {topics === null && <p className="muted">친구들이 만든 주제를 불러오지 못했습니다.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {/* 불러오는 동안 기본 주제만 먼저 나왔다가 아래로 밀리지 않게, 다 모인 뒤에 보여 준다 */}
      {topics === undefined ? <p className="muted">불러오는 중…</p> : (
        <ul className="quiz-topics">
          {[...(topics || []), ...TOPICS].map((t) => {
            const made = Boolean(t.created_at)
            return (
              <li key={t.id} className={made ? 'worldcup-made' : undefined}>
                <Link className="quiz-topic" to={`/worldcup/${t.id}`}>
                  <strong className="quiz-topic-title">{t.label}</strong>
                  <Top topic={t.id} bySlug={bySlug} />
                </Link>
                {made && (isAdmin || (userId && userId === t.user_id)) && (
                  <button type="button" className="link-button" aria-label={`'${t.label}' 지우기`} onClick={() => remove(t)}>지우기</button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
