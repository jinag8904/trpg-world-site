import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import world, { bodyOf, colorForAffiliation, sectionId, tidyOriginal } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'
import RelationGraph, { RelationLegend } from '../components/RelationGraph.jsx'

const overview = 'factions/_overview.md'

// 세력 페이지의 탭. section: 이 탭이 보여 주는 _overview.md의 '## 제목' (링크의 #제목으로 들어오면 그 탭을 연다)
const TABS = [
  { id: 'list', label: '세력 목록', section: '세력 목록' },
  { id: 'schools', label: '유파', section: '유파' },
  { id: 'map', label: '관계도', section: '관계표' },
]

// 카드에 보일 이름: 유파는 원작 이름만, "(이름 [미정])"은 떼고 따로 표시한다.
function cardName(f) {
  const name = tidyOriginal(f.name.replace(/이름 \[미정\] \(원작 이름: (.+)\)/, '$1').replace('유파: ', ''))
  return { name: name.replace(/\s*\(이름 \[미정\]\)/, '').trim(), unnamed: /\(이름 \[미정\]\)/.test(f.name) }
}

// 카드에 보일 한 줄: 묶음 제목과 겹치는 "여섯 유파 중 하나", 태그, 화살표 링크 흔적을 뺀다.
function cardSummary(f) {
  return tidyOriginal(f.summary)
    .replace(/닌자 세력의 여섯 유파 중 하나(로 분류된다)?/, '')
    .replace(/\[(확정|후보|미정)\]/g, '')
    .replace(/\s*→[^.]*/g, '')
    .replace(/\s+([.,])/g, '$1')
    .replace(/^[\s.,]+/, '')
    .trim()
}

// '## 유파' 글을 유파별 카드로 나눈다. 정해진 꼴(하위 유파 / 특징 / 다른 유파를 보는 눈)이 아닌 줄은 rest에 모아 그대로 보여 준다.
function parseSchools(markdown) {
  const [intro, ...chunks] = ('\n' + markdown).split('\n### ')
  const schools = chunks.map((chunk) => {
    const [title, ...lines] = chunk.split('\n')
    const school = { name: title.trim(), subs: [], traits: [], views: [], rest: [] }
    let list = null
    for (const line of lines) {
      const top = line.match(/^- (.*)$/)
      const sub = line.match(/^\s+- (.*)$/)
      if (top) {
        const text = top[1]
        list = null
        if (text.startsWith('하위 유파:')) school.subs = text.replace('하위 유파:', '').replace(/\[확정\]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
        else if (/^특징/.test(text)) list = school.traits
        else if (/^다른 유파를 보는 눈/.test(text)) list = school.views
        else school.rest.push(line)
      } else if (sub && list === school.views) {
        const m = sub[1].match(/^(.+?)(\s*\(숙적\))?:\s*(.*)$/)
        if (m) school.views.push({ who: m[1].trim(), rival: Boolean(m[2]), text: m[3] })
        else school.rest.push(line)
      } else if (sub && list) list.push(sub[1])
      else if (line.trim()) school.rest.push(line)
    }
    return school
  })
  return { intro: intro.trim(), schools }
}

export default function FactionsPage() {
  const [params, setParams] = useSearchParams()
  const sections = (world.files[overview]?.markdown || '')
    .split('\n## ')
    .slice(1)
    .map((chunk) => ({ title: chunk.split('\n')[0].trim(), markdown: chunk.split('\n').slice(1).join('\n').trim() }))
  const sectionOf = (title) => sections.find((s) => s.title === title)
  const schoolSection = sectionOf('유파')
  const parsed = parseSchools(schoolSection?.markdown || '')
  // 링크가 '#오니의 혈통'처럼 유파 하나를 가리키면 유파 탭을 연다.
  const sectionTab = TABS.find((t) => t.section === params.get('s'))?.id || (parsed.schools.some((s) => s.name === params.get('s')) ? 'schools' : null)
  const tab = params.get('tab') || sectionTab || 'list'
  const openTab = (id) => setParams(id === 'list' ? {} : { tab: id }, { replace: true })

  // 닌자 줄: 지금 이름은 '닌자', 예전 이름 '닌자 세력'도 찾는다.
  const ninja = world.factions.find((f) => f.name === '닌자' || f.name === '닌자 세력')
  const schools = world.factions.filter((f) => f.isSchool)
  const others = world.factions.filter((f) => !f.isSchool && f !== ninja)

  return (
    <ThreadProvider pageFile={overview}>
    <section className="page">
      <h1 className="page-title" data-wm="FACTIONS">세력</h1>

      <div className="char-tabs" role="tablist" aria-label="세력 나누어 보기">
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

      {tab === 'list' && (
        <div role="tabpanel" id="panel-list" aria-labelledby="tab-list" className="section-stack">
          <section className="faction-group">
            <h2 className="section-heading">닌자 세력 · 여섯 유파</h2>
            {ninja && <p className="muted">{cardSummary(ninja)}</p>}
            <FactionCards factions={schools} />
          </section>
          <section className="faction-group">
            <h2 className="section-heading">그 밖의 세력</h2>
            <FactionCards factions={others} />
          </section>
        </div>
      )}

      {tab === 'map' && (
        <article className="panel threaded" role="tabpanel" id="panel-map" aria-labelledby="tab-map" data-thread-section="관계표">
          <div className="char-section-head">
            <h2 className="panel-title" id="s-관계표">세력 관계도</h2>
            <SectionThread sectionTitle="관계표" targetLabel="세력 · 관계표" />
          </div>
          {/* 세력 관계도에 실제로 쓰인 선 색만 범례에 보인다 (가족·좋아하는 마음처럼 세력 사이에 안 쓰는 색은 뺀다) */}
          <RelationLegend
            thick
            colors={world.factionGraph ? [...new Set(world.factionGraph.edges.map((e) => e.color))] : null}
            dashed={Boolean(world.factionGraph?.edges.some((e) => e.dashed))}
            faint={false}
          />
          {world.factionGraph ? (
            <RelationGraph graph={world.factionGraph} endLabels tall />
          ) : (
            <p className="muted">아직 관계도가 없습니다.</p>
          )}
        </article>
      )}

      {tab === 'schools' && schoolSection && (
        <article className="panel threaded" role="tabpanel" id="panel-schools" aria-labelledby="tab-schools" data-thread-section="유파">
          <div className="char-section-head">
            <h2 className="panel-title" id="s-유파">유파와 하위 유파</h2>
            <SectionThread sectionTitle="유파" targetLabel="세력 · 유파" />
          </div>
          {parsed.intro && <Markdown sourceFile={overview} className="school-intro">{parsed.intro}</Markdown>}
          <SchoolHex schools={parsed.schools} initial={params.get('s')} />
        </article>
      )}

    </section>
    </ThreadProvider>
  )
}

// 여섯 유파를 6각형 꼭짓점에 놓는다. 숙적 화살표가 한 바퀴로 이어지도록, 첫 유파에서 숙적을 따라가며 순서를 정한다.
// 유파를 누르면 6각형 가운데에 이름과 한 줄 소개가, 6각형 아래에 하위 유파·특징·다른 유파를 보는 눈이 나온다.
function rivalOf(school, schools) {
  const who = school.views.find((v) => v.rival)?.who
  return who ? schools.find((s) => s.name.includes(who)) : null
}
function hexOrder(schools) {
  const order = []
  let cur = schools[0]
  while (cur && !order.includes(cur)) {
    order.push(cur)
    cur = rivalOf(cur, schools)
  }
  // 숙적 고리가 끊겨 빠진 유파는 문서 순서대로 뒤에 붙인다.
  return [...order, ...schools.filter((s) => !order.includes(s))]
}
// 꼭짓점에 쓸 짧은 이름: 다른 유파가 부르는 이름(예: '오토기')이 있으면 그것, 없으면 원래 이름.
function shortSchoolName(school, schools) {
  const names = schools.flatMap((s) => s.views.map((v) => v.who))
  return names.find((n) => school.name.includes(n)) || school.name
}
// 가운데에 쓸 한 줄 소개: 세력 목록의 그 유파 줄
function schoolSummary(school, schools) {
  const short = shortSchoolName(school, schools)
  const f = world.factions.find((x) => x.isSchool && (x.name.includes(short) || school.name.includes(cardName(x).name)))
  return f ? cardSummary(f) : ''
}

function SchoolHex({ schools, initial }) {
  const order = hexOrder(schools)
  const [picked, setPicked] = useState(() => order.find((s) => s.name === initial)?.name || order[0]?.name)
  const current = order.find((s) => s.name === picked) || order[0]
  if (!current) return null
  const hit = colorForAffiliation(current.name)
  // 꼭짓점 위치(%): 맨 위에서 시작해 시계 방향. 이름표는 6각형 바깥쪽에 붙여 화살표와 겹치지 않게 한다.
  const R = 31
  const points = order.map((_, i) => {
    const a = ((-90 + i * 60) * Math.PI) / 180
    const x = 50 + R * Math.cos(a)
    const y = 50 + R * Math.sin(a)
    const side = x > 56 ? 'right' : x < 44 ? 'left' : y < 50 ? 'top' : 'bottom'
    return { x, y, side }
  })
  return (
    <div className="school-hex-layout">
      <div className="school-hex" style={hit ? { '--f-stroke': hit.colors.stroke } : undefined}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <polygon className="school-hex-shape" points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
          {/* 숙적: 변 한가운데에 숙적 쪽을 가리키는 ▶ 하나 */}
          {order.map((s, i) => {
            const next = rivalOf(s, schools)
            const j = order.indexOf(next)
            if (j < 0) return null
            const a = points[i]
            const b = points[j]
            const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
            const on = s === current || next === current
            return (
              <path
                key={s.name}
                d="M-2.2 -2.6 L2.8 0 L-2.2 2.6 Z"
                transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${angle})`}
                className={on ? 'school-hex-rival on' : 'school-hex-rival'}
              />
            )
          })}
        </svg>
        <div className="school-hex-center" key={current.name}>
          <h3 className="school-hex-title" id={sectionId(current.name)}>{current.name}</h3>
          <p className="school-hex-summary">{schoolSummary(current, schools)}</p>
        </div>
        {order.map((s, i) => {
          const c = colorForAffiliation(s.name)
          const style = { left: `${points[i].x}%`, top: `${points[i].y}%`, ...(c ? { '--f-stroke': c.colors.stroke } : {}) }
          return (
            <button
              key={s.name}
              type="button"
              className={`school-hex-node side-${points[i].side}${s === current ? ' active' : ''}`}
              style={style}
              aria-pressed={s === current}
              aria-label={s.name}
              onClick={() => setPicked(s.name)}
            >
              <span className="school-hex-name">{shortSchoolName(s, schools)}</span>
            </button>
          )
        })}
      </div>
      <SchoolCard key={current.name} school={current} />
    </div>
  )
}

// 6각형 아래에 펼치는 유파 설명. 이름은 6각형 가운데에 있으니 여기엔 두지 않는다.
function SchoolCard({ school }) {
  const hit = colorForAffiliation(school.name)
  const style = hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : undefined
  return (
    <section className={hit ? 'school-card colored' : 'school-card'} style={style} aria-labelledby={sectionId(school.name)}>
      {school.subs.length > 0 && (
        <div className="school-part">
          <h4 className="school-label">하위 유파</h4>
          <ul className="chips school-subs">
            {school.subs.map((s) => <li key={s} className="chip">{s}</li>)}
          </ul>
        </div>
      )}
      {school.traits.length > 0 && (
        <div className="school-part">
          <h4 className="school-label">특징</h4>
          <Markdown sourceFile={overview} className="school-traits">{school.traits.map((t) => '- ' + t).join('\n')}</Markdown>
        </div>
      )}
      {school.views.length > 0 && (
        <div className="school-part">
          <h4 className="school-label">다른 유파를 보는 눈</h4>
          <dl className="school-views">
            {school.views.map((v) => {
              // '하스바'처럼 짧은 이름은 '하스바 닌군' 같은 색 이름에 들어 있는지로 찾는다.
              const label = Object.keys(world.factionColors || {}).find((k) => k.includes(v.who))
              const other = colorForAffiliation(v.who) || (label ? { colors: world.factionColors[label] } : null)
              const chip = other ? { '--f-fill': other.colors.fill, '--f-stroke': other.colors.stroke, '--f-text': other.colors.text } : undefined
              return (
                <div key={v.who} className={v.rival ? 'school-view rival' : 'school-view'}>
                  <dt>
                    <span className={other ? 'school-who colored' : 'school-who'} style={chip}>{v.who}</span>
                    {v.rival && <span className="rival-badge">숙적</span>}
                  </dt>
                  <dd><Markdown sourceFile={overview}>{v.text}</Markdown></dd>
                </div>
              )
            })}
          </dl>
        </div>
      )}
      {school.rest.length > 0 && <Markdown sourceFile={overview}>{school.rest.join('\n')}</Markdown>}
    </section>
  )
}

function FactionCards({ factions }) {
  const members = (f) => world.characters.filter((c) => colorForAffiliation(c.affiliation)?.key && f.name.includes(colorForAffiliation(c.affiliation).key.split(' ')[0]))
  return (
    <div className="faction-grid">
      {factions.map((f) => {
        const hit = colorForAffiliation(f.name)
        const style = hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : undefined
        const people = members(f)
        const { name, unnamed } = cardName(f)
        const summary = cardSummary(f)
        const body = (
          <>
            <span className="faction-name">{name}</span>
            {unnamed && <span className="faction-unnamed">이름 미정</span>}
            {summary && <span className="faction-summary">{summary}</span>}
            {people.length > 0 && <span className="faction-people">{people.map((p) => p.name).join(', ')}</span>}
          </>
        )
        return f.slug ? (
          <Link key={f.name} to={`/factions/${f.slug}`} className={hit ? 'faction-card colored' : 'faction-card'} style={style}>{body}</Link>
        ) : (
          <div key={f.name} className={hit ? 'faction-card colored' : 'faction-card'} style={style}>{body}</div>
        )
      })}
    </div>
  )
}

export function FactionDetailPage() {
  const { slug } = useParams()
  const file = `factions/${slug}.md`
  if (!world.files[file]) {
    console.warn(`[FactionDetailPage] 세력 파일을 찾지 못했어요: ${slug}`)
    return (
      <section className="page">
        <h1 className="page-title">아직 기록에 없는 세력</h1>
        <Link to="/factions">세력 목록으로</Link>
      </section>
    )
  }
  return (
    <ThreadProvider pageFile={file}>
    <section className="page">
      <p className="eyebrow"><Link to="/factions">세력</Link></p>
      <div className="char-section-head">
        <h1 className="page-title">{world.files[file].title}</h1>
        <SectionThread sectionTitle="전체" targetLabel={`세력 · ${world.files[file].title}`} />
      </div>
      <article className="panel prose" data-thread-section="전체">
        <Markdown sourceFile={file}>{bodyOf(file)}</Markdown>
      </article>
    </section>
    </ThreadProvider>
  )
}
