import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { characterBySlug } from '../lib/world.js'
import { EDITABLE_KEYS } from '../lib/characterEdits.jsx'
import { EVENT_FIELDS } from '../lib/eventEdits.js'
import world from '../lib/world.js'
import settings from '../data/settings.json'
import siteNews from '../data/siteNews.json'

// 홈의 "최근 바뀐 것": 최근 며칠 동안의 캐릭터 편집과 새 제안을 한 목록으로 보여 준다.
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
    console.warn('[최근 바뀐 것] siteNews.json이 목록이 아닙니다')
    return []
  }
  return siteNews
    .map((n, i) => {
      const at = /^\d{4}-\d{2}-\d{2}$/.test(n?.date || '') ? `${n.date}T03:00:00.000Z` : null
      if (!at || !n?.text) {
        console.warn('[최근 바뀐 것] 잘못된 소식 줄', n)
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

export default function RecentChanges() {
  const [items, setItems] = useState(null)
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (!supabase) {
      setItems([])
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
        .gte('created_at', since)
        .neq('status', 'rejected')
        .order('created_at', { ascending: false }),
    ]).then(([edits, eventEdits, proposals]) => {
      if (!alive) return
      if (edits.error || proposals.error) {
        console.warn('[최근 바뀐 것] 불러오기 실패', edits.error || proposals.error)
        setFailed(true)
        setItems([])
        return
      }
      // 같은 날 같은 사람이 같은 인물을 고친 것은 한 줄로 묶는다. 바뀐 칸은 합치고, 모두 검증됐을 때만 반영됨.
      const groups = new Map()
      for (const e of edits.data || []) {
        const groupKey = `${localDay(e.created_at)}|${e.nickname}|${e.character_slug}`
        let g = groups.get(groupKey)
        if (!g) {
          const ch = characterBySlug(e.character_slug)
          if (!ch) console.warn('[최근 바뀐 것] 없는 인물', e.character_slug)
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
      if (eventEdits.error) console.warn('[최근 바뀐 것] 사건 편집 기록을 불러오지 못했어요', eventEdits.error)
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
        label: `새 제안: ${p.title}`,
        detail: '',
        applied: p.status === 'accepted',
      }))
      setItems([...editRows, ...eventRows, ...proposalRows, ...newsRows(since)].sort((a, b) => (a.at < b.at ? 1 : -1)))
    })
    return () => {
      alive = false
    }
  }, [])

  const shown = items && !showAll ? items.slice(0, INITIAL_ROWS) : items || []

  return (
    <section className="recent" aria-label="최근 바뀐 것">
      <div className="recent-head">
        <h2 className="recent-title">최근 바뀐 것</h2>
        <span className="recent-deploy">마지막 배포 {fullDateTime(world.generatedAt)}</span>
      </div>
      {items === null && <p className="muted">불러오는 중…</p>}
      {items && failed && <p className="muted">기록을 불러오지 못했습니다.</p>}
      {items && !failed && items.length === 0 && <p className="muted">최근 {DAYS}일 동안 바뀐 것이 없습니다.</p>}
      {shown.length > 0 && (
        <ul className="recent-list">
          {shown.map((it) => {
            const body = (
              <>
                <span className="recent-date">{shortDate(it.at)}</span>
                <span className="recent-who">{it.who}</span>
                <span className="recent-label">{it.label}</span>
                {it.detail && <span className="recent-detail">{it.detail}</span>}
                {it.applied !== null && <span className={`recent-state${it.applied ? ' is-applied' : ''}`}>{it.applied ? '반영됨' : '반영 전'}</span>}
              </>
            )
            return (
              <li key={it.key}>
                {it.to ? <Link className="recent-row" to={it.to}>{body}</Link> : <div className="recent-row">{body}</div>}
              </li>
            )
          })}
        </ul>
      )}
      {items && items.length > INITIAL_ROWS && (
        <button type="button" className="recent-more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? '접기' : `더 보기 (${items.length - INITIAL_ROWS})`}
        </button>
      )}
    </section>
  )
}
