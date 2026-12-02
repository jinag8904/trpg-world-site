import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import cytoscape from 'cytoscape'
import fcose from 'cytoscape-fcose'
import { characterForLabel } from '../lib/world.js'

// 세력 상자(묶음)가 있는 그래프를 잘 펼쳐 주는 배치 방식
cytoscape.use(fcose)

const cssVar = (name, fallback) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

// 관계 선 색의 뜻. 전체 관계도와 인물별 관계도가 같이 쓴다.
export const RELATION_LEGEND = [
  { color: '#639922', label: '호감·친구·도움' },
  { color: '#378ADD', label: '거래·협력·같은 팀' },
  { color: '#D4537E', label: '좋아하는 마음' },
  { color: '#A0703C', label: '가족' },
  { color: '#E24B4A', label: '대립·원수·해침' },
  { color: '#888780', label: '인연·그 밖' },
]

// thick: 굵은 화살표(숙적)가 있는 관계도에서만 범례에 그 뜻을 보인다.
export function RelationLegend({ thick = false }) {
  return (
    <div className="legend">
      {RELATION_LEGEND.map((l) => (
        <span key={l.label} className="legend-item">
          <span className="legend-line" style={{ background: l.color }} aria-hidden="true" />
          {l.label}
        </span>
      ))}
      <span className="legend-item">
        <span className="legend-line dashed" aria-hidden="true" />
        점선: 숨겨지거나 한쪽만의 관계
      </span>
      {thick && (
        <span className="legend-item">
          <span className="legend-line thick" aria-hidden="true" />
          굵은 선: 숙적
        </span>
      )}
      <span className="legend-item">
        <span className="legend-dot faint" aria-hidden="true" />
        흐린 칸: 배경 인물
      </span>
    </div>
  )
}

const isDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// 세력 상자 안에 사람을 넣고, 관계 선을 색과 점선으로 보여 주는 움직이는 관계도.
// graph: build-data가 관계도 mermaid에서 만든 { groups, nodes, edges }
// compact: 인물 페이지의 작은 관계도. 가운데 인물을 강조한다.
// detailFor(nodeId): 사람을 눌렀을 때 옆에 보여 줄 글. 있으면 선 목록 대신 이 글을 보여 준다.
// idle: 아무도 누르지 않았을 때 안내 아래에 덧붙일 내용.
// hint: 아무도 누르지 않았을 때의 안내 문구 (세력 관계도처럼 사람이 아닌 그림에서 바꿔 쓴다).
export default function RelationGraph({ graph, compact = false, detailFor, idle, hint }) {
  const boxRef = useRef(null)
  const cyRef = useRef(null)
  const [selected, setSelected] = useState(null)
  const [dark, setDark] = useState(isDark())

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = () => setDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const elements = useMemo(() => {
    if (!graph) return []
    const groupIds = new Set(graph.groups.map((g) => g.id))
    const groupEls = graph.groups.map((g) => ({
      data: {
        id: g.id,
        label: g.label,
        kind: 'group',
        fill: g.colors?.fill || '#F1EFE8',
        stroke: g.colors?.stroke || '#888780',
        text: g.colors?.text || '#444441',
      },
    }))
    const colorOf = (groupId) => graph.groups.find((g) => g.id === groupId)?.colors
    const nodeEls = graph.nodes.map((n) => {
      const c = n.colors || colorOf(n.group)
      return {
        // 배경 인물(이야기에 다시 나오지 않는 인물)은 흐리게 그린다.
        classes: [n.center ? 'center' : '', n.shape === 'person' && characterForLabel(n.label)?.background ? 'bg-person' : ''].join(' ').trim(),
        data: {
          id: n.id,
          label: n.label,
          kind: n.shape,
          parent: n.group && groupIds.has(n.group) ? n.group : undefined,
          fill: c?.fill || '#F1EFE8',
          stroke: c?.stroke || '#888780',
          text: c?.text || '#444441',
          initial: n.label.replace(/[^가-힣A-Za-z]/g, '').slice(0, 1) || '?',
        },
      }
    })
    const edgeEls = graph.edges.map((e) => ({
      data: {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        color: e.color || '#888780',
        dashed: e.dashed ? 'dashed' : 'solid',
        width: e.thick ? 5 : 2,
        arrow: e.directed ? 'triangle' : 'none',
      },
    }))
    return [...groupEls, ...nodeEls, ...edgeEls]
  }, [graph])

  useEffect(() => {
    if (!boxRef.current || elements.length === 0) return
    const fg = cssVar('--fg', '#1e2030')
    const bg = cssVar('--surface', '#ffffff')
    const muted = cssVar('--muted', '#5d6075')
    const accent = cssVar('--accent', '#9a5f14')

    // 그래프마다 새 상자를 만들어 쓰고, 정리할 때 상자째 지운다. 지난 그래프가 마우스 움직임에 반응하지 않게.
    const mount = document.createElement('div')
    mount.style.width = '100%'
    mount.style.height = '100%'
    boxRef.current.appendChild(mount)

    const cy = cytoscape({
      container: mount,
      elements,
      wheelSensitivity: 0.25,
      minZoom: 0.3,
      maxZoom: 2.5,
      style: [
        {
          selector: 'node[kind = "group"]',
          style: {
            shape: 'round-rectangle',
            'background-color': 'data(fill)',
            'background-opacity': dark ? 0.16 : 0.55,
            'border-color': 'data(stroke)',
            'border-width': 1.5,
            label: 'data(label)',
            'text-valign': 'top',
            'text-halign': 'center',
            'text-margin-y': -6,
            color: dark ? 'data(fill)' : 'data(text)',
            'font-size': 13,
            'font-weight': 700,
            'font-family': '"Noto Sans KR", sans-serif',
            padding: 18,
          },
        },
        {
          selector: 'node[kind = "person"]',
          style: {
            width: 46,
            height: 46,
            shape: 'ellipse',
            'background-color': 'data(fill)',
            'border-color': 'data(stroke)',
            'border-width': 3,
            label: 'data(label)',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            color: fg,
            'font-size': 12,
            'font-weight': 500,
            'font-family': '"Noto Sans KR", sans-serif',
            'text-wrap': 'wrap',
            'text-max-width': 90,
            'text-outline-color': bg,
            'text-outline-width': 2,
          },
        },
        {
          selector: 'node[kind = "box"]',
          style: {
            shape: 'round-rectangle',
            width: 'label',
            height: 28,
            padding: 10,
            'background-color': dark ? '#2c2c2a' : '#f1efe8',
            'border-color': muted,
            'border-width': 1,
            'border-style': 'dashed',
            label: 'data(label)',
            'text-valign': 'center',
            color: fg,
            'font-size': 12,
            'font-family': '"Noto Sans KR", sans-serif',
          },
        },
        {
          selector: 'node[kind = "faction"]',
          style: {
            shape: 'round-rectangle',
            width: 'label',
            height: 34,
            padding: 12,
            'background-color': 'data(fill)',
            'border-color': 'data(stroke)',
            'border-width': 2,
            label: 'data(label)',
            'text-valign': 'center',
            color: 'data(text)',
            'font-size': 13,
            'font-weight': 700,
            'font-family': '"Noto Sans KR", sans-serif',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)',
            'curve-style': 'bezier',
            'line-color': 'data(color)',
            'line-style': 'data(dashed)',
            'target-arrow-shape': 'data(arrow)',
            'target-arrow-color': 'data(color)',
            'arrow-scale': 0.9,
            label: 'data(label)',
            'font-size': 10,
            'font-family': '"Noto Sans KR", sans-serif',
            color: muted,
            'text-background-color': bg,
            'text-background-opacity': 0.9,
            'text-background-padding': 2,
            'text-background-shape': 'round-rectangle',
            'text-rotation': 'none',
          },
        },
        { selector: 'node.center[kind = "person"]', style: { width: 62, height: 62, 'border-color': accent, 'border-width': 4, 'font-weight': 700 } },
        { selector: 'node.bg-person', style: { 'background-opacity': 0.35, 'border-style': 'dashed', 'border-opacity': 0.6, color: muted } },
        { selector: '.faded', style: { opacity: 0.15 } },
        { selector: 'node.focus[kind = "person"]', style: { 'border-color': accent, 'border-width': 5 } },
      ],
    })

    const layout = cy.layout({
      name: 'fcose',
      quality: 'proof',
      animate: !reduceMotion(),
      animationDuration: 500,
      randomize: true,
      padding: 24,
      nodeSeparation: 90,
      nodeRepulsion: () => 12000,
      idealEdgeLength: () => (compact ? 110 : 130),
      edgeElasticity: () => 0.35,
      nestingFactor: 0.15,
      gravity: 0.25,
      gravityCompound: 1.2,
      tilingPaddingVertical: 24,
      tilingPaddingHorizontal: 24,
      fit: true,
    })
    layout.run()

    const clear = () => {
      cy.elements().removeClass('faded focus')
    }
    const focus = (node) => {
      const hood = node.closedNeighborhood().union(node.ancestors())
      hood.nodes().forEach((n) => {
        hood.merge(n.ancestors())
      })
      cy.elements().not(hood).addClass('faded')
      node.addClass('focus')
    }

    cy.on('mouseover', 'node[kind = "person"], node[kind = "box"], node[kind = "faction"]', (evt) => {
      clear()
      focus(evt.target)
    })
    cy.on('mouseout', 'node', () => {
      if (!cy.$('node.pinned').length) clear()
    })
    cy.on('tap', 'node[kind = "person"], node[kind = "box"], node[kind = "faction"]', (evt) => {
      const node = evt.target
      cy.nodes().removeClass('pinned')
      node.addClass('pinned')
      clear()
      focus(node)
      const relations = node.connectedEdges().map((edge) => {
        const out = edge.source().id() === node.id()
        const other = out ? edge.target() : edge.source()
        return {
          id: edge.id(),
          label: edge.data('label') || '관계',
          other: other.data('label'),
          direction: out ? '→' : '←',
          color: edge.data('color'),
        }
      })
      setSelected({ id: node.id(), label: node.data('label'), relations })
    })
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.nodes().removeClass('pinned')
        clear()
        setSelected(null)
      }
    })

    cyRef.current = cy
    return () => {
      // 배치 애니메이션이 끝나기 전에 화면을 떠나도 오류가 나지 않게 먼저 멈춘다.
      layout.stop()
      cy.stop(true, false)
      cy.removeAllListeners()
      cy.destroy()
      mount.remove()
      cyRef.current = null
    }
  }, [elements, dark, compact])

  if (!graph || elements.length === 0) {
    return <p className="muted">이 관계도에는 아직 그릴 사람이 없어요.</p>
  }

  const character = selected ? characterForLabel(selected.label) : null
  const detail = selected && detailFor ? detailFor(selected.id) : null

  return (
    <div className={compact ? 'graph-layout compact' : 'graph-layout'}>
      <div className="graph-canvas" ref={boxRef} role="img" aria-label="세력별로 묶은 인물 관계도. 사람을 누르면 관계가 옆에 나와요." />
      <aside className="graph-side" aria-live="polite">
        {selected ? (
          <>
            <h3 className="graph-side-title">{selected.label}</h3>
            {character && (
              <Link className="button" to={`/characters/${character.slug}`}>
                {character.name} 페이지로
              </Link>
            )}
            {detail ? (
              detail
            ) : selected.relations.length === 0 ? (
              <p className="muted">이 관계도에는 이어진 선이 없어요.</p>
            ) : (
              <ul className="graph-rel-list">
                {selected.relations.map((r) => (
                  <li key={r.id}>
                    <span className="rel-dot" style={{ background: r.color }} aria-hidden="true" />
                    <span className="rel-dir">{r.direction}</span>
                    <strong>{r.other}</strong>
                    <span className="muted"> {r.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className="muted">{hint || '사람을 누르면 그 관계만 보여요. 빈 곳을 누르면 돌아가요.'}</p>
            {idle}
          </>
        )}
      </aside>
    </div>
  )
}
