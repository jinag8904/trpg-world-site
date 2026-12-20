import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import world, { unique, shortNameOf } from '../lib/world.js'
import CharacterCard from '../components/CharacterCard.jsx'
import NewCharacterDialog from '../components/NewCharacterDialog.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { groupList, schoolList, groupKeyOf, schoolKeyOf, subKeyOf } from '../lib/characterGroups.js'
import GroupManager from '../components/GroupDialog.jsx'

const ALL = '전체'

// 인물 페이지의 위쪽 탭(무리)과 닌자 유파 버튼은 src/lib/characterGroups.js. 편집 모드의 '목록 분류'로 고른 무리가 바로 반영된다.
const GROUPS = groupList()
const TABS = [{ id: 'all', key: null, label: ALL }, ...GROUPS]
const SCHOOLS = schoolList()

export default function CharactersPage() {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [creator, setCreator] = useState(ALL)

  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'all'
  const school = tab === 'ninja' && SCHOOLS.some((s) => s.id === params.get('ryu')) ? params.get('ryu') : null
  const schoolInfo = SCHOOLS.find((s) => s.id === school)
  // 본류: 하위 유파에 들지 않은 그 유파 인물. 창고에 따로 두지 않고 하위 유파가 있는 유파에 버튼으로만 보인다.
  const MAIN_ID = 'main'
  const sub = schoolInfo?.subs.some((x) => x.id === params.get('sub')) || (schoolInfo?.subs.length && params.get('sub') === MAIN_ID) ? params.get('sub') : null
  const subInfo = schoolInfo?.subs.find((x) => x.id === sub)
  const openTab = (id) => setParams(id === 'all' ? {} : { tab: id }, { replace: true })
  const openSchool = (id) => setParams(id ? { tab: 'ninja', ryu: id } : { tab: 'ninja' }, { replace: true })
  const openSub = (id) => setParams(id ? { tab: 'ninja', ryu: school, sub: id } : { tab: 'ninja', ryu: school }, { replace: true })
  const tabInfo = GROUPS.find((g) => g.id === tab)

  const creatorOptions = unique(world.characters.map((c) => c.creator))

  // 사이트에서 고친 칸(검증 전)을 덮은 인물들. 목록 분류·약칭이 바로 반영된다.
  const edited = useEditedCharacters()
  const groupIdOf = useMemo(() => {
    const idByKey = Object.fromEntries(GROUPS.map((g) => [g.key, g.id]))
    const m = new Map(edited.map((c) => [c.slug, idByKey[groupKeyOf(c, GROUPS)]]))
    return (c) => m.get(c.slug)
  }, [edited])
  const countOf = (id) => (id === 'all' ? edited.length : edited.filter((c) => groupIdOf(c) === id).length)
  // 무리 관리 창에 보일 유파·하위 유파 인원 (닌자 탭에 든 인물만 센다)
  const { schoolCounts, subCounts } = useMemo(() => {
    const sc = {}
    const sb = {}
    for (const c of edited) {
      if (groupIdOf(c) !== 'ninja') continue
      const k = schoolKeyOf(c, GROUPS)
      if (k) sc[k] = (sc[k] || 0) + 1
      const x = subKeyOf(c, GROUPS, SCHOOLS)
      if (x) sb[x] = (sb[x] || 0) + 1
    }
    return { schoolCounts: sc, subCounts: sb }
  }, [edited, groupIdOf])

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
    const cardName = new Map(edited.map((c) => [c.slug, shortNameOf(c)]))
    const nameOf = (c) => cardName.get(c.slug) || shortNameOf(c)
    return (a, b) => nameOf(a).localeCompare(nameOf(b), 'ko') || a.name.localeCompare(b.name, 'ko')
  }, [edited])

  const list = useMemo(() => {
    const q = query.trim()
    const key = schoolInfo?.key
    const subKey = subInfo?.key
    return edited.filter((c) => {
      if (tab !== 'all' && groupIdOf(c) !== tab) return false
      if (key && schoolKeyOf(c, GROUPS) !== key) return false
      if (subKey && subKeyOf(c, GROUPS, SCHOOLS) !== subKey) return false
      if (key && sub === MAIN_ID && subKeyOf(c, GROUPS, SCHOOLS)) return false
      if (q && !`${c.name} ${c.affiliation}`.includes(q)) return false
      if (creator !== ALL && c.creator !== creator) return false
      return true
    }).sort(byCardName)
  }, [query, creator, tab, schoolInfo, subInfo, sub, byCardName, edited, groupIdOf])

  return (
    <section className="page">
      <h1 className="page-title">인물</h1>

      <div className="char-tabs-bar">
      <div className="char-tabs" role="tablist" aria-label="인물 무리별로 보기">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'char-tab active' : 'char-tab'}
            onClick={() => openTab(t.id)}
          >
            {t.label} <span className="tab-count">{countOf(t.id)}</span>
          </button>
        ))}
      </div>
      <GroupManager counts={Object.fromEntries(GROUPS.map((g) => [g.id, countOf(g.id)]))} schoolCounts={schoolCounts} subCounts={subCounts} />
      </div>

      {tabInfo?.description && <p className="group-description">{tabInfo.description}</p>}

      {tab === 'ninja' && (
        <div className="chips school-chips" role="group" aria-label="유파로 거르기">
          {[{ id: null, label: ALL }, ...SCHOOLS].map((s) => (
            <button
              key={s.id || 'all'}
              type="button"
              aria-pressed={school === s.id}
              className={school === s.id ? 'chip chip-btn active' : 'chip chip-btn'}
              onClick={() => openSchool(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {schoolInfo?.description && <p className="group-description">{schoolInfo.description}</p>}
      {schoolInfo && schoolInfo.subs.length > 0 && (
        <div className="chips sub-school-chips" role="group" aria-label="하위 유파로 거르기">
          {[{ id: null, label: ALL }, { id: MAIN_ID, label: '본류' }, ...schoolInfo.subs].map((x) => (
            <button
              key={x.id || 'all'}
              type="button"
              aria-pressed={sub === x.id}
              className={sub === x.id ? 'chip chip-btn active' : 'chip chip-btn'}
              onClick={() => openSub(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      {subInfo?.description && <p className="group-description">{subInfo.description}</p>}

      <div className="list-toolbar">
        <input id="char-search" className="list-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·소속 찾기" aria-label="이름·소속 찾기" />
        <Select id="char-creator" label="창작자" value={creator} onChange={setCreator} options={creatorOptions} />
        <span className="list-count">{list.length}명</span>
        <NewCharacterDialog />
      </div>
      {list.length === 0 ? (
        <p className="muted">조건에 맞는 인물이 없습니다.</p>
      ) : (
        <div className="card-grid">
          {list.map((c) => (
            <CharacterCard key={c.slug} character={c} meta={metaOf(c)} />
          ))}
        </div>
      )}
    </section>
  )
}

function Select({ id, label, value, onChange, options }) {
  return (
    <select id={id} className="list-select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={ALL}>{label} {ALL}</option>
        {options.map((o) => (
          <option key={o} value={o}>{o.replace('[미정]', '미정')}</option>
        ))}
    </select>
  )
}
