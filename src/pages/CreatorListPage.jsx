import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { creatorStats, reviewOf } from '../lib/creatorStats.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { imageSrc } from '../lib/world.js'

// 포스터 그림: 얼굴 틀의 가운데가 보이게 맞춘다. 확대는 하지 않는다.
const focusOf = (character) => (character?.illustrationFace || '50% 25%').split(' ').slice(0, 2).join(' ')

// 창작자 분석 첫 화면: 대표 캐릭터 그림을 크게 쓴 포스터.
export default function CreatorListPage() {
  const characters = useEditedCharacters()
  const { creators } = useMemo(() => creatorStats(characters), [characters])
  return (
    <section className="page creator-list-page">
      <h1 className="page-title">창작자 분석</h1>
      <ul className="creator-list">
        {creators.map((c) => {
          const review = reviewOf(c.name)
          const face = c.characters.find((x) => x.slug === review?.character)
          return (
            <li key={c.name}>
              <Link className="creator-poster" to={`/creators/${encodeURIComponent(c.name)}`} style={face?.themeColor ? { '--creator': face.themeColor } : undefined}>
                <img src={imageSrc(face?.illustration || 'silhouette.svg')} alt="" style={{ objectPosition: focusOf(face) }} />
                <span className="creator-poster-text">
                  <span className="creator-poster-name">{c.name}</span>
                  <strong>{review?.type || '아직 분석 전'}</strong>
                  {review && <span className="creator-poster-summary">{review.summary}</span>}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
