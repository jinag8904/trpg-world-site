import { useSyncExternalStore } from 'react'
import { supabase } from './supabase.js'
import settings from '../data/settings.json'

// 정보를 다 채운 인물 표시. 은색(basic) = 기본 칸을 다 채움, 금색(all) = 기본 칸과 긴 칸까지 다 채움.
// 기준 칸은 설정 파일(settings.json)의 completeBasicFields·completeAllFields에서 읽는다.
// 사이트에는 진이 프로필에서 승인한 인물에게만 붙인다(창고 character_badges, supabase/character_badges.sql).
// 보이는 단계 = 승인한 단계와 자동 판정 중 낮은 쪽. 승인한 뒤 칸이 비면 그동안은 숨겨진다.
const list = (v) => (Array.isArray(v) ? v : [])
const BASIC_FIELDS = list(settings.completeBasicFields)
const ALL_FIELDS = list(settings.completeAllFields)

// 칸이 채워졌는지: 비어 있지 않고 [미정]이 남아 있지 않다.
const filled = (v) => {
  const s = String(v ?? '').trim()
  return Boolean(s) && !s.includes('[미정]')
}

// 자동 판정: 'all'(금색) · 'basic'(은색) · null.
// values: 그 인물의 칸 값. 사이트 편집 모드로 고친 값(검증 전)을 덮은 값을 넘기면 바로 반영된다. 없으면 파일 값을 쓴다.
export function completenessOf(character, values = character?.editable) {
  if (!character || !values || BASIC_FIELDS.length === 0) return null
  if (!BASIC_FIELDS.every((k) => filled(values[k]))) return null
  if (ALL_FIELDS.length > 0 && ALL_FIELDS.every((k) => filled(values[k]))) return 'all'
  return 'basic'
}

export const COMPLETE_LABELS = { basic: '기본 정보 완성', all: '모든 정보 완성' }
const RANK = { basic: 1, all: 2 }

// 사이트에 보일 단계: 승인한 단계(approved)와 자동 판정(auto) 중 낮은 쪽. 승인하지 않았으면 null.
export function shownLevelOf(approved, auto) {
  if (!RANK[approved] || !RANK[auto]) return null
  return RANK[approved] <= RANK[auto] ? approved : auto
}

// ── 승인 목록 (창고에서 한 번 불러와 모든 카드·프로필이 같이 쓴다) ──
let state = { bySlug: {}, loaded: false }
const listeners = new Set()
let loading = null
const emit = () => listeners.forEach((fn) => fn())

function load() {
  if (!supabase) return Promise.resolve()
  loading = supabase.from('character_badges').select('slug, level').then(({ data, error }) => {
    if (error) {
      console.warn('[completeness] 완성 표시 승인 목록을 불러오지 못했어요:', error.message)
      state = { ...state, loaded: true }
    } else {
      const bySlug = {}
      for (const row of data || []) if (row?.slug && RANK[row.level]) bySlug[row.slug] = row.level
      state = { bySlug, loaded: true }
    }
    emit()
  })
  return loading
}

function subscribe(fn) {
  listeners.add(fn)
  if (!loading) load()
  return () => listeners.delete(fn)
}
const snapshot = () => state

// 승인 목록: { bySlug: { 인물 slug: 'basic' | 'all' }, loaded }
export function useCompleteBadges() {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

// 승인 바꾸기(진만). level: 'basic' · 'all' · null(승인 거두기). 성공하면 목록을 다시 불러온다.
export async function setCompleteBadge(slug, level) {
  if (!supabase || !slug) return { error: '창고에 연결되지 않았어요.' }
  const { error } = level
    ? await supabase.from('character_badges').upsert({ slug, level, approved_at: new Date().toISOString() })
    : await supabase.from('character_badges').delete().eq('slug', slug)
  if (error) {
    console.warn('[completeness] 완성 표시를 바꾸지 못했어요:', error.message)
    return { error: error.message }
  }
  await load()
  return {}
}
