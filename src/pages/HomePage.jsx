import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import world, { unique } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

const DOCS = {
  races: { title: '종족·비인간 존재', file: 'races.md', key: 'races' },
  abilities: { title: '능력·기술', file: 'abilities.md', key: 'abilities' },
}

// 홈 '세계관 자료' 칸의 탭. section: README의 '## 제목' (다른 페이지에서 ?s=제목으로 들어오면 그 탭을 연다)
const MORE_TABS = [
  { id: 'blanks', label: '빈칸 지도', section: '빈칸 지도', desc: '영역마다 정해진 것과 아직 비어 있는 것을 모아 둔 지도예요.' },
  { id: 'glossary', label: '용어', section: '용어' },
  { id: 'original', label: '원작 용어 대응표', section: '원작 용어 대응표', desc: '원작 TRPG에서 빌려 온 이름들이에요. 이 세계에서 쓸 이름은 아직 정하는 중이에요.' },
]

// 홈의 '둘러보기' 카드. 개수는 world.json에서 센다.
const EXPLORE = [
  { to: '/characters', title: '인물', desc: '세션에서 온 사람들과 그 관계', count: () => world.characters.length, unit: '명' },
  { to: '/factions', title: '세력', desc: '닌자 유파부터 경찰 조직, 범죄 세력까지', count: () => world.factions.length, unit: '곳' },
  { to: '/places', title: '장소', desc: '캐피톨, 암흑가, 학교와 무덤', count: () => world.places.length - 1, unit: '곳' },
  { to: '/events', title: '사건', desc: '시노비가미 연표와 그 밖의 일들', count: () => world.events.length - 1, unit: '개' },
  { to: '/relations', title: '관계도', desc: '세력별로 묶은 인물 관계', count: () => world.relationMaps.length, unit: '장' },
  { to: '/about/races', title: '종족', desc: '오니, 요마, 영물, 귀신', count: () => (world.races || []).length, unit: '갈래' },
  { to: '/about/abilities', title: '능력·기술', desc: '이능, 도술, 순간이동 게이트', count: () => (world.abilities || []).length, unit: '갈래' },
]

// README '통합할 TRPG 세션' 표의 세션 이름들. 인물 수도 같은 표에 링크된 인물로 센다(build-data가 c.session을 채움).
const sessionNames = () =>
  world.readme.sessions
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .slice(2)
    .map((l) => l.split('|')[1]?.trim())
    .filter(Boolean)

export default function HomePage() {
  const sessions = sessionNames().map((name) => ({ name, people: world.characters.filter((c) => c.session.startsWith(name)) }))
  const creators = unique(world.characters.map((c) => c.creator.replace('?', '')).filter((s) => s && s !== '[미정]' && !s.includes('NPC')))
  const blankCount =
    world.blanks.reduce((n, b) => n + b.items.length, 0) +
    (world.otherBlanks || []).reduce((n, b) => n + b.items.length, 0) +
    world.openQuestions.length
  // 다른 페이지에서 빈칸 지도·용어 등으로 링크해 오면 그 탭을 열어 둔다.
  const [params] = useSearchParams()
  const [more, setMore] = useState(MORE_TABS.find((t) => t.section === params.get('s'))?.id || 'blanks')
  const moreTab = MORE_TABS.find((t) => t.id === more)

  return (
    <ThreadProvider pageFile="README.md">
    <section className="page home">
      <div className="hero">
        <p className="eyebrow">근미래 SF · 판타지 · 현실과 닮은 나라들</p>
        <h1 className="hero-title">{world.worldTitle.replace(' (임시 이름)', '')}</h1>
        <p className="hero-lead">
          친구들과 함께한 TRPG 세션의 세계와 캐릭터를 하나로 모은 세계. 숨어 사는 닌자와 요마, 다문화 도시의 이능력자,
          암흑가의 숨은 보스, 그리고 신화 시대에서 이어진 사람들이 같은 하늘 아래 있어요.
        </p>
        <div className="hero-actions">
          <Link className="button primary" to="/characters">인물 둘러보기</Link>
          <Link className="button" to="/questions">설정 채우기</Link>
        </div>
        <dl className="stats">
          <div><dt>인물</dt><dd>{world.characters.length}</dd></div>
          <div><dt>세션</dt><dd>{sessions.length}</dd></div>
          <div><dt>창작자</dt><dd>{creators.length}</dd></div>
          <div><dt>남은 빈칸</dt><dd>{blankCount}</dd></div>
        </dl>
      </div>

      <section className="home-block">
        <h2 className="section-heading">둘러보기</h2>
        <div className="home-explore">
          {EXPLORE.map((e) => (
            <Link key={e.to} to={e.to} className="home-card">
              <span className="home-card-title">{e.title}</span>
              <span className="home-card-count">{e.count()}<small>{e.unit}</small></span>
              <span className="home-card-desc">{e.desc}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-block" id="s-통합할 TRPG 세션">
        <h2 className="section-heading">함께한 TRPG 세션</h2>
        <div className="home-sessions">
          {sessions.map((s) => (
            <Link key={s.name} to={`/characters?session=${encodeURIComponent(s.name)}`} className="home-session">
              <span className="home-session-name">{s.name}</span>
              <span className="home-session-count">인물 {s.people.length}명</span>
              <span className="home-session-people">
                {s.people.slice(0, 4).map((p) => p.name).join(', ')}
                {s.people.length > 4 && ` 외 ${s.people.length - 4}명`}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-block home-join">
        <Link to="/questions" className="home-join-card">
          <span className="home-join-title">설정 채우기</span>
          <span className="muted">아직 정해지지 않은 {blankCount}개의 질문에 생각을 남겨 주세요.</span>
        </Link>
        <Link to="/proposals" className="home-join-card">
          <span className="home-join-title">설정 제안하기</span>
          <span className="muted">고치거나 더하고 싶은 설정을 제안하고 함께 이야기해요.</span>
        </Link>
      </section>

      <section className="home-block" id={`s-${moreTab.section}`}>
        <h2 className="section-heading">세계관 자료</h2>
        <div className="char-tabs" role="tablist" aria-label="세계관 자료 나누어 보기">
          {MORE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={more === t.id}
              aria-controls={`panel-${t.id}`}
              className={more === t.id ? 'char-tab active' : 'char-tab'}
              onClick={() => setMore(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <article
          className={more === 'blanks' ? 'home-more-panel' : 'panel threaded home-more-panel'}
          role="tabpanel"
          id={`panel-${more}`}
          aria-labelledby={`tab-${more}`}
          data-thread-section={more === 'blanks' ? undefined : moreTab.section}
        >
          {more !== 'blanks' && (
            <div className="char-section-head">
              <h3 className="panel-title">{moreTab.label}</h3>
              <SectionThread sectionTitle={moreTab.section} targetLabel={moreTab.section} />
            </div>
          )}
          {moreTab.desc && <p className="muted">{moreTab.desc}</p>}
          {more === 'blanks' && <BlankMap md={world.readme.blankMap} />}
          {more === 'glossary' && <Markdown sourceFile="README.md">{world.readme.glossary}</Markdown>}
          {more === 'original' && <Markdown sourceFile="README.md">{world.readme.originalTerms}</Markdown>}
        </article>
      </section>
    </section>
    </ThreadProvider>
  )
}

// 빈칸 지도 표(영역 | 정해진 것 | 빈칸)를 영역별 카드로 바꾼다.
// 정해진 것 끝의 "→ [링크]"는 '바로 가기' 버튼으로, 빈칸은 쉼표로 나눠 이름표로 보여 준다.
function BlankMap({ md }) {
  const rows = (md || '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .slice(2)
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
    .filter((c) => c.length >= 3)
  if (rows.length === 0) return <Markdown sourceFile="README.md">{md}</Markdown>

  return (
    <div className="bm-grid">
      {rows.map(([area, known, blanks]) => {
        const title = area.replace(/\s*\(.*\)\s*$/, '')
        const sub = (/\((.*)\)/.exec(area) || [])[1]
        const links = [...known.matchAll(/→\s*(\[[^\]]+\]\([^)]+\))/g)].map((m) => m[1])
        const text = known.replace(/\s*→\s*\[[^\]]+\]\([^)]+\)/g, '').replace(/\s*·\s*$/, '').trim()
        const holes = blanks.split(/,\s*/).map((b) => b.trim()).filter(Boolean)
        return (
          <article key={area} className="bm-card threaded" data-thread-section={`빈칸 지도 · ${title}`}>
            <div className="char-section-head">
              <h3 className="bm-title">
                {title}
                {sub && <span className="muted"> {sub}</span>}
              </h3>
              <SectionThread sectionTitle={`빈칸 지도 · ${title}`} targetLabel={`빈칸 지도 · ${title}`} />
            </div>
            <div className="bm-known">
              <span className="bm-label">정해진 것</span>
              <Markdown sourceFile="README.md" className="inline">{text}</Markdown>
            </div>
            {holes.length > 0 && (
              <div className="bm-holes">
                <span className="bm-label">아직 빈칸</span>
                <ul>
                  {holes.map((h) => <li key={h}>{h}</li>)}
                </ul>
              </div>
            )}
            {links.length > 0 && (
              <div className="bm-links">
                {links.map((l) => <Markdown key={l} sourceFile="README.md" className="inline bm-link">{l}</Markdown>)}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}

// /about/races, /about/abilities: 홈에서 이어지는 문서 페이지
export function HomeDocPage() {
  const { doc } = useParams()
  const info = DOCS[doc]
  if (!info) {
    console.warn(`[HomeDocPage] 없는 문서예요: ${doc}`)
    return (
      <section className="page">
        <h1 className="page-title">찾는 문서가 없어요</h1>
      </section>
    )
  }
  const sections = world[info.key] || []
  return (
    <ThreadProvider pageFile={info.file}>
      <section className="page">
        <p className="eyebrow"><Link to="/">홈</Link></p>
        <h1 className="page-title">{info.title}</h1>
        <div className="section-stack">
          {sections.map((s) => (
            <article key={s.title} className="panel threaded" id={`s-${s.title}`} data-thread-section={s.title}>
              <div className="char-section-head">
                <h2 className="panel-title">{s.title}</h2>
                <SectionThread sectionTitle={s.title} targetLabel={`${info.title} · ${s.title}`} />
              </div>
              <Markdown sourceFile={info.file}>{s.markdown}</Markdown>
            </article>
          ))}
        </div>
        <OrphanThreads known={sections.map((s) => s.title)} />
      </section>
    </ThreadProvider>
  )
}
