import { useMemo, useState } from 'react'
import world, { characterForLabel } from '../lib/world.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import RelationGraph, { RelationLegend } from '../components/RelationGraph.jsx'
import SectionThread, { ThreadProvider } from '../components/SectionThread.jsx'

// 관계도 화살표를 관계 탭에서 다시 그린다. build-data가 파일로 그린 것과 같은 규칙이고,
// 사이트에서 고친 관계(검증 전)도 덮어서 바로 보이게 한다.
// 칸(누구를 넣을지)과 묶음 상자는 README에서 만든 그대로 쓴다.
function withLiveArrows(graph, people) {
  const nodeOf = new Map()
  for (const n of graph.nodes) {
    const c = characterForLabel(n.label)
    if (c && !nodeOf.has(c.slug)) nodeOf.set(c.slug, n.id)
  }
  const edges = []
  for (const [slug, id] of nodeOf) {
    const c = people.find((x) => x.slug === slug)
    for (const r of c?.relations || []) {
      const to = nodeOf.get(r.target)
      if (!to || to === id) continue
      edges.push({ source: id, target: to, label: r.label || '', dashed: false, thick: false, directed: true, id: `e${edges.length}`, color: r.color || null })
    }
  }
  return { ...graph, edges }
}

export default function RelationMapPage() {
  const people = useEditedCharacters()
  const maps = world.relationMaps
  const [index, setIndex] = useState(0)
  const [only, setOnly] = useState(null)
  const current = maps[index]
  const graph = useMemo(() => (current ? withLiveArrows(current.graph, people) : null), [current, people])

  return (
    <ThreadProvider pageFile="README.md">
    <section className="page">
      <h1 className="page-title" data-wm="RELATIONS">관계도</h1>

      <div className="char-tabs" role="tablist" aria-label="관계도 고르기">
        {maps.map((m, i) => (
          <button
            key={m.title}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={i === index ? 'char-tab active' : 'char-tab'}
            onClick={() => {
              setIndex(i)
              setOnly(null)
            }}
          >
            {m.title.replace(/^\d+\.\s*/, '')}
          </button>
        ))}
      </div>

      {/* 인물 관계도는 관계 탭의 화살표만 그려서 점선이 없다 */}
      <RelationLegend onPick={setOnly} only={only} dashed={false} />

      {current ? (
        <RelationGraph
          key={current.title}
          graph={graph}
          quietLabels
          mergePairs
          tries={12}
          only={only}
          hint="사람을 누르면 그 관계만 선 이름과 함께 보입니다. 위의 선 색을 누르면 그 색 선만 보입니다."
        />
      ) : (
        <p className="muted">아직 관계도가 없습니다.</p>
      )}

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
