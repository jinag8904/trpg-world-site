import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import world from './world.js'
import { preloadedEdits } from './siteCharacters.js'

// 사이트 편집 모드로 고칠 수 있는 칸 (세계관 파일의 칸 이름 그대로. supabase/character_edits.sql, build-data.mjs와 같게 둔다)
// 이름은 파일 맨 위 '# 제목' 줄 (supabase/site_characters.sql)
export const EDITABLE_TOP = ['이름', '한 줄 소개', '대사', '약칭', '원어 이름', '테마색', '테마곡', '일러스트']
export const EDITABLE_FACTS = ['직업/소속', '종족', '성별(여/남)', '나이', '취미', '버릇', '사상/신념']
// 긴 칸: 인물 파일의 ## 칸 글 전체(파일 순서). 외면·내면·소속은 인적사항 줄을 뺀 나머지 글.
export const EDITABLE_SECTIONS = ['소속', '능력', '배경 이야기', '외면', '내면', '연관 자료']
// 목록 분류: 인물 목록의 무리·유파 (src/lib/characterGroups.js). 파일에는 없는 칸이라 정리 때 _index.md 등에 맞춘다.
export const LIST_KEY = '목록 분류'
export const EDITABLE_KEYS = [...EDITABLE_TOP, ...EDITABLE_FACTS, ...EDITABLE_SECTIONS, '관계', LIST_KEY]
// 비워 두면 [미정]으로 저장하는 칸 (약칭 같은 다섯 칸과 외면·내면·소속은 비워 두면 빈 글)
export const UNSET_WHEN_EMPTY = ['한 줄 소개', '대사', ...EDITABLE_FACTS, '능력', '배경 이야기', '연관 자료']
// 인적사항 칸이 들어 있는 인물 파일의 칸 (줄이 없을 때 이 칸 맨 위에 넣는다)
const FACT_SECTION = { '직업/소속': '소속', '종족': '외면', '성별(여/남)': '외면', '나이': '외면', '취미': '내면', '버릇': '내면', '사상/신념': '내면' }

const YOUTUBE_ID = /(?:youtube\.com\/watch\?(?:[^#\s)]*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/
// 인물 한 명에 보여 줄 테마곡 수의 최대. scripts/build-data.mjs와 맞춘다.
const MAX_THEME_SONGS = 3
// 테마곡 칸 글 → [{ url, videoId, title }]. scripts/build-data.mjs의 같은 함수와 맞춘다.
function parseThemeSongs(text) {
  const songs = []
  for (const m of String(text || '').matchAll(/\[([^\]]*)\]\(([^)\s]+)\)|(https?:\/\/[^\s,]+)/g)) {
    const url = m[2] || m[3]
    const videoId = (YOUTUBE_ID.exec(url) || [])[1]
    if (videoId) songs.push({ url, videoId, title: (m[1] || '').trim() })
  }
  return songs
}
// 일러스트 칸: "그림 (얼굴 50% 22% 30%)" → { file, face }. 얼굴 틀의 가운데(그림 가로·세로 %)와 틀 한 변(그림 짧은 쪽의 %). 틀 크기가 없는 옛 줄도 읽는다. 그림은 세계관 폴더 images/의 파일 이름이나 사이트에 올린 그림 주소.
// scripts/build-data.mjs의 같은 함수와 맞춘다.
const FACE_RE = /\s*\(얼굴\s*(\d{1,3})%\s+(\d{1,3})%(?:\s+(\d{1,3})%)?\)\s*$/
export function parseIllustration(text) {
  const m = FACE_RE.exec(text || '')
  const face = m ? [m[1], m[2], m[3]].filter(Boolean).map((n) => `${Math.min(100, Number(n))}%`).join(' ') : null
  return { file: String(text || '').replace(FACE_RE, '').trim(), face }
}
export const writeIllustration = (file, face) => (file ? (face ? `${file} (얼굴 ${face})` : file) : '')
// 사이트에 올린 그림 주소(그림 저장소 character-art)인지. 다른 주소는 그림으로 쓰지 않는다.
const ART_PREFIX = `${import.meta.env.VITE_SUPABASE_URL || ''}/storage/v1/object/public/character-art/`
export const isUploadedArt = (file) => Boolean(import.meta.env.VITE_SUPABASE_URL) && String(file).startsWith(ART_PREFIX)
// 큰 그림 주소 → 같이 올린 작은 그림 주소
export const smallArtOf = (url) => url.replace(/\.(webp|png|jpg)$/i, '-small.$1')
const filled = (v) => (v && !v.includes('[미정]') ? v : '')
const stripLinks = (s) => String(s || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const isFactLine = (line) => EDITABLE_FACTS.some((key) => line.startsWith(`- ${key}:`))

const EditsContext = createContext(null)
const NO_HISTORY = []

// 편집 기록 전체를 한 번 불러와 둔다. (기록이 많아지면 인물별로 나눠 불러오게 바꾼다)
// 처음 화면을 그리기 전에 siteCharacters.js가 불러 둔 기록이 있으면 그것으로 시작한다.
export function CharacterEditsProvider({ children }) {
  const [rows, setRows] = useState(() => preloadedEdits() || [])
  const [loadError, setLoadError] = useState('')

  const reload = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('character_edits').select('*').order('created_at', { ascending: false })
    if (error) {
      console.warn('[characterEdits] 편집 기록을 불러오지 못했어요:', error)
      setLoadError('편집 기록을 불러오지 못했습니다.')
      return
    }
    setRows(data || [])
    setLoadError('')
  }, [])

  useEffect(() => {
    if (!preloadedEdits()) reload()
  }, [reload])

  const value = useMemo(() => {
    const bySlug = {}
    for (const r of rows) (bySlug[r.character_slug] ||= []).push(r)
    return { rows, bySlug, reload, loadError }
  }, [rows, reload, loadError])

  return <EditsContext.Provider value={value}>{children}</EditsContext.Provider>
}

export function useCharacterEdits() {
  const ctx = useContext(EditsContext)
  if (!ctx) {
    console.warn('[characterEdits] CharacterEditsProvider 밖에서 썼어요.')
    return { rows: [], bySlug: {}, reload: () => {}, loadError: '' }
  }
  return ctx
}

// 검증 전 수정: 마지막 기록이 검증 전이면, 마지막으로 검증한 뒤에 바뀐 칸들만 마지막 기록의 값으로 덮는다.
// (진이 파일을 직접 고친 칸이 예전 기록 값으로 덮이지 않게, 바뀐 칸만 덮는다)
export function overridesOf(history) {
  const latest = history?.[0]
  if (!latest || latest.verified_at) return {}
  const keys = new Set()
  for (const row of history) {
    if (row.verified_at) break
    for (const k of row.changed_keys || []) keys.add(k)
  }
  const out = {}
  for (const k of keys) if (EDITABLE_KEYS.includes(k) && typeof latest.fields?.[k] === 'string') out[k] = latest.fields[k]
  return out
}

// 칸 값으로 인물 자료를 다시 만든다. (build-data.mjs의 같은 칸 처리와 맞춘다)
export function applyValues(character, values, overrideKeys) {
  if (overrideKeys.length === 0) return character
  const c = { ...character }
  const v = values
  if (overrideKeys.includes('이름')) c.name = stripLinks(v['이름']) || character.name
  if (overrideKeys.includes(LIST_KEY)) c.listGroup = String(v[LIST_KEY] || '').trim()
  c.intro = v['한 줄 소개']
  c.quote = filled(v['대사']).replace(/^['‘"“]\s*/, '').replace(/\s*['’"”]$/, '')
  c.shortName = stripLinks(filled(v['약칭']))
  c.nativeName = stripLinks(filled(v['원어 이름']))
  const color = filled(v['테마색']).replace(/[`\s]/g, '')
  c.themeColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : null
  c.themeSongs = parseThemeSongs(filled(v['테마곡'])).slice(0, MAX_THEME_SONGS)
  // 일러스트: 사이트에 올린 그림이면 그 주소를 쓴다. 파일 이름이면 build-data가 만든 경로를 그대로 두고 얼굴 자리만 바꾼다.
  if (overrideKeys.includes('일러스트')) {
    const { file, face } = parseIllustration(filled(v['일러스트']))
    if (!file) {
      c.illustration = null
      c.illustrationSmall = null
      c.illustrationFace = null
    } else if (isUploadedArt(file)) {
      c.illustration = file
      c.illustrationSmall = smallArtOf(file)
      c.illustrationFace = face
    } else if (/^https?:/i.test(file)) {
      console.warn(`[characterEdits] ${character.name}: 그림 저장소 주소가 아니라서 일러스트로 쓰지 않아요: ${file}`)
    } else {
      c.illustrationFace = face
    }
  }
  const sectionKeys = overrideKeys.filter((k) => EDITABLE_SECTIONS.includes(k))
  const factKeys = overrideKeys.filter((k) => EDITABLE_FACTS.includes(k))
  if (sectionKeys.length || factKeys.length || overrideKeys.includes('관계')) c.sections = (character.sections || []).map((s) => ({ ...s }))
  // 긴 칸: 칸 글을 바꾼다. 외면·내면·소속은 맨 위 인적사항 줄을 남기고 그 아래 글만 바꾼다. 칸이 없으면 끝에 붙인다.
  for (const key of sectionKeys) {
    const hit = c.sections.find((s) => s.title === key)
    if (!hit) {
      c.sections.push({ title: key, markdown: v[key] })
      continue
    }
    const factLines = hit.markdown.split('\n').filter(isFactLine)
    hit.markdown = [...factLines, v[key]].filter(Boolean).join('\n')
  }
  // 관계: 칸 글을 바꾸고(줄 끝 색 이름은 뺀다) 관계도·얼굴 카드용 관계 목록도 다시 만든다.
  if (overrideKeys.includes('관계')) {
    const slugs = new Set(world.characters.map((x) => x.slug))
    const markdown = stripColors(v['관계'] || '')
    const hit = c.sections.find((s) => s.title === '관계')
    if (hit) hit.markdown = markdown
    else c.sections.push({ title: '관계', markdown })
    c.relations = relationsOf(v['관계'] || '', character.slug, slugs)
  }
  // 인적사항 칸: 인물 파일 칸 글의 그 줄을 바꾼다. 줄이 없으면 그 칸 맨 위에 넣는다.
  if (factKeys.length) {
    for (const key of factKeys) {
      const line = `- ${key}: ${v[key]}`
      const re = new RegExp(`^- ${escapeRe(key)}:.*$`, 'm')
      const hit = c.sections.find((s) => re.test(s.markdown))
      if (hit) {
        hit.markdown = hit.markdown.replace(re, () => line)
        continue
      }
      const home = c.sections.find((s) => s.title === FACT_SECTION[key])
      if (home) home.markdown = `${line}\n${home.markdown}`
      else console.warn(`[characterEdits] ${character.name}: '${FACT_SECTION[key]}' 칸이 없어 ${key} 줄을 넣지 못했어요.`)
    }
  }
  return c
}

// 인물 하나: 화면에 쓸 인물 자료, 지금 칸 값, 점을 붙일 칸, 편집 기록
export function useEditedCharacter(character) {
  const { bySlug } = useCharacterEdits()
  const history = (character && bySlug[character.slug]) || NO_HISTORY
  return useMemo(() => {
    if (!character) return { character, values: {}, base: {}, dotKeys: new Set(), history }
    const base = character.editable || {}
    const overrides = overridesOf(history)
    const values = { ...base, ...overrides }
    const overrideKeys = Object.keys(overrides)
    const dotKeys = new Set(overrideKeys.filter((k) => (overrides[k] || '') !== (base[k] || '')))
    return { character: applyValues(character, values, overrideKeys), values, base, dotKeys, history }
  }, [character, history])
}

// 인물 전체: 각 인물에 사이트에서 고친 칸(검증 전)을 덮은 목록. 다른 인물 쪽에서 이 인물을 보는 관계 줄을 찾을 때 쓴다.
export function useEditedCharacters() {
  const { bySlug } = useCharacterEdits()
  return useMemo(() => world.characters.map((c) => {
    const overrides = overridesOf(bySlug[c.slug])
    const keys = Object.keys(overrides)
    return keys.length ? applyValues(c, { ...(c.editable || {}), ...overrides }, keys) : c
  }), [bySlug])
}

// ── 관계 칸 ──
// 파일 모양: "- [이름](파일.md) — 선 이름 (색)" 아래에 "  - 접점: …", "  - 속마음: '…'"
// 편집 창은 인물 파일로 이어진 관계를 입력 줄(rows)로, 나머지 줄은 '그 밖의 관계' 글(others)로 나눠 보여 준다.
export const LINE_COLORS = { 초록: '#639922', 파랑: '#378ADD', 분홍: '#D4537E', 갈색: '#A0703C', 빨강: '#E24B4A', 회색: '#888780', 노랑: '#C9A227' }
// 선 색의 뜻 (README 관계도의 '선 색' 설명과 같게 둔다). 편집 창에서는 색 이름 대신 이 뜻으로 고른다.
export const LINE_MEANINGS = { 초록: '호감·친구·도움', 파랑: '거래·협력·같은 팀', 분홍: '좋아하는 마음', 갈색: '가족', 빨강: '대립·원수·해침', 회색: '무관심·무시', 노랑: '의식하고 있음' }
const COLOR_WORDS = Object.keys(LINE_COLORS).join('|')
const HEAD = /^- \[([^\]]+)\]\(([^)#]+)\.md(?:#[^)]*)?\)\s*(.*)$/
// 링크 뒤에 올 수 있는 것: '— 선 이름', 빈칸, 선 이름 없이 색만 고른 '(초록)'
const LABEL_START = new RegExp(`^(—|$|\\((${COLOR_WORDS})\\)$)`)
const SUB = /^\s+- (접점|속마음|생각):\s*(.*)$/
const unquoteThought = (t) => t.trim().replace(/^['‘]/, '').replace(/['’]$/, '')

// 관계 칸 글 → { rows: [{ name, target, label, color, meet, thought }], others: 글 }
export function parseRelations(markdown, slugs) {
  const blocks = []
  for (const line of String(markdown || '').split('\n')) {
    // 들여쓰지 않은 글 줄(목록 기호 없이 적은 '그 밖의 관계')은 앞 관계에 붙이지 않고 따로 떼어 둔다
    if (/^- /.test(line) || (line.trim() && !/^\s/.test(line))) blocks.push([line])
    else if (blocks.length) blocks[blocks.length - 1].push(line)
  }
  const rows = []
  const others = []
  for (const lines of blocks) {
    const m = HEAD.exec(lines[0])
    const subs = lines.slice(1).filter((l) => l.trim())
    const parts = subs.map((l) => SUB.exec(l))
    const kinds = parts.map((p) => (p && p[1] === '생각' ? '속마음' : p?.[1]))
    // 입력 줄로 나눌 수 있는 것: 인물 파일 링크로 시작하고, 하위 줄이 접점·속마음 한 줄씩뿐인 관계
    // 링크 뒤가 '— 선 이름'이나 빈칸, 색뿐이어야 한다 ("[가](가.md), [나](나.md) — …"처럼 여러 사람을 묶은 줄은 그 밖의 관계)
    const ok = m && slugs.has(m[2]) && LABEL_START.test(m[3].trim()) && parts.every(Boolean) && new Set(kinds).size === kinds.length
    if (!ok) {
      others.push(lines.join('\n').trimEnd())
      continue
    }
    let rest = m[3].replace(/^—\s*/, '')
    let color = ''
    const c = new RegExp(`\\s*\\((${COLOR_WORDS})\\)\\s*$`).exec(rest)
    if (c) {
      color = c[1]
      rest = rest.slice(0, c.index)
    }
    const text = (kind) => parts[kinds.indexOf(kind)]?.[2]?.trim() || ''
    rows.push({ name: m[1], target: m[2], label: rest.trim(), color, meet: text('접점'), thought: unquoteThought(text('속마음')) })
  }
  return { rows, others: others.join('\n').trim() }
}

// 입력 줄 → 관계 칸 글 (파일에 그대로 옮겨 적을 수 있는 모양)
export function writeRelations({ rows, others }) {
  const out = []
  for (const r of rows) {
    if (!r.target) continue
    const label = r.label.trim()
    out.push(`- [${r.name}](${r.target}.md)${label ? ` — ${label}` : ''}${r.color ? ` (${r.color})` : ''}`)
    if (r.meet.trim()) out.push(`  - 접점: ${r.meet.trim()}`)
    if (r.thought.trim()) out.push(`  - 속마음: '${unquoteThought(r.thought)}'`)
  }
  const extra = normalizeOthers(others)
  if (extra) out.push(extra)
  return out.join('\n')
}

// '그 밖의 관계' 글 → 입력 줄 [{ who, label, color, meet, thought, note }]
// 첫 줄 "- 대상 — 관계 이름 (색)", 하위 줄 "  - 접점: …", "  - 속마음: …", 이름표 없는 하위 줄은 note(덧붙임)
export function parseOthers(text) {
  const blocks = []
  for (const line of normalizeOthers(text).split('\n')) {
    if (/^- /.test(line)) blocks.push([line])
    else if (blocks.length && line.trim()) blocks[blocks.length - 1].push(line)
  }
  return blocks.map((lines) => {
    let head = lines[0].replace(/^- /, '')
    let color = ''
    const c = new RegExp(`\\s*\\((${COLOR_WORDS})\\)\\s*$`).exec(head)
    if (c) {
      color = c[1]
      head = head.slice(0, c.index)
    }
    const cut = /\s+—\s+/.exec(head)
    const row = { who: (cut ? head.slice(0, cut.index) : head).trim(), label: cut ? head.slice(cut.index + cut[0].length).trim() : '', color, meet: '', thought: '', note: '' }
    for (const sub of lines.slice(1)) {
      const m = /^\s*(?:[-*]\s*)?(?:(접점|속마음|생각):\s*)?(.*)$/.exec(sub)
      const key = m[1] === '접점' ? 'meet' : m[1] ? 'thought' : 'note'
      const value = key === 'thought' ? unquoteThought(m[2]) : m[2].trim()
      row[key] = row[key] ? `${row[key]} ${value}` : value
    }
    return row
  })
}

// 입력 줄 → '그 밖의 관계' 글. 대상이 빈 줄은 뺀다.
export function writeOthers(rows) {
  const out = []
  for (const r of rows) {
    const who = r.who.trim()
    if (!who) continue
    const label = r.label.trim()
    out.push(`- ${who}${label ? ` — ${label}` : ''}${r.color ? ` (${r.color})` : ''}`)
    if (r.meet.trim()) out.push(`  - 접점: ${r.meet.trim()}`)
    if (r.thought.trim()) out.push(`  - 속마음: '${unquoteThought(r.thought)}'`)
    if (r.note.trim()) out.push(`  - ${r.note.trim()}`)
  }
  return out.join('\n')
}

// '그 밖의 관계' 글을 관계 칸 모양으로 맞춘다: 목록 기호 없이 적은 줄은 '- '를 붙여 관계 한 줄로 만든다.
// 들여쓴 '- ' 줄(하위 줄)과 '- '로 시작하는 줄은 그대로 둔다. '* 글', '-글'도 '- 글'로 고친다.
// (기호 없는 줄을 그대로 두면 앞 관계의 속마음 뒤에 이어 붙어 보이거나, 맨 앞에 있으면 사이트에 안 보인다)
export function normalizeOthers(text) {
  return String(text || '')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      if (/^\s+[-*]\s/.test(line)) return line.replace(/^\s+[-*]\s+/, '  - ')
      const body = line.trim().replace(/^[-*]\s*/, '')
      return `- ${body}`
    })
    .join('\n')
}

// 관계 칸 글 → 관계도·얼굴 카드에 쓰는 관계 목록 (build-data.mjs의 같은 처리와 맞춘다)
const cleanLabel = (s) =>
  stripLinks(s)
    .replace(/\[(확정|후보|미정|제안|보류)\]/g, '')
    .replace(/\s*→.*$/, '')
    .replace(/\s*\([^)]*파일[^)]*\)/g, '')
    .replace(/[.\s]+$/, '')
    .trim()
function relationsOf(markdown, selfSlug, slugs) {
  const list = []
  for (const line of markdown.split('\n')) {
    const m = HEAD.exec(line)
    if (!m || !slugs.has(m[2]) || m[2] === selfSlug) continue
    let rest = m[3]
    const c = new RegExp(`\\s*\\((${COLOR_WORDS})\\)\\s*$`).exec(rest)
    if (c) rest = rest.slice(0, c.index)
    const parts = rest.replace(/^—\s*/, '').split(/\s+—\s+/)
    const relation = { target: m[2], label: cleanLabel(parts[0] || ''), detail: cleanLabel(parts.slice(1).join(' — ')) }
    if (c) relation.color = LINE_COLORS[c[1]]
    list.push(relation)
  }
  return list
}
const stripColors = (markdown) =>
  markdown.replace(new RegExp(`^(- \\[[^\\]]+\\]\\([^)#]+\\.md(?:#[^)]*)?\\).*?)\\s*\\((${COLOR_WORDS})\\)\\s*$`, 'gm'), '$1')

// 인적사항에 보이는 이름(괄호 뺀 것) → 칸 이름. 예: '성별' → '성별(여/남)'
export const factKeyOf = (shown) => EDITABLE_FACTS.find((k) => k.replace(/\s*\([^)]*\)/g, '').trim() === shown) || shown
