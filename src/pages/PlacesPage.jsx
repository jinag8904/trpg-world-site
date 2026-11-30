import world from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'

export default function PlacesPage() {
  const intro = (world.files['places.md']?.markdown || '').split('\n## ')[0].replace(/^# .*\n?/, '').trim()
  return (
    <section className="page">
      <h1 className="page-title">장소</h1>
      {intro && (
        <div className="lead-box">
          <Markdown sourceFile="places.md">{intro}</Markdown>
        </div>
      )}
      <nav className="chips" aria-label="장소 바로가기">
        {world.places.map((p) => (
          <a key={p.title} href={`#/places?s=${encodeURIComponent(p.title)}`} className="chip">{p.title}</a>
        ))}
      </nav>
      <div className="section-grid">
        {world.places.map((p) => (
          <article key={p.title} className="panel" id={`s-${p.title}`}>
            <h2 className="panel-title">{p.title}</h2>
            <Markdown sourceFile="places.md">{p.markdown}</Markdown>
          </article>
        ))}
      </div>
    </section>
  )
}
