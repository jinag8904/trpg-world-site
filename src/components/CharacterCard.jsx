import { Link } from 'react-router-dom'
import { colorForAffiliation, shortNameOf, imageSrc, centerOnFace } from '../lib/world.js'
import { useEditedCharacter } from '../lib/characterEdits.jsx'
import { completenessOf, shownLevelOf, useCompleteBadges } from '../lib/completeness.js'
import CompleteBadge from './CompleteBadge.jsx'

// 인물 목록의 얼굴 카드: 일러스트(없으면 공통 실루엣) 아래쪽에 약칭만 얹는다. 풀네임은 가리키면 나온다.
// 평소엔 흑백이고, 가리키면 그 인물의 테마색(없으면 세력색)이 켜진다.
export default function CharacterCard({ character: fileCharacter }) {
  // 사이트에서 고친 약칭·테마색(검증 전)도 바로 반영한다.
  const { character, values } = useEditedCharacter(fileCharacter)
  const { bySlug: approvedBySlug } = useCompleteBadges()
  const hit = colorForAffiliation(character.affiliation)
  const color = character.themeColor || hit?.colors.stroke
  const style = color ? { '--card-color': color } : undefined
  // 카드에는 작은 그림을 쓰고, 올릴 때 고른 얼굴 자리를 가운데에 둔다.
  const art = character.illustrationSmall || character.illustration
  return (
    <Link to={`/characters/${character.slug}`} className="char-card" style={style} title={character.name} aria-label={character.name}>
      <span className={art ? 'char-card-art' : 'char-card-art is-placeholder'} aria-hidden="true">
        <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
      </span>
      <CompleteBadge level={shownLevelOf(approvedBySlug[character.slug], completenessOf(character, values))} className="char-card-complete" />
      <span className="char-body">
        <span className="char-name">{shortNameOf(character)}</span>
      </span>
    </Link>
  )
}
