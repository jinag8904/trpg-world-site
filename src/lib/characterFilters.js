import { useMemo, useState } from 'react'
import { unique, shortNameOf } from './world.js'
import { groupList, schoolList, groupKeyOf, schoolKeyOf, subKeyOf } from './characterGroups.js'

// 인물 거르기: 무리 탭, 닌자 유파·하위 유파, 이름·소속 찾기, 창작자.
// 인물 목록과 월드컵 주제 만들기(직접 고르기)가 함께 쓴다. 화면은 src/components/CharacterFilters.jsx
export const ALL = '전체'
// 본류: 하위 유파에 들지 않은 그 유파 인물. 창고에 따로 두지 않고 하위 유파가 있는 유파에 버튼으로만 보인다.
export const MAIN_ID = 'main'

// 위쪽 탭(무리)과 닌자 유파 버튼은 src/lib/characterGroups.js. 편집 모드의 '목록 분류'로 고른 무리가 바로 반영된다.
export const GROUPS = groupList()
export const TABS = [{ id: 'all', key: null, label: ALL }, ...GROUPS]
export const SCHOOLS = schoolList()

// characters: 거를 인물들. where: { tab, ryu, sub }와 setWhere는 쓰는 화면이 갖고 있다(인물 목록은 주소에 둔다).
export function useCharacterFilters(characters, where, setWhere) {
  const [query, setQuery] = useState('')
  const [creator, setCreator] = useState(ALL)

  const tab = TABS.some((t) => t.id === where.tab) ? where.tab : 'all'
  const school = tab === 'ninja' && SCHOOLS.some((s) => s.id === where.ryu) ? where.ryu : null
  const schoolInfo = SCHOOLS.find((s) => s.id === school)
  const sub = schoolInfo?.subs.some((x) => x.id === where.sub) || (schoolInfo?.subs.length && where.sub === MAIN_ID) ? where.sub : null
  const subInfo = schoolInfo?.subs.find((x) => x.id === sub)
  const openTab = (id) => setWhere(id === 'all' ? {} : { tab: id })
  const openSchool = (id) => setWhere(id ? { tab: 'ninja', ryu: id } : { tab: 'ninja' })
  const openSub = (id) => setWhere(id ? { tab: 'ninja', ryu: school, sub: id } : { tab: 'ninja', ryu: school })
  const tabInfo = GROUPS.find((g) => g.id === tab)
  const creatorOptions = useMemo(() => unique(characters.map((c) => c.creator)), [characters])

  const groupIdOf = useMemo(() => {
    const idByKey = Object.fromEntries(GROUPS.map((g) => [g.key, g.id]))
    const m = new Map(characters.map((c) => [c.slug, idByKey[groupKeyOf(c, GROUPS)]]))
    return (c) => m.get(c.slug)
  }, [characters])
  const countOf = (id) => (id === 'all' ? characters.length : characters.filter((c) => groupIdOf(c) === id).length)
  // 무리 관리 창에 보일 유파·하위 유파 인원 (닌자 탭에 든 인물만 센다)
  const { schoolCounts, subCounts } = useMemo(() => {
    const sc = {}
    const sb = {}
    for (const c of characters) {
      if (groupIdOf(c) !== 'ninja') continue
      const k = schoolKeyOf(c, GROUPS)
      if (k) sc[k] = (sc[k] || 0) + 1
      const x = subKeyOf(c, GROUPS, SCHOOLS)
      if (x) sb[x] = (sb[x] || 0) + 1
    }
    return { schoolCounts: sc, subCounts: sb }
  }, [characters, groupIdOf])

  // 카드 이름 아래 흐린 한 줄: 닌자는 하위 유파(없으면 유파), 그 밖은 무리 이름.
  const metaOf = useMemo(() => {
    const groupLabel = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]))
    const schoolLabel = Object.fromEntries(SCHOOLS.map((x) => [x.key, x.label]))
    const subLabel = Object.fromEntries(SCHOOLS.flatMap((x) => x.subs.map((y) => [y.key, y.label])))
    return (c) => {
      const g = groupIdOf(c)
      if (g === 'ninja') return subLabel[subKeyOf(c, GROUPS, SCHOOLS)] || schoolLabel[schoolKeyOf(c, GROUPS)] || groupLabel[g] || ''
      return groupLabel[g] || ''
    }
  }, [groupIdOf])

  // 카드에 보이는 이름(약칭) 가나다순. 약칭이 같으면 풀네임으로 가른다.
  const byCardName = useMemo(() => {
    const cardName = new Map(characters.map((c) => [c.slug, shortNameOf(c)]))
    const nameOf = (c) => cardName.get(c.slug) || shortNameOf(c)
    return (a, b) => nameOf(a).localeCompare(nameOf(b), 'ko') || a.name.localeCompare(b.name, 'ko')
  }, [characters])

  const list = useMemo(() => {
    const q = query.trim()
    const key = schoolInfo?.key
    const subKey = subInfo?.key
    return characters.filter((c) => {
      if (tab !== 'all' && groupIdOf(c) !== tab) return false
      if (key && schoolKeyOf(c, GROUPS) !== key) return false
      if (subKey && subKeyOf(c, GROUPS, SCHOOLS) !== subKey) return false
      if (key && sub === MAIN_ID && subKeyOf(c, GROUPS, SCHOOLS)) return false
      if (q && !`${c.name} ${c.affiliation}`.includes(q)) return false
      if (creator !== ALL && c.creator !== creator) return false
      return true
    }).sort(byCardName)
  }, [query, creator, tab, schoolInfo, subInfo, sub, byCardName, characters, groupIdOf])

  return {
    list, metaOf, countOf, schoolCounts, subCounts, creatorOptions,
    query, setQuery, creator, setCreator,
    tab, tabInfo, openTab, school, schoolInfo, openSchool, sub, subInfo, openSub,
  }
}
