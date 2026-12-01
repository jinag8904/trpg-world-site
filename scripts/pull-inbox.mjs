// 창작자가 승인한 답변·수정 제안을 창고에서 가져와, 반영할 자리(파일 › 항목)별로 묶어 찍는다.
// 쓰는 법: npm run inbox            → 승인된 것만 (같은 자리의 댓글을 맥락으로 함께)
//          npm run inbox -- all     → 상태와 상관없이 답변·제안·댓글 전부
// .env.local의 주소와 공개용 열쇠만 쓴다. (누구나 읽을 수 있는 내용만 가져온다)
import { readFileSync, existsSync } from 'node:fs'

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
const filter = wantAll ? '' : '&status=eq.approved'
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

const [answers, proposals, comments, members, characters] = await Promise.all([
  get(`answers?select=*${filter}&order=created_at`),
  get(`proposals?select=*${filter}&order=created_at`),
  get('section_comments?select=*&order=created_at'),
  get('members?select=user_id,display_name,creator_name'),
  get('characters?select=slug,name'),
])

const LABEL = { new: '새로 들어옴', approved: '승인됨', accepted: '반영됨', rejected: '거절됨', held: '보류함' }
const nameOf = (item) => members.find((m) => m.user_id === item.user_id)?.display_name || item.nickname || '누군가'
const charName = (slug) => characters.find((c) => c.slug === slug)?.name || slug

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
  if (item.character_slug) return { file: `characters/${item.character_slug}.md`, section: '(항목 정보 없음)' }
  return { file: '(자리 정보 없음)', section: item.target || '' }
}

// 자리별로 묶는다: 파일 → 항목 → 글들
const groups = new Map()
const add = (place, entry) => {
  const k = `${place.file} > ${place.section}`
  if (!groups.has(k)) groups.set(k, { ...place, entries: [], comments: [] })
  groups.get(k).entries.push(entry)
}
for (const a of answers) add(placeOf(a, 'answer'), { kind: '답변', item: a, head: a.question_text })
for (const p of proposals) add(placeOf(p, 'proposal'), { kind: '수정 제안', item: p, head: p.title })

// 댓글: 기본은 위 자리들에 달린 것만(맥락용), all이면 전부
for (const c of comments) {
  const place = placeOf(c, 'comment')
  const k = `${place.file} > ${place.section}`
  if (groups.has(k)) groups.get(k).comments.push(c)
  else if (wantAll) {
    groups.set(k, { ...place, entries: [], comments: [c] })
  }
}

const lines = [`# ${wantAll ? '들어온 답변·제안·댓글 전부' : '창작자가 승인한 답변과 제안'} (자리별)`, '']
lines.push('자리 = 세계관 폴더 안의 파일 › 항목. 인용은 친구가 드래그해서 고른 문장이에요.', '')
const sorted = [...groups.values()].sort((a, b) => a.file.localeCompare(b.file) || a.section.localeCompare(b.section))
for (const g of sorted) {
  lines.push(`## ${g.file} › ${g.section}`)
  if (g.file.startsWith('characters/')) lines.push(`(인물: ${charName(g.file.replace(/^characters\//, '').replace(/\.md$/, ''))})`)
  for (const e of g.entries) {
    const it = e.item
    lines.push(`- [${e.kind} · ${LABEL[it.status] || it.status}] ${e.head || ''}`.trimEnd())
    if (it.quote) lines.push(`  - 인용: "${it.quote}"`)
    lines.push(`  - ${nameOf(it)}: ${String(it.body).replace(/\n/g, ' / ')}`)
    lines.push(`  - id: ${it.id}`)
  }
  if (g.comments.length) {
    lines.push('- 같은 자리의 댓글:')
    for (const c of g.comments) {
      lines.push(`  - ${nameOf(c)}: ${String(c.body).replace(/\n/g, ' / ')}${c.quote ? ` (인용: "${c.quote}")` : ''}`)
    }
  }
  lines.push('')
}
if (sorted.length === 0) lines.push('(없음)')
console.log(lines.join('\n'))
