import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { creatorStats, reviewOf } from '../lib/creatorStats.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { isNew, menuById } from '../lib/navMenus.js'
import { Avatar } from '../pages/WeeklyQuestionPage.jsx'

// 홈의 창작자 분석: 창작자마다 대표 캐릭터 얼굴과 유형 이름. NEW 표시는 메뉴(navMenus.js)의 newUntil을 따른다.
export default function HomeCreators() {
  const characters = useEditedCharacters()
  const creators = useMemo(() => creatorStats(characters).creators.filter((c) => reviewOf(c.name)), [characters])
  if (creators.length === 0) return null
  return (
    <section className="home-card home-creators" aria-label="창작자 분석">
      <div className="home-card-head">
        <h2 className="home-card-title">창작자 분석{isNew(menuById('creators')) && <span className="nav-new">NEW</span>}</h2>
        <Link className="home-card-link" to="/creators">전체 →</Link>
      </div>
      <ul className="home-creators-list">
        {creators.map((c) => {
          const review = reviewOf(c.name)
          return (
            <li key={c.name}>
              <Link className="home-creators-item" to={`/creators/${encodeURIComponent(c.name)}`}>
                <Avatar character={c.characters.find((x) => x.slug === review.character)} />
                <span className="home-creators-text">
                  <span>{c.name}</span>
                  <strong>{review.type}</strong>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
