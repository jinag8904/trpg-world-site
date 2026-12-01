import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

const FILE = 'places.md'

// 장소 페이지의 탭. big: 탭 위쪽에 넓게 보여 줄 큰 장소(places.md의 '## 제목').
// smallFrom: 이 탭 아래에 작은 장소 카드로 모을 곳 — '위치:' 줄에 이 큰 장소나 그 나라가 나오는 장소들.
const TABS = [
  { id: 'capitol', label: '에테르', big: ['에테르', '캐피톨', '언더', '에테르의 회색 지대'] },
  { id: 'old', label: '현세', big: ['현세', '뒷세계', '현세의 회색 지대'], smallFrom: '현세' },
  { id: 'know', label: '구역끼리 서로 아는가', big: ['구역끼리 서로 아는가'] },
]
const BIG = TABS.flatMap((t) => t.big)
// 작은 장소를 나라별로 묶을 때 찾는 나라 이름 (모두 현세의 나라)
const NATIONS = ['한국', '일본']

// 장소 본문을 나눈다: '설명'은 카드 머리, '연관 인물'은 접히는 이름표 목록, '이름: [미정]'은 작은 표시, 나머지는 본문.
function splitPlace(md) {
  const lines = (md || '').split('\n')
  const top = (key) => lines.findIndex((l) => l.startsWith(`- ${key}`))
  const take = (i) => (i >= 0 ? lines[i] : '')
  const what = take(top('설명'))
  const people = take(top('연관 인물')) || take(top('이곳에서 만난 인물'))
  const nameLine = take(top('이름'))
  const nameUnset = /^- 이름:\s*\[미정\]\s*$/.test(nameLine)
  const skip = new Set([what, people, nameUnset ? nameLine : null].filter(Boolean))
  const rest = lines.filter((l) => !skip.has(l)).join('\n').trim()
  const cast = []
  for (const m of people.matchAll(/\]\(characters\/([^)#]+)\.md[^)]*\)/g)) {
    const c = characterBySlug(m[1])
    if (c) cast.push(c)
  }
  return { what: what.replace(/^- 설명:\s*/, ''), cast, nameUnset, rest }
}

// '위치:' 줄 (작은 장소가 어느 큰 장소·나라에 있는지)
const locationOf = (p) => (p.markdown || '').split('\n').find((l) => l.startsWith('- 위치:')) || ''
const nationOf = (p) => NATIONS.find((n) => locationOf(p).includes(n)) || null

export default function PlacesPage() {
  const [params, setParams] = useSearchParams()
  const target = params.get('s')
  const intro = (world.files[FILE]?.markdown || '').split('\n## ')[0].replace(/^# .*\n?/, '').trim()
  const byTitle = (title) => world.places.find((p) => p.title === title)
  const smalls = world.places.filter((p) => !BIG.includes(p.title))
  const inTab = (t, p) => Boolean(t.smallFrom) && (locationOf(p).includes(t.smallFrom) || Boolean(nationOf(p)))

  // ?s=장소이름으로 들어오면 그 장소가 있는 탭을 연다.
  const tabOfPlace = (title) => {
    const hit = TABS.find((t) => t.big.includes(title))
    if (hit) return hit.id
    const p = byTitle(title)
    return p ? TABS.find((t) => inTab(t, p))?.id || null : null
  }
  const tab = params.get('tab') || (target && tabOfPlace(target)) || 'capitol'
  const current = TABS.find((t) => t.id === tab) || TABS[0]
  const openTab = (id) => setParams(id === 'capitol' ? {} : { tab: id }, { replace: true })

  // 작은 장소를 나라별로 묶는다. 이 탭에 속하지만 나라를 못 찾으면 '그 밖'.
  const mine = smalls.filter((p) => inTab(current, p))
  const groups = [...NATIONS, '그 밖']
    .map((n) => ({ nation: n, places: mine.filter((p) => (nationOf(p) || '그 밖') === n) }))
    .filter((g) => g.places.length)
  // 어느 탭에도 들어가지 않는 작은 장소는 첫 탭 아래에 모아 빠지지 않게 한다.
  const lost = current.id === 'capitol' ? smalls.filter((p) => !TABS.some((t) => inTab(t, p))) : []
  if (lost.length) console.warn('[PlacesPage] 위치로 탭을 정하지 못한 장소:', lost.map((p) => p.title).join(', '))

  return (
    <ThreadProvider pageFile={FILE}>
      <section className="page">
        <h1 className="page-title">장소</h1>
        {intro && (
          <div className="lead-box">
            <Markdown sourceFile={FILE}>{intro}</Markdown>
          </div>
        )}

        <div className="char-tabs" role="tablist" aria-label="장소 나누어 보기">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              className={tab === t.id ? 'char-tab active' : 'char-tab'}
              onClick={() => openTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${current.id}`} aria-labelledby={`tab-${current.id}`} className="section-stack">
          {current.big.map(byTitle).filter(Boolean).map((p) => (
            <BigPlace key={p.title} place={p} />
          ))}
          {groups.map((g) => (
            <section key={g.nation} className="pl-group">
              <h2 className="section-heading">{g.nation}</h2>
              <div className="pl-grid">
                {g.places.map((p) => (
                  <PlaceCard key={p.title} place={p} open={target === p.title} />
                ))}
              </div>
            </section>
          ))}
          {lost.length > 0 && (
            <div className="pl-grid">
              {lost.map((p) => (
                <PlaceCard key={p.title} place={p} open={target === p.title} />
              ))}
            </div>
          )}
        </div>

        <OrphanThreads known={world.places.map((p) => p.title)} />
      </section>
    </ThreadProvider>
  )
}

// 큰 장소: 설명을 위에 크게, 나머지는 접지 않고 그대로 보여 준다.
function BigPlace({ place }) {
  const { what, cast, rest } = splitPlace(place.markdown)
  return (
    <article className="panel threaded" id={`s-${place.title}`} data-thread-section={place.title}>
      <div className="char-section-head">
        <h2 className="panel-title">{place.title}</h2>
        <SectionThread sectionTitle={place.title} targetLabel={`장소 · ${place.title}`} />
      </div>
      {what && <Markdown sourceFile={FILE} className="inline pl-what">{what}</Markdown>}
      <Cast cast={cast} />
      {rest && <Markdown sourceFile={FILE}>{rest}</Markdown>}
    </article>
  )
}

// 관련 인물: 평소엔 접어 두고, 누르면 인물 이름표 목록이 펼쳐진다.
function Cast({ cast }) {
  if (cast.length === 0) return null
  return (
    <details className="ev-more">
      <summary>관련 인물 {cast.length}명</summary>
      <ul className="ev-cast" aria-label="관련 인물">
        {cast.map((c) => {
          const colors = colorForAffiliation(c.affiliation)?.colors
          const style = colors ? { '--f-fill': colors.fill, '--f-stroke': colors.stroke } : undefined
          return (
            <li key={c.slug}>
              <Link className={colors ? 'ev-chip has-color' : 'ev-chip'} style={style} to={`/characters/${c.slug}`}>
                {c.name}
              </Link>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

// 작은 장소: 설명과 인물만 보이고, 나머지는 '자세히' 안에 접는다.
function PlaceCard({ place, open }) {
  const { what, cast, nameUnset, rest } = splitPlace(place.markdown)
  return (
    <article className="pl-card threaded" id={`s-${place.title}`} data-thread-section={place.title}>
      <div className="char-section-head">
        <h3 className="pl-title">
          {place.title}
          {nameUnset && <span className="pl-name-note">이 세계 이름 미정</span>}
        </h3>
        <SectionThread sectionTitle={place.title} targetLabel={`장소 · ${place.title}`} />
      </div>
      {what && <Markdown sourceFile={FILE} className="inline pl-what">{what}</Markdown>}
      <Cast cast={cast} />
      {rest && (
        <details className="ev-more" open={open}>
          <summary>자세히</summary>
          <Markdown sourceFile={FILE}>{rest}</Markdown>
        </details>
      )}
    </article>
  )
}
