import { supabase } from './supabase.js'

// 인물 목록의 무리(위쪽 탭)와 닌자 유파 (supabase/character_groups.sql).
// 인물은 위에서부터 먼저 맞는 무리 하나에만 든다. 편집 모드의 '목록 분류' 칸에 고른 무리가 있으면 그것이 먼저다.
// 무리는 처음 이름(key)으로 찾는다. 보이는 이름(label)은 사이트에서 바꿀 수 있다.

export const LIST_SEP = ' · '
const LOAD_TIMEOUT_MS = 4000

// 처음부터 있던 무리. id는 주소(?tab=)에 쓰는 이름. match: 표(characters/_index.md 공개 소속)로 나눌 때의 규칙.
// 인물 목록 표의 '목록 분류' 칸(c.listGroup)이나 사이트에서 고른 목록 분류가 있으면 그것이 먼저다. (아곤 탭은 2026-12-15에 뺐다)
// '시스템상'은 사실상 무소속이지만 규칙상 유파가 있는 닌자(나루세·치즈루·이츠와리)다.
const BUILTIN = [
  { key: '닌자', id: 'ninja', match: (c) => /닌자 세력|시스템상/.test(c.affiliation || '') },
  { key: '이능력자', id: 'esper', match: (c) => (c.affiliation || '').includes('사신 연합') },
  { key: '도사', id: 'dosa', match: (c) => (c.affiliation || '').includes('도사') },
]
export const OTHER_KEY = '그 밖'
export const BACKGROUND_KEY = '배경 인물'
const OTHER = { key: OTHER_KEY, id: 'other' }
// 배경 인물(이야기에 다시 나오지 않는 인물)은 다른 무리에 넣지 않고 이 탭에만 모은다.
const BACKGROUND = { key: BACKGROUND_KEY, id: 'background' }
export const BUILTIN_KEYS = [...BUILTIN, OTHER, BACKGROUND].map((g) => g.key)

// 닌자 탭 안의 유파 버튼. key: 소속 글에서 찾을 말
export const SCHOOLS = [
  { id: 'hirasaka', label: '히라사카', key: '히라사카' },
  { id: 'hasuba', label: '하스바', key: '하스바' },
  { id: 'otogi', label: '오토기', key: '오토기' },
  { id: 'kurama', label: '쿠라마', key: '쿠라마' },
  { id: 'hagure', label: '하구레모노', key: '하구레모노' },
  { id: 'oni', label: '오니의 혈통', key: '오니의 혈통' },
]

// 창고에서 읽은 무리·하위 유파 줄 (처음 화면을 그리기 전에 한 번)
let rows = []

export async function loadCharacterGroups() {
  if (!supabase) return
  let res
  try {
    res = await Promise.race([
      supabase.from('character_groups').select('key, label, description, parent, builtin, user_id, nickname, created_at, updated_at, removed_at, filed_at').order('created_at'),
      new Promise((resolve) => setTimeout(() => resolve(null), LOAD_TIMEOUT_MS)),
    ])
  } catch (err) {
    console.warn('[characterGroups] 창고를 읽지 못해 처음부터 있던 무리만 보여 줘요:', err)
    return
  }
  if (!res) {
    console.warn('[characterGroups] 창고가 늦게 답해서 처음부터 있던 무리만 보여 줘요.')
    return
  }
  if (res.error) {
    if (res.error.code !== 'PGRST205') console.warn('[characterGroups] 무리를 불러오지 못했어요:', res.error)
    return
  }
  rows = (res.data || []).filter((r) => r.key && r.label)
}

const builtinRow = (key) => rows.find((r) => r.key === key && r.builtin)
const affiliationHas = (word) => (c) => (c.affiliation || '').includes(word)

// 화면에 쓸 무리 목록: [{ key, id, label, description, builtin, ownerId, match }] (그 밖·배경 인물은 맨 뒤)
export function groupList() {
  const withRow = (g) => ({ ...g, label: builtinRow(g.key)?.label || g.key, description: builtinRow(g.key)?.description || '', builtin: true })
  const customs = rows
    .filter((r) => !r.builtin && !r.removed_at && !r.parent && !BUILTIN_KEYS.includes(r.key))
    .map((r) => ({ key: r.key, id: `g-${r.key}`, label: r.label, description: r.description || '', builtin: false, ownerId: r.user_id, match: affiliationHas(r.key) }))
  return [...BUILTIN.map(withRow), ...customs, ...[OTHER, BACKGROUND].map(withRow)]
}

// 닌자 유파와 하위 유파: [{ key, id, label, description, subs: [{ key, id, label, description, ownerId, parent }] }]
export function schoolList() {
  return SCHOOLS.map((s) => ({
    ...s,
    description: builtinRow(s.key)?.description || '',
    subs: rows
      .filter((r) => r.parent === s.key && !r.builtin && !r.removed_at)
      .map((r) => ({ key: r.key, id: `s-${r.key}`, label: r.label, description: r.description || '', ownerId: r.user_id, parent: s.key })),
  }))
}

// 관리 화면·정리용: 확인 전 줄 (새 무리·하위 유파, 바뀐 이름·설명, 지운 것)
export const unfiledGroups = () => rows.filter((r) => !r.filed_at)

// '목록 분류' 값 "닌자 · 하스바 · 츠바노미 조" → { group, school, sub }
export function parseListValue(value) {
  const [group = '', school = '', sub = ''] = String(value || '').split(LIST_SEP).map((s) => s.trim())
  return { group, school, sub }
}
export const writeListValue = (group, school, sub) => [group, group && school, group && school && sub].filter(Boolean).join(LIST_SEP)

// 표로 나눈 자리 ('목록 분류'를 보지 않는다. 편집 칸의 처음 값과 정리 때 비교에 쓴다)
export function defaultGroupKey(c, groups = groupList()) {
  if (c.background) return BACKGROUND_KEY
  return groups.find((g) => g.match && g.match(c))?.key || OTHER_KEY
}
export function defaultSchoolKey(c) {
  return SCHOOLS.find((s) => (c.affiliation || '').includes(s.key))?.key || ''
}
export function defaultSubKey(c, schools = schoolList()) {
  const school = schools.find((s) => s.key === defaultSchoolKey(c))
  return school?.subs.find((x) => (c.affiliation || '').includes(x.key))?.key || ''
}

// 목록 분류에 고른 무리가 지금 있는지 (지운 무리면 표로 나눈다)
const picked = (c, groups) => {
  const v = parseListValue(c.listGroup)
  return v.group && groups.some((g) => g.key === v.group) ? v : null
}
// 인물이 든 무리 key
export function groupKeyOf(c, groups = groupList()) {
  return picked(c, groups)?.group || defaultGroupKey(c, groups)
}
// 닌자 유파 key ('' = 없음)
export function schoolKeyOf(c, groups = groupList()) {
  const v = picked(c, groups)
  if (!v) return defaultSchoolKey(c)
  return v.group === '닌자' && SCHOOLS.some((s) => s.key === v.school) ? v.school : ''
}
// 하위 유파 key ('' = 없음)
export function subKeyOf(c, groups = groupList(), schools = schoolList()) {
  const v = picked(c, groups)
  if (!v) return defaultSubKey(c, schools)
  const school = v.group === '닌자' ? schools.find((s) => s.key === v.school) : null
  return school?.subs.some((x) => x.key === v.sub) ? v.sub : ''
}
