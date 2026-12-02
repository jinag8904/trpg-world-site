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
  const markdown = fs.readFileSync(path.join(worldDir, rel), 'utf8').replace(/\r\n/g, '\n')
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
      file: `characters/${slug}.md`,
    }
  })
  .filter(Boolean)

// 인물 페이지 탭의 재료: 맨 위 칸들(- 이름: 값), 테마곡, '## 칸'들, 관계 목록
const YOUTUBE_ID = /(?:youtube\.com\/watch\?(?:[^#\s)]*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/
const slugSet = new Set(characters.map((c) => c.slug))
const cleanLabel = (s) =>
  stripLinks(s)
    .replace(/\[(확정|후보|미정|제안|보류)\]/g, '')
    .replace(/\s*→.*$/, '')
    .replace(/\s*\([^)]*파일[^)]*\)/g, '')
    .replace(/[.\s]+$/, '')
    .trim()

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
  c.themes = [...field('테마').matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)]
    .map((m) => ({ title: m[1], url: m[2], videoId: (YOUTUBE_ID.exec(m[2]) || [])[1] || null }))
  for (const t of c.themes) if (!t.videoId) console.warn(`[build-data] ${c.name}의 테마 링크에서 유튜브 영상을 찾지 못했어요: ${t.url}`)
  c.fields = fields.filter((f) => !['창작자', '출처 세션', '한 줄 소개', '테마'].includes(f.key))
  c.sections = splitSections(md)

  // 관계 칸의 맨 윗줄 "- [이름](파일.md) — 설명 — …"에서 상대와 짧은 설명을 뽑는다.
  const rel = c.sections.find((s) => s.title === '관계')
  c.relations = []
  for (const line of (rel ? rel.markdown : '').split('\n')) {
    const m = /^- \[([^\]]+)\]\(([^)#]+)\.md(?:#[^)]*)?\)\s*(.*)$/.exec(line)
    if (!m || !slugSet.has(m[2]) || m[2] === c.slug) continue
    const parts = m[3].replace(/^—\s*/, '').split(/\s+—\s+/)
    c.relations.push({ target: m[2], label: cleanLabel(parts[0] || ''), detail: cleanLabel(parts.slice(1).join(' — ')) })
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
    summary: stripLinks(row['한 줄 (무엇인지만)']),
    session: stripLinks(row['출처 세션']),
    slug: fileLink.href ? fileLink.href.replace(/\.md$/, '') : null,
  }
})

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
  for (const m of code.matchAll(/style\s+(\S+)\s+fill:(#[0-9A-Fa-f]{6}),stroke:(#[0-9A-Fa-f]{6}),color:(#[0-9A-Fa-f]{6})/g)) {
    const label = labels[m[1]]
    if (!label) continue
    factionColors[label] = { fill: m[2], stroke: m[3], text: m[4] }
  }
}

// 관계도 mermaid 코드를 그래프 데이터(세력 묶음, 사람, 관계 선)로 바꾼다. 사이트의 움직이는 관계도가 쓴다.
const NODE_DEF = /^(\S+?)(?:\(\((.+?)\)\)|\[(.+?)\])$/
// '== 이름 ==>'은 굵은 화살표(숙적 등 강조할 관계)다.
const EDGE_LABELED = /^(.+?)\s+(--|-\.|==)\s+(.+?)\s+(-->|---|\.->|\.-|==>|===)\s+(.+)$/
const EDGE_PLAIN = /^(.+?)\s+(-->|---)\s+(.+)$/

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

// 빈칸 목록: 인물 파일에서 [미정]이 들어간 줄을 모은다. 설정 채우기 페이지의 재료.
// "## 능력" 아래 "- [미정]"처럼 줄에 [미정]만 있으면, 무엇이 미정인지 알 수 있게 칸 제목을 붙인다.
const blanks = characters
  .map((c) => {
    let heading = ''
    const lines = []
    for (const raw of fileText(c.file).split('\n')) {
      if (raw.startsWith('#')) {
        heading = raw.replace(/^#+\s*/, '').trim()
        continue
      }
      if (!raw.includes('[미정]')) continue
      const text = stripLinks(raw.replace(/^\s*-\s*/, '').trim())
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
}

const world = {
  generatedAt: new Date().toISOString(),
  worldTitle: files['README.md']?.title || '세계관',
  files,
  characters,
  factions,
  places: splitSections(fileText('places.md')),
  events: splitSections(fileText('timeline.md')),
  races: splitSections(fileText('races.md')),
  abilities: splitSections(fileText('abilities.md')),
  readme: {
    purpose: section('목적'),
    sessions: section('통합할 TRPG 세션'),
    blankMap: section('빈칸 지도'),
    glossary: section('용어'),
    originalTerms: section('원작 용어 대응표'),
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
  `delete from public.characters where slug not in (${charRows.map((c) => sqlText(c.slug)).join(', ')});`,
  'commit;',
  '',
].join('\n')
fs.writeFileSync(path.join(root, 'supabase', 'characters.sql'), charactersSql)
const noCreator = characters.filter((c) => !c.creatorName).map((c) => c.name)
if (noCreator.length) console.warn(`[build-data] 창작자를 몰라 창고 목록에서 뺀 캐릭터: ${noCreator.join(', ')}`)

fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, JSON.stringify(world, null, 2))
console.log(
  `[build-data] 완료: 파일 ${Object.keys(files).length}개, 인물 ${characters.length}명, 세력 ${factions.length}개, 관계도 ${relationMaps.length}장 → ${path.relative(root, outFile)}`,
)
