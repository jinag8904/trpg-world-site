import { useSearchParams } from 'react-router-dom'
import world from '../lib/world.js'
import settings from '../data/settings.json'
import { DAYS, Row, fullDateTime, localDay, useRecentActivity } from '../components/RecentChanges.jsx'

// 최근 활동 페이지: 홈 카드의 "전체 →"로 온다. 날짜별로 묶어 최신순으로 보여 준다.
// 한 번에 보여 줄 줄 수는 settings.activityPageRows. 펼친 줄 수는 주소(?n=60)에 두어 뒤로 가기로 돌아와도 그대로다.
const PAGE_ROWS = Number(settings.activityPageRows) > 0 ? Number(settings.activityPageRows) : 30
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function dayTitle(iso) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '날짜 모름' : `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`
}

export default function ActivityPage() {
  const { all, failed } = useRecentActivity()
  const [params, setParams] = useSearchParams()
  const count = Math.max(PAGE_ROWS, Number(params.get('n')) || 0)

  const days = []
  for (const it of (all || []).slice(0, count)) {
    const day = localDay(it.at)
    if (days.at(-1)?.day !== day) days.push({ day, title: dayTitle(it.at), rows: [] })
    days.at(-1).rows.push(it)
  }
  const left = (all?.length || 0) - count

  return (
    <section className="page activity">
      <h1 className="page-title">최근 활동</h1>
      <p className="muted">최근 {DAYS}일 동안 바뀐 것과 논의 중인 제안입니다. 마지막 배포 {fullDateTime(world.generatedAt)}</p>
      {all === null && <p className="muted">불러오는 중…</p>}
      {all && failed && <p className="muted">기록을 불러오지 못했습니다.</p>}
      {all && !failed && all.length === 0 && <p className="muted">최근 {DAYS}일 동안 바뀐 것이 없습니다.</p>}
      {days.map((d) => (
        <section key={d.day} className="activity-day">
          <h2 className="activity-day-title">{d.title}</h2>
          <ul className="recent-list">
            {d.rows.map((it) => <Row key={it.key} it={it} />)}
          </ul>
        </section>
      ))}
      {left > 0 && (
        <button type="button" className="recent-more" onClick={() => setParams({ n: String(count + PAGE_ROWS) }, { replace: true })}>
          더 보기 ({left})
        </button>
      )}
    </section>
  )
}
