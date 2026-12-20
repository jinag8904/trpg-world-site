import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { characterForLabel, colorForAffiliation, imageSrc, centerOnFace, shortNameOf } from '../lib/world.js'

// 관계도 표(전체 모양). 왼쪽 줄의 사람이 위쪽 줄의 사람을 보는 관계를 칸 색으로 칠한다.
// 사람은 세력 상자별로 모으고, 세력이 바뀌는 자리에 굵은 칸막이를 긋는다. 상자 없는 사람은 '그 밖'.

export const NO_GROUP = '그 밖'
const FALLBACK_COLOR = '#9a9a9a'

// 그래프의 사람 칸을 인물과 잇고, 세력 상자 순서대로 늘어놓는다.
export function peopleOf(graph) {
  const order = (graph.groups || []).map((g) => g.id)
  const people = graph.nodes
    .filter((n) => !n.shape || n.shape === 'person')
    .map((n) => {
      const character = characterForLabel(n.label)
      return { id: n.id, group: n.group || '', character, name: character ? shortNameOf(character) : n.label, fullName: character?.name || n.label }
    })
  const rank = (g) => (g ? (order.indexOf(g) === -1 ? order.length : order.indexOf(g)) : order.length + 1)
  return people.sort((a, b) => rank(a.group) - rank(b.group))
}

export const edgeColor = (e) => e.color || FALLBACK_COLOR

export const personColor = (c) => c?.themeColor || colorForAffiliation(c?.affiliation)?.colors.stroke || 'var(--line)'

// 동그란 얼굴(없으면 실루엣)
export function RelFace({ character, className = 'rel-face' }) {
  const art = character?.illustrationSmall || character?.illustration
  return (
    <span className={art ? className : `${className} is-placeholder`} style={{ '--face-color': personColor(character) }} aria-hidden="true">
      <img key={art || 'none'} src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
    </span>
  )
}

export default function RelationMatrix({ graph, only = null, onPick }) {
  const people = useMemo(() => peopleOf(graph), [graph])
  const edgeOf = useMemo(() => {
    const m = new Map()
    for (const e of graph.edges) m.set(`${e.source}>${e.target}`, e)
    return m
  }, [graph])
  const groupColor = useMemo(() => Object.fromEntries((graph.groups || []).map((g) => [g.id, g.colors?.stroke])), [graph])
  // 같은 세력끼리 이어진 덩어리(칸막이 자리)
  const runs = useMemo(() => {
    const list = []
    people.forEach((p, i) => {
      if (!list.length || list[list.length - 1].group !== p.group) list.push({ group: p.group, start: i, count: 0 })
      list[list.length - 1].count += 1
    })
    return list
  }, [people])
  const starts = new Set(runs.map((r) => r.start))
  const [tip, setTip] = useState(null)
  const [hoverCol, setHoverCol] = useState(null)

  if (!people.length) return <p className="muted">이 장에는 사람이 없습니다.</p>

  return (
    <div className="rm-wrap" onMouseLeave={() => { setTip(null); setHoverCol(null) }}>
      <table className="rm-table">
        <thead>
          <tr>
            <th className="rm-corner" colSpan={2} />
            {runs.map((r) => (
              <th key={r.start} className="rm-group-col" colSpan={r.count} style={{ '--group-color': groupColor[r.group] || 'var(--muted)' }}>
                <span>{r.group || NO_GROUP}</span>
              </th>
            ))}
          </tr>
          <tr>
            <th className="rm-corner" colSpan={2} />
            {people.map((p, j) => (
              <th key={p.id} className={`rm-col${starts.has(j) ? ' rm-start' : ''}${hoverCol === j ? ' is-hover' : ''}`}>
                <button type="button" onClick={() => onPick(p)} title={p.fullName}>
                  <span className="rm-col-name">{p.name}</span>
                  <RelFace character={p.character} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((row, i) => {
            const run = runs.find((r) => r.start === i)
            return (
              <tr key={row.id} className={starts.has(i) ? 'rm-start' : undefined}>
                {run && (
                  <th className="rm-group-row" rowSpan={run.count} style={{ '--group-color': groupColor[run.group] || 'var(--muted)' }}>
                    <span>{run.group || NO_GROUP}</span>
                  </th>
                )}
                <th className="rm-row">
                  <button type="button" onClick={() => onPick(row)} title={row.fullName}>
                    <span className="rm-row-name">{row.name}</span>
                    <RelFace character={row.character} />
                  </button>
                </th>
                {people.map((col, j) => {
                  const cls = [starts.has(j) && 'rm-start', row.group === col.group && 'rm-same']
                  if (i === j) return <td key={col.id} className={[...cls, 'rm-self'].filter(Boolean).join(' ')} />
                  const e = edgeOf.get(`${row.id}>${col.id}`)
                  const dim = e && only && edgeColor(e) !== only
                  return (
                    <td
                      key={col.id}
                      className={[...cls, e && 'rm-has', dim && 'rm-dim'].filter(Boolean).join(' ')}
                      style={e ? { background: edgeColor(e) } : undefined}
                      onMouseEnter={(ev) => {
                        setHoverCol(j)
                        setTip(e ? { x: ev.clientX, y: ev.clientY, text: `${row.name} → ${col.name}: ${e.label || ''}` } : null)
                      }}
                      onClick={e ? () => onPick(row) : undefined}
                    />
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      {/* 말풍선은 body에 그린다: 페이지가 나타나는 움직임(transform) 때문에 화면 기준 위치가 어긋나지 않게 */}
      {tip && createPortal(
        <div className="rm-tip" style={tip.x > window.innerWidth / 2 ? { right: window.innerWidth - tip.x + 12, top: tip.y + 12 } : { left: tip.x + 12, top: tip.y + 12 }}>
          {tip.text}
        </div>,
        document.body,
      )}
    </div>
  )
}
