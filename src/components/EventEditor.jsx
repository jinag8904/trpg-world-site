import { useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import world, { characterBySlug } from '../lib/world.js'
import { EVENT_FIELDS, fieldLabel, splitValue, splitMissions } from '../lib/eventEdits.js'
import CharacterPicker from './CharacterPicker.jsx'

// 사건 편집 (진만): 서식을 몰라도 쓸 수 있게 칸마다 알맞은 입력을 보여 주고,
// 저장할 때 timeline.md에 그대로 옮겨 적을 수 있는 모양(파일 모양 글)으로 바꾼다.
// - 글 칸: 줄마다 한 줄. 첫 줄이 칸의 첫 문장, 다음 줄부터는 아래 줄. 줄 앞에 띄어쓰기 두 칸을 넣으면 한 단계 더 안쪽.
// - 관련 인물: 인물 고르기 + 이름 직접 더하기(NPC)
// - 사명: 관련 인물마다 한 칸 (시노비가미면 공개 사명 칸 + 비밀 사명 칸)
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
  const form = {}
  for (const k of TEXT_KEYS) {
    const { head, children } = splitValue(values[k])
    form[k] = toText(head, children)
  }
  // 관련 인물: "[이름](characters/파일.md), 이름, …"
  form.cast = splitValue(values['관련 인물']).head.split(/,\s*/).map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = NAME_LINK.exec(t)
    const c = m && characterBySlug(m[2])
    return c ? { name: c.name, slug: c.slug } : { name: stripLinks(t), slug: null }
  })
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
  const out = {}
  for (const k of TEXT_KEYS) out[k] = restoreLinks(join(fromText(form[k])), linksOf(values[k]))
  out['관련 인물'] = form.cast.map((c) => (c.slug ? `[${c.name}](characters/${c.slug}.md)` : c.name)).join(', ')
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

// 사명 칸을 보여 줄 사람: 관련 인물 + 관련 인물에서 빠졌지만 사명이 적혀 있는 사람
function missionPeople(form) {
  const people = [...form.cast]
  for (const name of new Set([...Object.keys(form.missions), ...Object.keys(form.secrets)])) {
    const written = (form.missions[name] || '').trim() || (form.secrets[name] || '').trim()
    if (!people.some((p) => p.name === name) && written) people.push({ name, slug: null, missing: true })
  }
  return people
}

const rowsFor = (text) => Math.max(2, String(text || '').split('\n').length + 1)

export default function EventEditor({ title, values, onCancel, onSaved }) {
  const [form, setForm] = useState(() => toForm(values))
  const [initial] = useState(() => toValues(toForm(values), values))
  const [npc, setNpc] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const addCharacter = (slug) => {
    const c = characterBySlug(slug)
    if (!c || form.cast.some((p) => p.slug === slug)) return
    set({ cast: [...form.cast, { name: c.name, slug: c.slug }] })
  }
  const addNpc = () => {
    const name = npc.replace(/[,[\]()]/g, '').trim()
    if (!name || form.cast.some((p) => p.name === name)) return
    set({ cast: [...form.cast, { name, slug: null }] })
    setNpc('')
  }
  const removeCast = (i) => set({ cast: form.cast.filter((_, j) => j !== i) })
  const isShinobigami = /시노비가미/.test(form['출처']) || form.cycles.length > 0
  const missionLabel = fieldLabel('사명', form['출처'])

  async function save() {
    const next = toValues(form, values)
    // 입력 칸을 건드리지 않은 칸은 원래 글을 그대로 둔다 (줄 모양만 달라 바뀐 것으로 잡히지 않게)
    const fields = Object.fromEntries(EVENT_FIELDS.map((k) => [k, next[k] === initial[k] ? values[k] || '' : next[k]]))
    const changed = EVENT_FIELDS.filter((k) => fields[k] !== (values[k] || ''))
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
      <p className="ev-edit-help">줄을 바꾸면 아래 줄로 들어갑니다. 줄 앞에 띄어쓰기 두 칸을 넣으면 한 단계 더 안쪽으로 들어갑니다. 비워 두면 "비어 있음"으로 보입니다.</p>
      {textRow('출처', '예: 시노비가미')}
      {textRow('요약', '이 사건을 한 줄로')}
      {textRow('장소', '어디서 일어났나')}

      <div className="ev-row ev-edit-row">
        <span className="ev-row-label">관련 인물</span>
        <div className="ev-row-body ev-edit-cast">
          {form.cast.length > 0 && (
            <ul className="ev-cast">
              {form.cast.map((p, i) => (
                <li key={`${p.slug || p.name}`}>
                  <span className={p.slug ? 'ev-chip' : 'ev-chip plain'}>
                    {p.name}
                    <button type="button" className="ev-chip-x" aria-label={`${p.name} 빼기`} onClick={() => removeCast(i)}>✕</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="ev-edit-add">
            <CharacterPicker value="" onChange={(slug) => slug && addCharacter(slug)} ariaLabel="관련 인물 더하기" />
          </div>
          <div className="ev-edit-add">
            <input type="text" value={npc} placeholder="목록에 없는 이름 (NPC 등)" onChange={(e) => setNpc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNpc() } }} />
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
              <span>{p.name}{p.missing && <small> (관련 인물에 없음)</small>}</span>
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
        <span className="char-edit-bar-note">사건 편집 · {world.events.some((e) => e.title === title) ? title : ''}</span>
        {error && <span className="form-error" role="alert">{error}</span>}
        <button type="button" className="button" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="button primary" onClick={save} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  )
}
