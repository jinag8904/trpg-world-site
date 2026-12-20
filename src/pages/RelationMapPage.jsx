import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import world, { characterForLabel } from '../lib/world.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { RelationLegend } from '../components/RelationGraph.jsx'
import RelationMatrix, { peopleOf } from '../components/RelationMatrix.jsx'
import RelationEgo from '../components/RelationEgo.jsx'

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
  // ?p=인물 slug 이면 그 사람 중심 그림, 없으면 표
  const [params, setParams] = useSearchParams()
  const focusSlug = params.get('p')
  const focus = useMemo(() => (graph && focusSlug ? peopleOf(graph).find((x) => x.character?.slug === focusSlug) : null), [graph, focusSlug])
  const pick = (person) => {
    if (!person.character) return
    const next = new URLSearchParams(params)
    next.set('p', person.character.slug)
    setParams(next)
  }
  const backToTable = () => {
    const next = new URLSearchParams(params)
    next.delete('p')
    setParams(next)
  }

  return (
    <>
    <section className="page rel-map-page">
      <h1 className="page-title">관계도</h1>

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
              backToTable()
            }}
          >
            {m.title.replace(/^\d+\.\s*/, '')}
          </button>
        ))}
      </div>

      <RelationLegend onPick={setOnly} only={only} dashed={false} faint={false} />

      {current ? (
        focus ? (
          <>
            <button type="button" className="rel-back" onClick={backToTable}>
              ← 표
            </button>
            <RelationEgo graph={graph} focusId={focus.id} onFocus={pick} only={only} />
          </>
        ) : (
          <RelationMatrix graph={graph} only={only} onPick={pick} />
        )
      ) : (
        <p className="muted">아직 관계도가 없습니다.</p>
      )}
    </section>
    </>
  )
}
