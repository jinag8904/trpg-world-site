import { useState } from 'react'
import { shortNameOf, imageSrc, centerOnFace } from '../lib/world.js'
import { useCharacterFilters } from '../lib/characterFilters.js'
import CharacterFilters from './CharacterFilters.jsx'

// 인물을 체크해서 고르는 칸. 거르는 방법은 인물 목록과 같고, 필터를 바꿔도 체크는 그대로다. value: 고른 인물 slug들
export default function CharacterCheckList({ characters, value, onChange }) {
  const [where, setWhere] = useState({})
  const filters = useCharacterFilters(characters, where, setWhere)
  const { list, metaOf } = filters
  const picked = new Set(value)
  const allPicked = list.length > 0 && list.every((c) => picked.has(c.slug))

  const toggle = (slug) => onChange(picked.has(slug) ? value.filter((s) => s !== slug) : [...value, slug])
  const toggleShown = () => {
    const shown = new Set(list.map((c) => c.slug))
    const rest = value.filter((s) => !shown.has(s))
    onChange(allPicked ? rest : [...rest, ...shown])
  }
  // 찾기 칸에서 Enter를 눌러도 바깥 창의 '만들기'가 눌리지 않게 한다
  const keepEnter = (e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && e.preventDefault()

  return (
    <div className="character-check" onKeyDown={keepEnter}>
      <CharacterFilters filters={filters} idPrefix="picker" />
      <div className="character-check-actions">
        <button type="button" className="link-button" onClick={toggleShown} disabled={!list.length}>보이는 {list.length}명 {allPicked ? '해제' : '체크'}</button>
        <button type="button" className="link-button" onClick={() => onChange([])} disabled={!value.length}>모두 해제</button>
      </div>
      {list.length === 0 && <p className="muted">조건에 맞는 인물이 없습니다.</p>}
      <div className="character-check-list">
        {list.map((c) => {
          const art = c.illustrationSmall || c.illustration
          return (
            <label key={c.slug} className="character-check-item" title={c.name}>
              <input type="checkbox" checked={picked.has(c.slug)} onChange={() => toggle(c.slug)} />
              <span className="character-check-face" aria-hidden="true">
                <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, c.illustrationFace)} />
              </span>
              <span className="character-check-text">
                <span>{shortNameOf(c)}</span>
                <span className="muted">{metaOf(c)}</span>
              </span>
            </label>
          )
        })}
      </div>
    </div>
  )
}
