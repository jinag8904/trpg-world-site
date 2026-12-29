import reviews from '../data/creatorReviews.json'

// 창작자 분석 (2026-12-29 진이 정함). 숫자는 모두 인물 프로필에서 세고, 총평·유형 이름·대표 캐릭터는
// Claude가 프로필을 읽고 써서 src/data/creatorReviews.json에 둔다("관리할 거 정리해줘" 때 함께 새로 씀).

// 작풍 막대의 양쪽 이름. 값은 creatorReviews.json의 style에 이 순서로 1(왼쪽)~STYLE_STEPS(오른쪽), 가운데는 4.
// Claude가 창작자의 프로필 전체를 읽고 정한다. 캐릭터 하나하나에 매기지 않는다.
export const STYLE_STEPS = 7
export const STYLES = [
  ['유쾌함', '진지함'],
  ['따뜻함', '서늘함'],
  ['솔직함', '속을 숨김'],
  ['평범한 일상', '파란만장'],
  ['혼자 우뚝', '여럿이 함께'],
]

// 창작자 궁합에 쓰는 관계 종류. 색은 관계도 범례(RELATION_LEGEND)와 같다.
export const TENDENCIES = [
  { color: '#639922', label: '호감' },
  { color: '#D4537E', label: '설렘' },
  { color: '#A0703C', label: '가족' },
  { color: '#378ADD', label: '협력' },
  { color: '#C9A227', label: '의식' },
  { color: '#E24B4A', label: '대립' },
  { color: '#888780', label: '무관심' },
]

export const reviewOf = (creator) => reviews[creator] || null

const factOf = (character, key) => String(character.editable?.[key] || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim()

// true = 인간, false = 인간 아님, null = 모름. 이능을 쓰는 사람(이능력자)과 힘을 받은 인간도 인간으로 센다.
export function isHuman(character) {
  const race = factOf(character, '종족')
  if (!race || race === '?' || race.includes('미정')) return null
  return race.startsWith('인간') || race.endsWith(' 인간') || race === '이능력자'
}

// 'f' = 여, 'm' = 남, null = 그 밖이거나 모름
export function genderOf(character) {
  const text = factOf(character, '성별(여/남)')
  if (/^여(성|자)?$/.test(text)) return 'f'
  if (/^남(성|자)?$/.test(text)) return 'm'
  return null
}

const sharesOf = (counts) => {
  const total = counts.reduce((a, b) => a + b, 0)
  return counts.map((n) => (total ? (n / total) * 100 : 0))
}
const countColors = (relations) => TENDENCIES.map((t) => relations.filter((r) => r.color === t.color).length)

// 창작자마다 한 덩어리. 캐릭터가 많은 창작자부터. average: 모든 창작자의 관계 비율 평균(%).
export function creatorStats(characters) {
  const creatorOf = new Map(characters.map((c) => [c.slug, c.creatorName]))
  const names = [...new Set(characters.map((c) => c.creatorName).filter(Boolean))]
  const creators = names.map((name) => {
    const own = characters.filter((c) => c.creatorName === name)
    const relations = own.flatMap((c) => c.relations || []).filter((r) => TENDENCIES.some((t) => t.color === r.color))
    const humans = own.map(isHuman)
    const genders = own.map(genderOf)
    return {
      name,
      characters: own,
      relationCount: relations.length,
      perCharacter: relations.length / own.length,
      shares: sharesOf(countColors(relations)),
      human: humans.filter((v) => v === true).length,
      nonHuman: humans.filter((v) => v === false).length,
      female: genders.filter((v) => v === 'f').length,
      male: genders.filter((v) => v === 'm').length,
      partners: partnersOf(name, characters, creatorOf),
    }
  }).sort((a, b) => b.characters.length - a.characters.length || a.name.localeCompare(b.name, 'ko'))
  const average = TENDENCIES.map((_, i) => creators.reduce((sum, c) => sum + c.shares[i], 0) / (creators.length || 1))
  return { creators, average }
}

// 다른 창작자와 이어진 관계(서로의 캐릭터가 상대를 보는 선 모두). 많이 이어진 순서.
function partnersOf(name, characters, creatorOf) {
  const found = new Map()
  for (const c of characters) {
    for (const r of c.relations || []) {
      const to = creatorOf.get(r.target)
      if (!c.creatorName || !to || c.creatorName === to || (c.creatorName !== name && to !== name)) continue
      const other = c.creatorName === name ? to : c.creatorName
      found.set(other, [...(found.get(other) || []), r])
    }
  }
  return [...found]
    .map(([other, relations]) => ({ name: other, counts: countColors(relations) }))
    .map((p) => ({ ...p, total: p.counts.reduce((a, b) => a + b, 0) }))
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total)
}


// 테마색 띠 순서: 무채색은 뒤로, 나머지는 색상환 순서
export function byHue(characters) {
  const keyOf = (hex) => {
    const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    const max = Math.max(r, g, b)
    const d = max - Math.min(r, g, b)
    if (d < 0.06) return 1000 - max
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return h * 60
  }
  return characters
    .filter((c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.themeColor || ''))
    .sort((a, b) => keyOf(a.themeColor) - keyOf(b.themeColor))
}
