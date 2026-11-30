import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import world, { colorForAffiliation, unique } from '../lib/world.js'
import CharacterCard from '../components/CharacterCard.jsx'

const ALL = '전체'

export default function CharactersPage() {
  const [query, setQuery] = useState('')
  // 홈의 세션 카드에서 ?session=이름 으로 들어오면 그 세션으로 걸러 둔다.
  const [params] = useSearchParams()
  const [session, setSession] = useState(params.get('session') || ALL)
  const [creator, setCreator] = useState(ALL)
  const [faction, setFaction] = useState(ALL)

  const sessionOptions = unique(world.characters.map((c) => c.session))
  const creatorOptions = unique(world.characters.map((c) => c.creator))
  const factionOf = (c) => colorForAffiliation(c.affiliation)?.key || '기타'
  const factionOptions = unique(world.characters.map(factionOf))

  const list = useMemo(() => {
    const q = query.trim()
    return world.characters.filter((c) => {
      if (q && !`${c.name} ${c.affiliation}`.includes(q)) return false
      if (session !== ALL && !c.session.startsWith(session)) return false
      if (creator !== ALL && c.creator !== creator) return false
      if (faction !== ALL && factionOf(c) !== faction) return false
      return true
    })
  }, [query, session, creator, faction])

  return (
    <section className="page">
      <h1 className="page-title">인물</h1>
      <p className="muted">카드를 누르면 그 인물의 이야기로 들어가요. 색 테두리는 소속 세력이에요.</p>

      <div className="filters">
        <label className="field">
          <span>이름·소속 찾기</span>
          <input id="char-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예: 신쥬, 하스바" />
        </label>
        <Select id="char-session" label="세션" value={session} onChange={setSession} options={sessionOptions} />
        <Select id="char-creator" label="창작자" value={creator} onChange={setCreator} options={creatorOptions} />
        <Select id="char-faction" label="세력" value={faction} onChange={setFaction} options={factionOptions} />
      </div>

      <p className="result-count">{list.length}명</p>
      {list.length === 0 ? (
        <p className="muted">조건에 맞는 인물이 없어요. 거르기를 풀어 보세요.</p>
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
