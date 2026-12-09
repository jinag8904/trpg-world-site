import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, STATUS_LABEL } from '../lib/supabase.js'
import { characterBySlug } from '../lib/world.js'
import { EDITABLE_KEYS } from '../lib/characterEdits.jsx'
import { EVENT_FIELDS } from '../lib/eventEdits.js'
import world from '../lib/world.js'
import settings from '../data/settings.json'
import siteNews from '../data/siteNews.json'

// 홈의 세 상자: 맨 위 "논의 중인 제안", 그 아래 "새 기능"(사이트 소식), 맨 아래 "최근 편집"(최근 며칠 동안의 캐릭터·사건 편집).
// 편집은 저장하면 바로 나오고, 진이 검증함을 누르면 "반영됨"이 된다. 제안은 반영됨(accepted)이면 "반영됨".
// 거절된 제안은 넣지 않는다. 기간과 처음 보이는 줄 수는 src/data/settings.json에서 읽는다.

const DAYS = Number(settings.recentDays) > 0 ? Number(settings.recentDays) : 7
const INITIAL_ROWS = Number(settings.recentInitialRows) > 0 ? Number(settings.recentInitialRows) : 5

function shortDate(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// 사이트 소식(src/data/siteNews.json): 새 기능을 배포할 때 Claude가 한 줄씩 적는다. 배포된 것이라 반영 표시는 없다.
// date만 있는 소식은 그날 한국 시간 낮 12시로 두고 정렬한다.
function newsRows(since) {
  if (!Array.isArray(siteNews)) {
    console.warn('[최근 편집] siteNews.json이 목록이 아닙니다')
    return []
  }
  return siteNews
    .map((n, i) => {
      const at = /^\d{4}-\d{2}-\d{2}$/.test(n?.date || '') ? `${n.date}T03:00:00.000Z` : null
      if (!at || !n?.text) {
        console.warn('[최근 편집] 잘못된 소식 줄', n)
        return null
      }
      return { key: `n-${i}`, at, who: '진', to: null, label: n.text, detail: '', applied: null }
    })
    .filter((r) => r && r.at >= since)
}

// 묶음 기준이 되는 날짜(보는 사람의 시간대)
function localDay(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function fullDateTime(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '알 수 없음'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 한 줄: 날짜 · 누가 · 무엇 · 바뀐 칸 · 반영 표시. 갈 곳이 있으면 누르면 그리로 간다.
function Row({ it }) {
  const body = (
    <>
      <span className="recent-date">{shortDate(it.at)}</span>
      {it.who && <span className="recent-who">{it.who}</span>}
      <span className="recent-label">{it.label}</span>
      {it.detail && <span className="recent-detail">{it.detail}</span>}
      {it.applied != null && <span className={`recent-state${it.applied ? ' is-applied' : ''}`}>{it.applied ? '반영됨' : '반영 전'}</span>}
    </>
  )
  return <li>{it.to ? <Link className="recent-row" to={it.to}>{body}</Link> : <div className="recent-row">{body}</div>}</li>
}

export default function RecentChanges() {
  const [items, setItems] = useState(null)
  const [proposalItems, setProposalItems] = useState(null)
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [showAllProposals, setShowAllProposals] = useState(false)

  useEffect(() => {
    if (!supabase) {
      setItems([])
      setProposalItems([])
      return
    }
    let alive = true
    const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString()
    Promise.all([
      supabase
        .from('character_edits')
        .select('id, character_slug, changed_keys, nickname, created_at, verified_at')
        .gte('created_at', since)
        .order('created_at', { ascending: false }),
      supabase
        .from('event_edits')
        .select('id, event_title, changed_keys, nickname, created_at, verified_at')
        .gte('created_at', since)
        .order('created_at', { ascending: false }),
      supabase
        .from('proposals')
        .select('id, title, nickname, status, created_at')
        // 아직 논의 중인 제안만 (반영됨·거절됨은 뺀다). 오래된 것도 끝나지 않았으면 남긴다.
        .in('status', ['new', 'approved', 'held'])
        .order('created_at', { ascending: false }),
    ]).then(([edits, eventEdits, proposals]) => {
      if (!alive) return
      if (edits.error || proposals.error) {
        console.warn('[최근 편집] 불러오기 실패', edits.error || proposals.error)
        setFailed(true)
        setItems([])
        setProposalItems([])
        return
      }
      // 같은 날 같은 사람이 같은 인물을 고친 것은 한 줄로 묶는다. 바뀐 칸은 합치고, 모두 검증됐을 때만 반영됨.
      const groups = new Map()
      for (const e of edits.data || []) {
        const groupKey = `${localDay(e.created_at)}|${e.nickname}|${e.character_slug}`
        let g = groups.get(groupKey)
        if (!g) {
          const ch = characterBySlug(e.character_slug)
          if (!ch) console.warn('[최근 편집] 없는 인물', e.character_slug)
          g = {
            key: `e-${e.id}`,
            at: e.created_at, // 목록이 최신순이라 처음 만난 기록이 그날의 마지막 저장
            who: e.nickname,
            to: ch ? `/characters/${e.character_slug}` : null,
            label: ch?.name || e.character_slug,
            keys: new Set(),
            applied: true,
          }
          groups.set(groupKey, g)
        }
        for (const k of e.changed_keys || []) g.keys.add(k)
        if (!e.verified_at) g.applied = false
      }
      const editRows = [...groups.values()].map(({ keys, ...g }) => ({
        ...g,
        detail: [...EDITABLE_KEYS.filter((k) => keys.has(k)), ...[...keys].filter((k) => !EDITABLE_KEYS.includes(k))].join(', '),
      }))
      // 사건 편집: 같은 날 같은 사람이 같은 사건을 고친 것은 한 줄로 묶는다.
      if (eventEdits.error) console.warn('[최근 편집] 사건 편집 기록을 불러오지 못했어요', eventEdits.error)
      const eventGroups = new Map()
      for (const e of eventEdits.data || []) {
        const groupKey = `${localDay(e.created_at)}|${e.nickname}|${e.event_title}`
        let g = eventGroups.get(groupKey)
        if (!g) {
          g = { key: `v-${e.id}`, at: e.created_at, who: e.nickname, to: `/events?s=${encodeURIComponent(e.event_title)}`, label: `사건: ${e.event_title}`, keys: new Set(), applied: true }
          eventGroups.set(groupKey, g)
        }
        for (const k of e.changed_keys || []) g.keys.add(k)
        if (!e.verified_at) g.applied = false
      }
      const eventRows = [...eventGroups.values()].map(({ keys, ...g }) => ({ ...g, detail: EVENT_FIELDS.filter((k) => keys.has(k)).join(', ') }))
      const proposalRows = (proposals.data || []).map((p) => ({
        key: `p-${p.id}`,
        at: p.created_at,
        who: p.nickname,
        to: '/proposals',
        label: p.title,
        detail: p.status === 'held' ? STATUS_LABEL.held : '',
        applied: null,
      }))
      setProposalItems(proposalRows)
      setItems([...editRows, ...eventRows].sort((a, b) => (a.at < b.at ? 1 : -1)))
    })
    return () => {
      alive = false
    }
  }, [])

  const news = newsRows(new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString()) // 파일이 이미 최신순
  const shown = items && !showAll ? items.slice(0, INITIAL_ROWS) : items || []

  return (
    <>
    <section className="recent" aria-label="논의 중인 제안">
      <div className="recent-head">
        <h2 className="recent-title">논의 중인 제안</h2>
        <Link className="recent-go" to="/proposals">제안하러 가기 →</Link>
      </div>
      {proposalItems === null && <p className="muted">불러오는 중…</p>}
      {proposalItems && failed && <p className="muted">기록을 불러오지 못했습니다.</p>}
      {proposalItems && !failed && proposalItems.length === 0 && <p className="muted">지금 논의 중인 제안이 없습니다.</p>}
      {proposalItems && proposalItems.length > 0 && (
        <ul className="recent-list">
          {(showAllProposals ? proposalItems : proposalItems.slice(0, INITIAL_ROWS)).map((it) => <Row key={it.key} it={it} />)}
        </ul>
      )}
      {proposalItems && proposalItems.length > INITIAL_ROWS && (
        <button type="button" className="recent-more" onClick={() => setShowAllProposals((v) => !v)}>
          {showAllProposals ? '접기' : `더 보기 (${proposalItems.length - INITIAL_ROWS})`}
        </button>
      )}
    </section>
    <section className="recent" aria-label="새 기능">
      <div className="recent-head">
        <h2 className="recent-title">새 기능</h2>
        <span className="recent-deploy">마지막 배포 {fullDateTime(world.generatedAt)}</span>
      </div>
      {news.length === 0 ? <p className="muted">최근 {DAYS}일 동안 새 기능이 없습니다.</p> : (
        <ul className="recent-list">
          {news.map((it) => <Row key={it.key} it={{ ...it, who: '', applied: null, label: it.label.replace(/^새 기능:\s*/, '') }} />)}
        </ul>
      )}
    </section>
    <section className="recent" aria-label="최근 편집">
      <div className="recent-head">
        <h2 className="recent-title">최근 편집</h2>
      </div>
      {items === null && <p className="muted">불러오는 중…</p>}
      {items && failed && <p className="muted">기록을 불러오지 못했습니다.</p>}
      {items && !failed && items.length === 0 && <p className="muted">최근 {DAYS}일 동안 바뀐 것이 없습니다.</p>}
      {shown.length > 0 && (
        <ul className="recent-list">
          {shown.map((it) => <Row key={it.key} it={it} />)}
        </ul>
      )}
      {items && items.length > INITIAL_ROWS && (
        <button type="button" className="recent-more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? '접기' : `더 보기 (${items.length - INITIAL_ROWS})`}
        </button>
      )}
    </section>
    </>
  )
}
