import { Link } from 'react-router-dom'
import world from '../lib/world.js'
import { menuById } from '../lib/navMenus.js'
import { MenuIcon } from '../components/SideNav.jsx'
import RecentChanges from '../components/RecentChanges.jsx'
import WeeklyQuestionTeaser from '../components/WeeklyQuestionTeaser.jsx'
import HomeCharacters from '../components/HomeCharacters.jsx'
import HomeQuizRank from '../components/HomeQuizRank.jsx'
import HomeWorldcup from '../components/HomeWorldcup.jsx'
import HomeCreators from '../components/HomeCreators.jsx'
import HomeBalance from '../components/HomeBalance.jsx'

// 홈 바로가기 넷. 이름·아이콘은 메뉴 목록(navMenus.js)에서 가져온다.
const QUICK = ['playlist', 'relations', 'questions', 'proposals']

// 홈: 세계 이름과 한 줄 소개, 그 아래 카드들.
// 넓은 화면은 두 칸(왼쪽: 금주의 질문·바로가기·월드컵, 오른쪽: 최근 활동·퀴즈 순위·밸런스 게임, 가로 전체: 창작자 분석·인물 둘러보기),
// 좁은 화면은 한 줄로 금주의 질문 → 창작자 분석 → 인물 둘러보기 → 월드컵 → 밸런스 게임 → 바로가기 → 최근 활동 (퀴즈 순위는 넓은 화면에만).
export default function HomePage() {
  const blankCount =
    world.blanks.reduce((n, b) => n + b.items.length, 0) +
    (world.otherBlanks || []).reduce((n, b) => n + b.items.length, 0) +
    world.openQuestions.length

  return (
    <section className="page home">
      <header className="home-head">
        <h1 className="home-title">{world.worldTitle.replace(' (임시 이름)', '')}</h1>
        <p className="home-lead">닌자와 이능력자, 도사와 요마가 함께 사는 근미래.</p>
      </header>

      <div className="home-grid">
        <WeeklyQuestionTeaser />
        <RecentChanges />
        <HomeCreators />
        <HomeCharacters />
        <nav className="home-quick" aria-label="바로가기">
          {QUICK.map((id) => {
            const m = menuById(id)
            if (!m) {
              console.warn('[홈 바로가기] 없는 메뉴', id)
              return null
            }
            return (
              <Link key={id} to={m.to} className="home-quick-link">
                <MenuIcon d={m.icon} size={20} />
                <span className="home-quick-title">{m.label}</span>
                {id === 'questions' && <span className="home-quick-count">{blankCount}</span>}
              </Link>
            )
          })}
        </nav>
        <HomeWorldcup />
        <div className="home-side">
          <HomeQuizRank />
          <HomeBalance />
        </div>
      </div>
    </section>
  )
}
