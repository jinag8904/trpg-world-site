// 세계관 폴더의 마크다운 파일을 읽어 사이트가 쓰는 world.json으로 바꾼다.
// 원본은 언제나 세계관 폴더다. world.json은 직접 고치지 않는다.
// 실행: npm run data
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
// site.config.json은 진의 컴퓨터에만 있다(Git에 올리지 않음). 없으면 예시 파일을 복사해서 만든다.
const configFile = path.join(root, 'site.config.json')
if (!fs.existsSync(configFile)) {
  console.warn('[build-data] site.config.json이 없어요. site.config.example.json을 복사해 site.config.json을 만들고, worldDir에 세계관 폴더 경로를 넣어 주세요.')
  process.exit(1)
}
const config = readJson(configFile, {})
const worldDir = config.worldDir
const outFile = path.join(root, config.outFile || 'src/data/world.json')

if (!worldDir || !fs.existsSync(worldDir)) {
  console.warn(`[build-data] 세계관 폴더를 찾지 못했어요: ${worldDir}. site.config.json의 worldDir을 확인하세요.`)
  process.exit(1)
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    console.warn(`[build-data] ${file}을 읽지 못해 기본값을 씁니다.`)
    return fallback
  }
}

// 세계관 폴더 안의 .md 파일을 모두 모은다 (.obsidian 제외).
function walk(dir, base = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const rel = base ? `${base}/${entry.name}` : entry.name
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, rel))
    else if (entry.name.endsWith('.md')) out.push(rel)
  }
  return out
}

const files = {}
for (const rel of walk(worldDir)) {
  // 편집기가 저장하면서 바꾸는 모양도 읽는다: 목록 기호 "* " → "- ", "\[" → "[", "\]" → "]", "\_" → "_"
  // (코드 블록 안은 건드리지 않는다)
  let inCode = false
  const markdown = fs.readFileSync(path.join(worldDir, rel), 'utf8').replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      if (line.trimStart().startsWith('```')) inCode = !inCode
      if (inCode) return line
      return line.replace(/^(\s*)\* /, '$1- ').replace(/\\([[\]_])/g, '$1')
    })
    .join('\n')
  const titleLine = markdown.split('\n').find((l) => l.startsWith('# '))
  files[rel] = { title: titleLine ? titleLine.slice(2).trim() : rel, markdown }
}

function fileText(rel) {
  if (!files[rel]) {
    console.warn(`[build-data] ${rel} 파일이 없어 빈 내용으로 둡니다.`)
    return ''
  }
  return files[rel].markdown
}

// "## 제목" 단위로 나눈다. level 2 헤딩 아래의 내용을 한 덩어리로 본다.
function splitSections(markdown, level = 2) {
  const mark = '#'.repeat(level) + ' '
  const sections = []
  let current = null
  for (const line of markdown.split('\n')) {
    if (line.startsWith(mark)) {
      current = { title: line.slice(mark.length).trim(), lines: [] }
      sections.push(current)
    } else if (current) {
      current.lines.push(line)
    }
  }
  return sections.map((s) => ({ title: s.title, markdown: s.lines.join('\n').trim() }))
}

// 마크다운 표를 [{열이름: 값}]으로 바꾼다. 셀 안의 [글자](링크)는 {text, href}로 둔다.
function parseTable(markdown) {
  const rows = markdown.split('\n').filter((l) => l.trim().startsWith('|'))
  if (rows.length < 2) return []
  const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  const head = cells(rows[0])
  return rows.slice(2).map((line) => {
    const values = cells(line)
    const row = {}
    head.forEach((h, i) => {
      row[h] = values[i] ?? ''
    })
    return row
  })
}

function linkOf(cell) {
  const m = /\[([^\]]+)\]\(([^)]+)\)/.exec(cell || '')
  return m ? { text: m[1], href: m[2] } : { text: (cell || '').trim(), href: null }
}

const stripLinks = (s) => (s || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

// 인물 목록: characters/_index.md의 표
const characters = parseTable(fileText('characters/_index.md'))
  .map((row) => {
    const link = linkOf(row['이름'])
    const slug = link.href ? link.href.replace(/\.md$/, '') : null
    if (!slug) {
      console.warn(`[build-data] 인물 목록에 링크가 없는 줄을 건너뜁니다: ${row['이름']}`)
      return null
    }
    return {
      slug,
      name: link.text,
      creator: stripLinks(row['창작자']),
      session: '', // README 세션 표에서 채운다 (아래)
      affiliation: stripLinks(row['공개 소속']),
      // 목록 분류: 인물 목록의 무리·유파·하위 유파(예: "닌자 · 하스바", "일반인"). 비면 공개 소속·상태 줄로 나눈다. (src/lib/characterGroups.js)
      listGroup: stripLinks(row['목록 분류'] || '').trim(),
      file: `characters/${slug}.md`,
    }
  })
  .filter(Boolean)

// 일러스트: 세계관 폴더 images/의 그림을 사이트 public/images/로 복사한다. 배포할 때마다 새로 맞춘다.
const imageSrcDir = path.join(worldDir, 'images')
const imageOutDir = path.join(root, 'public', 'images')
fs.rmSync(imageOutDir, { recursive: true, force: true })
function copyIllustration(name, fileName) {
  const base = path.basename(fileName.trim())
  const from = path.join(imageSrcDir, base)
  if (!fs.existsSync(from)) {
    console.warn(`[build-data] ${name}의 일러스트 파일이 images/ 폴더에 없어요: ${base}`)
    return null
  }
  fs.mkdirSync(imageOutDir, { recursive: true })
  fs.copyFileSync(from, path.join(imageOutDir, base))
  const kb = Math.round(fs.statSync(from).size / 1024)
  if (kb > 800) console.warn(`[build-data] ${name}의 일러스트가 ${kb}KB예요. webp로 줄이면 페이지가 빨리 열려요.`)
  return `images/${encodeURIComponent(base)}`
}
// 작은 그림(인물 목록 카드·관계 카드용): images/에 '이름-small.webp'가 있으면 그것을, 없으면 큰 그림을 쓴다.
function copySmallIllustration(fileName, bigPath) {
  const base = path.basename(fileName.trim()).replace(/(\.[a-z0-9]+)$/i, '-small$1')
  const from = path.join(imageSrcDir, base)
  if (!fs.existsSync(from)) return bigPath
  fs.copyFileSync(from, path.join(imageOutDir, base))
  return `images/${encodeURIComponent(base)}`
}
// 원본 그림(편집 화면의 "원본으로 되돌리기"용): images/에 '이름-original.webp'(또는 .png)가 있으면 함께 복사한다.
function copyOriginalIllustration(fileName) {
  for (const ext of ['webp', 'png']) {
    const base = path.basename(fileName.trim()).replace(/.[a-z0-9]+$/i, `-original.${ext}`)
    const from = path.join(imageSrcDir, base)
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(imageOutDir, base))
  }
}
// 일러스트 줄: "파일이름.webp (얼굴 50% 22% 30%)" → { file, face: '50% 22% 30%' }. 얼굴 틀의 가운데(가로·세로 %)와 틀 한 변(그림 짧은 쪽의 %).
// 작은 카드는 이 틀 안을 칸에 꽉 차게 보여 준다. 틀 크기가 없으면 확대 없이 가운데만 맞춘다.
// (src/lib/characterEdits.jsx에도 같은 함수)
const FACE_RE = /\s*\(얼굴\s*(\d{1,3})%\s+(\d{1,3})%(?:\s+(\d{1,3})%)?\)\s*$/
function parseIllustration(text) {
  const m = FACE_RE.exec(text || '')
  const face = m ? [m[1], m[2], m[3]].filter(Boolean).map((n) => `${Math.min(100, Number(n))}%`).join(' ') : null
  return { file: String(text || '').replace(FACE_RE, '').trim(), face }
}

// 인물 페이지 탭의 재료: 맨 위 칸들(- 이름: 값), '## 칸'들, 관계 목록
const YOUTUBE_ID = /(?:youtube\.com\/watch\?(?:[^#\s)]*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/
// 인물 한 명에 보여 줄 테마곡 수의 최대(진이 정함). src/lib/characterEdits.jsx와 맞춘다.
const MAX_THEME_SONGS = 3
// 테마곡 칸 글 → [{ url, videoId, title }]. [곡 이름](주소)와 맨 주소를 적힌 차례대로 읽는다. (src/lib/characterEdits.jsx에도 같은 함수)
function parseThemeSongs(text, onBad = () => {}) {
  const songs = []
  for (const m of String(text || '').matchAll(/\[([^\]]*)\]\(([^)\s]+)\)|(https?:\/\/[^\s,]+)/g)) {
    const url = m[2] || m[3]
    const videoId = (YOUTUBE_ID.exec(url) || [])[1]
    if (videoId) songs.push({ url, videoId, title: (m[1] || '').trim() })
    else onBad(url)
  }
  return songs
}
// 사이트 편집 모드에서 고칠 수 있는 칸 (supabase/character_edits.sql의 목록과 같게 둔다)
const EDITABLE_TOP = ['한 줄 소개', '대사', '약칭', '원어 이름', '테마색', '테마곡', '일러스트']
const EDITABLE_FACTS = ['직업/소속', '종족', '성별(여/남)', '나이', '취미', '버릇', '사상/신념']
// 긴 칸: 인물 파일의 ## 칸 글 전체. 외면·내면·소속은 인적사항 줄을 뺀 나머지 글.
const EDITABLE_SECTIONS = ['소속', '능력', '배경 이야기', '외면', '내면', '연관 자료']
const slugSet = new Set(characters.map((c) => c.slug))
const cleanLabel = (s) =>
  stripLinks(s)
    .replace(/\[(확정|후보|미정|제안|보류)\]/g, '')
    .replace(/\s*→.*$/, '')
    .replace(/\s*\([^)]*파일[^)]*\)/g, '')
    .replace(/[.\s]+$/, '')
    .trim()

// 인물 파일 관계 줄에 적는 색 이름 → 관계도 선 색 (README 관계도의 선 색과 같다)
const LINE_COLOR = { 초록: '#639922', 파랑: '#378ADD', 분홍: '#D4537E', 갈색: '#A0703C', 빨강: '#E24B4A', 회색: '#888780', 노랑: '#C9A227' }

for (const c of characters) {
  const md = fileText(c.file)
  const top = md.split(/\n## /)[0]
  const fields = []
  for (const line of top.split('\n')) {
    const m = /^- ([^:\n]{1,20}):\s*(.*)$/.exec(line)
    if (m) fields.push({ key: m[1].trim(), value: m[2].trim() })
  }
  const field = (key) => fields.find((f) => f.key === key)?.value || ''
  c.intro = field('한 줄 소개')
  // 배경 인물: 이야기에 다시 나오지 않는 인물. 인물 목록에서 따로 모으고 관계도에서 흐리게 그린다.
  c.background = field('상태').includes('배경 인물')
  // 인물 페이지 맨 위(게임 캐릭터 소개처럼)에 쓰는 칸: 대사, 테마곡(유튜브 주소), 일러스트(images/ 폴더의 파일 이름)
  const filled = (v) => (v && !v.includes('[미정]') ? v : '')
  c.quote = filled(field('대사')).replace(/^['‘"“]\s*/, '').replace(/\s*['’"”]$/, '')
  // 테마곡은 여러 곡도 된다: 주소를 쉼표로 나누거나, [곡 이름](주소)로 이름을 붙인다.
  c.themeSongs = parseThemeSongs(filled(field('테마곡')), (url) =>
    console.warn(`[build-data] ${c.name}의 테마곡 주소에서 유튜브 영상을 찾지 못했어요: ${url}`))
  if (c.themeSongs.length > MAX_THEME_SONGS) {
    console.warn(`[build-data] ${c.name}의 테마곡이 ${c.themeSongs.length}곡이에요. 앞의 ${MAX_THEME_SONGS}곡만 보여 줘요.`)
    c.themeSongs = c.themeSongs.slice(0, MAX_THEME_SONGS)
  }
  const illust = parseIllustration(stripLinks(filled(field('일러스트'))))
  c.illustration = illust.file ? copyIllustration(c.name, illust.file) : null
  c.illustrationSmall = c.illustration ? copySmallIllustration(illust.file, c.illustration) : null
  if (c.illustration) copyOriginalIllustration(illust.file)
  c.illustrationFace = c.illustration ? illust.face : null
  // 테마색: 인물 페이지 맨 위를 칠하는 색(#7B4FD6 같은 색 코드). 없으면 사이트가 소속 세력 색을 쓴다.
  const color = filled(field('테마색')).replace(/[`\s]/g, '')
  c.themeColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : null
  if (color && !c.themeColor) console.warn(`[build-data] ${c.name}의 테마색이 색 코드(#7B4FD6 모양)가 아니에요: ${color}`)
  // 원어 이름: 페이지 맨 위 뒤에 흐리게 까는 이름(일본 인물은 한자, 영어권은 영어). 없으면 한국어 이름을 쓴다.
  c.nativeName = stripLinks(filled(field('원어 이름')))
  // 약칭: 인물 목록 카드에 쓰는 짧은 이름. 없으면 사이트가 관계도의 짧은 이름이나 이름의 마지막 낱말을 쓴다.
  c.shortName = stripLinks(filled(field('약칭')))
  c.fields = fields.filter((f) => !['창작자', '출처 세션', '한 줄 소개', '대사', '테마곡', '일러스트', '테마색', '원어 이름', '약칭'].includes(f.key))
  // 사이트 편집 모드에서 고칠 수 있는 칸의 파일 원래 값(가공하지 않은 글 그대로). 줄이 없으면 빈 글.
  // 맨 위 칸은 맨 위 덩어리에서, 인적사항 칸은 첫 줄로 나오는 곳(소속·외면·내면 칸)에서 찾는다.
  // 이름: 파일 맨 위 '# 제목' 줄. 사이트에서 바꾸면 정리 때 제목 줄만 고친다(파일 이름·주소는 그대로).
  c.editable = { '이름': c.name, '목록 분류': c.listGroup || '' }
  for (const key of EDITABLE_TOP) c.editable[key] = field(key)
  const body = md.slice(top.length)
  for (const key of EDITABLE_FACTS) {
    const m = new RegExp(`^- ${key.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}:[ \\t]*(.*)$`, 'm').exec(body)
    c.editable[key] = m ? m[1].trim() : ''
  }
  const isFactLine = (line) => EDITABLE_FACTS.some((key) => line.startsWith(`- ${key}:`))
  const rawSections = splitSections(md)
  for (const key of EDITABLE_SECTIONS) {
    const s = rawSections.find((x) => x.title === key)
    c.editable[key] = s ? s.markdown.split('\n').filter((line) => !isFactLine(line)).join('\n').trim() : ''
  }
  // 관계: 칸 글 전체(줄 끝 색 이름 포함). 사이트 편집 창이 입력 줄로 나눠 보여 준다.
  c.editable['관계'] = rawSections.find((x) => x.title === '관계')?.markdown || ''
  // 관계 줄 끝의 "(초록)" 같은 색 이름은 선 색으로만 쓰고, 사이트 글에서는 뺀다.
  const lineColors = new Map()
  const cleanMd = md.replace(/^(- \[[^\]]+\]\(([^)#]+)\.md(?:#[^)]*)?\).*?)\s*\((초록|파랑|분홍|갈색|빨강|회색|노랑)\)\s*$/gm, (_, head, slug, word) => {
    lineColors.set(slug, LINE_COLOR[word])
    return head
  })
  if (cleanMd !== md) files[c.file].markdown = cleanMd
  c.sections = splitSections(cleanMd)

  // 관계 칸의 맨 윗줄 "- [이름](파일.md) — 설명 — …"에서 상대와 짧은 설명을 뽑는다.
  const rel = c.sections.find((s) => s.title === '관계')
  c.relations = []
  for (const line of (rel ? rel.markdown : '').split('\n')) {
    const m = /^- \[([^\]]+)\]\(([^)#]+)\.md(?:#[^)]*)?\)\s*(.*)$/.exec(line)
    if (!m || !slugSet.has(m[2]) || m[2] === c.slug) continue
    const parts = m[3].replace(/^—\s*/, '').split(/\s+—\s+/)
    const relation = { target: m[2], label: cleanLabel(parts[0] || ''), detail: cleanLabel(parts.slice(1).join(' — ')) }
    if (lineColors.has(m[2])) relation.color = lineColors.get(m[2])
    c.relations.push(relation)
  }
}

// 세력 목록: factions/_overview.md의 '세력 목록' 표
const overviewSections = splitSections(fileText('factions/_overview.md'))
const factionListSection = overviewSections.find((s) => s.title === '세력 목록')
const factions = parseTable(factionListSection ? factionListSection.markdown : '').map((row) => {
  const fileLink = linkOf(row['파일'])
  return {
    name: stripLinks(row['세력']).replace(/^ㄴ\s*/, ''),
    isSchool: (row['세력'] || '').trim().startsWith('ㄴ'),
    // 소개 칸: 지금 이름은 '소개', 예전 이름 '한 줄 (무엇인지만)'도 읽는다.
    summary: stripLinks(row['소개'] ?? row['한 줄 (무엇인지만)']),
    session: stripLinks(row['출처 세션']),
    slug: fileLink.href ? fileLink.href.replace(/\.md$/, '') : null,
  }
})

// 관계도 mermaid의 칸과 선 모양
const NODE_DEF = /^(\S+?)(?:\(\((.+?)\)\)|\[(.+?)\])$/
// '== 이름 ==>'은 굵은 화살표(숙적 등 강조할 관계)다.
const EDGE_LABELED = /^(.+?)\s+(--|-\.|==)\s+(.+?)\s+(-->|---|\.->|\.-|==>|===)\s+(.+)$/
const EDGE_PLAIN = /^(.+?)\s+(-->|---)\s+(.+)$/

// 관계도의 짧은 이름(예: '쇼코', '나루세 · 요우키')으로 인물을 찾는다. 사이트의 characterForLabel과 같은 규칙.
function characterForName(label) {
  const base = String(label || '').split(' · ')[0].trim()
  if (!base) return null
  return (
    characters.find((c) => c.name === base) ||
    characters.find((c) => c.name.split(/\s+/).includes(base)) ||
    characters.find((c) => c.name.startsWith(base)) ||
    characters.find((c) => c.name.includes(base)) ||
    null
  )
}

// README 관계도는 인물 프로필 관계 탭의 화살표(한 사람이 상대를 보는 마음)를 그대로 옮긴 그림이다. (2026-12-06 진이 정함)
// README가 정하는 것: 어느 장에 누구를 넣을지(칸), 묶음 상자(subgraph)와 상자 색(style)뿐이다.
// 화살표는 배포할 때마다 모두 지우고, 그 장에 있는 사람끼리의 관계 줄 "- [상대](파일.md) — 선 이름 (색)"로 다시 그린다.
// 방향 없는 사실 선·점선·굵은 선은 쓰지 않는다. 화살표 줄 안에서 처음 정의된 칸은 칸 줄로 따로 남긴다.
const COLOR_ORDER = ['#639922', '#378ADD', '#D4537E', '#A0703C', '#E24B4A', '#888780', '#C9A227']
const quoteLabel = (s) => (/^[\p{L}\p{N} ·]+$/u.test(s) ? s : `"${s.replace(/"/g, "'")}"`)
function syncRelationMaps(text) {
  const out = []
  let inRel = false
  let block = null
  const finish = () => {
    // 칸(사람) → 인물. 같은 인물이 두 칸에 있으면 먼저 나온 칸을 쓴다.
    const nodeOf = new Map()
    for (const id of block.order) {
      const c = characterForName(block.labels[id] || id)
      if (c && !nodeOf.has(c.slug)) nodeOf.set(c.slug, id)
    }
    const lines = []
    const colors = []
    for (const [slug, id] of nodeOf) {
      const c = characters.find((x) => x.slug === slug)
      for (const r of c.relations) {
        const to = nodeOf.get(r.target)
        if (!to || to === id) continue
        lines.push(r.label ? `  ${id} -- ${quoteLabel(r.label)} --> ${to}` : `  ${id} --> ${to}`)
        colors.push(r.color || null)
      }
    }
    const byColor = new Map()
    colors.forEach((c, i) => {
      if (!c) return
      if (!byColor.has(c)) byColor.set(c, [])
      byColor.get(c).push(i)
    })
    const order = [...new Set([...COLOR_ORDER, ...byColor.keys()])].filter((c) => byColor.has(c))
    out.push(...lines, ...order.map((c) => `  linkStyle ${byColor.get(c).join(',')} stroke:${c},stroke-width:1.6px`))
  }
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) inRel = line.startsWith('## 관계도')
    if (inRel && !block && line.trim() === '```mermaid') {
      out.push(line)
      block = { labels: {}, order: [] }
      continue
    }
    if (block && line.trim() === '```') {
      finish()
      block = null
      out.push(line)
      continue
    }
    if (!block) {
      out.push(line)
      continue
    }
    const t = line.trim()
    const indent = line.slice(0, line.length - line.trimStart().length)
    // 칸 정의를 모은다. 처음 보는 칸이면 true
    const node = (tok) => {
      const x = NODE_DEF.exec(tok.trim())
      const id = x ? x[1] : tok.trim()
      const isNew = !block.order.includes(id)
      if (isNew) block.order.push(id)
      if (x && (x[2] || x[3])) block.labels[id] = x[2] || x[3]
      return { id, def: x ? tok.trim() : null, isNew }
    }
    if (/^linkStyle\s/.test(t)) continue
    if (/^(subgraph|end$|style\s|flowchart|graph)/.test(t) || !t) {
      out.push(line)
      continue
    }
    let m
    if ((m = EDGE_LABELED.exec(t)) || (m = EDGE_PLAIN.exec(t))) {
      // 화살표·선 줄은 지운다. 이 줄에서 처음 정의된 칸은 칸 줄로 남긴다.
      const ends = m.length === 6 ? [m[1], m[5]] : [m[1], m[3]]
      for (const tok of ends) {
        const n = node(tok)
        if (n.def && n.isNew) out.push(`${indent}${n.def}`)
      }
      continue
    }
    if (NODE_DEF.test(t) || /^\S+$/.test(t)) node(t)
    out.push(line)
  }
  return out.join('\n')
}
{
  const readmePath = path.join(worldDir, 'README.md')
  const raw = fs.readFileSync(readmePath, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const before = raw.replace(/\r\n/g, '\n')
  const after = syncRelationMaps(before)
  if (after !== before) {
    fs.writeFileSync(readmePath, after.replace(/\n/g, eol))
    console.log('[build-data] README 관계도의 화살표를 인물 파일 관계 탭에 맞춰 다시 그렸어요.')
  }
  if (files['README.md']) files['README.md'].markdown = syncRelationMaps(files['README.md'].markdown)
}

// 세계관 README에서 필요한 부분을 꺼낸다.
const readmeSections = splitSections(fileText('README.md'))
const section = (title) => {
  const s = readmeSections.find((x) => x.title.startsWith(title))
  if (!s) console.warn(`[build-data] README에서 '${title}' 칸을 찾지 못했어요.`)
  return s ? s.markdown : ''
}

// 인물의 세션은 README '통합할 TRPG 세션' 표가 원본이다. 표의 두 번째 칸에 링크된 인물을 그 줄의 세션으로 본다.
const sessionOfSlug = new Map()
for (const row of parseTable(section('통합할 TRPG 세션'))) {
  const sessionName = stripLinks(row['세션']).trim()
  const cell = Object.values(row)[1] || ''
  for (const m of cell.matchAll(/\]\(characters\/([^)#]+)\.md/g)) sessionOfSlug.set(m[1], sessionName)
}
for (const c of characters) c.session = sessionOfSlug.get(c.slug) || ''
const noSession = characters.filter((c) => !c.session).map((c) => c.name)
if (noSession.length) console.warn(`[build-data] README 세션 표에 없는 인물: ${noSession.join(', ')}`)

const openQuestions = section('열린 질문')
  .split('\n')
  .filter((l) => l.startsWith('- '))
  .map((l) => l.slice(2).trim())

// 관계도: '### 제목' 아래의 mermaid 코드 블록
const relationRaw = section('관계도')
const relationLegend = relationRaw.split('### ')[0].trim()
const relationMaps = relationRaw
  .split('\n### ')
  .slice(1)
  .map((chunk) => {
    const title = chunk.split('\n')[0].trim()
    const code = (/```mermaid\n([\s\S]*?)```/.exec(chunk) || [])[1] || ''
    return { title, code: code.trim() }
  })
  .filter((m) => m.code)

// 세력 색: 관계도의 'subgraph id[이름]'과 'style id fill:..' 줄에서 모은다.
const factionColors = {}
for (const { code } of relationMaps) {
  const labels = {}
  for (const m of code.matchAll(/subgraph\s+(\S+?)\[([^\]]+)\]/g)) labels[m[1]] = m[2]
  // 묶음 상자가 아닌 세력 칸(예: '테러[테러리스트들]')에 style이 있으면 그 색도 쓴다.
  for (const m of code.matchAll(/^\s*([^\s\[(]+)\[([^\]]+)\]\s*$/gm)) labels[m[1]] ??= m[2]
  for (const m of code.matchAll(/style\s+(\S+)\s+fill:(#[0-9A-Fa-f]{6}),stroke:(#[0-9A-Fa-f]{6}),color:(#[0-9A-Fa-f]{6})/g)) {
    const label = labels[m[1]]
    if (!label) continue
    factionColors[label] = { fill: m[2], stroke: m[3], text: m[4] }
  }
}

// 관계도 mermaid 코드를 그래프 데이터(세력 묶음, 사람, 관계 선)로 바꾼다. 사이트의 움직이는 관계도가 쓴다.
function parseRelationMap(code) {
  const nodes = new Map()
  const groups = []
  const edges = []
  const edgeColors = {}
  const groupStyles = {}
  let currentGroup = null

  const touchNode = (token) => {
    const m = NODE_DEF.exec(token.trim())
    const id = m ? m[1] : token.trim()
    const label = m ? (m[2] || m[3]) : null
    const shape = m && m[3] ? 'box' : 'person'
    if (!nodes.has(id)) nodes.set(id, { id, label: label || id, shape, group: null })
    else if (label) Object.assign(nodes.get(id), { label, shape })
    return id
  }

  for (const raw of code.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('flowchart') || line.startsWith('graph')) continue
    let m
    if ((m = /^subgraph\s+(\S+?)\[(.+)\]$/.exec(line))) {
      currentGroup = { id: m[1], label: m[2] }
      groups.push(currentGroup)
      continue
    }
    if (line === 'end') {
      currentGroup = null
      continue
    }
    if ((m = /^style\s+(\S+)\s+fill:(#\w+),stroke:(#\w+),color:(#\w+)/.exec(line))) {
      groupStyles[m[1]] = { fill: m[2], stroke: m[3], text: m[4] }
      continue
    }
    if ((m = /^linkStyle\s+([\d,]+)\s+stroke:(#\w+)/.exec(line))) {
      for (const i of m[1].split(',')) edgeColors[Number(i)] = m[2]
      continue
    }
    if ((m = EDGE_LABELED.exec(line))) {
      edges.push({
        source: touchNode(m[1]),
        target: touchNode(m[5]),
        label: m[3].trim().replace(/^"(.*)"$/, '$1'),
        dashed: m[2] === '-.',
        thick: m[2] === '==',
        directed: m[4] === '-->' || m[4] === '.->' || m[4] === '==>',
      })
      continue
    }
    if ((m = EDGE_PLAIN.exec(line))) {
      edges.push({ source: touchNode(m[1]), target: touchNode(m[3]), label: '', dashed: false, directed: m[2] === '-->' })
      continue
    }
    if (NODE_DEF.test(line) || /^\S+$/.test(line)) {
      const id = touchNode(line)
      if (currentGroup) nodes.get(id).group = currentGroup.id
      continue
    }
    console.warn(`[build-data] 관계도에서 읽지 못한 줄을 건너뜁니다: ${line}`)
  }

  // 세력 상자로 이어지는 선(예: 소속 화살표)은 그룹 자체를 가리킨다.
  const groupIds = new Set(groups.map((g) => g.id))
  for (const id of groupIds) nodes.delete(id)

  // style 줄이 상자가 아닌 칸을 가리키면 그 칸의 색으로 쓴다 (세력 관계도처럼 세력이 곧 칸일 때).
  for (const n of nodes.values()) if (groupStyles[n.id]) n.colors = groupStyles[n.id]

  return {
    groups: groups.map((g) => ({ ...g, colors: groupStyles[g.id] || null })),
    nodes: [...nodes.values()],
    edges: edges.map((e, i) => ({ ...e, id: `e${i}`, color: edgeColors[i] || null })),
  }
}
for (const map of relationMaps) map.graph = parseRelationMap(map.code)

// 세력 관계도: factions/_overview.md '## 관계표' 아래의 mermaid 코드 블록
const factionMapCode = (/## 관계표\n```mermaid\n([\s\S]*?)```/.exec(files['factions/_overview.md']?.markdown || '') || [])[1]
if (!factionMapCode) console.warn('[build-data] 세력 관계표에서 관계도를 찾지 못했어요.')
const factionGraph = factionMapCode ? parseRelationMap(factionMapCode.trim()) : null
// 세력 관계도의 칸은 사람이 아니라 세력이다. 사이트가 세력 색 상자로 그린다.
for (const n of factionGraph?.nodes || []) n.shape = 'faction'

// 인물 관계도에 상자가 없는 세력(예: 하구레모노)은 세력 관계도(_overview.md)의 'id[이름]'·'style id …' 줄에서 색을 가져온다.
if (factionMapCode) {
  const labels = {}
  for (const m of factionMapCode.matchAll(/^\s*(\S+?)\[([^\]]+)\]\s*$/gm)) labels[m[1]] = m[2]
  const have = new Set(Object.keys(factionColors).map((l) => l.split(' · ')[0].trim()))
  for (const m of factionMapCode.matchAll(/style\s+(\S+)\s+fill:(#[0-9A-Fa-f]{6}),stroke:(#[0-9A-Fa-f]{6}),color:(#[0-9A-Fa-f]{6})/g)) {
    const label = labels[m[1]]
    if (!label || have.has(label)) continue
    factionColors[label] = { fill: m[2], stroke: m[3], text: m[4] }
  }
}

// 빈칸 목록: 인물 파일에서 [미정]이 들어간 줄을 모은다. 설정 채우기 페이지의 재료.
// "## 능력" 아래 "- [미정]"처럼 줄에 [미정]만 있으면, 무엇이 미정인지 알 수 있게 칸 제목을 붙인다.
// 한 줄 소개·대사·인적사항 칸은 창작자만 아는 것이라 질문으로 내지 않는다(창작자가 편집 모드로 채운다).
const CREATOR_ONLY_LINE = new RegExp(`^\\s*-\\s*(${[...EDITABLE_TOP, ...EDITABLE_FACTS].map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')}):`)
// 프로필 탭 칸(소속·능력·외면·내면·연관 자료)도 창작자만 아는 것이라 질문으로 내지 않는다.
const PROFILE_SECTIONS = ['소속', '능력', '외면', '내면', '연관 자료']
// 관계·배경 이야기 칸이 통째로 비어 있는("- [미정]"만 있는) 것도 창작자가 편집 모드로 채운다(2026-12-09).
// 칸 안의 일부만 [미정]인 줄(예: "누가 왜 죽였는지 [미정]")은 그대로 질문으로 낸다.
const WHOLE_BLANK_CREATOR_SECTIONS = ['관계', '배경 이야기']
// 관계 칸의 속마음 자리("속마음: …[미정]", "…를 어떻게 생각하는지 [미정]")도 창작자가 쓰는 혼잣말이라 질문으로 내지 않는다(2026-12-09).
const INNER_THOUGHT_LINE = /^\s*-\s*(속마음:|.*어떻게 생각하는지 \[미정\]\s*$)/
const blanks = characters
  .map((c) => {
    let heading = ''
    const lines = []
    for (const raw of fileText(c.file).split('\n')) {
      if (raw.startsWith('#')) {
        heading = raw.replace(/^#+\s*/, '').trim()
        continue
      }
      if (!raw.includes('[미정]') || CREATOR_ONLY_LINE.test(raw) || PROFILE_SECTIONS.includes(heading)) continue
      const text = stripLinks(raw.replace(/^\s*-\s*/, '').trim())
      if (text === '[미정]' && WHOLE_BLANK_CREATOR_SECTIONS.includes(heading)) continue
      if (heading === '관계' && INNER_THOUGHT_LINE.test(raw)) continue
      lines.push(text === '[미정]' && heading ? `${heading} [미정]` : text)
    }
    return { slug: c.slug, name: c.name, items: [...new Set(lines)] }
  })
  .filter((b) => b.items.length)

// 인물 밖 파일(장소·사건·세력·종족·능력)의 [미정]도 질문으로 모은다. 항목(##, ### 제목)별로 묶는다.
// 표의 줄(|로 시작)은 질문으로 보기 어려워서 뺀다.
const OTHER_BLANK_FILES = ['places.md', 'timeline.md', 'races.md', 'abilities.md', ...Object.keys(files).filter((f) => f.startsWith('factions/'))]
const PAGE_LABEL = { 'places.md': '장소', 'timeline.md': '사건', 'races.md': '종족', 'abilities.md': '능력·기술' }
const otherBlanks = []
for (const file of OTHER_BLANK_FILES) {
  if (!files[file]) continue
  const page = PAGE_LABEL[file] || (file === 'factions/_overview.md' ? '세력' : `세력 · ${files[file].title.replace(/\s*\(이름 \[미정\]\)/, '')}`)
  let heading = '(소개)'
  const bySection = new Map()
  for (const raw of fileText(file).split('\n')) {
    if (/^#{2,3}\s/.test(raw)) {
      heading = raw.replace(/^#+\s*/, '').trim()
      continue
    }
    if (raw.startsWith('# ') || raw.trim().startsWith('|') || !raw.includes('[미정]')) continue
    const text = stripLinks(raw.replace(/^\s*(>\s*)?-?\s*/, '').trim())
    const item = text === '[미정]' ? `${heading} [미정]` : text
    if (!bySection.has(heading)) bySection.set(heading, [])
    bySection.get(heading).push(item)
  }
  for (const [section, items] of bySection) otherBlanks.push({ file, page, section, items: [...new Set(items)] })
}

// 질문 문장: questions.md의 "- [미정] 줄" + "  → 질문"을 { "파일::줄" 또는 "파일 › 항목::줄": 질문 }으로 모은다.
// 짝이 없거나 원래 줄이 바뀐 것은 사이트에서 원래 줄을 그대로 보여 준다.
const asks = {}
{
  let file = ''
  let line = null
  for (const raw of fileText('questions.md').split('\n')) {
    if (raw.startsWith('## ')) {
      file = raw.slice(3).trim()
      line = null
    } else if (raw.startsWith('- ')) {
      line = raw.slice(2).trim()
    } else if (/^\s+→\s*/.test(raw) && file && line) {
      asks[`${file}::${line}`] = raw.replace(/^\s+→\s*/, '').trim()
      line = null
    }
  }
  const known = new Set([
    ...blanks.flatMap((b) => b.items.map((i) => `characters/${b.slug}.md::${i}`)),
    ...otherBlanks.flatMap((g) => g.items.map((i) => `${g.file} › ${g.section}::${i}`)),
  ])
  const missing = [...known].filter((k) => !asks[k])
  if (missing.length) console.warn(`[build-data] 질문 문장이 없는 빈칸 ${missing.length}개 (questions.md에 더하면 좋아요): ${missing.slice(0, 3).join(' / ')}${missing.length > 3 ? ' …' : ''}`)
  const stale = Object.keys(asks).filter((k) => !known.has(k))
  if (stale.length) console.warn(`[build-data] questions.md에만 있고 지금은 없는 줄 ${stale.length}개 (반영됐거나 바뀐 줄): ${stale.slice(0, 3).join(' / ')}${stale.length > 3 ? ' …' : ''}`)
  if (process.env.ALL) console.log(stale.join('\n'))
}

// 테마곡 플레이리스트의 무리 묶음: playlists.md의 "## 무리 이름" 아래 인물 링크 목록 (2026-12-12 진이 정함).
// 세력별 묶음은 사이트가 세력 소속으로 자동으로 만들므로 여기에는 세력이 아닌 무리만 적는다.
const playlistGroups = splitSections(files['playlists.md'] ? files['playlists.md'].markdown : '').map((s) => {
  const slugs = []
  for (const m of s.markdown.matchAll(/\]\(([^)]+?\.md)\)/g)) {
    const slug = decodeURIComponent(m[1]).split('/').pop().replace(/\.md$/, '')
    if (!characters.some((c) => c.slug === slug)) {
      console.warn(`[build-data] playlists.md '${s.title}'의 링크 ${m[1]}에 맞는 인물이 없어요.`)
      continue
    }
    if (!slugs.includes(slug)) slugs.push(slug)
  }
  return { name: s.title, slugs }
}).filter((g) => g.name)

// 곡 이름이 없는 테마곡은 유튜브 영상 제목을 가져와 쓴다(플레이리스트용, 2026-12-12).
// 가져온 제목은 src/data/videoTitles.json에 기억해 두고, 다음 배포 때는 새 곡만 가져온다. 보내는 것은 영상 번호뿐이다.
const videoTitlesFile = path.join(root, 'src', 'data', 'videoTitles.json')
const videoTitles = fs.existsSync(videoTitlesFile) ? readJson(videoTitlesFile, {}) : {}
// 사이트 편집 모드로 넣은 테마곡(아직 파일에 옮기기 전)도 제목을 가져온다. 공개 열쇠로 편집 기록을 읽기만 한다(2026-12-13).
// 인물마다 마지막 기록이 검증 전일 때 그 기록의 곡만 본다(지금 사이트에 보이는 곡). 예전 기록에만 있던 곡은 가져오지 않는다.
async function editedVideoIds() {
  const envFile = path.join(root, '.env.local')
  if (!fs.existsSync(envFile)) return []
  const env = Object.fromEntries(
    fs.readFileSync(envFile, 'utf8').split(/\r?\n/).map((l) => /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim()]),
  )
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return []
  try {
    const res = await fetch(`${url}/rest/v1/character_edits?select=character_slug,fields,verified_at&order=created_at.desc&limit=5000`, { headers: { apikey: key } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rows = await res.json()
    if (!Array.isArray(rows)) return []
    const id = new RegExp(YOUTUBE_ID.source, 'g')
    const latest = new Map()
    for (const r of rows) if (r?.character_slug && !latest.has(r.character_slug)) latest.set(r.character_slug, r)
    return [...latest.values()].filter((r) => !r.verified_at).flatMap((r) => [...String(r.fields?.['테마곡'] || '').matchAll(id)].map((m) => m[1]))
  } catch (err) {
    console.warn(`[build-data] 사이트에서 고친 테마곡을 읽지 못해 그 곡들의 영상 제목은 건너뜁니다: ${err.message}`)
    return []
  }
}
const needTitles = [...new Set([...characters.flatMap((c) => (c.themeSongs || []).map((s) => s.videoId)), ...(await editedVideoIds())])].filter((id) => id && !videoTitles[id])
let titleFails = 0
for (let i = 0; i < needTitles.length; i += 8) {
  await Promise.all(needTitles.slice(i, i + 8).map(async (id) => {
    try {
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (data && typeof data.title === 'string' && data.title.trim()) videoTitles[id] = data.title.trim()
      else titleFails++
    } catch {
      titleFails++
    }
  }))
}
if (needTitles.length) {
  fs.writeFileSync(videoTitlesFile, JSON.stringify(videoTitles, null, 2) + '\n')
  console.log(`[build-data] 유튜브 영상 제목 ${needTitles.length - titleFails}개를 새로 가져왔어요.`)
}
if (titleFails) console.warn(`[build-data] 유튜브 영상 제목 ${titleFails}개를 가져오지 못했어요(지운 영상이거나 퍼가기가 막힌 영상일 수 있어요). 플레이리스트에는 번호로 나와요.`)
for (const c of characters) for (const s of c.themeSongs || []) if (videoTitles[s.videoId]) s.videoTitle = videoTitles[s.videoId]

const world = {
  generatedAt: new Date().toISOString(),
  worldTitle: files['README.md']?.title || '세계관',
  files,
  characters,
  factions,
  playlistGroups,
  places: splitSections(fileText('places.md')),
  events: splitSections(fileText('timeline.md')),
  races: splitSections(fileText('races.md')),
  abilities: splitSections(fileText('abilities.md')),
  readme: {
    purpose: section('목적'),
    sessions: section('통합할 TRPG 세션'),
    blankMap: section('빈칸 지도'),
    glossary: section('용어'),
  },
  openQuestions,
  otherBlanks,
  asks,
  relationLegend,
  relationMaps,
  factionGraph,
  factionColors,
  blanks,
}

// 창작자 이름 정리: '오이?', '[미정] (NPC)' 같은 꼬리를 떼고, 모르는 건 빈칸으로 둔다.
const cleanCreator = (s) => {
  const v = (s || '').replace(/\?/g, '').replace(/\(.*?\)/g, '').trim()
  return v && v !== '[미정]' ? v : ''
}
world.creators = [...new Set(characters.map((c) => cleanCreator(c.creator)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))
for (const c of characters) c.creatorName = cleanCreator(c.creator)

// 창고의 캐릭터 목록을 맞추는 SQL을 만든다. 진이 SQL Editor에서 실행한다.
const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`
const charRows = characters.filter((c) => c.creatorName)
const charactersSql = [
  '-- 세계관 파일에서 자동으로 만든 캐릭터 목록. 직접 고치지 말고 npm run data로 다시 만든다.',
  `-- 만든 때: ${world.generatedAt}`,
  '-- Supabase SQL Editor에 통째로 붙여 넣고 Run 한다.',
  'begin;',
  'insert into public.characters (slug, name, creator_name) values',
  charRows.map((c) => `  (${sqlText(c.slug)}, ${sqlText(c.name)}, ${sqlText(c.creatorName)})`).join(',\n'),
  'on conflict (slug) do update set name = excluded.name, creator_name = excluded.creator_name;',
  // 사이트에서 만들고 아직 파일로 옮기지 않은 인물(site_characters.sql)은 남긴다.
  `delete from public.characters where slug not in (${charRows.map((c) => sqlText(c.slug)).join(', ')})`,
  '  and slug not in (select slug from public.site_characters where filed_at is null);',
  'commit;',
  '',
].join('\n')
fs.writeFileSync(path.join(root, 'supabase', 'characters.sql'), charactersSql)
const noCreator = characters.filter((c) => !c.creatorName).map((c) => c.name)
if (noCreator.length) console.warn(`[build-data] 창작자를 몰라 창고 목록에서 뺀 캐릭터: ${noCreator.join(', ')}`)
await checkStoredCharacters(charRows)

// 창고(Supabase)의 캐릭터 주인 명단이 파일과 같은지 본다. 공개 열쇠로 읽기만 한다.
// 다르면 친구가 자기 캐릭터를 편집할 때 권한 오류가 나므로, supabase/characters.sql을 다시 실행하라고 알린다.
async function checkStoredCharacters(rows) {
  const envFile = path.join(root, '.env.local')
  if (!fs.existsSync(envFile)) return console.warn('[build-data] .env.local이 없어 창고 캐릭터 명단을 확인하지 못했습니다.')
  const env = Object.fromEntries(
    fs.readFileSync(envFile, 'utf8').split(/\r?\n/).map((l) => /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim()]),
  )
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return console.warn('[build-data] .env.local에 창고 주소나 공개 열쇠가 없어 캐릭터 명단을 확인하지 못했습니다.')
  let stored
  try {
    const res = await fetch(`${url}/rest/v1/characters?select=slug,name,creator_name`, { headers: { apikey: key } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    stored = await res.json()
    // 사이트에서 만들고 아직 파일로 옮기지 않은 인물은 명단에 있어도 된다.
    const site = await fetch(`${url}/rest/v1/site_characters?select=slug&filed_at=is.null`, { headers: { apikey: key } })
    if (site.ok) {
      const pending = new Set((await site.json()).map((x) => x.slug))
      if (Array.isArray(stored)) stored = stored.filter((x) => !pending.has(x.slug) || rows.some((c) => c.slug === x.slug))
    } else if (site.status !== 404) console.warn(`[build-data] 사이트에서 만든 인물 목록을 읽지 못했습니다: HTTP ${site.status}`)
  } catch (err) {
    return console.warn(`[build-data] 창고 캐릭터 명단을 읽지 못했습니다: ${err.message}`)
  }
  if (!Array.isArray(stored)) return console.warn('[build-data] 창고 캐릭터 명단이 목록 모양이 아닙니다.')
  const have = new Map(stored.map((s) => [s.slug, s]))
  const missing = rows.filter((c) => !have.has(c.slug)).map((c) => c.name)
  const changed = rows.filter((c) => have.has(c.slug) && (have.get(c.slug).creator_name !== c.creatorName || have.get(c.slug).name !== c.name)).map((c) => c.name)
  const extra = stored.filter((s) => !rows.some((c) => c.slug === s.slug)).map((s) => s.name || s.slug)
  if (!missing.length && !changed.length && !extra.length) return console.log(`[build-data] 창고 캐릭터 명단 일치 (${stored.length}명)`)
  console.warn('[build-data] ⚠ 창고 캐릭터 명단이 파일과 다릅니다. supabase/characters.sql을 SQL Editor에서 실행해야 합니다.')
  if (missing.length) console.warn(`  창고에 없음: ${missing.join(', ')}`)
  if (changed.length) console.warn(`  이름·창작자 다름: ${changed.join(', ')}`)
  if (extra.length) console.warn(`  파일에 없음: ${extra.join(', ')}`)
}

fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(world, null, 2))
console.log(
  `[build-data] 완료: 파일 ${Object.keys(files).length}개, 인물 ${characters.length}명, 세력 ${factions.length}개, 관계도 ${relationMaps.length}장 → ${path.relative(root, outFile)}`,
)
