import { Link } from 'react-router-dom'
import world from '../lib/world.js'
import RecentChanges from '../components/RecentChanges.jsx'
import WeeklyQuestionTeaser from '../components/WeeklyQuestionTeaser.jsx'

// 홈의 바로가기 한 줄. 이름과 개수만 보인다. 개수는 world.json에서 센다.
const QUICK = [
  { to: '/characters', title: '인물', count: () => world.characters.length },
  { to: '/factions', title: '세력', count: () => world.factions.length },
  { to: '/places', title: '장소', count: () => world.places.length - 1 },
  { to: '/events', title: '사건', count: () => world.events.length - 1 },
  { to: '/relations', title: '관계도', count: () => world.relationMaps.length },
  { to: '/about/races', title: '종족', count: () => (world.races || []).length },
  { to: '/about/abilities', title: '능력·기술', count: () => (world.abilities || []).length },
]

// 홈: 세계 이름·한 줄 소개·버튼 둘(설정 채우기, 설정 제안하기)만 크게, 그 아래 바로가기 한 줄.
// 빈칸 지도와 용어는 자료 페이지(/about)로 옮겼다.
export default function HomePage() {
  const blankCount =
    world.blanks.reduce((n, b) => n + b.items.length, 0) +
    (world.otherBlanks || []).reduce((n, b) => n + b.items.length, 0) +
    world.openQuestions.length

  return (
    <section className="page home">
      <div className="hero">
        <p className="eyebrow">근미래 SF · 판타지 · 현실과 닮은 나라들</p>
        <h1 className="hero-title">{world.worldTitle.replace(' (임시 이름)', '')}</h1>
        <p className="hero-lead">닌자와 이능력자, 도사와 요마가 함께 사는 근미래.</p>
        <div className="hero-actions">
          <Link className="button primary" to="/questions">설정 채우기 <span className="button-count">{blankCount}</span></Link>
          <Link className="button" to="/proposals">설정 제안하기</Link>
        </div>
      </div>

      <WeeklyQuestionTeaser />

      <nav className="home-quick" aria-label="바로가기">
        {QUICK.map((q) => (
          <Link key={q.to} to={q.to} className="home-quick-link">
            <span className="home-quick-count">{q.count()}</span>
            <span className="home-quick-title">{q.title}</span>
          </Link>
        ))}
      </nav>

      <RecentChanges />
    </section>
  )
}
