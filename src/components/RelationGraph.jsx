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

// 점 p에서 선분 a–b까지의 거리
function distToSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

// 두 선분 a–b, c–d가 서로 엇갈리는지
function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

// 사람·상자 칸 (세력 묶음 상자는 빼고)
const pieceNodes = (cy) => cy.nodes().filter((n) => n.data('kind') !== 'group')

// 시작 자리: 이어진 사람이 많을수록 가운데 가까이, 가운데에서 어느 쪽인지는 무작위.
// 묶음 상자가 있으면 상자째 자리를 잡고(상자 밖과 이어진 선 수로), 상자 안에서 다시 같은 방식으로 사람을 놓는다.
// 밖과 이어진 선이 하나도 없는 것은 가운데와 바깥 사이에 둔다. 맨 바깥에 두면 당겨 줄 선이 없어 멀리 떨어진 채로 남는다.
function seedByLinks(cy, edgeLength) {
  const isGroup = (n) => n.data('kind') === 'group'
  const links = new Map(pieceNodes(cy).map((n) => [n.id(), n.neighborhood().nodes().filter((m) => !isGroup(m)).length]))
  const inside = (g) => g.descendants().filter((n) => !isGroup(n))
  const outward = (g) => {
    const members = inside(g)
    return members.connectedEdges().filter((e) => !members.contains(e.source()) || !members.contains(e.target())).length
  }
  const weight = (item) => (isGroup(item) ? outward(item) : links.get(item.id()))
  const size = (item) => (isGroup(item) ? inside(item).length : 1)
  // 방향은 무작위로 섞되 서로 고르게 벌려서, 두 무리가 같은 쪽에서 겹쳐 시작하지 않게 한다. 상자 안은 더 촘촘하게(spread 작게).
  const place = (items, cx, cy0, spread) => {
    const list = items.filter((it) => size(it) > 0).sort(() => Math.random() - 0.5)
    const count = list.reduce((sum, it) => sum + size(it), 0)
    const radius = edgeLength * Math.sqrt(count) * spread
    const most = Math.max(1, ...list.map(weight))
    const start = Math.random() * Math.PI * 2
    list.forEach((it, i) => {
      const r = weight(it) === 0 ? radius * 0.5 : radius * (0.1 + 0.9 * (1 - weight(it) / most))
      const angle = start + (i * Math.PI * 2) / list.length
      const x = cx + r * Math.cos(angle)
      const y = cy0 + r * Math.sin(angle)
      if (isGroup(it)) place(it.children(), x, y, 0.3)
      else it.position({ x, y })
    })
  }
  place(cy.nodes().orphans(), 0, 0, 0.6)
}

// 큰 덩어리와 선으로 이어지지 않은 조각(다른 무리와 선이 없는 상자, 선이 하나도 없는 사람)을 큰 덩어리 바로 옆으로 옮긴다.
// 같은 상자에 든 사람은 한 조각으로 친다. 위·아래·왼쪽·오른쪽 중 그림 칸에 맞췄을 때 가장 크게 보이는 쪽에 붙인다.
function packLoose(cy) {
  const pieces = pieceNodes(cy)
  const parent = new Map(pieces.map((n) => [n.id(), n.id()]))
  const find = (id) => (parent.get(id) === id ? id : find(parent.get(id)))
  const join = (a, b) => parent.set(find(a), find(b))
  cy.edges().forEach((e) => join(e.source().id(), e.target().id()))
  pieces.forEach((n) => {
    const top = n.ancestors().last()
    if (top.length) {
      const first = top.descendants().filter((m) => m.data('kind') !== 'group')[0]
      if (first) join(n.id(), first.id())
    }
  })
  const chunks = new Map()
  pieces.forEach((n) => {
    const root = find(n.id())
    chunks.set(root, (chunks.get(root) || cy.collection()).union(n))
  })
  if (chunks.size < 2) return
  const sorted = [...chunks.values()].sort((a, b) => b.length - a.length)
  const gap = 60
  const boxOf = (nodes) => nodes.union(nodes.ancestors()).boundingBox()
  let placed = sorted[0]
  for (const chunk of sorted.slice(1)) {
    const main = boxOf(placed)
    const own = boxOf(chunk)
    const cx = (own.x1 + own.x2) / 2
    const cyMid = (own.y1 + own.y2) / 2
    const spots = [
      { x: main.x2 + gap + own.w / 2, y: (main.y1 + main.y2) / 2 },
      { x: main.x1 - gap - own.w / 2, y: (main.y1 + main.y2) / 2 },
      { x: (main.x1 + main.x2) / 2, y: main.y2 + gap + own.h / 2 },
      { x: (main.x1 + main.x2) / 2, y: main.y1 - gap - own.h / 2 },
    ]
    // 그림 칸에 맞췄을 때 가장 크게 보이는 자리를 고른다.
    const zoomIf = (s) => {
      const w = Math.max(main.x2, s.x + own.w / 2) - Math.min(main.x1, s.x - own.w / 2)
      const h = Math.max(main.y2, s.y + own.h / 2) - Math.min(main.y1, s.y - own.h / 2)
      return Math.min(cy.width() / w, cy.height() / h)
    }
    const spot = spots.reduce((a, b) => (zoomIf(b) > zoomIf(a) ? b : a))
    const dx = spot.x - cx
    const dy = spot.y - cyMid
    chunk.forEach((n) => {
      const p = n.position()
      n.position({ x: p.x + dx, y: p.y + dy })
    })
    placed = placed.union(chunk)
  }
}

// 배치가 얼마나 읽기 어려운지 점수. 선이 남의 칸(동그라미와 아래 이름)을 지나가면 크게, 선끼리 엇갈리면 작게 센다.
function messScore(cy, edgeLength) {
  const spots = []
  pieceNodes(cy).forEach((n) => {
    const p = n.position()
    const r = n.width() / 2 + 6
    spots.push({ id: n.id(), x: p.x, y: p.y, r })
    if (n.data('kind') === 'person') spots.push({ id: n.id(), x: p.x, y: p.y + r + 12, r: 14 })
  })
  const lines = cy.edges().map((e) => ({ a: e.source().position(), b: e.target().position(), s: e.source().id(), t: e.target().id() }))
  let overNode = 0
  let crossings = 0
  for (const l of lines) {
    for (const p of spots) {
      if (p.id !== l.s && p.id !== l.t && distToSegment(p, l.a, l.b) < p.r) overNode++
    }
  }
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const x = lines[i]
      const y = lines[j]
      if (x.s === y.s || x.s === y.t || x.t === y.s || x.t === y.t) continue
      if (segmentsCross(x.a, x.b, y.a, y.b)) crossings++
    }
  }
  // 서로 품지 않는 묶음 상자끼리 겹치면 아주 크게 센다.
  const groups = cy.nodes().filter((n) => n.data('kind') === 'group')
  let boxOverlap = 0
  groups.forEach((g, i) => {
    groups.forEach((h, j) => {
      if (j <= i || g.ancestors().contains(h) || h.ancestors().contains(g)) return
      const a = g.boundingBox()
      const b = h.boundingBox()
      if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) boxOverlap++
    })
  })
  // 그림 칸에 맞췄을 때 작게 보일수록(멀리 떨어진 무리가 있거나 칸 모양과 안 맞으면) 더 센다.
  const box = cy.elements().boundingBox()
  const fitZoom = Math.min(cy.width() / Math.max(1, box.w), cy.height() / Math.max(1, box.h))
  const small = Math.round((edgeLength * 3) / Math.max(0.01, fitZoom))
  return boxOverlap * 500 + overNode * 20 + crossings + small
}

// 세력 상자 안에 사람을 넣고, 관계 선을 색과 점선으로 보여 주는 움직이는 관계도.
// graph: build-data가 관계도 mermaid에서 만든 { groups, nodes, edges }
// compact: 인물 페이지의 작은 관계도. 가운데 인물을 강조한다.
// detailFor(nodeId): 사람을 눌렀을 때 옆에 보여 줄 글. 있으면 선 목록 대신 이 글을 보여 준다.
// idle: 아무도 누르지 않았을 때 안내 아래에 덧붙일 내용.
// hint: 아무도 누르지 않았을 때의 안내 문구 (세력 관계도처럼 사람이 아닌 그림에서 바꿔 쓴다).
// quietLabels: 선 위 글씨를 처음엔 숨기고 선도 흐리고 가늘게 그린다. 사람을 누르거나 가리키면 그 사람의 선만 진하게, 글씨와 함께 보인다 (선이 많은 큰 관계도용).
// mergePairs: A→B와 B→A가 색·점선·굵기까지 같으면 양쪽 화살표 선 하나로 그린다. 각 이름은 그 화살촉 쪽 끝에 붙는다.
// endLabels: 화살표 선의 이름을 가운데 대신 출발하는 쪽 끝에, 선 방향을 따라 눕혀 붙인다. 오가는 두 선의 이름이 서로 갈라져 덜 겹친다.
// tall: 그림 칸을 큰 관계도처럼 높게 한다.
// positions: { 노드 id: [x, y] }가 있으면 자동 배치 대신 이 자리에 고정한다. labelNudge: { 선 id: [x, y] } 선 이름을 이만큼 옮긴다(겹침 손질).
// only: 이 색의 선만 보인다 (범례에서 고른 색). null이면 모두.
// tries: 2 이상이면 이어진 수가 많은 사람을 가운데 쪽에서 시작시켜 그만큼 몰래 배치해 보고, 선이 남의 칸을 가장 덜 지나가는 배치를 보인다.
export default function RelationGraph({ graph, compact = false, detailFor, idle, hint, quietLabels = false, mergePairs = false, endLabels = false, positions = null, labelNudge = null, tall = false, only = null, tries = 1 }) {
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
            'background-opacity': dark ? 0.07 : 0.3,
            'border-color': 'data(stroke)',
            'border-width': 1.5,
            label: 'data(label)',
            'text-valign': 'top',
            'text-halign': 'center',
            'text-margin-y': -6,
            color: dark ? 'data(fill)' : 'data(text)',
            'font-size': 13,
            'font-weight': 700,
            'font-family': '"SUIT Variable", "SUIT", sans-serif',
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
            'font-family': '"SUIT Variable", "SUIT", sans-serif',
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
            'font-family': '"SUIT Variable", "SUIT", sans-serif',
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
            'font-family': '"SUIT Variable", "SUIT", sans-serif',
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
            'font-family': '"SUIT Variable", "SUIT", sans-serif',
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
        { selector: 'edge.quiet', style: { 'text-opacity': 0, 'text-background-opacity': 0, opacity: 0.5, width: 1.5, 'arrow-scale': 0.7 } },
        { selector: 'edge.quiet.show-label', style: { 'text-opacity': 1, 'text-background-opacity': 0.9, opacity: 1, width: 'data(width)', 'arrow-scale': 0.9 } },
        { selector: 'edge.quiet.picked', style: { opacity: 1, width: 'data(width)', 'arrow-scale': 0.9 } },
        { selector: '.faded', style: { opacity: 0.15 } },
        { selector: 'edge.off', style: { display: 'none' } },
        { selector: 'node.focus[kind = "person"]', style: { 'border-color': accent, 'border-width': 5 } },
      ],
    })

    const edgeLength = endLabels ? 240 : compact ? 110 : 130
    const fcoseOptions = {
      name: 'fcose',
      quality: 'proof',
      animate: !reduceMotion(),
      animationDuration: 500,
      randomize: true,
      padding: 24,
      nodeSeparation: 90,
      nodeRepulsion: () => (endLabels ? 60000 : 12000),
      idealEdgeLength: () => edgeLength,
      edgeElasticity: () => 0.35,
      nestingFactor: 0.15,
      gravity: 0.25,
      gravityCompound: 1.2,
      tilingPaddingVertical: 24,
      tilingPaddingHorizontal: 24,
      fit: true,
    }

    // tries번 몰래 배치해 보고 가장 덜 엉킨 배치를 고른다. 매번 시작 자리는 이어진 수로 가운데·바깥을 정한다.
    const pickBest = () => {
      let best = null
      for (let i = 0; i < tries; i++) {
        seedByLinks(cy, edgeLength)
        const seed = {}
        pieceNodes(cy).forEach((n) => { seed[n.id()] = { ...n.position() } })
        cy.layout({ ...fcoseOptions, randomize: false, gravity: 1, animate: false, fit: false }).run()
        packLoose(cy)
        const score = messScore(cy, edgeLength)
        if (!best || score < best.score) {
          const end = {}
          pieceNodes(cy).forEach((n) => { end[n.id()] = { ...n.position() } })
          best = { score, seed, end }
        }
      }
      // 고른 배치의 시작 자리에서 끝 자리로 움직여 보인다.
      pieceNodes(cy).forEach((n) => n.position(best.seed[n.id()]))
      return best.end
    }

    const presetAt = (place, animate) => cy.layout({
      name: 'preset',
      positions: (n) => place(n),
      animate,
      animationDuration: 500,
      padding: 24,
      fit: true,
    })
    const layout = positions
      ? presetAt((n) => { const p = positions[n.id()]; if (!p) console.warn(`[RelationGraph] 자리가 없는 칸: ${n.id()}`); return p ? { x: p[0], y: p[1] } : { x: 0, y: 0 } }, false)
      : tries > 1
        ? (() => { const end = pickBest(); return presetAt((n) => end[n.id()] || n.position(), !reduceMotion()) })()
        : cy.layout(fcoseOptions)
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
  }, [elements, dark, compact, quietLabels, endLabels, positions, tries])

  // 범례에서 고른 색만 보이게. 배치는 그대로 두고 선만 숨긴다.
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.edges().removeClass('off picked')
    if (only) {
      cy.edges().filter((e) => e.data('color') !== only).addClass('off')
      // 색을 고르면 그 색 선은 흐리지 않게 한다.
      cy.edges().filter((e) => e.data('color') === only).addClass('picked')
    }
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
      <aside className={selected || hint || idle ? 'graph-side' : 'graph-side is-empty'} aria-live="polite">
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
