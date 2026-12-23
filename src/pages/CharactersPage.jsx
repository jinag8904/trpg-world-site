import { useSearchParams } from 'react-router-dom'
import CharacterCard from '../components/CharacterCard.jsx'
import CharacterFilters from '../components/CharacterFilters.jsx'
import NewCharacterDialog from '../components/NewCharacterDialog.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { GROUPS, useCharacterFilters } from '../lib/characterFilters.js'
import GroupManager from '../components/GroupDialog.jsx'

export default function CharactersPage() {
  const [params, setParams] = useSearchParams()
  // 사이트에서 고친 칸(검증 전)을 덮은 인물들. 목록 분류·약칭이 바로 반영된다.
  const edited = useEditedCharacters()
  const filters = useCharacterFilters(edited, Object.fromEntries(params), (where) => setParams(where, { replace: true }))
  const { list, metaOf, countOf, schoolCounts, subCounts } = filters

  return (
    <section className="page">
      <h1 className="page-title">인물</h1>
      <CharacterFilters
        filters={filters}
        tabsExtra={<GroupManager counts={Object.fromEntries(GROUPS.map((g) => [g.id, countOf(g.id)]))} schoolCounts={schoolCounts} subCounts={subCounts} />}
        toolbarExtra={<NewCharacterDialog />}
      />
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
