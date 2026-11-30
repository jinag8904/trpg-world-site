import world from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'

export default function EventsPage() {
  const order = world.events.find((e) => e.title.startsWith('순서'))
  const events = world.events.filter((e) => e !== order)
  return (
    <section className="page">
      <h1 className="page-title">사건</h1>
      <p className="muted">세션에서 일어난 사건과 세계의 큰 일들이에요. 앞뒤가 정해지지 않은 사건도 있어요.</p>
      {order && (
        <article className="panel order-panel" id={`s-${order.title}`}>
          <h2 className="panel-title">{order.title}</h2>
          <Markdown sourceFile="timeline.md">{order.markdown}</Markdown>
        </article>
      )}
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.title} className="timeline-item" id={`s-${e.title}`}>
            <h2 className="timeline-title">{e.title}</h2>
            <Markdown sourceFile="timeline.md">{e.markdown}</Markdown>
          </li>
        ))}
      </ol>
    </section>
  )
}
