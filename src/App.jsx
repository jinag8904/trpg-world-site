import { Routes, Route, Link } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import HomePage from './pages/HomePage.jsx'
import AboutPage from './pages/AboutPage.jsx'
import CharactersPage from './pages/CharactersPage.jsx'
import CharacterDetailPage from './pages/CharacterDetailPage.jsx'
import FactionsPage, { FactionDetailPage } from './pages/FactionsPage.jsx'
import PlacesPage from './pages/PlacesPage.jsx'
import EventsPage from './pages/EventsPage.jsx'
import RelationMapPage from './pages/RelationMapPage.jsx'
import QuestionsPage from './pages/QuestionsPage.jsx'
import ProposalsPage from './pages/ProposalsPage.jsx'
import WeeklyQuestionPage from './pages/WeeklyQuestionPage.jsx'
import WeeklyArchivePage from './pages/WeeklyArchivePage.jsx'
import QuizListPage from './pages/QuizListPage.jsx'
import QuizPage from './pages/QuizPage.jsx'
import WorldcupListPage from './pages/WorldcupListPage.jsx'
import WorldcupPage from './pages/WorldcupPage.jsx'
import BalanceListPage from './pages/BalanceListPage.jsx'
import BalancePage from './pages/BalancePage.jsx'
import CreatorListPage from './pages/CreatorListPage.jsx'
import CreatorPage from './pages/CreatorPage.jsx'
import PlaylistPage from './pages/PlaylistPage.jsx'
import ActivityPage from './pages/ActivityPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import AccountPage from './pages/AccountPage.jsx'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/about/:doc" element={<AboutPage />} />
        <Route path="/characters" element={<CharactersPage />} />
        <Route path="/characters/:slug" element={<CharacterDetailPage />} />
        <Route path="/factions" element={<FactionsPage />} />
        <Route path="/factions/:slug" element={<FactionDetailPage />} />
        <Route path="/places" element={<PlacesPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/relations" element={<RelationMapPage />} />
        <Route path="/questions" element={<QuestionsPage />} />
        <Route path="/proposals" element={<ProposalsPage />} />
        <Route path="/weekly" element={<WeeklyQuestionPage />} />
        <Route path="/weekly/archive" element={<WeeklyArchivePage />} />
        <Route path="/quiz" element={<QuizListPage />} />
        <Route path="/quiz/:topic" element={<QuizPage />} />
        <Route path="/worldcup" element={<WorldcupListPage />} />
        <Route path="/worldcup/:topic" element={<WorldcupPage />} />
        <Route path="/balance" element={<BalanceListPage />} />
        <Route path="/balance/:id" element={<BalancePage />} />
        <Route path="/creators" element={<CreatorListPage />} />
        <Route path="/creators/:name" element={<CreatorPage />} />
        <Route path="/playlist" element={<PlaylistPage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  )
}

function NotFound() {
  return (
    <section className="page">
      <h1 className="page-title" data-wm="404">찾는 페이지가 없습니다</h1>
      <p className="muted">주소가 바뀌었거나, 아직 기록되지 않은 곳입니다.</p>
      <p className="acc-links nf-links"><Link to="/">홈으로 →</Link><Link to="/characters">인물 목록 →</Link></p>
    </section>
  )
}
