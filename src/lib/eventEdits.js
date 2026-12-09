import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import world from './world.js'

// 세션 사건의 여덟 칸 (timeline.md의 칸 이름 그대로. supabase/event_edits.sql과 같게 둔다)
export const EVENT_FIELDS = ['출처', '요약', '장소', '관련 인물', '사명', '도입', '전개', '결말']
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
export function splitValue(value) {
  const [head = '', ...children] = String(value || '').split('\n')
  return { head: head.trim(), children: children.filter((l) => l.trim()) }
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
function overridesOf(history) {
  const latest = history?.[0]
  if (!latest || latest.verified_at) return {}
  const keys = new Set()
  for (const row of history) {
    if (row.verified_at) break
    for (const k of row.changed_keys || []) keys.add(k)
  }
  const out = {}
  for (const k of keys) if (EVENT_FIELDS.includes(k) && typeof latest.fields?.[k] === 'string') out[k] = latest.fields[k]
  return out
}

// 사건 하나: 지금 칸 값(파일 값 + 검증 전 수정)과 점을 붙일 칸
export function editedEvent(title, history) {
  const event = world.events.find((e) => e.title === title)
  const base = fieldsOf(event?.markdown)
  const overrides = overridesOf(history)
  const values = { ...base, ...overrides }
  const dotKeys = new Set(Object.keys(overrides).filter((k) => (overrides[k] || '') !== (base[k] || '')))
  return { values, dotKeys }
}
