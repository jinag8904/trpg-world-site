import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import HomePage, { HomeDocPage } from './pages/HomePage.jsx'
import CharactersPage from './pages/CharactersPage.jsx'
import CharacterDetailPage from './pages/CharacterDetailPage.jsx'
import FactionsPage, { FactionDetailPage } from './pages/FactionsPage.jsx'
import PlacesPage from './pages/PlacesPage.jsx'
import EventsPage from './pages/EventsPage.jsx'
import RelationMapPage from './pages/RelationMapPage.jsx'
import QuestionsPage from './pages/QuestionsPage.jsx'
import ProposalsPage from './pages/ProposalsPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import AccountPage from './pages/AccountPage.jsx'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/about/:doc" element={<HomeDocPage />} />
        <Route path="/characters" element={<CharactersPage />} />
        <Route path="/characters/:slug" element={<CharacterDetailPage />} />
        <Route path="/factions" element={<FactionsPage />} />
        <Route path="/factions/:slug" element={<FactionDetailPage />} />
        <Route path="/places" element={<PlacesPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/relations" element={<RelationMapPage />} />
        <Route path="/questions" element={<QuestionsPage />} />
        <Route path="/proposals" element={<ProposalsPage />} />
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
      <h1 className="page-title">찾는 페이지가 없어요</h1>
      <p className="muted">주소가 바뀌었거나, 아직 기록되지 않은 곳이에요.</p>
    </section>
  )
}
