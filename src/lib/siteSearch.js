import world, { resolveLink } from './world.js'

// 사이트 전체 검색: 사이트 데이터(world.json)로 찾기 목록을 한 번 만들고, 글자로 찾는다.
// 목록 한 줄 = { group, title, names, sub, text, to, character }.
export const GROUPS = ['인물', '사건', '세력', '장소', '자료']

// 마크다운 기호를 걷어 낸 맨 글자
const plain = (md) =>
  String(md || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[(미정|후보|보류|확정)\]/g, '')
    .replace(/[#*_`>|]/g, ' ')
    .replace(/^\s*-\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()

// 사건 글에서 출처 줄(룰 이름), 비밀 사명 줄(사이트에서 눌러야 보임), 값이 빈 칸 줄은 빼고 찾는다.
const eventText = (md) =>
  String(md || '')
    .split('\n')
    .filter((l) => !/^\s*-\s*(출처|비밀)\s*:/.test(l) && !/^\s*-\s*[^:]{1,12}:\s*$/.test(l))
    .join('\n')

const EVENT_SKIP = (t) => t === '순서' || t === '세계 역사'

let cache = null
function buildIndex() {
  const list = []
  for (const c of world.characters || []) {
    const names = [c.name, c.shortName, c.nativeName].filter(Boolean)
    const body = [c.intro, c.quote, ...(c.sections || []).map((s) => `${s.title} ${s.markdown}`), c.background].filter(Boolean).join(' ')
    list.push({ group: '인물', title: c.name, names, sub: c.intro || '', text: plain(body), to: `/characters/${c.slug}`, character: c })
  }
  for (const e of world.events || []) {
    if (EVENT_SKIP(e.title)) continue
    list.push({ group: '사건', title: e.title, names: [e.title], sub: '', text: plain(eventText(e.markdown)), to: `/events?s=${encodeURIComponent(e.title)}` })
  }
  for (const f of world.factions || []) {
    const to = f.slug ? `/factions/${f.slug}` : `/factions?s=${encodeURIComponent(f.name)}`
    list.push({ group: '세력', title: f.name, names: [f.name], sub: f.summary || '', text: plain(f.summary), to })
  }
  for (const p of world.places || []) {
    list.push({ group: '장소', title: p.title, names: [p.title], sub: '', text: plain(p.markdown), to: `/places?s=${encodeURIComponent(p.title)}` })
  }
  for (const r of world.races || []) {
    list.push({ group: '자료', title: r.title, names: [r.title], sub: '종족', text: plain(r.markdown), to: `/about/races?s=${encodeURIComponent(r.title)}` })
  }
  for (const a of world.abilities || []) {
    // 능력·기술은 '### 작은 제목'마다 따로 찾는다(이능 → 에테르의 이능력·도술·인법).
    const [head, ...parts] = ('\n' + a.markdown).split('\n### ')
    list.push({ group: '자료', title: a.title, names: [a.title], sub: '능력·기술', text: plain(head), to: `/about/abilities?s=${encodeURIComponent(a.title)}` })
    for (const part of parts) {
      const [t, ...rest] = part.split('\n')
      const title = t.trim()
      list.push({ group: '자료', title, names: [title], sub: '능력·기술', text: plain(rest.join('\n')), to: `/about/abilities?s=${encodeURIComponent(title)}` })
    }
  }
  const glossary = (world.readme?.glossary || '').split('\n').filter((l) => l.trim().startsWith('|')).slice(2)
  for (const line of glossary) {
    const [term, desc, src] = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
    if (!term) continue
    const target = (/\]\(([^)]+)\)/.exec(src || '') || [])[1]
    const link = target ? resolveLink('README.md', target) : null
    list.push({ group: '자료', title: term, names: [term], sub: '용어', text: plain(desc), to: link?.to || `/about/glossary?s=${encodeURIComponent(term)}` })
  }
  return list
}

// 찾은 글자 둘레 한 줄(앞뒤 몇 글자)
function snippet(text, q) {
  const i = text.toLowerCase().indexOf(q)
  if (i < 0) return ''
  const from = Math.max(0, i - 18)
  const to = Math.min(text.length, i + q.length + 40)
  return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`
}

// 글자로 찾는다. 이름이 딱 맞음 → 이름이 그 글자로 시작 → 이름에 들어감 → 내용에만 들어감 순.
export function searchSite(query) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  if (!cache) cache = buildIndex()
  const hits = []
  for (const item of cache) {
    const names = item.names.map((n) => n.toLowerCase())
    let rank = 9
    if (names.some((n) => n === q)) rank = 0
    else if (names.some((n) => n.startsWith(q))) rank = 1
    else if (names.some((n) => n.includes(q))) rank = 2
    else if (item.sub.toLowerCase().includes(q) || item.text.toLowerCase().includes(q)) rank = 3
    if (rank === 9) continue
    hits.push({ ...item, rank, snippet: rank === 3 ? snippet(item.text, q) || item.sub : item.sub })
  }
  hits.sort((a, b) => a.rank - b.rank || a.title.length - b.title.length)
  // 이름이 맞은 결과가 있는 묶음이 위로 오게 묶음끼리도 정렬한다(같으면 GROUPS 순서).
  return GROUPS.map((g) => ({ group: g, items: hits.filter((h) => h.group === g) }))
    .filter((g) => g.items.length)
    .sort((a, b) => a.items[0].rank - b.items[0].rank)
}
