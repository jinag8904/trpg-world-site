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
  // README의 용어는 자료 페이지에 있다. 빈칸 지도는 사이트에 보이는 곳이 없다.
  if (target === 'README.md' && section === '용어') return { to: '/about/glossary' }
  if (target === 'README.md' && section && section.startsWith('빈칸 지도')) return null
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
    // 짧은 세력 이름('도사', '테러리스트')은 상자 이름('도사 학교', '테러리스트들')의 앞부분이어도 찾는다.
    .filter((c) => text.includes(c.key) || (text.length >= 2 && c.key.startsWith(text)))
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

// 세력에 속한 인물: 인물의 소속 글자에서 찾은 세력 이름이 그 세력 이름에 들어 있으면 그 세력 사람이다.
// 세력 페이지 카드와 테마곡 플레이리스트가 같이 쓴다. list를 주면 그 목록(사이트에서 고친 인물)에서 찾는다.
// 공개 소속 글이나 인물 목록의 '목록 분류'(무리 · 유파 · 하위 유파, 예: '닌자 · 히라사카')의 유파로 그 세력 사람을 모은다.
// 맨 앞 무리 이름('닌자')은 보지 않는다. 같은 이름의 세력('닌자')에 모두 들어가 버리기 때문이다.
export function factionMembers(faction, list = world.characters) {
  return list.filter((c) => {
    const parts = String(c.listGroup || '').split('·').map((x) => x.trim()).filter(Boolean).slice(1)
    if (parts.some((part) => faction.name.includes(part))) return true
    const key = colorForAffiliation(c.affiliation)?.key
    return Boolean(key) && faction.name.includes(key.split(' ')[0])
  })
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
  'races.md': '자료 · 종족',
  'abilities.md': '자료 · 능력·기술',
  'README.md': '홈',
}

export function placeOf(pageFile, sectionTitle) {
  if (!pageFile) return null
  const section = sectionTitle || ''
  let page = PAGE_NAMES[pageFile]
  const ch = /^characters\/(.+)\.md$/.exec(pageFile)
  if (ch) page = `인물 · ${characterBySlug(ch[1])?.name || ch[1]}`
  else if (!page) page = world.files[pageFile]?.title || pageFile
  // 관계도는 README에 있지만 보이는 페이지가 따로 있다. 빈칸 지도는 사이트에 보이는 곳이 없어 링크 없이 이름만.
  if (pageFile === 'README.md' && section.startsWith('관계도')) return { label: `관계도 › ${section.replace(/^관계도 · /, '')}`, to: '/relations' }
  if (pageFile === 'README.md' && section.startsWith('빈칸 지도')) return { label: section, to: null }
  if (pageFile === 'README.md' && section === '용어') return { label: '자료 › 용어', to: '/about/glossary' }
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

// 인물 목록 카드에 쓰는 약칭. 인물 파일의 "약칭:" 줄이 먼저고, 없으면 관계도에 적힌 짧은 이름(예: '쇼코', '에셀')이 있으면 그것을 쓰고,
// 없으면 띄어쓰기로 나뉜 이름의 마지막 낱말을 쓴다.
let shortNames = null
export function shortNameOf(character) {
  if (character.shortName) return character.shortName
  if (!shortNames) {
    shortNames = new Map()
    for (const map of world.relationMaps || []) {
      for (const n of map.graph?.nodes || []) {
        if (n.shape !== 'person') continue
        const label = String(n.label || '').split(' · ')[0].trim()
        const c = characterForLabel(label)
        if (!c || label.length >= c.name.length) continue
        const prev = shortNames.get(c.slug)
        if (!prev || label.length < prev.length) shortNames.set(c.slug, label)
      }
    }
  }
  return shortNames.get(character.slug) || character.name.split(/\s+/).pop()
}

// 그림 경로 → img src. 사이트에 올린 그림은 전체 주소, 세계관 폴더 그림은 사이트 안 경로(images/…)다.
export const imageSrc = (pathOrUrl) => (/^https?:/i.test(pathOrUrl) ? pathOrUrl : `${import.meta.env.BASE_URL}${pathOrUrl}`)

// 얼굴 틀을 잘린 칸에 맞춘다. img의 onLoad에서 부른다. face: '가로% 세로% 틀%'(틀%는 없어도 됨)
// - 틀 크기가 없으면: 그림을 칸에 꽉 채우고(cover) 얼굴 자리가 칸 가운데에 오게 object-position만 맞춘다.
// - 틀 크기가 있으면: 틀 한 변이 칸에 꽉 차게 그림을 키우고 틀을 가운데에 둔다. 칸 밖은 부모가 잘라 낸다(overflow: hidden).
//   크기·자리는 칸에 대한 %로 적어서, 칸 크기가 바뀌어도 맞는다. 그림 가장자리 밖이 보이지 않게 자리를 막는다.
export function centerOnFace(img, face) {
  if (!img) return
  // 같은 img에 다른 인물 그림이 들어오면(관계 그림에서 가운데 인물 바꾸기 등) 앞 인물의 확대 값이 남아 계속 커진다. 먼저 지운다.
  for (const k of ['width', 'height', 'maxWidth', 'objectFit', 'marginLeft', 'marginTop', 'objectPosition']) img.style[k] = ''
  if (!face) return
  const [fx, fy, fs] = face.split(' ').map((v) => parseFloat(v) / 100)
  const bw = img.clientWidth
  const bh = img.clientHeight
  const nw = img.naturalWidth
  const nh = img.naturalHeight
  if (!bw || !bh || !nw || !nh) return
  const clamp = (v, max) => Math.max(0, Math.min(max, v))
  const cover = Math.max(bw / nw, bh / nh)
  const zoom = fs > 0 ? Math.max(cover, Math.max(bw, bh) / (fs * Math.min(nw, nh))) : cover
  const sw = nw * zoom
  const sh = nh * zoom
  if (zoom === cover) {
    const px = sw > bw ? clamp((fx * sw - bw / 2) / (sw - bw), 1) : 0.5
    const py = sh > bh ? clamp((fy * sh - bh / 2) / (sh - bh), 1) : 0.5
    img.style.objectPosition = `${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%`
    return
  }
  const ox = clamp(fx * sw - bw / 2, sw - bw)
  const oy = clamp(fy * sh - bh / 2, sh - bh)
  // margin %는 위·아래도 부모의 가로 길이를 기준으로 한다.
  Object.assign(img.style, {
    width: `${(sw / bw) * 100}%`,
    height: `${(sh / bh) * 100}%`,
    maxWidth: 'none',
    objectFit: 'fill',
    marginLeft: `${(-ox / bw) * 100}%`,
    marginTop: `${(-oy / bw) * 100}%`,
  })
}
