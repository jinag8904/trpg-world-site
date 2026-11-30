import { Link, useParams } from 'react-router-dom'
import world, { unique } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'

const DOCS = {
  races: { title: '종족·비인간 존재', file: 'races.md', key: 'races' },
  abilities: { title: '능력·기술', file: 'abilities.md', key: 'abilities' },
}

export default function HomePage() {
  // 세션 수는 README의 '통합할 TRPG 세션' 표의 줄 수로 센다 (머리줄 2개 제외).
  const sessions = world.readme.sessions.split('\n').filter((l) => l.trim().startsWith('|')).slice(2)
  const creators = unique(world.characters.map((c) => c.creator.replace('?', '')).filter((s) => s && s !== '[미정]' && !s.includes('NPC')))
  const blankCount = world.blanks.reduce((n, b) => n + b.items.length, 0)

  return (
    <section className="page home">
      <div className="hero">
        <p className="eyebrow">근미래 SF · 판타지 · 현실과 닮은 나라들</p>
        <h1 className="hero-title">{world.worldTitle.replace(' (임시 이름)', '')}</h1>
        <p className="hero-lead">
          친구들과 함께한 TRPG 세션의 세계와 캐릭터를 하나로 모은 세계. 숨어 사는 닌자와 요마, 다문화 도시의 이능력자,
          범죄 동네의 숨은 보스, 그리고 신화 시대에서 이어진 사람들이 같은 하늘 아래 있어요.
        </p>
        <div className="hero-actions">
          <Link className="button primary" to="/characters">인물 둘러보기</Link>
          <Link className="button" to="/questions">빈칸 채우러 가기</Link>
        </div>
        <dl className="stats">
          <div><dt>인물</dt><dd>{world.characters.length}</dd></div>
          <div><dt>세션</dt><dd>{sessions.length}</dd></div>
          <div><dt>창작자</dt><dd>{creators.length}</dd></div>
          <div><dt>남은 빈칸</dt><dd>{blankCount}</dd></div>
        </dl>
      </div>

      <div className="grid-2">
        <article className="panel" id="s-통합할 TRPG 세션">
          <h2 className="panel-title">통합한 TRPG 세션</h2>
          <Markdown sourceFile="README.md">{world.readme.sessions}</Markdown>
          {world.readme.excluded && (
            <>
              <h3 className="panel-sub">이 세계에 넣지 않는 세계</h3>
              <Markdown sourceFile="README.md">{world.readme.excluded}</Markdown>
            </>
          )}
        </article>
        <article className="panel">
          <h2 className="panel-title">이 세계의 결</h2>
          <ul className="link-list">
            <li><Link to="/about/races">종족·비인간 존재</Link><span className="muted"> 오니, 요마, 영물, 귀신</span></li>
            <li><Link to="/about/abilities">능력·기술</Link><span className="muted"> 이능, 도술, 순간이동 게이트, 기술의 결</span></li>
            <li><Link to="/relations">관계도</Link><span className="muted"> 세력별로 묶은 세 장</span></li>
            <li><Link to="/events">사건</Link><span className="muted"> 신화 시대부터 지금까지</span></li>
          </ul>
        </article>
      </div>

      <article className="panel" id="s-빈칸 지도">
        <h2 className="panel-title">빈칸 지도</h2>
        <p className="muted">정해진 것과 아직 비어 있는 것을 영역별로 모아 둔 표예요.</p>
        <Markdown sourceFile="README.md">{world.readme.blankMap}</Markdown>
      </article>

      <div className="grid-2">
        <article className="panel" id="s-용어">
          <h2 className="panel-title">용어</h2>
          <Markdown sourceFile="README.md">{world.readme.glossary}</Markdown>
        </article>
        <article className="panel" id="s-원작 용어 대응표">
          <h2 className="panel-title">원작 용어 대응표</h2>
          <p className="muted">원작 TRPG에서 빌려 온 이름들이에요. 이 세계에서 쓸 이름은 아직 정하는 중이에요.</p>
          <Markdown sourceFile="README.md">{world.readme.originalTerms}</Markdown>
        </article>
      </div>
    </section>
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
    <section className="page">
      <p className="eyebrow"><Link to="/">홈</Link></p>
      <h1 className="page-title">{info.title}</h1>
      <div className="section-stack">
        {sections.map((s) => (
          <article key={s.title} className="panel" id={`s-${s.title}`}>
            <h2 className="panel-title">{s.title}</h2>
            <Markdown sourceFile={info.file}>{s.markdown}</Markdown>
          </article>
        ))}
      </div>
    </section>
  )
}
