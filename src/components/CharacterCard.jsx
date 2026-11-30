import { Link } from 'react-router-dom'
import { colorForAffiliation } from '../lib/world.js'

export default function CharacterCard({ character }) {
  const hit = colorForAffiliation(character.affiliation)
  const style = hit ? { '--f-stroke': hit.colors.stroke } : undefined
  const initial = character.name.replace(/[^가-힣A-Za-z]/g, '').slice(0, 1) || '?'
  return (
    <Link to={`/characters/${character.slug}`} className="char-card" style={style}>
      <span className="char-initial" aria-hidden="true">{initial}</span>
      <span className="char-body">
        <span className="char-name">{character.name}</span>
        <span className="char-meta">
          {character.session && character.session !== '[미정]' ? character.session : '세션 미정'}
          {' · '}
          {character.creator && character.creator !== '[미정]' ? character.creator : '창작자 미정'}
        </span>
        <span className="char-aff">{hit ? hit.key : character.affiliation?.replace('[미정]', '소속 미정')}</span>
      </span>
    </Link>
  )
}
