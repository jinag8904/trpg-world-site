import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import world, { unique, shortNameOf } from '../lib/world.js'
import CharacterCard from '../components/CharacterCard.jsx'
import NewCharacterDialog from '../components/NewCharacterDialog.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'

const ALL = '전체'

// 인물 페이지의 위쪽 탭(큰 무리). match: 이 무리에 드는 인물인지. 위에서부터 먼저 맞는 무리 하나에만 든다.
// '시스템상'은 사실상 무소속이지만 규칙상 유파가 있는 닌자(나루세·치즈루·이츠와리)다.
const GROUPS = [
  { id: 'ninja', label: '닌자', match: (c) => /닌자 세력|시스템상/.test(c.affiliation || '') },
  { id: 'esper', label: '이능력자', match: (c) => (c.affiliation || '').includes('사신 연합') },
  { id: 'dosa', label: '도사', match: (c) => (c.affiliation || '').includes('도사') },
  { id: 'agon', label: '아곤', match: (c) => c.session === '아곤' },
]
const OTHER = { id: 'other', label: '그 밖' }
// 배경 인물(이야기에 다시 나오지 않는 인물)은 다른 무리에 넣지 않고 이 탭에만 모은다.
const BACKGROUND = { id: 'background', label: '배경 인물' }
const TABS = [{ id: 'all', label: ALL }, ...GROUPS, OTHER, BACKGROUND]

// 닌자 탭 안의 유파 버튼. key: 소속 글에서 찾을 말
const SCHOOLS = [
  { id: 'hirasaka', label: '히라사카', key: '히라사카' },
  { id: 'hasuba', label: '하스바', key: '하스바' },
  { id: 'otogi', label: '오토기', key: '오토기' },
  { id: 'kurama', label: '쿠라마', key: '쿠라마' },
  { id: 'hagure', label: '하구레모노', key: '하구레모노' },
  { id: 'oni', label: '오니의 혈통', key: '오니의 혈통' },
]

const groupOf = (c) => (c.background ? BACKGROUND.id : GROUPS.find((g) => g.match(c))?.id || OTHER.id)

export default function CharactersPage() {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [creator, setCreator] = useState(ALL)

  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'all'
  const school = tab === 'ninja' && SCHOOLS.some((s) => s.id === params.get('ryu')) ? params.get('ryu') : null
  const openTab = (id) => setParams(id === 'all' ? {} : { tab: id }, { replace: true })
  const openSchool = (id) => setParams(id ? { tab: 'ninja', ryu: id } : { tab: 'ninja' }, { replace: true })

  const creatorOptions = unique(world.characters.map((c) => c.creator))
  const countOf = (id) => (id === 'all' ? world.characters.length : world.characters.filter((c) => groupOf(c) === id).length)

  // 카드에 보이는 이름(약칭) 가나다순. 사이트에서 고친 약칭(검증 전)도 바로 따른다. 약칭이 같으면 풀네임으로 가른다.
  const edited = useEditedCharacters()
  const byCardName = useMemo(() => {
    const cardName = new Map(edited.map((c) => [c.slug, shortNameOf(c)]))
    const nameOf = (c) => cardName.get(c.slug) || shortNameOf(c)
    return (a, b) => nameOf(a).localeCompare(nameOf(b), 'ko') || a.name.localeCompare(b.name, 'ko')
  }, [edited])

  const list = useMemo(() => {
    const q = query.trim()
    const key = SCHOOLS.find((s) => s.id === school)?.key
    return world.characters.filter((c) => {
      if (tab !== 'all' && groupOf(c) !== tab) return false
      if (key && !(c.affiliation || '').includes(key)) return false
      if (q && !`${c.name} ${c.affiliation}`.includes(q)) return false
      if (creator !== ALL && c.creator !== creator) return false
      return true
    }).sort(byCardName)
  }, [query, creator, tab, school, byCardName])

  return (
    <section className="page">
      <h1 className="page-title" data-wm="CHARACTERS">인물</h1>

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

      <div className="filters">
        <label className="field">
          <span>이름·소속 찾기</span>
          <input id="char-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예: 신쥬, 하스바" />
        </label>
        <Select id="char-creator" label="창작자" value={creator} onChange={setCreator} options={creatorOptions} />
        <NewCharacterDialog />
      </div>

      <p className="result-count">{list.length}명</p>
      {list.length === 0 ? (
        <p className="muted">조건에 맞는 인물이 없습니다. 거르기를 풀어 보세요.</p>
      ) : (
        <div className="card-grid">
          {list.map((c) => (
            <CharacterCard key={c.slug} character={c} />
          ))}
        </div>
      )}
    </section>
  )
}

function Select({ id, label, value, onChange, options }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={ALL}>{ALL}</option>
        {options.map((o) => (
          <option key={o} value={o}>{o.replace('[미정]', '미정')}</option>
        ))}
      </select>
    </label>
  )
}
