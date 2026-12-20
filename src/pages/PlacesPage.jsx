import { Link, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'

const FILE = 'places.md'

// 장소 지도: 두 세계(에테르, 현세)를 보이지 않는 막을 사이에 두고 나란히 그린다.
// 각 세계 안은 공권력이 닿는 곳 → 회색 지대 → 범죄 세계 순서로 층을 쌓는다(아래로 갈수록 어둡게).
// color: 그 세계의 색(층과 점을 이 색으로 칠한다).
// title: places.md의 '## 제목', label: 지도에 쓰는 짧은 이름, spots: 이 층 위에 작은 장소를 나라별 점으로 찍는다.
const MAP = [
  {
    world: '에테르',
    color: '#4FB3E8', // 차가운 SF 색
    layers: [
      { title: '캐피톨', depth: 0 },
      { title: '에테르의 회색 지대', label: '회색 지대', depth: 1 },
      { title: '언더', depth: 2 },
    ],
  },
  {
    world: '현세',
    color: '#E07A5F', // 따뜻한 땅 색
    layers: [
      { title: '현세', label: '여러 나라', depth: 0, spots: true },
      { title: '현세의 회색 지대', label: '회색 지대', depth: 1 },
      { title: '뒷세계', depth: 2 },
    ],
  },
  {
    world: '마계',
    color: '#B05FD6', // 세 번째 세계(12-19). 아직 층이 정해지지 않아 세계 띠 하나만 그린다.
    layers: [],
  },
]
const ON_MAP = MAP.flatMap((m) => [m.world, ...m.layers.map((l) => l.title)])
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
  const byTitle = (title) => world.places.find((p) => p.title === title)
  const smalls = world.places.filter((p) => !ON_MAP.includes(p.title))
  // 고른 장소: 주소의 ?s=, 없으면 첫 세계
  const picked = byTitle(params.get('s')) ? params.get('s') : MAP[0].world
  // 고르면 주소에 남기고, 좁은 화면에서는 아래 설명으로 내려 준다.
  const pick = (title) => {
    setParams({ s: title }, { replace: true })
    if (window.matchMedia('(max-width: 720px)').matches) setTimeout(() => document.getElementById(`s-${title}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  // 작은 장소를 나라별로 묶는다. 나라를 못 찾으면 '그 밖'.
  const groups = [...NATIONS, '그 밖']
    .map((n) => ({ nation: n, places: smalls.filter((p) => (nationOf(p) || '그 밖') === n) }))
    .filter((g) => g.places.length)
  const missing = ON_MAP.filter((t) => !byTitle(t))
  if (missing.length) console.warn('[PlacesPage] places.md에 없는 지도 칸:', missing.join(', '))

  const place = byTitle(picked)
  const isSmall = smalls.some((p) => p.title === picked)
  // 고른 장소가 속한 세계만 넓게 펼쳐 층(하위 장소)을 보여 준다. 작은 장소는 점이 찍힌 세계(현세).
  const openWorld = (MAP.find((m) => m.world === picked || m.layers.some((l) => l.title === picked)) || (isSmall && MAP.find((m) => m.layers.some((l) => l.spots))) || MAP[0]).world

  return (
    <>
      <section className="page">
        <h1 className="page-title">장소</h1>

        <div className="section-stack pl-split">
          <div className="pl-map pl-map-fold">
            {MAP.map((m, i) => (
              <WorldColumn key={m.world} map={m} picked={picked} pick={pick} groups={m.layers.some((l) => l.spots) ? groups : []} veilBefore={i > 0} open={m.world === openWorld} />
            ))}
          </div>
          {place && (isSmall ? <PlaceCard key={place.title} place={place} open /> : <BigPlace key={place.title} place={place} />)}
        </div>

      </section>
    </>
  )
}

// 세계 하나: 이름(누르면 그 세계 설명), 그 아래 층들. 두 번째 세계 앞에는 '막'을 긋는다.
function WorldColumn({ map, picked, pick, groups, veilBefore, open }) {
  const on = (title) => (title === picked ? ' on' : '')
  return (
    <>
      {veilBefore && (
        <div className="pl-veil" aria-hidden="true" />
      )}
      <div className={open ? "pl-world is-open" : "pl-world is-folded"} style={{ '--world': map.color }}>
        <button type="button" className={`pl-world-name${on(map.world)}`} onClick={() => pick(map.world)}>
          <span className="pl-world-text">{map.world}</span>
        </button>
        {!open && (
          <button type="button" className="pl-layer d0 pl-layer-empty" onClick={() => pick(map.world)} aria-label={`${map.world} 펼치기`} />
        )}
        {open && map.layers.length === 0 && (
          <button type="button" className={`pl-layer d0 pl-layer-empty${on(map.world)}`} onClick={() => pick(map.world)} aria-label={map.world} />
        )}
        {open && map.layers.map((l) => (
          <div key={l.title} className={`pl-layer d${l.depth}${on(l.title)}`}>
            <button type="button" className="pl-layer-name" onClick={() => pick(l.title)}>
              {l.label || l.title}
            </button>
            {l.spots && groups.length > 0 && (
              <div className="pl-nations">
                {groups.map((g) => (
                  <div key={g.nation} className="pl-nation">
                    <span className="pl-nation-name">{g.nation}</span>
                    <div className="pl-spots">
                      {g.places.map((p) => (
                        <button key={p.title} type="button" className={`pl-spot${on(p.title)}`} onClick={() => pick(p.title)}>
                          {p.title}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

// 큰 장소: 설명을 위에 크게, 나머지는 접지 않고 그대로 보여 준다.
function BigPlace({ place }) {
  const { what, cast, rest } = splitPlace(place.markdown)
  return (
    <article className="panel threaded" id={`s-${place.title}`} data-scroll="narrow" data-thread-section={place.title}>
      <div className="char-section-head">
        <h2 className="panel-title">{place.title}</h2>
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
    <article className="pl-card threaded" id={`s-${place.title}`} data-scroll="narrow" data-thread-section={place.title}>
      <div className="char-section-head">
        <h3 className="pl-title">
          {place.title}
          {nameUnset && <span className="pl-name-note">이 세계 이름 미정</span>}
        </h3>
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
