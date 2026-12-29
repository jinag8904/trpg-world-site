import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEditedCharacters, useCharacterEdits } from '../lib/characterEdits.jsx'
import { shortNameOf } from '../lib/world.js'
import { shuffle } from '../lib/quiz.js'
import { Avatar } from '../pages/WeeklyQuestionPage.jsx'
import settings from '../data/settings.json'

// 홈의 인물 둘러보기: 최근 며칠 안에 편집된 인물을 먼저(최근 것부터), 나머지는 들어올 때마다 무작위.
// 노란 점은 아직 검증하지 않은 편집이 있는 인물 (편집 화면의 점과 같은 뜻).
// 기간은 recentDays, 보일 얼굴 수는 homeCharacterCount(src/data/settings.json).
const DAYS = Number(settings.recentDays) > 0 ? Number(settings.recentDays) : 7
const COUNT = Number(settings.homeCharacterCount) > 0 ? Number(settings.homeCharacterCount) : 12

export default function HomeCharacters() {
  const characters = useEditedCharacters()
  const { rows } = useCharacterEdits()

  // 무작위 순서는 처음 들어왔을 때 한 번만 정한다(편집 기록이 늦게 와도 섞인 순서가 바뀌지 않게).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const randomOrder = useMemo(() => shuffle(characters.map((c) => c.slug)), [characters.length])

  const list = useMemo(() => {
    const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString()
    const recent = []
    for (const r of rows || []) {
      if (!r?.created_at || r.created_at < since) continue // 기록은 최신순
      if (!recent.includes(r.character_slug)) recent.push(r.character_slug)
    }
    const bySlug = Object.fromEntries(characters.map((c) => [c.slug, c]))
    const recentChars = recent.map((s) => bySlug[s]).filter(Boolean)
    const rest = randomOrder.filter((s) => !recent.includes(s)).map((s) => bySlug[s]).filter(Boolean)
    const waiting = new Set((rows || []).filter((r) => r && !r.verified_at).map((r) => r.character_slug))
    return [...recentChars, ...rest].slice(0, COUNT).map((c) => ({ c, isWaiting: waiting.has(c.slug) }))
  }, [characters, rows, randomOrder])

  return (
    <section className="home-card home-people" aria-label="인물 둘러보기">
      <div className="home-card-head">
        <h2 className="home-card-title">인물 둘러보기</h2>
        <Link className="home-card-link" to="/characters">전체 {characters.length} →</Link>
      </div>
      <ul className="home-people-row">
        {list.map(({ c, isWaiting }) => (
          <li key={c.slug}>
            <Link className="home-person" to={`/characters/${c.slug}`}>
              <span className="home-person-face">
                <Avatar character={c} />
                {isWaiting && <i className="home-person-dot" title="검증 전 수정" aria-label="검증 전 수정" />}
              </span>
              <span className="home-person-name">{shortNameOf(c)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
