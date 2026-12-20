import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { peopleOf, edgeColor, RelFace } from './RelationMatrix.jsx'

// 한 사람 중심 그림(자세히). 가운데 사람과 이어진 사람들을 둘레에 빙 둘러 놓는다.
// 선 위 색 글씨 = 가운데 사람이 그 사람을 보는 관계, 아래 흐린 글씨 = 그 사람이 가운데 사람을 보는 관계.
// 둘레 얼굴을 누르면 그 사람이 가운데로 온다.

// 자리는 무대에 대한 %로 잡는다. 무대 비율이 바뀌어도(폰은 정사각형) 선·글씨·얼굴이 함께 맞는다.
const RX = 38
const RY = 37

export default function RelationEgo({ graph, focusId, onFocus, only = null }) {
  const people = useMemo(() => peopleOf(graph), [graph])
  const byId = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people])
  const center = byId[focusId]
  const around = useMemo(() => {
    const ids = []
    for (const e of graph.edges) {
      const other = e.source === focusId ? e.target : e.target === focusId ? e.source : null
      if (other && other !== focusId && byId[other] && !ids.includes(other)) ids.push(other)
    }
    // 세력 순서대로 둘러서 같은 세력이 이웃하게
    const order = people.map((p) => p.id)
    ids.sort((a, b) => order.indexOf(a) - order.indexOf(b))
    return ids.map((id, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / ids.length
      const out = graph.edges.find((e) => e.source === focusId && e.target === id)
      const back = graph.edges.find((e) => e.source === id && e.target === focusId)
      return { person: byId[id], x: 50 + Math.cos(a) * RX, y: 50 + Math.sin(a) * RY, out, back }
    })
  }, [graph, focusId, byId, people])

  if (!center) return null
  const pct = (x, y) => ({ left: `${x}%`, top: `${y}%` })
  const dimmed = (n) => only && ![n.out, n.back].some((e) => e && edgeColor(e) === only)

  return (
    <>
    <div className="re-stage">
      <svg className="re-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {around.map((n) => (
          <line key={n.person.id} x1={50} y1={50} x2={n.x} y2={n.y} stroke={edgeColor(n.out || n.back)} strokeWidth={2} strokeOpacity={dimmed(n) ? 0.1 : 0.75} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {around.map((n) => (
        <span key={n.person.id} className={dimmed(n) ? 're-label is-dim' : 're-label'} style={pct(50 + (n.x - 50) * 0.56, 50 + (n.y - 50) * 0.56)}>
          {n.out?.label && <span style={{ color: edgeColor(n.out) }}>{n.out.label}</span>}
          {n.back?.label && <span className="re-label-back">← {n.back.label}</span>}
        </span>
      ))}

      <div className="re-center" style={pct(50, 50)}>
        <RelFace character={center.character} className="rel-face re-face-big" />
        {center.character ? (
          <Link to={`/characters/${center.character.slug}`} className="re-center-name">
            {center.fullName}
          </Link>
        ) : (
          <span className="re-center-name">{center.fullName}</span>
        )}
      </div>

      {around.map((n) => (
        <button
          key={n.person.id}
          type="button"
          className={dimmed(n) ? 're-node is-dim' : 're-node'}
          style={pct(n.x, n.y)}
          onClick={() => onFocus(n.person)}
          title={n.person.fullName}
        >
          <RelFace character={n.person.character} className="rel-face re-face" />
          <span className="re-node-name">{n.person.name}</span>
          {/* 폰: 선 위 글씨 대신 얼굴 밑에 */}
          <span className="re-node-rels">
            {n.out?.label && <span style={{ color: edgeColor(n.out) }}>{n.out.label}</span>}
            {n.back?.label && <span className="re-label-back">← {n.back.label}</span>}
          </span>
        </button>
      ))}

      {!around.length && <p className="re-empty muted">이 장에서 이어진 사람이 없습니다.</p>}
    </div>

    </>
  )
}
