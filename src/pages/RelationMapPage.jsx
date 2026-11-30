import { useState } from 'react'
import world from '../lib/world.js'
import RelationGraph from '../components/RelationGraph.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'

const LEGEND = [
  { color: '#639922', label: '호감·친구·도움' },
  { color: '#E24B4A', label: '대립·원수·해침' },
  { color: '#888780', label: '가족·인연·그 밖' },
]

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

      <div className="legend">
        {LEGEND.map((l) => (
          <span key={l.label} className="legend-item">
            <span className="legend-line" style={{ background: l.color }} aria-hidden="true" />
            {l.label}
          </span>
        ))}
        <span className="legend-item">
          <span className="legend-line dashed" aria-hidden="true" />
          점선: 숨겨지거나 한쪽만의 관계
        </span>
      </div>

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
