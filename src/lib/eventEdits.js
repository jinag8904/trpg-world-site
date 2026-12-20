import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import world from './world.js'

// 세션 사건의 여덟 칸 (timeline.md의 칸 이름 그대로. supabase/event_edits.sql과 같게 둔다)
export const EVENT_FIELDS = ['출처', '요약', '장소', '관련 인물', '사명', '도입', '전개', '결말']
// 편집 기록에 쌓이는 칸 전체: 이름(모든 사건) + 여덟 칸(세션 사건) + 글(세계 역사의 글 전체). supabase/site_events.sql의 event_field_keys()와 같게 둔다.
export const EDIT_KEYS = ['이름', ...EVENT_FIELDS, '글']
export const SESSION_KEYS = ['이름', ...EVENT_FIELDS]
// 화면에 보이는 칸 이름: 사명 칸은 시노비가미 사건이 아니면 '목적'으로 보인다(파일 칸 이름은 그대로 '사명')
export const fieldLabel = (key, source) => (key === '사명' && !/시노비가미/.test(source || '') ? '목적' : key)

// 칸 값(파일 모양 글): 첫 줄은 "- 칸 이름:" 뒤의 글, 다음 줄부터는 아래 줄("- …", 더 들여 쓴 "  - …")
// 사건 본문 → { 칸 이름: 칸 값 }
export function fieldsOf(markdown) {
  const out = {}
  let cur = null
  for (const line of String(markdown || '').split('\n')) {
    const m = /^- ([^:[\]()]{1,24}):\s*(.*)$/.exec(line)
    if (m) {
      cur = m[1].trim()
      out[cur] = [m[2].trim()]
    } else if (cur && /^\s+\S/.test(line)) {
      out[cur].push(line.replace(/^ {2}/, '').trimEnd())
    } else if (line.trim()) {
      cur = null
    }
  }
  return Object.fromEntries(EVENT_FIELDS.map((k) => [k, (out[k] || ['']).join('\n').trim()]))
}

// 칸 값 → { head: 첫 줄, children: 아래 줄들 }
// 칸 값은 앞뒤 빈칸을 잘라 저장하므로, 첫 줄이 비어 있던 칸은 첫 아래 줄("- …")이 맨 앞에 온다. 그 줄은 첫 줄이 아니라 아래 줄로 본다.
export function splitValue(value) {
  const lines = String(value || '').split('\n')
  if (/^- /.test(lines[0])) lines.unshift('')
  const [head = '', ...children] = lines
  return { head: head.trim(), children: children.filter((l) => l.trim()) }
}

// 관련 인물 칸 값 → { pc, npc, rest } (2026-12-21)
// 첫 줄은 PC(쉼표로 나눈 이름·링크), 바로 아래 "- NPC: …" 줄은 NPC, 나머지 아래 줄은 rest에 그대로 둔다.
const NPC_LINE = /^-\s*NPC:\s*(.*)$/
export function splitCast(value) {
  const { head, children } = splitValue(value)
  let npc = ''
  const rest = []
  for (const l of children) {
    const m = NPC_LINE.exec(l.trim())
    if (m && !npc) npc = m[1].trim()
    else rest.push(l)
  }
  return { pc: head, npc, rest }
}

// 사명 칸 값 → { head, free, people }
// "- 이름: 사명" 줄은 그 인물의 (공개) 사명, 바로 아래 "  - 비밀: …" 줄은 그 인물의 비밀 사명.
// 나머지 줄(이름 없는 줄, 인물 줄 아래 다른 줄)은 free에 그대로 둔다.
const PERSON_LINE = /^- ([^:]+):\s*(.*)$/
const SECRET_LINE = /^\s+- 비밀:\s*(.*)$/
export function splitMissions(value) {
  const { head, children } = splitValue(value)
  const people = []
  const free = []
  let last = null
  for (const l of children) {
    const s = SECRET_LINE.exec(l)
    if (s && last) {
      last.secret = s[1].trim()
      continue
    }
    const m = PERSON_LINE.exec(l)
    const name = m && m[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()
    if (m && name.length <= 30) {
      last = { label: m[1].trim(), name, text: m[2].trim(), secret: '' }
      people.push(last)
    } else {
      if (!/^\s/.test(l)) last = null
      free.push(l)
    }
  }
  return { head, free, people }
}

// 사건 편집 기록 전체를 불러온다. (사건 페이지와 관리 화면에서 쓴다)
export function useEventEdits() {
  const [rows, setRows] = useState([])

  const reload = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('event_edits').select('*').order('created_at', { ascending: false })
    if (error) {
      console.warn('[eventEdits] 사건 편집 기록을 불러오지 못했어요:', error)
      return
    }
    setRows(data || [])
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const byTitle = useMemo(() => {
    const out = {}
    for (const r of rows) (out[r.event_title] ||= []).push(r)
    return out
  }, [rows])

  return { rows, byTitle, reload }
}

// 검증 전 수정: 마지막으로 검증한 뒤에 바뀐 칸들만 마지막 기록의 값으로 덮는다. (characterEdits의 같은 처리와 맞춘다)
export function overridesOf(history) {
  const latest = history?.[0]
  if (!latest || latest.verified_at) return {}
  const keys = new Set()
  for (const row of history) {
    if (row.verified_at) break
    for (const k of row.changed_keys || []) keys.add(k)
  }
  const out = {}
  for (const k of keys) if (EDIT_KEYS.includes(k) && typeof latest.fields?.[k] === 'string') out[k] = latest.fields[k]
  return out
}

// 파일 값: 여덟 칸 + 이름(처음 이름) + 글(사건 글 전체. 세계 역사에서 쓴다)
export function baseValues(title) {
  const md = world.events.find((e) => e.title === title)?.markdown || ''
  return { ...fieldsOf(md), 이름: title, 글: md }
}

// 사건 하나: 지금 칸 값(파일 값 + 검증 전 수정)과 점을 붙일 칸
export function editedEvent(title, history) {
  const base = baseValues(title)
  const overrides = overridesOf(history)
  const values = { ...base, ...overrides }
  if (!String(values['이름'] || '').trim()) values['이름'] = title
  const dotKeys = new Set(Object.keys(overrides).filter((k) => (overrides[k] || '') !== (base[k] || '')))
  return { values, dotKeys }
}
