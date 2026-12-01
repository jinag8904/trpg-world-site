import { colorForAffiliation, tidyOriginal } from '../lib/world.js'

// 소속 글자를 세력 색 배지로 보여 준다. 색을 못 찾으면 기본 색을 쓴다.
export default function FactionBadge({ text }) {
  if (!text || text === '[미정]') return <span className="faction-badge none">소속 미정</span>
  const hit = colorForAffiliation(text)
  const style = hit
    ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text }
    : undefined
  return (
    <span className={hit ? 'faction-badge' : 'faction-badge plain'} style={style}>
      {tidyOriginal(text)}
    </span>
  )
}
