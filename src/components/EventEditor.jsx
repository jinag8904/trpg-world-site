import { useLayoutEffect, useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import world, { characterBySlug } from '../lib/world.js'
import { SESSION_KEYS, fieldLabel, splitValue, splitMissions, splitCast } from '../lib/eventEdits.js'
import { removedEvents } from '../lib/siteEvents.js'
import CharacterPicker from './CharacterPicker.jsx'

// 사건 편집 (진만): 서식을 몰라도 쓸 수 있게 칸마다 알맞은 입력을 보여 주고,
// 저장할 때 timeline.md에 그대로 옮겨 적을 수 있는 모양(파일 모양 글)으로 바꾼다.
// - 이름: 화면에 보이는 사건 이름. 창고에서는 처음 이름으로 사건을 찾으므로 바꿔도 기록은 이어진다.
// - 글 칸: 줄마다 한 줄. 첫 줄이 칸의 첫 문장, 다음 줄부터는 아래 줄. 줄 앞에 띄어쓰기 두 칸을 넣으면 한 단계 더 안쪽.
// - 관련 인물: PC 줄과 NPC 줄. 인물 고르기는 PC 줄에, 이름 직접 더하기는 NPC 줄에 들어가고, 끌어서 줄 사이를 오간다.
//   파일에는 첫 줄에 PC, 아래 "  - NPC: …" 줄에 NPC로 적는다(2026-12-21).
// - 사명: PC마다 한 칸 (시노비가미면 공개 사명 칸 + 비밀 사명 칸)
// - 전개: 글 칸 + 사이클 칸(출처가 시노비가미일 때)

const TEXT_KEYS = ['출처', '요약', '장소', '도입', '결말']
const CYCLE = /^- 사이클 (\d+):\s*(.*)$/
const LINK = /\[([^\]]+)\]\(([^)]+)\)/g
const NAME_LINK = /^\[([^\]]+)\]\(characters\/([^)#]+)\.md[^)]*\)$/
const stripLinks = (s) => String(s || '').replace(LINK, '$1')

// 링크 글자 → 원래 링크. 입력 칸에는 글자만 보여 주고, 저장할 때 그 글자가 남아 있으면 링크를 다시 씌운다.
const linksOf = (value) => [...String(value || '').matchAll(LINK)].map((m) => ({ text: m[1], md: m[0] }))
function restoreLinks(text, links) {
  let out = text
  for (const l of links) {
    const i = out.indexOf(l.text)
    if (i >= 0 && out[i - 1] !== '[') out = out.slice(0, i) + l.md + out.slice(i + l.text.length)
  }
  return out
}

// 파일 모양 줄(첫 줄 + "- …" 아래 줄) → 입력 칸 글
function toText(head, children) {
  const lines = children.map((l) => {
    const m = /^(\s*)-\s+(.*)$/.exec(l)
    return m ? `${m[1]}${m[2]}` : l.trim()
  })
  return stripLinks([head, ...lines].join('\n')).replace(/\n+$/, '')
}
// 입력 칸 글 → { head, children }
function fromText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  while (lines.length && !lines[0].trim()) lines.shift()
  const [head = '', ...rest] = lines
  const children = rest.filter((l) => l.trim()).map((l) => {
    const depth = Math.floor((/^\s*/.exec(l)[0].length) / 2)
    return `${'  '.repeat(depth)}- ${l.trim()}`
  })
  return { head: head.trim(), children }
}
const join = ({ head, children }) => [head, ...children].join('\n').trim()

// ── 칸 값 ↔ 입력 상태 ──
function toForm(values) {
  const form = { 이름: values['이름'] || '' }
  for (const k of TEXT_KEYS) {
    const { head, children } = splitValue(values[k])
    form[k] = toText(head, children)
  }
  // 관련 인물: "[이름](characters/파일.md), 이름, …" 첫 줄은 PC, "- NPC: …" 줄은 NPC
  const cast = splitCast(values['관련 인물'])
  const people = (text, npc) => text.split(/,\s*/).map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = NAME_LINK.exec(t)
    const c = m && characterBySlug(m[2])
    return c ? { name: c.name, slug: c.slug, npc } : { name: stripLinks(t), slug: null, npc }
  })
  form.cast = [...people(cast.pc, false), ...people(cast.npc, true)]
  form.castRest = cast.rest
  // 사명: 첫 줄과 이름 없는 줄은 '전체', "- 이름: 사명" 줄은 그 인물 칸, 그 아래 "  - 비밀: …"은 그 인물의 비밀 사명 칸
  const mission = splitMissions(values['사명'])
  form.missionAll = toText(mission.head, mission.free)
  form.missions = Object.fromEntries(mission.people.map((p) => [p.name, stripLinks(p.text)]))
  form.secrets = Object.fromEntries(mission.people.filter((p) => p.secret).map((p) => [p.name, stripLinks(p.secret)]))
  // 전개: "- 사이클 N: …"과 그 아래 줄은 사이클 칸, 나머지는 글 칸
  const dev = splitValue(values['전개'])
  const cycles = []
  const rest = []
  let inCycle = false
  for (const l of dev.children) {
    const m = CYCLE.exec(l)
    if (m) {
      cycles.push({ head: m[2], children: [] })
      inCycle = true
    } else if (inCycle && /^\s+-/.test(l)) {
      cycles[cycles.length - 1].children.push(l.replace(/^ {2}/, ''))
    } else {
      inCycle = false
      rest.push(l)
    }
  }
  form.dev = toText(dev.head, rest)
  form.cycles = cycles.map((c) => toText(c.head, c.children))
  return form
}

function toValues(form, values) {
  const out = { 이름: cleanName(form['이름']) }
  for (const k of TEXT_KEYS) out[k] = restoreLinks(join(fromText(form[k])), linksOf(values[k]))
  const castText = (list) => list.map((c) => (c.slug ? `[${c.name}](characters/${c.slug}.md)` : c.name)).join(', ')
  const npcs = form.cast.filter((c) => c.npc)
  out['관련 인물'] = join({ head: castText(form.cast.filter((c) => !c.npc)), children: [...(npcs.length ? [`- NPC: ${castText(npcs)}`] : []), ...form.castRest] })
  const all = fromText(form.missionAll)
  const oneLine = (t) => String(t || '').replace(/\s*\n\s*/g, ' ').trim()
  const missionLines = missionPeople(form)
    .filter((p) => oneLine(form.missions[p.name]) || oneLine(form.secrets[p.name]))
    .flatMap((p) => {
      const line = `- ${p.slug ? `[${p.name}](characters/${p.slug}.md)` : p.name}: ${oneLine(form.missions[p.name])}`.trimEnd()
      const secret = oneLine(form.secrets[p.name])
      return secret ? [line, `  - 비밀: ${secret}`] : [line]
    })
  out['사명'] = restoreLinks(join({ head: all.head, children: [...all.children, ...missionLines] }), linksOf(values['사명']))
  const dev = fromText(form.dev)
  const cycleLines = form.cycles.flatMap((t, i) => {
    const c = fromText(t)
    return [`- 사이클 ${i + 1}: ${c.head}`.trimEnd(), ...c.children.map((l) => `  ${l}`)]
  })
  out['전개'] = restoreLinks(join({ head: dev.head, children: [...dev.children, ...cycleLines] }), linksOf(values['전개']))
  return out
}

// 사명 칸을 보여 줄 사람: PC + 관련 인물에서 빠졌거나 NPC로 옮겼지만 사명이 적혀 있는 사람
function missionPeople(form) {
  const people = form.cast.filter((c) => !c.npc)
  for (const name of new Set([...Object.keys(form.missions), ...Object.keys(form.secrets)])) {
    const written = (form.missions[name] || '').trim() || (form.secrets[name] || '').trim()
    if (!people.some((p) => p.name === name) && written) people.push({ name, slug: null, missing: true })
  }
  return people
}

const cleanName = (v) => String(v || '').trim().replace(/\s+/g, ' ')
const BAD_NAME = /[[\]()#|]/
// 이름 확인: 비었거나, 쓸 수 없는 글자가 있거나, 다른 사건과 같으면 알림 글을 돌려준다
function nameProblem(name, title, nameOf) {
  if (!name) return '이름은 비워 둘 수 없습니다.'
  if (name.length > 60) return '사건 이름은 60자까지 적을 수 있습니다.'
  if (BAD_NAME.test(name)) return '사건 이름에는 [ ] ( ) # | 를 쓸 수 없습니다.'
  if (world.events.some((e) => e.title !== title && (e.title === name || nameOf?.(e.title) === name))) return '같은 이름의 사건이 이미 있습니다.'
  return ''
}

const rowsFor = (text) => Math.max(2, String(text || '').split('\n').length + 1)

export default function EventEditor({ title, values, nameOf, onCancel, onSaved }) {
  const [form, setForm] = useState(() => toForm(values))
  const [initial] = useState(() => toValues(toForm(values), values))
  const [npc, setNpc] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const addCharacter = (slug) => {
    const c = characterBySlug(slug)
    if (!c || form.cast.some((p) => p.slug === slug)) return
    set({ cast: [...form.cast, { name: c.name, slug: c.slug, npc: false }] })
  }
  const addNpc = () => {
    const name = npc.replace(/[,[\]()]/g, '').trim()
    if (!name || form.cast.some((p) => p.name === name)) return
    set({ cast: [...form.cast, { name, slug: null, npc: true }] })
    setNpc('')
  }
  const removeCast = (i) => set({ cast: form.cast.filter((_, j) => j !== i) })
  // 관련 인물 순서 바꾸기: 한 칸 앞(-1)·뒤(+1)로(← → 키). 끌어서 옮기기는 useChipDrag. 사명 칸도 이 순서를 따른다.
  const moveCast = (i, d) => {
    // 같은 줄(PC끼리, NPC끼리)에서 바로 옆 사람과 바꾼다
    const same = form.cast.map((c, k) => (c.npc === form.cast[i].npc ? k : -1)).filter((k) => k >= 0)
    const j = same[same.indexOf(i) + d]
    if (j === undefined) return
    const cast = [...form.cast]
    ;[cast[i], cast[j]] = [cast[j], cast[i]]
    set({ cast })
  }
  const castDrag = useChipDrag(form.cast, (cast) => set({ cast }))
  const isShinobigami = /시노비가미/.test(form['출처']) || form.cycles.length > 0
  const missionLabel = fieldLabel('사명', form['출처'])

  async function save() {
    const next = toValues(form, values)
    // 입력 칸을 건드리지 않은 칸은 원래 글을 그대로 둔다 (줄 모양만 달라 바뀐 것으로 잡히지 않게)
    const problem = nameProblem(next['이름'], title, nameOf)
    if (problem) return setError(problem)
    const fields = Object.fromEntries(SESSION_KEYS.map((k) => [k, next[k] === initial[k] ? values[k] || '' : next[k]]))
    const changed = SESSION_KEYS.filter((k) => fields[k] !== (values[k] || ''))
    if (changed.length === 0) {
      onCancel()
      return
    }
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('save_event_edit', { p_event_title: title, p_fields: fields, p_changed_keys: changed })
    setBusy(false)
    if (err) {
      console.warn('[EventEditor] 저장하지 못했어요:', err)
      setError(friendlyError(err))
      return
    }
    onSaved()
  }

  const textRow = (k, hint) => (
    <div key={k} className="ev-row ev-edit-row">
      <label className="ev-row-label" htmlFor={`ev-edit-${k}`}>{k}</label>
      <div className="ev-row-body">
        <textarea id={`ev-edit-${k}`} rows={rowsFor(form[k])} value={form[k]} placeholder={hint} onChange={(e) => set({ [k]: e.target.value })} />
      </div>
    </div>
  )

  return (
    <div className="ev-rest ev-editor">
      <div className="ev-row ev-edit-row">
        <label className="ev-row-label" htmlFor="ev-edit-이름">이름</label>
        <div className="ev-row-body">
          <input id="ev-edit-이름" type="text" maxLength={60} value={form['이름']} onChange={(e) => set({ 이름: e.target.value })} />
        </div>
      </div>
      {textRow('출처', '예: 시노비가미')}
      {textRow('요약', '이 사건을 한 줄로')}
      {textRow('장소', '어디서 일어났나')}

      <div className="ev-row ev-edit-row">
        <span className="ev-row-label">관련 인물</span>
        <div className="ev-row-body ev-edit-cast">
          {[false, true].map((npcRow) => (
            <div key={npcRow ? 'npc' : 'pc'} className="ev-cast-group">
              <span className="ev-cast-tag">{npcRow ? 'NPC' : 'PC'}</span>
              <ul className="ev-cast" {...castDrag.group(npcRow)}>
                {form.cast.map((p, i) => (p.npc !== npcRow ? null : (
                  <li key={`${p.slug || p.name}`} {...castDrag.item(i)}>
                    <span
                      className={p.slug ? 'ev-chip ev-chip-drag' : 'ev-chip plain ev-chip-drag'}
                      tabIndex={0}
                      title="끌어서 순서 바꾸기·PC와 NPC 사이 옮기기 (← → 키로도)"
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') { e.preventDefault(); moveCast(i, -1) }
                        if (e.key === 'ArrowRight') { e.preventDefault(); moveCast(i, 1) }
                      }}
                    >
                      {p.name}
                      <button type="button" className="ev-chip-x" aria-label={`${p.name} 빼기`} onClick={() => removeCast(i)}>✕</button>
                    </span>
                  </li>
                )))}
                {!form.cast.some((p) => p.npc === npcRow) && <li className="ev-cast-empty">{npcRow ? '목록에 없는 이름을 더하거나 이름표를 여기로 끌어 오기' : '아래에서 인물을 골라 더하기'}</li>}
              </ul>
            </div>
          ))}
          <div className="ev-edit-add">
            <CharacterPicker value="" onChange={(slug) => slug && addCharacter(slug)} ariaLabel="관련 인물 더하기" />
          </div>
          <div className="ev-edit-add">
            <input type="text" value={npc} placeholder="목록에 없는 이름 (NPC 줄에 더함)" onChange={(e) => setNpc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNpc() } }} />
            <button type="button" className="button" onClick={addNpc} disabled={!npc.trim()}>이름 더하기</button>
          </div>
        </div>
      </div>

      <div className="ev-row ev-edit-row">
        <span className="ev-row-label">{missionLabel}</span>
        <div className="ev-row-body ev-edit-stack">
          <textarea rows={rowsFor(form.missionAll)} value={form.missionAll} placeholder="전체 설명 (없으면 비워 두기)" aria-label={`${missionLabel} 전체 설명`} onChange={(e) => set({ missionAll: e.target.value })} />
          {missionPeople(form).map((p) => (
            <label key={p.name} className="ev-edit-sub">
              <span>{p.name}{p.missing && <small> (PC에 없음)</small>}</span>
              <span className="ev-edit-mission">
                <textarea rows={rowsFor(form.missions[p.name])} value={form.missions[p.name] || ''} placeholder={isShinobigami ? '공개 사명' : `이 인물의 ${missionLabel}`} onChange={(e) => set({ missions: { ...form.missions, [p.name]: e.target.value } })} />
                {isShinobigami && <textarea className="ev-edit-secret" rows={rowsFor(form.secrets[p.name])} value={form.secrets[p.name] || ''} placeholder="비밀 사명 (없으면 비워 두기)" aria-label={`${p.name} 비밀 사명`} onChange={(e) => set({ secrets: { ...form.secrets, [p.name]: e.target.value } })} />}
              </span>
            </label>
          ))}
          {form.cast.length === 0 && <span className="ev-row-empty">관련 인물을 더하면 인물마다 {missionLabel} 칸이 생깁니다.</span>}
        </div>
      </div>

      {textRow('도입', '사건이 어떻게 시작됐나')}

      <div className="ev-row ev-edit-row">
        <span className="ev-row-label">전개</span>
        <div className="ev-row-body ev-edit-stack">
          <textarea rows={rowsFor(form.dev)} value={form.dev} placeholder={isShinobigami ? '전체 요약 (없으면 비워 두기)' : '어떻게 흘러갔나'} aria-label="전개" onChange={(e) => set({ dev: e.target.value })} />
          {form.cycles.map((t, i) => (
            <label key={i} className="ev-edit-sub">
              <span>사이클 {i + 1}</span>
              <textarea rows={rowsFor(t)} value={t} placeholder="이 사이클에 있었던 일" onChange={(e) => set({ cycles: form.cycles.map((x, j) => (j === i ? e.target.value : x)) })} />
            </label>
          ))}
          {isShinobigami && (
            <div className="ev-edit-cycle-buttons">
              <button type="button" className="link-button" onClick={() => set({ cycles: [...form.cycles, ''] })}>+ 사이클 더하기</button>
              {form.cycles.length > 0 && <button type="button" className="link-button" onClick={() => set({ cycles: form.cycles.slice(0, -1) })}>마지막 사이클 빼기</button>}
            </div>
          )}
        </div>
      </div>

      {textRow('결말', '어떻게 끝났나 (클라이맥스, 후일담)')}

      <div className="char-edit-bar">
        <span className="char-edit-bar-note">사건 편집 · {values['이름'] || title}</span>
        {error && <span className="form-error" role="alert">{error}</span>}
        <button type="button" className="button" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="button primary" onClick={save} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  )
}

// 세계 역사 편집 (진만): 이름 칸과 글 상자 하나. 글은 쓴 그대로(줄바꿈·빈 줄·줄 앞 빈칸·'- ' 점·링크) 저장하고 그대로 보여 준다.
export function HistoryEditor({ title, values, nameOf, onCancel, onSaved }) {
  const [name, setName] = useState(values['이름'] || '')
  const [text, setText] = useState(values['글'] || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    const fields = { 이름: cleanName(name), 글: text.replace(/\r/g, '').replace(/\s+$/, '') }
    const problem = nameProblem(fields['이름'], title, nameOf)
    if (problem) return setError(problem)
    if (fields['글'].length > 4000) return setError('글은 4000자까지 적을 수 있습니다.')
    const changed = Object.keys(fields).filter((k) => fields[k] !== (values[k] || ''))
    if (changed.length === 0) return onCancel()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('save_event_edit', { p_event_title: title, p_fields: fields, p_changed_keys: changed })
    setBusy(false)
    if (err) {
      console.warn('[HistoryEditor] 저장하지 못했어요:', err)
      return setError(friendlyError(err))
    }
    onSaved()
  }

  return (
    <div className="ev-rest ev-editor">
      <div className="ev-row ev-edit-row">
        <label className="ev-row-label" htmlFor="ev-history-name">이름</label>
        <div className="ev-row-body">
          <input id="ev-history-name" type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <div className="ev-row ev-edit-row">
        <label className="ev-row-label" htmlFor="ev-history-text">글</label>
        <div className="ev-row-body">
          <textarea id="ev-history-text" className="ev-history-text" rows={Math.max(6, text.split('\n').length + 1)} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </div>
      <div className="char-edit-bar">
        <span className="char-edit-bar-note">세계 역사 편집 · 쓴 그대로 보입니다</span>
        {error && <span className="form-error" role="alert">{error}</span>}
        <button type="button" className="button" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="button primary" onClick={save} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  )
}

// 편집 모드 맨 아래 [이 사건 지우기] (진만). 지운 사건은 정리 전까지 관리 화면에서 되살릴 수 있다.
export function RemoveEvent({ title, name }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    if (!window.confirm(`'${name}' 사건을 지울까요?\n사이트에서 바로 사라지고, 정리 전까지 관리 화면에서 되살릴 수 있습니다.`)) return
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('remove_event', { p_title: title })
    setBusy(false)
    if (err) {
      console.warn('[RemoveEvent] 사건을 지우지 못했어요:', err)
      return setError(friendlyError(err))
    }
    window.location.hash = '#/events'
    window.location.reload()
  }
  return (
    <section className="char-remove" aria-label="사건 지우기">
      <button type="button" className="link-button char-remove-button" onClick={remove} disabled={busy}>{busy ? '지우는 중…' : '이 사건 지우기'}</button>
      <p className="muted char-remove-note">지운 사건은 정리 전까지 관리 화면에서 되살릴 수 있습니다.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}

const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '')

// 지운 사건(정리 전) 목록과 [되살리기] (관리 화면)
export function RemovedEvents() {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  if (removedEvents.length === 0) return null
  async function restore(ev) {
    setBusy(ev.title)
    setError('')
    const { error: err } = await supabase.rpc('restore_event', { p_title: ev.title })
    setBusy('')
    if (err) {
      console.warn('[RemovedEvents] 되살리지 못했어요:', err)
      return setError(/already_filed/.test(err.message || '') ? '이미 파일에서 지운 사건이라 되살릴 수 없습니다.' : friendlyError(err))
    }
    window.location.hash = `#/events?s=${encodeURIComponent(ev.title)}`
    window.location.reload()
  }
  return (
    <div>
      <ul className="removed-list">
        {removedEvents.map((ev) => (
          <li key={ev.title}>
            <strong>{ev.title}</strong>
            <span className="muted">{ev.kind === 'history' ? '세계 역사' : '세션 사건'} · {when(ev.removedAt)}에 {ev.nickname}님이 지움{ev.siteCreated ? ' · 사이트에서 만든 사건' : ''}</span>
            <button type="button" className="link-button" onClick={() => restore(ev)} disabled={Boolean(busy)}>{busy === ev.title ? '되살리는 중…' : '되살리기'}</button>
          </li>
        ))}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}

// 관련 인물 이름표를 끌어서 순서 바꾸기 (2026-12-21). 줄이 바뀌며 놓이는 이름표라 가로·세로 모두 따라간다.
// 포인터가 다른 이름표 위에 오면 그 자리로, 다른 줄(PC/NPC)의 빈 곳에 오면 그 줄 끝으로 옮긴다. 폰(손가락)에서도 된다.
// list의 항목은 npc(참/거짓)를 가진다. item(i)는 이름표 li에, group(npc)는 줄 ul에 단다.
function useChipDrag(list, onReorder) {
  const dragRef = useRef(null)
  const [draggingIndex, setDraggingIndex] = useState(-1)
  const listRef = useRef(list)
  listRef.current = list

  // 끄는 이름표를 포인터 자리에 둔다: 제자리(transform 없는 자리)에서 포인터까지 거리만큼 옮긴다
  const follow = () => {
    const d = dragRef.current
    if (!d?.el || !d.moved) return
    d.el.style.transform = ''
    const r = d.el.getBoundingClientRect()
    d.el.style.transform = `translate(${d.x - d.grabX - r.left}px, ${d.y - d.grabY - r.top}px)`
  }
  useLayoutEffect(() => { follow() }, [list])

  const inside = (el, x, y) => {
    const r = el.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  const move = (e) => {
    const d = dragRef.current
    if (!d) return
    d.x = e.clientX
    d.y = e.clientY
    if (!d.moved && Math.hypot(d.x - d.startX, d.y - d.startY) < 4) return
    if (!d.moved) {
      d.moved = true
      setDraggingIndex(d.index)
      document.body.style.userSelect = 'none'
    }
    const cur = listRef.current
    const item = cur[d.index]
    let to = -1
    let npc = item.npc
    const over = [...d.root.querySelectorAll('[data-drag-i]')].find((el) => el !== d.el && inside(el, d.x, d.y))
    if (over) {
      to = Number(over.dataset.dragI)
      npc = cur[to]?.npc ?? npc
    } else {
      const row = [...d.root.querySelectorAll('[data-drag-group]')].find((el) => inside(el, d.x, d.y))
      if (row && (row.dataset.dragGroup === 'npc') !== item.npc) {
        npc = row.dataset.dragGroup === 'npc'
        to = cur.length - 1
      }
    }
    if (to < 0 || (to === d.index && npc === item.npc)) {
      follow()
      return
    }
    const next = [...cur]
    next.splice(d.index, 1)
    next.splice(to, 0, { ...item, npc })
    d.index = to
    setDraggingIndex(to)
    onReorder(next)
  }
  const stop = () => {
    const d = dragRef.current
    if (!d) return
    dragRef.current = null
    setDraggingIndex(-1)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    document.body.style.userSelect = ''
    if (d.el) d.el.style.transform = ''
  }
  const start = (e, index) => {
    if (e.button > 0 || e.target.closest('button')) return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const root = el.closest('.ev-edit-cast') || el.parentElement
    dragRef.current = { index, el, root, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top, moved: false }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const item = (index) => ({
    'data-drag-i': index,
    onPointerDown: (e) => start(e, index),
    className: index === draggingIndex ? 'is-dragging' : undefined,
  })
  const group = (npc) => ({ 'data-drag-group': npc ? 'npc' : 'pc' })
  return { item, group }
}
