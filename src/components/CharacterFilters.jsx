import { ALL, MAIN_ID, SCHOOLS, TABS } from '../lib/characterFilters.js'

// 인물 거르기 화면: 무리 탭, 유파 버튼, 찾기 줄. filters는 useCharacterFilters의 결과.
// idPrefix: 한 화면에 둘이 있어도 id가 겹치지 않게. tabsExtra·toolbarExtra: 탭 줄·찾기 줄 끝에 붙일 것
export default function CharacterFilters({ filters, idPrefix = 'char', tabsExtra, toolbarExtra }) {
  const { list, countOf, creatorOptions, query, setQuery, creator, setCreator, tab, tabInfo, openTab, school, schoolInfo, openSchool, sub, subInfo, openSub } = filters
  return (
    <>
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
      {tabsExtra}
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
        <input id={`${idPrefix}-search`} className="list-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·소속 찾기" aria-label="이름·소속 찾기" />
        <Select id={`${idPrefix}-creator`} label="창작자" value={creator} onChange={setCreator} options={creatorOptions} />
        <span className="list-count">{list.length}명</span>
        {toolbarExtra}
      </div>
    </>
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
