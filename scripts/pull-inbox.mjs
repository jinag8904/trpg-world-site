// 관리자가 확인하고 반영할 것을 창고에서 한꺼번에 가져와, 반영할 자리(파일 › 항목)별로 묶어 찍는다.
// 쓰는 법: npm run inbox            → 처리 전인 것 전부: 답변·자유 질문 답·제안(새로 들어옴·승인됨·보류함),
//                                      검증 전 캐릭터 편집, 관리자가 마지막으로 확인한 뒤 달린 댓글
//          npm run inbox -- all     → 상태와 상관없이 답변·제안·댓글 전부
// 맨 아래 '가져온 시각'까지만 반영됨·검증함·확인함으로 표시한다(그 뒤에 들어온 것은 다음 차례).
// 캐릭터 편집 원본(JSON)은 임시 폴더에 저장하고 경로를 찍는다.
// .env.local의 주소와 공개용 열쇠만 쓴다. (누구나 읽을 수 있는 내용만 가져온다)
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function readEnv() {
  const env = {}
  if (!existsSync('.env.local')) {
    console.warn('[inbox] .env.local이 없어요. 사이트 폴더에서 실행해 주세요.')
    return env
  }
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return env
}

const env = readEnv()
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.warn('[inbox] 창고 주소나 공개용 열쇠가 비어 있어요. .env.local을 확인해 주세요.')
  process.exit(0)
}

const wantAll = process.argv[2] === 'all'
const pulledAt = new Date().toISOString()
const filter = wantAll ? '' : '&status=in.(new,approved,held)'
// 새 공개용 열쇠(sb_publishable_)는 apikey 머리말로만 보낸다. (Bearer로 보내면 401)
const headers = { apikey: key }

async function get(path) {
  const res = await fetch(`${url}/rest/v1/${path}`, { headers })
  if (!res.ok) {
    console.warn(`[inbox] ${path.split('?')[0]}을(를) 가져오지 못했어요: ${res.status}`)
    return []
  }
  return res.json()
}

const [answers, proposals, comments, members, characters, freeAll, edits, eventEdits, siteChars, removals, siteEvents, eventRemovals, eventOrders, charGroups] = await Promise.all([
  get(`answers?select=*${filter}&order=created_at`),
  get(`proposals?select=*${filter}&order=created_at`),
  get('section_comments?select=*&order=created_at'),
  get('members?select=user_id,display_name,creator_name,opinions_seen_at'),
  get('characters?select=slug,name'),
  get(`user_question_answers?select=*,user_questions(target,body,character_slug)${filter}&order=created_at`),
  wantAll ? Promise.resolve([]) : get('character_edits?select=*&verified_at=is.null&order=created_at'),
  wantAll ? Promise.resolve([]) : get('event_edits?select=*&verified_at=is.null&order=created_at'),
  // 사이트에서 만든·지운 인물 (정리 전). supabase/site_characters.sql
  get('site_characters?select=*&filed_at=is.null&order=created_at'),
  get('character_removals?select=*&filed_at=is.null&order=removed_at'),
  // 사이트에서 만든·지운 사건, 바꾼 순서 (정리 전). supabase/site_events.sql
  get('site_events?select=*&filed_at=is.null&order=created_at'),
  get('event_removals?select=*&filed_at=is.null&order=removed_at'),
  get('event_orders?select=*&verified_at=is.null&order=created_at.desc'),
  // 인물 목록 무리: 새 무리·바뀐 이름·지운 무리 (확인 전). supabase/character_groups.sql
  get('character_groups?select=*&filed_at=is.null&order=updated_at'),
])
// 자유 질문 답은 창작자 답변이거나 채택된 것만 반영 대상
const freeAnswers = freeAll.filter((x) => wantAll || x.by_creator || x.adopted_at)
// 댓글: 관리자가 '모두 확인'을 누른 뒤에 달린 것만 새 것으로 본다
const seenAt = members.map((m) => m.opinions_seen_at).filter(Boolean).sort().at(-1) || ''
const isNewComment = (c) => !seenAt || new Date(c.created_at) > new Date(seenAt)
const newComments = comments.filter(isNewComment)

const LABEL = { new: '새로 들어옴', approved: '승인됨', accepted: '반영됨', rejected: '거절됨', held: '보류함' }
const nameOf = (item) => members.find((m) => m.user_id === item.user_id)?.display_name || item.nickname || '누군가'
const charName = (slug) => characters.find((c) => c.slug === slug)?.name || slug
const oneLine = (text) => String(text).replace(/\n/g, ' / ')

// 반영할 자리: 세계관 폴더 안의 파일과 그 파일의 항목(## 제목)
function placeOf(item, kind) {
  if (item.page_file) return { file: item.page_file, section: item.section_title || '(파일 전체)' }
  if (kind === 'answer') {
    // 인물 밖 파일의 빈칸: blank:파일.md:항목:줄
    const other = /^blank:([^:]+\.md):([^:]*):(.*)$/.exec(item.question_key || '')
    if (other) return { file: other[1], section: `${other[2]} › [미정] 줄: ${other[3]}` }
    // 인물 빈칸: blank:인물:줄
    const blank = /^blank:([^:]+):(.*)$/.exec(item.question_key || '')
    if (blank) return { file: `characters/${blank[1]}.md`, section: `[미정] 줄: ${blank[2]}` }
    if ((item.question_key || '').startsWith('open:')) return { file: 'README.md', section: '열린 질문' }
  }
  if (kind === 'free') {
    const q = item.user_questions || {}
    if (q.character_slug) return { file: `characters/${q.character_slug}.md`, section: '자유 질문' }
    return { file: '(자유 질문)', section: q.target || '' }
  }
  if (item.character_slug) return { file: `characters/${item.character_slug}.md`, section: '(항목 정보 없음)' }
  return { file: '(자리 정보 없음)', section: item.target || '' }
}

// 자리별로 묶는다: 파일 → 항목 → 글들
const groups = new Map()
const groupOf = (place) => {
  const k = `${place.file} > ${place.section}`
  if (!groups.has(k)) groups.set(k, { ...place, entries: [], comments: [] })
  return groups.get(k)
}
for (const a of answers) groupOf(placeOf(a, 'answer')).entries.push({ kind: '답변', item: a, head: a.question_text })
for (const p of proposals) groupOf(placeOf(p, 'proposal')).entries.push({ kind: '수정 제안', item: p, head: p.title })
for (const x of freeAnswers) {
  const kind = x.by_creator ? '자유 질문 · 창작자 답변' : '자유 질문 · 채택'
  groupOf(placeOf(x, 'free')).entries.push({ kind, item: x, head: x.user_questions?.body })
}

// 댓글: 위 자리들에 달린 것은 맥락으로, 새 댓글은 자리가 없어도 따로, all이면 전부
for (const c of comments) {
  const place = placeOf(c, 'comment')
  const k = `${place.file} > ${place.section}`
  if (groups.has(k) || wantAll || isNewComment(c)) groupOf(place).comments.push(c)
}

const title = wantAll ? '들어온 답변·제안·댓글 전부' : '관리자가 처리할 것'
const lines = [`# ${title} (자리별)`, '']
if (!wantAll) {
  const people = new Set(edits.map((e) => e.character_slug)).size
  lines.push(`답변 ${answers.length} · 자유 질문 답 ${freeAnswers.length} · 제안 ${proposals.length} · 새 댓글 ${newComments.length} · 검증 전 캐릭터 편집 ${edits.length}건(${people}명) · 검증 전 사건 편집 ${eventEdits.length}건`, '')
}
lines.push('자리 = 세계관 폴더 안의 파일 › 항목. 인용은 친구가 드래그해서 고른 문장이에요.', '')
const sorted = [...groups.values()].sort((a, b) => a.file.localeCompare(b.file) || a.section.localeCompare(b.section))
for (const g of sorted) {
  lines.push(`## ${g.file} › ${g.section}`)
  if (g.file.startsWith('characters/')) lines.push(`(인물: ${charName(g.file.replace(/^characters\//, '').replace(/\.md$/, ''))})`)
  for (const e of g.entries) {
    const it = e.item
    lines.push(`- [${e.kind} · ${LABEL[it.status] || it.status}] ${e.head || ''}`.trimEnd())
    if (it.quote) lines.push(`  - 인용: "${it.quote}"`)
    lines.push(`  - ${nameOf(it)}: ${oneLine(it.body)}`)
    if (it.admin_note) lines.push(`  - 관리자 메모: ${it.admin_note}`)
    lines.push(`  - id: ${it.id}`)
  }
  if (g.comments.length) {
    lines.push('- 같은 자리의 댓글:')
    for (const c of g.comments) {
      const fresh = isNewComment(c) ? ' [새 댓글]' : ''
      lines.push(`  - ${nameOf(c)}${fresh}: ${oneLine(c.body)}${c.quote ? ` (인용: "${c.quote}")` : ''}`)
    }
  }
  lines.push('')
}
if (sorted.length === 0) lines.push('(답변·제안·댓글 없음)', '')

// 검증 전 캐릭터 편집: 인물마다 바뀐 칸 이름만. 값은 JSON 파일에서 본다.
if (edits.length) {
  lines.push('## 검증 전 캐릭터 편집')
  const by = new Map()
  for (const e of edits) {
    if (!by.has(e.character_slug)) by.set(e.character_slug, { keys: new Set(), who: new Set() })
    const g = by.get(e.character_slug)
    for (const k of e.changed_keys || []) g.keys.add(k)
    g.who.add(e.nickname || nameOf(e))
  }
  for (const [slug, g] of by) lines.push(`- ${charName(slug)} (characters/${slug}.md) — ${[...g.who].join(', ')}: ${[...g.keys].join(', ')}`)
  const file = join(tmpdir(), 'trpg-character-edits.json')
  writeFileSync(file, JSON.stringify(edits, null, 1))
  lines.push(`- 원본 JSON: ${file}`, '')
}
// 검증 전 사건 편집: 사건마다 바뀐 칸 이름만. 값은 JSON 파일에서 본다(같은 사건의 마지막 기록이 그 사건의 여덟 칸 전체).
if (eventEdits.length) {
  lines.push('## 검증 전 사건 편집 (timeline.md)')
  const by = new Map()
  for (const e of eventEdits) {
    if (!by.has(e.event_title)) by.set(e.event_title, { keys: new Set(), who: new Set() })
    const g = by.get(e.event_title)
    for (const k of e.changed_keys || []) g.keys.add(k)
    g.who.add(e.nickname || nameOf(e))
  }
  for (const [t, g] of by) lines.push(`- ${t} — ${[...g.who].join(', ')}: ${[...g.keys].join(', ')}`)
  const file = join(tmpdir(), 'trpg-event-edits.json')
  writeFileSync(file, JSON.stringify(eventEdits, null, 1))
  lines.push(`- 원본 JSON: ${file}`, '')
}
// 사이트에서 만든 인물: 정리 때 인물 파일(characters/주소.md)을 빈칸 양식으로 만든다. 칸 값은 위 캐릭터 편집에 있다.
if (siteChars.length) {
  lines.push('## 사이트에서 만든 인물 (인물 파일 만들기)')
  for (const c of siteChars) lines.push(`- ${c.name} → characters/${c.slug}.md — 창작자 ${c.creator_name}, ${c.nickname}님이 ${c.created_at.slice(0, 10)}에 만듦`)
  lines.push('')
}
// 지운 인물: 진이 확인하면 인물 파일을 지운다. 되살릴 수도 있으니 확인 전에는 지우지 않는다.
if (removals.length) {
  lines.push('## 사이트에서 지운 인물 (진 확인 뒤 인물 파일 지우기)')
  for (const r of removals) lines.push(`- ${charName(r.character_slug)} (characters/${r.character_slug}.md) — ${r.nickname}님이 ${r.removed_at.slice(0, 10)}에 지움`)
  lines.push('')
}
// 사이트에서 만든 사건: timeline.md에 '## 이름' 칸을 만든다(세션 사건은 여덟 칸 빈 줄, 세계 역사는 글). 칸 값은 위 사건 편집에 있다.
if (siteEvents.length) {
  lines.push('## 사이트에서 만든 사건 (timeline.md에 칸 만들기)')
  for (const e of siteEvents) lines.push(`- ${e.title} — ${e.kind === 'history' ? '세계 역사' : '세션 사건'}, ${e.nickname}님이 ${e.created_at.slice(0, 10)}에 만듦`)
  lines.push('')
}
// 바뀐 순서: 종류마다 마지막 목록으로 '## 순서'·'## 세계 역사' 목록을 다시 쓴다(순서 줄의 메모는 그 사건을 따라간다).
const latestOrders = {}
for (const o of eventOrders) latestOrders[o.kind] ||= o
for (const o of Object.values(latestOrders)) {
  lines.push(`## 바뀐 순서: ${o.kind === '순서' ? '연표 순서' : '세계 역사'} (${o.created_at.slice(0, 10)})`)
  o.titles.forEach((t, i) => lines.push(`${i + 1}. ${t}`))
  lines.push('')
}
// 지운 사건: 진이 확인하면 timeline.md에서 그 칸과 순서 줄을 지운다.
if (eventRemovals.length) {
  lines.push('## 사이트에서 지운 사건 (진 확인 뒤 timeline.md에서 지우기)')
  for (const r of eventRemovals) lines.push(`- ${r.event_title} — ${r.nickname}님이 ${r.removed_at.slice(0, 10)}에 지움`)
  lines.push('')
}
// 인물 목록 무리: 무리 목록·설명은 창고가 원본이라 확인만 한다. 인물의 '목록 분류'(위 캐릭터 편집)는 characters/_index.md 목록 분류 칸에 옮긴다.
if (charGroups.length) {
  lines.push('## 인물 목록 무리 (확인 전)')
  for (const g of charGroups) {
    const kind = g.parent ? `${g.parent}의 하위 유파` : '무리'
    const what = g.removed_at ? `${kind} 지움` : g.builtin ? `처음부터 있던 것 고침 → 이름 '${g.label}'` : g.label !== g.key ? `새 ${kind}(이름 바꿈 → ${g.label})` : `새 ${kind}`
    const desc = g.description ? `, 설명: ${g.description}` : ''
    lines.push(`- ${g.key} — ${what}${desc}, ${g.nickname}님 ${String(g.updated_at).slice(0, 10)}`)
  }
  lines.push('')
}
lines.push(`가져온 시각: ${pulledAt}`)
console.log(lines.join('\n'))
