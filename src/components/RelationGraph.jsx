import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import cytoscape from 'cytoscape'
import fcose from 'cytoscape-fcose'
import { characterForLabel } from '../lib/world.js'
import { useTheme } from '../lib/theme.js'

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
  { color: '#888780', label: '무관심·무시' },
  { color: '#C9A227', label: '의식하고 있음' },
]

// thick: 굵은 선이 있는 관계도에서만 범례에 그 뜻을 보인다. true면 '숙적', 글자를 주면 그 뜻으로.
// onPick(color): 있으면 색 항목이 버튼이 된다. 누르면 그 색 선만 보고, 다시 누르면 모두 본다. only: 지금 고른 색.
// colors: 주면 그 색만 범례에 보인다 (예: 세력 관계도에 쓰인 색). dashed·faint: 점선·흐린 칸 설명을 보일지.
export function RelationLegend({ thick = false, onPick, only = null, colors = null, dashed = true, faint = true }) {
  const items = colors ? RELATION_LEGEND.filter((l) => colors.includes(l.color)) : RELATION_LEGEND
  return (
    <div className="legend">
      {items.map((l) =>
        onPick ? (
          <button
            key={l.label}
            type="button"
            className={only === l.color ? 'legend-item legend-btn active' : only ? 'legend-item legend-btn dim' : 'legend-item legend-btn'}
            aria-pressed={only === l.color}
            onClick={() => onPick(only === l.color ? null : l.color)}
          >
            <span className="legend-line" style={{ background: l.color }} aria-hidden="true" />
            {l.label}
          </button>
        ) : (
          <span key={l.label} className="legend-item">
            <span className="legend-line" style={{ background: l.color }} aria-hidden="true" />
            {l.label}
          </span>
        ),
      )}
      {dashed && (
        <span className="legend-item">
          <span className="legend-line dashed" aria-hidden="true" />
          점선: 숨겨지거나 한쪽만의 관계
        </span>
      )}
      {thick && (
        <span className="legend-item">
          <span className="legend-line thick" aria-hidden="true" />
          굵은 선: {thick === true ? '숙적' : thick}
        </span>
      )}
      {faint && (
        <span className="legend-item">
          <span className="legend-dot faint" aria-hidden="true" />
          흐린 칸: 배경 인물
        </span>
      )}
    </div>
  )
}

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// 세력 상자 안에 사람을 넣고, 관계 선을 색과 점선으로 보여 주는 움직이는 관계도.
// graph: build-data가 관계도 mermaid에서 만든 { groups, nodes, edges }
// compact: 인물 페이지의 작은 관계도. 가운데 인물을 강조한다.
// detailFor(nodeId): 사람을 눌렀을 때 옆에 보여 줄 글. 있으면 선 목록 대신 이 글을 보여 준다.
// idle: 아무도 누르지 않았을 때 안내 아래에 덧붙일 내용.
// hint: 아무도 누르지 않았을 때의 안내 문구 (세력 관계도처럼 사람이 아닌 그림에서 바꿔 쓴다).
// quietLabels: 선 위 글씨를 처음엔 숨기고, 사람을 누르거나 가리킬 때 그 사람의 선 글씨만 보인다 (선이 많은 큰 관계도용).
// mergePairs: A→B와 B→A가 색·점선·굵기까지 같으면 양쪽 화살표 선 하나로 그린다. 각 이름은 그 화살촉 쪽 끝에 붙는다.
// endLabels: 화살표 선의 이름을 가운데 대신 출발하는 쪽 끝에, 선 방향을 따라 눕혀 붙인다. 오가는 두 선의 이름이 서로 갈라져 덜 겹친다.
// tall: 그림 칸을 큰 관계도처럼 높게 한다.
// positions: { 노드 id: [x, y] }가 있으면 자동 배치 대신 이 자리에 고정한다. labelNudge: { 선 id: [x, y] } 선 이름을 이만큼 옮긴다(겹침 손질).
// only: 이 색의 선만 보인다 (범례에서 고른 색). null이면 모두.
export default function RelationGraph({ graph, compact = false, detailFor, idle, hint, quietLabels = false, mergePairs = false, endLabels = false, positions = null, labelNudge = null, tall = false, only = null }) {
  const boxRef = useRef(null)
  const cyRef = useRef(null)
  const [selected, setSelected] = useState(null)
  const dark = useTheme() === 'dark'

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
    const part = (e) => ({ source: e.source, target: e.target, label: e.label, color: e.color || '#888780' })
    const used = new Set()
    const edgeEls = []
    for (const e of graph.edges) {
      if (used.has(e.id)) continue
      const back =
        mergePairs && e.directed
          ? graph.edges.find(
              (f) =>
                !used.has(f.id) && f !== e && f.directed && f.source === e.target && f.target === e.source &&
                f.color === e.color && Boolean(f.dashed) === Boolean(e.dashed) && Boolean(f.thick) === Boolean(e.thick),
            )
          : null
      used.add(e.id)
      if (back) used.add(back.id)
      const atStart = endLabels && !back
      edgeEls.push({
        classes: atStart ? 'end-label' : '',
        data: {
          id: back ? `${e.id}+${back.id}` : e.id,
          source: e.source,
          target: e.target,
          label: back ? '' : e.label,
          // 합친 선: 이름은 그 마음이 향하는 화살촉 쪽 끝에 붙인다 (A → B의 이름은 B 쪽에).
          sourceLabel: back ? back.label || '' : '',
          targetLabel: back ? e.label || '' : '',
          color: e.color || '#888780',
          mx: labelNudge?.[e.id]?.[0] || 0,
          my: labelNudge?.[e.id]?.[1] || 0,
          dashed: e.dashed ? 'dashed' : 'solid',
          width: e.thick ? 5 : 2,
          arrow: e.directed ? 'triangle' : 'none',
          backArrow: back ? 'triangle' : 'none',
          parts: back ? [part(e), part(back)] : [part(e)],
        },
      })
    }
    return [...groupEls, ...nodeEls, ...edgeEls]
  }, [graph, mergePairs, endLabels, labelNudge])

  useEffect(() => {
    if (!boxRef.current || elements.length === 0) return
    const fg = cssVar('--fg', '#1e2030')
    const bg = cssVar('--bg', '#ffffff')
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
      minZoom: 0.15,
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
            // 세력은 사이트 로고 ◆에서 딴 마름모 + 아래 이름(유파 6각형과 같은 모양)
            shape: 'diamond',
            width: 36,
            height: 36,
            'background-color': 'data(stroke)',
            'border-width': 0,
            label: 'data(label)',
            'text-valign': 'bottom',
            'text-margin-y': 8,
            color: fg,
            'text-background-color': bg,
            'text-background-opacity': 0.75,
            'text-background-padding': 2,
            'font-size': 19,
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
            'source-arrow-shape': 'data(backArrow)',
            'source-arrow-color': 'data(color)',
            'arrow-scale': 0.9,
            label: 'data(label)',
            'source-label': 'data(sourceLabel)',
            'target-label': 'data(targetLabel)',
            'source-text-offset': 48,
            'target-text-offset': 48,
            'font-size': 10,
            'font-family': '"Noto Sans KR", sans-serif',
            color: muted,
            'text-background-color': bg,
            'text-background-opacity': 0.9,
            'text-background-padding': 2,
            'text-background-shape': 'round-rectangle',
            'text-rotation': 'none',
            'text-margin-x': 'data(mx)',
            'text-margin-y': 'data(my)',
          },
        },
        { selector: 'node.center[kind = "person"]', style: { width: 62, height: 62, 'border-color': accent, 'border-width': 4, 'font-weight': 700 } },
        { selector: 'node.bg-person', style: { 'background-opacity': 0.35, 'border-style': 'dashed', 'border-opacity': 0.6, color: muted } },
        { selector: 'edge.end-label', style: { 'control-point-step-size': 90, 'arrow-scale': 1.5, 'font-size': 15 } },
        { selector: 'edge.quiet', style: { 'text-opacity': 0, 'text-background-opacity': 0 } },
        { selector: 'edge.quiet.show-label', style: { 'text-opacity': 1, 'text-background-opacity': 0.9 } },
        { selector: '.faded', style: { opacity: 0.15 } },
        { selector: 'edge.off', style: { display: 'none' } },
        { selector: 'node.focus[kind = "person"]', style: { 'border-color': accent, 'border-width': 5 } },
      ],
    })

    const layout = positions ? cy.layout({
      name: 'preset',
      positions: (n) => { const p = positions[n.id()]; if (!p) console.warn(`[RelationGraph] 자리가 없는 칸: ${n.id()}`); return p ? { x: p[0], y: p[1] } : { x: 0, y: 0 } },
      padding: 24,
      fit: true,
    }) : cy.layout({
      name: 'fcose',
      quality: 'proof',
      animate: !reduceMotion(),
      animationDuration: 500,
      randomize: true,
      padding: 24,
      nodeSeparation: 90,
      nodeRepulsion: () => (endLabels ? 60000 : 12000),
      idealEdgeLength: () => (endLabels ? 240 : compact ? 110 : 130),
      edgeElasticity: () => 0.35,
      nestingFactor: 0.15,
      gravity: 0.25,
      gravityCompound: 1.2,
      tilingPaddingVertical: 24,
      tilingPaddingHorizontal: 24,
      fit: true,
    })
    if (quietLabels) cy.edges().addClass('quiet')
    // 배치가 끝나면 그림 전체가 칸 안에 들어오게 다시 맞춘다.
    layout.one('layoutstop', () => cy.fit(undefined, 24))
    layout.run()

    const clear = () => {
      cy.elements().removeClass('faded focus show-label')
    }
    const focus = (node) => {
      const hood = node.closedNeighborhood().union(node.ancestors())
      hood.nodes().forEach((n) => {
        hood.merge(n.ancestors())
      })
      cy.elements().not(hood).addClass('faded')
      node.addClass('focus')
      node.connectedEdges().addClass('show-label')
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
      // 합친 선은 두 방향을 따로 적는다.
      const relations = node.connectedEdges().flatMap((edge) =>
        edge.data('parts').map((p, i) => {
          const out = p.source === node.id()
          return {
            id: `${edge.id()}-${i}`,
            label: p.label || '관계',
            other: cy.getElementById(out ? p.target : p.source).data('label'),
            direction: out ? '→' : '←',
            color: p.color,
          }
        }),
      )
      setSelected({ id: node.id(), label: node.data('label'), relations })
    })
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.nodes().removeClass('pinned')
        clear()
        setSelected(null)
      }
    })

    // 창(그림 칸) 크기가 바뀌면 그림을 칸에 다시 맞춘다. 크기가 0이면(탭이 숨겨진 때) 건너뛴다.
    let fitTimer = null
    const resizer = new ResizeObserver(() => {
      clearTimeout(fitTimer)
      fitTimer = setTimeout(() => {
        if (!mount.clientWidth || !mount.clientHeight) return
        cy.resize()
        cy.fit(undefined, 24)
      }, 120)
    })
    resizer.observe(mount)

    cyRef.current = cy
    return () => {
      resizer.disconnect()
      clearTimeout(fitTimer)
      // 배치 애니메이션이 끝나기 전에 화면을 떠나도 오류가 나지 않게 먼저 멈춘다.
      layout.stop()
      cy.stop(true, false)
      cy.removeAllListeners()
      cy.destroy()
      mount.remove()
      cyRef.current = null
    }
  }, [elements, dark, compact, quietLabels, endLabels, positions])

  // 범례에서 고른 색만 보이게. 배치는 그대로 두고 선만 숨긴다.
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.edges().removeClass('off')
    if (only) cy.edges().filter((e) => e.data('color') !== only).addClass('off')
  }, [only, elements, dark, compact, quietLabels])

  if (!graph || elements.length === 0) {
    return <p className="muted">아직 그릴 사람이 없습니다.</p>
  }

  const character = selected ? characterForLabel(selected.label) : null
  const detail = selected && detailFor ? detailFor(selected.id) : null

  // 사람이 많은 큰 관계도는 그림 칸을 더 높게 한다.
  return (
    <div className={compact ? 'graph-layout compact' : tall || graph.nodes.length > 30 ? 'graph-layout large' : 'graph-layout'}>
      <div className="graph-canvas" ref={boxRef} role="img" aria-label="세력별로 묶은 인물 관계도. 사람을 누르면 관계가 옆에 나와." />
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
              <p className="muted">이어진 선이 없습니다.</p>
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
            {hint && <p className="muted">{hint}</p>}
            {idle}
          </>
        )}
      </aside>
    </div>
  )
}
