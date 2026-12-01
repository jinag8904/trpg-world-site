import { useState } from 'react'
import world from '../lib/world.js'
import RelationGraph, { RelationLegend } from '../components/RelationGraph.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'

export default function RelationMapPage() {
  const maps = world.relationMaps
  const [index, setIndex] = useState(0)
  const current = maps[index]

  return (
    <ThreadProvider pageFile="README.md">
    <section className="page">
      <h1 className="page-title">관계도</h1>
      <p className="muted">색 상자는 세력이에요. 끌어서 옮기고, 휠로 확대할 수 있어요.</p>

      <div className="map-tabs" role="tablist" aria-label="관계도 고르기">
        {maps.map((m, i) => (
          <button
            key={m.title}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={i === index ? 'map-tab active' : 'map-tab'}
            onClick={() => setIndex(i)}
          >
            {m.title.replace(/^\d+\.\s*/, '')}
          </button>
        ))}
      </div>

      <RelationLegend />

      {current ? <RelationGraph key={current.title} graph={current.graph} /> : <p className="muted">아직 관계도가 없어요.</p>}

      {current && (
        <div className="threaded map-thread">
          <div className="char-section-head">
            <h2 className="panel-title">이 관계도에 대한 의견</h2>
            <SectionThread key={current.title} sectionTitle={`관계도 · ${current.title}`} targetLabel={`관계도 · ${current.title.replace(/^\d+\.\s*/, '')}`} />
          </div>
        </div>
      )}
    </section>
    </ThreadProvider>
  )
}
