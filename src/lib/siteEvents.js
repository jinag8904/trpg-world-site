// 사이트에서 만든 사건·지운 사건·바꾼 순서를 사건 목록(world.events)에 합친다. (supabase/site_events.sql)
// 화면을 그리기 전에(main.jsx) 한 번 불러와 목록을 고친다. 만들기·지우기·순서 바꾸기 뒤에는 페이지를 새로 불러와 다시 합친다.
// 순서는 timeline.md의 '## 순서'·'## 세계 역사' 칸 글을 새 순서로 다시 써서 바꾼다. 순서 줄의 메모("— …")는 그 사건을 따라간다.
import { supabase } from './supabase.js'
import world from './world.js'

const LOAD_TIMEOUT_MS = 4000
const stripLinks = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
export const ORDER_TITLE = (t) => t.startsWith('순서')
export const HISTORY_TITLE = (t) => t === '세계 역사'
// 사건 이름 → timeline.md 안의 링크 (옵시디언은 띄어쓰기를 %20으로 쓴다)
export const eventAnchor = (t) => `[${t}](#${t.replace(/ /g, '%20')})`

// '## 순서' 칸의 "1. [제목](#…) — 메모" 줄을 { n, title, note, place, raw }로 바꾼다. raw는 번호 뒤의 줄 글 그대로.
export function parseOrder(md) {
  const steps = []
  const notes = []
  for (const line of (md || '').split('\n')) {
    const m = /^(\d+)\.\s+(.*)$/.exec(line.trim())
    if (m) {
      const [head, ...rest] = m[2].split(/\s+—\s+/)
      const outer = /→\s*\[([^\]]+)\]\(([^)]+)\)/.exec(head)
      steps.push({
        n: Number(m[1]),
        title: stripLinks(head.replace(/\s*→.*$/, '')).trim(),
        note: rest.join(' — ').trim(),
        place: outer ? { label: outer[1], href: outer[2] } : null,
        raw: m[2],
      })
    } else if (line.startsWith('- ')) {
      notes.push(line.slice(2))
    }
  }
  return { steps, notes }
}

// '## 세계 역사' 칸의 "- [제목](#…)" 줄에서 제목만 모은다.
export function parseLinks(md) {
  return (md || '').split('\n').map((l) => /^- \[([^\]]+)\]/.exec(l.trim())?.[1]).filter(Boolean)
}

// 지금 화면의 순서 (사건 처음 이름 목록)
export const orderSection = () => world.events.find((e) => ORDER_TITLE(e.title))
export const historySection = () => world.events.find((e) => HISTORY_TITLE(e.title))
export const currentOrder = () => parseOrder(orderSection()?.markdown).steps.map((s) => s.title)
export const currentHistory = () => parseLinks(historySection()?.markdown)
// 순서 밖의 사건: 연표에도 세계 역사에도 없는 사건 (2026-12-16)
export const currentOthers = () => {
  const inList = new Set([...currentOrder(), ...currentHistory()])
  return world.events.map((e) => e.title).filter((t) => !ORDER_TITLE(t) && !HISTORY_TITLE(t) && !inList.has(t))
}
// 사건 글 모양: 세계 역사(자유 글)인가. 어느 목록에 있는지가 아니라 글 모양으로 가른다(세계 역사 사건도 연표에 넣을 수 있어서, 2026-12-16).
// 파일 사건은 '- 출처:' 줄이 없으면 자유 글, 사이트에서 만든 사건은 만들 때 고른 종류.
export const isHistoryEvent = (e) => (e?.siteCreated ? e.kind === 'history' : !/^- 출처:/m.test(e?.markdown || ''))

// 정리 전 목록 (관리 화면·정리용)
// 사이트에서 만든 사건: [{ title, kind, nickname, createdAt }]
export const siteCreatedEvents = []
// 지운 사건: [{ title, kind, nickname, removedAt, siteCreated }]
export const removedEvents = []
// 바뀐 순서: [{ kind: '순서' | '세계 역사', titles, nickname, createdAt }]
export const changedOrders = []

async function fetchAll() {
  const [created, removed, orders] = await Promise.all([
    supabase.from('site_events').select('*').is('filed_at', null).order('created_at'),
    supabase.from('event_removals').select('*').is('filed_at', null),
    supabase.from('event_orders').select('*').is('verified_at', null).order('created_at', { ascending: false }),
  ])
  return { created, removed, orders }
}

// 창고에 표가 아직 없으면(site_events.sql 실행 전) 조용히 넘어간다
const failed = (res, what) => {
  if (!res.error) return false
  if (res.error.code !== 'PGRST205') console.warn(`[siteEvents] ${what}을 읽지 못했어요:`, res.error)
  return true
}

export async function loadSiteEvents() {
  if (!supabase) return
  let result
  try {
    result = await Promise.race([fetchAll(), new Promise((resolve) => setTimeout(() => resolve(null), LOAD_TIMEOUT_MS))])
  } catch (err) {
    console.warn('[siteEvents] 창고를 읽지 못해 파일 내용만 보여 줘요:', err)
    return
  }
  if (!result) {
    console.warn('[siteEvents] 창고가 늦게 답해서 사이트에서 만든·지운 사건은 빼고 보여 줘요.')
    return
  }
  const { created, removed, orders } = result

  // 사이트에서 만든 사건 (파일에 아직 없는 것만 더한다)
  if (!failed(created, '사이트에서 만든 사건')) {
    const have = new Set(world.events.map((e) => e.title))
    for (const row of created.data || []) {
      if (!row.title) {
        console.warn('[siteEvents] 이름이 빈 새 사건은 건너뛰어요:', row)
        continue
      }
      siteCreatedEvents.push({ title: row.title, kind: row.kind, nickname: row.nickname, createdAt: row.created_at })
      if (have.has(row.title)) continue
      world.events.push({ title: row.title, markdown: '', siteCreated: true, kind: row.kind })
      have.add(row.title)
    }
  }

  // 바뀐 순서 (종류마다 검증 전 마지막 줄)
  const latest = {}
  if (!failed(orders, '바뀐 순서')) {
    for (const row of orders.data || []) {
      if (latest[row.kind] || !Array.isArray(row.titles)) continue
      latest[row.kind] = row.titles
      changedOrders.push({ kind: row.kind, titles: row.titles, nickname: row.nickname, createdAt: row.created_at })
    }
  }

  const orderSec = orderSection()
  const histSec = historySection()
  const { steps, notes } = parseOrder(orderSec?.markdown)
  const fileHistory = parseLinks(histSec?.markdown)
  let order = latest['순서'] || steps.map((s) => s.title)
  let history = latest['세계 역사'] || fileHistory

  // 지운 사건: 목록과 순서에서 빼고 따로 모아 둔다 (관리 화면에서 되살리기)
  if (!failed(removed, '지운 사건')) {
    const gone = new Map((removed.data || []).map((r) => [r.event_title, r]))
    for (let i = world.events.length - 1; i >= 0; i--) {
      const e = world.events[i]
      const row = gone.get(e.title)
      if (!row || ORDER_TITLE(e.title) || HISTORY_TITLE(e.title)) continue
      removedEvents.push({ title: e.title, kind: isHistoryEvent(e) ? 'history' : 'session', nickname: row.nickname, removedAt: row.removed_at, siteCreated: Boolean(e.siteCreated) })
      world.events.splice(i, 1)
    }
    removedEvents.sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt)))
    order = order.filter((t) => !gone.has(t))
    history = history.filter((t) => !gone.has(t))
  }

  // 순서 칸 글을 새 순서로 다시 쓴다 (바뀐 것이 있을 때만)
  const same = (a, b) => a.length === b.length && a.every((t, i) => t === b[i])
  if (orderSec && !same(order, steps.map((s) => s.title))) {
    const rawBy = Object.fromEntries(steps.map((s) => [s.title, s.raw]))
    orderSec.markdown = [...order.map((t, i) => `${i + 1}. ${rawBy[t] ?? eventAnchor(t)}`), ...notes.map((n) => `- ${n}`)].join('\n')
  }
  if (histSec && !same(history, fileHistory)) {
    const rawBy = Object.fromEntries((histSec.markdown || '').split('\n').map((l) => [/^- \[([^\]]+)\]/.exec(l.trim())?.[1], l]).filter(([t]) => t))
    histSec.markdown = history.map((t) => rawBy[t] ?? `- ${eventAnchor(t)}`).join('\n')
  }
}
