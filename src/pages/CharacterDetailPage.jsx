import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import FactionBadge from '../components/FactionBadge.jsx'
import RelationGraph from '../components/RelationGraph.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'

const TABS = [
  { id: 'profile', label: '프로필' },
  { id: 'relations', label: '관계' },
  { id: 'history', label: '과거·사건' },
]

// 프로필 탭에서 빼는 칸: 관계·과거·사건은 자기 탭이 있고, 닮은 사람은 사이트에 보이지 않게 한다.
const NOT_IN_PROFILE = ['관계', '과거·사건', '닮은 사람']

// 칸 안에 [미정]만 있으면 '아직 빈칸'으로 보여 준다.
const isEmpty = (md) => !md || md.replace(/^\s*-\s*/gm, '').replace(/\s+/g, '') === '[미정]'

// 링크 뒤 '#제목'으로 들어왔을 때 그 제목이 있는 탭을 연다.
function tabForSection(section) {
  if (!section) return null
  if (section === '관계') return 'relations'
  if (section === '과거·사건') return 'history'
  return 'profile'
}

export default function CharacterDetailPage() {
  const { slug } = useParams()
  const [params, setParams] = useSearchParams()
  const character = characterBySlug(slug)
  const file = `characters/${slug}.md`
  const tab = params.get('tab') || tabForSection(params.get('s')) || 'profile'

  const graph = useMemo(() => (character ? egoGraph(character) : null), [character])

  if (!character || !world.files[file]) {
    console.warn(`[CharacterDetailPage] 인물을 찾지 못했어요: ${slug}`)
    return (
      <section className="page">
        <h1 className="page-title">이 인물은 아직 기록에 없어요</h1>
        <Link to="/characters">인물 목록으로</Link>
      </section>
    )
  }

  const hit = colorForAffiliation(character.affiliation)
  const style = hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : undefined
  const blanks = world.blanks.find((b) => b.slug === slug)
  const sectionOf = (title) => (character.sections || []).find((s) => s.title === title)
  const profileSections = (character.sections || []).filter((s) => !NOT_IN_PROFILE.includes(s.title))

  const openTab = (id) => setParams(id === 'profile' ? {} : { tab: id }, { replace: true })

  return (
    <ThreadProvider pageFile={file}>
    <section className="page character" style={style}>
      <p className="eyebrow"><Link to="/characters">인물</Link></p>
      <header className={hit ? 'char-hero has-color' : 'char-hero'}>
        <h1 className="page-title">{world.files[file].title}</h1>
        {character.intro && <Markdown sourceFile={file} className="char-intro">{character.intro}</Markdown>}
        <div className="char-tags">
          <FactionBadge text={character.affiliation} />
          <span className="tag">세션 · {character.session.replace('[미정]', '미정')}</span>
          <span className="tag">창작자 · {character.creator.replace('[미정]', '미정')}</span>
        </div>
      </header>

      <div className="char-tabs" role="tablist" aria-label="인물 정보 나누어 보기">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? 'char-tab active' : 'char-tab'}
            onClick={() => openTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-profile" aria-labelledby="tab-profile">
          {character.themes?.length > 0 && <Themes themes={character.themes} />}
          {character.fields?.length > 0 && (
            <dl className="char-fields">
              {character.fields.map((f) => (
                <div key={f.key} className="char-field">
                  <dt>{f.key}</dt>
                  <dd><Markdown sourceFile={file} className="inline">{f.value}</Markdown></dd>
                </div>
              ))}
            </dl>
          )}
          {profileSections.map((s) => (
            <Section key={s.title} title={s.title} markdown={s.markdown} file={file} character={character} />
          ))}
          {profileSections.length === 0 && !character.fields?.length && <p className="muted">아직 적힌 프로필이 없어요.</p>}
        </div>
      )}

      {tab === 'relations' && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-relations" aria-labelledby="tab-relations">
          {graph && graph.nodes.length > 1 ? (
            <RelationGraph key={slug} graph={graph} compact />
          ) : (
            <p className="muted">관계도로 그릴 만큼 이어진 인물이 아직 없어요.</p>
          )}
          <Section title="관계" markdown={sectionOf('관계')?.markdown} file={file} character={character} />
        </div>
      )}

      {tab === 'history' && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-history" aria-labelledby="tab-history">
          <Section title="과거·사건" markdown={sectionOf('과거·사건')?.markdown} file={file} character={character} />
        </div>
      )}

      {blanks && (
        <aside className="panel blank-panel">
          <h2 className="panel-title">이 인물의 빈칸 {blanks.items.length}개</h2>
          <p className="muted">아직 정해지지 않은 부분이에요. 설정 채우기에서 의견을 낼 수 있어요.</p>
          <Link className="button" to={`/questions?s=${encodeURIComponent(character.name)}`}>설정 채우기에서 보기</Link>
        </aside>
      )}
      <OrphanThreads known={(character.sections || []).map((s) => s.title)} />
    </section>
    </ThreadProvider>
  )
}

function Section({ title, markdown, file, character }) {
  const empty = isEmpty(markdown)
  return (
    <section className={empty ? "char-section threaded empty" : "char-section threaded"} data-thread-section={title}>
      <div className="char-section-head">
        <h2 id={`s-${title}`}>{title}</h2>
        {character && <SectionThread sectionTitle={title} targetLabel={`인물 · ${character.name} · ${title}`} characterSlug={character.slug} />}
      </div>
      {empty ? <p className="muted">아직 빈칸이에요.</p> : <Markdown sourceFile={file}>{markdown}</Markdown>}
    </section>
  )
}

// 테마곡: 유튜브 링크면 바로 재생할 수 있게, 아니면 링크로 보여 준다.
function Themes({ themes }) {
  return (
    <section className="char-section">
      <h2 id="s-테마">테마</h2>
      <div className="themes">
        {themes.map((t) =>
          t.videoId ? (
            <figure key={t.url} className="theme">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${t.videoId}`}
                title={`테마: ${t.title}`}
                loading="lazy"
                allow="encrypted-media; picture-in-picture"
                allowFullScreen
              />
              <figcaption>{t.title}</figcaption>
            </figure>
          ) : (
            <a key={t.url} href={t.url} target="_blank" rel="noreferrer">{t.title}</a>
          ),
        )}
      </div>
    </section>
  )
}

// 이 인물과 바로 이어진 인물만 모은 작은 관계도. 이 인물 쪽에서 적은 설명을 먼저 쓰고, 없으면 상대 쪽 설명을 쓴다.
function egoGraph(center) {
  const nodeOf = (c, isCenter = false) => ({
    id: c.slug,
    label: c.name,
    shape: 'person',
    center: isCenter,
    colors: colorForAffiliation(c.affiliation)?.colors,
  })
  const nodes = new Map([[center.slug, nodeOf(center, true)]])
  const edges = new Map()
  const add = (other, label) => {
    if (!other) return
    if (!nodes.has(other.slug)) nodes.set(other.slug, nodeOf(other))
    if (!edges.has(other.slug)) edges.set(other.slug, { id: `e-${other.slug}`, source: center.slug, target: other.slug, label })
  }
  for (const r of center.relations || []) add(characterBySlug(r.target), r.label)
  for (const c of world.characters) {
    if (c.slug === center.slug) continue
    const r = (c.relations || []).find((x) => x.target === center.slug)
    if (r) add(c, r.label ? `(${c.name} 쪽에서) ${r.label}` : '')
  }
  return { groups: [], nodes: [...nodes.values()], edges: [...edges.values()] }
}
