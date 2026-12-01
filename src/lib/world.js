// world.json을 읽고, 페이지들이 함께 쓰는 도우미를 모아 둔다.
import world from '../data/world.json'

export default world

export const STATUS = ['확정', '후보', '미정', '제안', '보류']

// 세계관 파일 경로를 사이트 주소로 바꾼다.
const FILE_ROUTES = {
  'README.md': '/',
  'characters/_index.md': '/characters',
  'factions/_overview.md': '/factions',
  'places.md': '/places',
  'timeline.md': '/events',
  'races.md': '/about/races',
  'abilities.md': '/about/abilities',
}

export function routeForFile(rel) {
  if (FILE_ROUTES[rel]) return FILE_ROUTES[rel]
  let m = /^characters\/(.+)\.md$/.exec(rel)
  if (m) return `/characters/${m[1]}`
  m = /^factions\/(.+)\.md$/.exec(rel)
  if (m) return `/factions/${m[1]}`
  return null
}

// 마크다운 안의 링크(href)를 사이트 주소로 바꾼다. sourceFile은 그 링크가 들어 있던 파일.
export function resolveLink(sourceFile, href) {
  if (!href) return null
  if (/^https?:\/\//.test(href)) return { external: href }
  const [rawPath, rawHash] = href.split('#')
  const section = rawHash ? safeDecode(rawHash) : null
  let target = sourceFile
  if (rawPath) {
    const parts = (sourceFile.includes('/') ? sourceFile.split('/').slice(0, -1) : [])
    for (const p of safeDecode(rawPath).split('/')) {
      if (p === '..') parts.pop()
      else if (p && p !== '.') parts.push(p)
    }
    target = parts.join('/')
  }
  const route = routeForFile(target)
  if (!route) return null
  return { to: section ? `${route}?s=${encodeURIComponent(section)}` : route }
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

// 제목 글자를 그대로 id로 쓴다. 링크의 #제목과 맞추기 위해서다.
export const sectionId = (title) => `s-${String(title).trim()}`

// 세력 이름(관계도 상자 이름)에서 첫 부분만 떼어 찾는 데 쓴다.
const colorKeys = Object.keys(world.factionColors || {}).map((label) => ({
  key: label.split(' · ')[0].trim(),
  colors: world.factionColors[label],
  label,
}))

// 소속 글자에 들어 있는 세력 이름으로 색을 찾는다. 못 찾으면 null.
export function colorForAffiliation(text) {
  if (!text) return null
  const hit = colorKeys
    .filter((c) => text.includes(c.key))
    .sort((a, b) => b.key.length - a.key.length)[0]
  return hit || null
}

// 관계도의 짧은 이름(예: '쇼코', '루카스', '나루세 · 요우키')으로 인물을 찾는다.
export function characterForLabel(label) {
  const base = String(label || '').split(' · ')[0].trim()
  if (!base) return null
  const list = world.characters
  return (
    list.find((c) => c.name === base) ||
    list.find((c) => c.name.split(/\s+/).includes(base)) ||
    list.find((c) => c.name.startsWith(base)) ||
    list.find((c) => c.name.includes(base)) ||
    null
  )
}

export function characterBySlug(slug) {
  return world.characters.find((c) => c.slug === slug) || null
}

// 파일 맨 위의 '# 제목' 줄을 뺀 본문.
export function bodyOf(rel) {
  const file = world.files[rel]
  if (!file) return ''
  return file.markdown.replace(/^# .*\n?/, '').trim()
}

export const unique = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))

// 의견이 달린 자리(파일 + 항목 제목)를 사람이 읽는 이름과 사이트 주소로 바꾼다. 관리 화면에서 쓴다.
const PAGE_NAMES = {
  'timeline.md': '사건',
  'places.md': '장소',
  'factions/_overview.md': '세력',
  'races.md': '종족',
  'abilities.md': '능력·기술',
  'README.md': '홈',
}

export function placeOf(pageFile, sectionTitle) {
  if (!pageFile) return null
  const section = sectionTitle || ''
  let page = PAGE_NAMES[pageFile]
  const ch = /^characters\/(.+)\.md$/.exec(pageFile)
  if (ch) page = `인물 · ${characterBySlug(ch[1])?.name || ch[1]}`
  else if (!page) page = world.files[pageFile]?.title || pageFile
  // 관계도와 빈칸 지도는 README에 있지만 보이는 페이지가 따로 있다.
  if (pageFile === 'README.md' && section.startsWith('관계도')) return { label: `관계도 › ${section.replace(/^관계도 · /, '')}`, to: '/relations' }
  if (pageFile === 'README.md' && section.startsWith('빈칸 지도')) return { label: `홈 › ${section}`, to: `/?s=${encodeURIComponent('빈칸 지도')}` }
  const route = routeForFile(pageFile)
  const to = route ? (section && section !== '전체' ? `${route}?s=${encodeURIComponent(section)}` : route) : null
  return { label: section && section !== '전체' ? `${page} › ${section}` : page, to }
}

// 읽기 편하게 원작 표시를 줄인다. 원본 파일은 그대로 두고 사이트에서만 바꾼다.
//  "히라사카 기관(원작 이름)" → "히라사카 기관",  "(원작 이름: 쿠라마 신류)" / "(원작: 쿠라마 신류)" → "(쿠라마 신류)"
export function tidyOriginal(text) {
  return String(text || '')
    .replace(/\s?\((원작 이름|원작 용어)\)/g, '')
    .replace(/\((?:원작 이름|원작):\s*/g, '(')
}
