import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, characterForLabel, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import FactionBadge from '../components/FactionBadge.jsx'
import RelationGraph, { RelationLegend } from '../components/RelationGraph.jsx'
import SectionThread, { ThreadProvider, OrphanThreads } from '../components/SectionThread.jsx'
import { characterGroups, QuestionCard } from './QuestionsPage.jsx'
import { supabase } from '../lib/supabase.js'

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
  const relationText = useMemo(() => (character ? relationTexts(character) : null), [character])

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
            // 관계 글은 아래에 한꺼번에 늘어놓지 않고, 관계도에서 사람을 누르면 그 사람과의 글만 옆에 보여 준다.
            <section className="char-section threaded" data-thread-section="관계">
              <div className="char-section-head">
                <h2 id="s-관계">관계</h2>
                <SectionThread sectionTitle="관계" targetLabel={`인물 · ${character.name} · 관계`} characterSlug={character.slug} />
              </div>
              <RelationLegend />
              <RelationGraph
                key={slug}
                graph={graph}
                compact
                detailFor={(id) => {
                  const t = relationText.bySlug.get(id)
                  if (!t) return null
                  return (
                    <div className="graph-detail">
                      {t.from && <p className="muted">{t.from} 쪽에서 적은 관계예요.</p>}
                      {t.blocks.map((b, i) => <RelationParts key={i} parts={b.parts} file={t.file} />)}
                    </div>
                  )
                }}
                idle={
                  relationText.others.length > 0 && (
                    <div className="graph-detail">
                      <h3 className="graph-side-subtitle">그 밖의 관계</h3>
                      {relationText.others.map((b, i) => (
                        <div key={i} className="rel-other">
                          {b.parts.length > 0 && <Markdown sourceFile={file} className="inline rel-other-head">{b.head}</Markdown>}
                          <RelationParts parts={b.parts.length ? b.parts : [{ kind: null, text: b.head }]} file={file} />
                        </div>
                      ))}
                    </div>
                  )
                }
              />
            </section>
          ) : (
            <Section title="관계" markdown={sectionOf('관계')?.markdown} file={file} character={character} />
          )}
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
          <p className="muted">아직 정해지지 않은 부분이에요.</p>
          <BlankQuestions slug={character.slug} />
        </aside>
      )}
      <OrphanThreads known={(character.sections || []).map((s) => s.title)} />
    </section>
    </ThreadProvider>
  )
}

// 이 인물의 빈칸 질문과 답변 칸. 설정 채우기 페이지와 같은 질문 카드를 쓴다.
function BlankQuestions({ slug }) {
  const group = characterGroups.find((g) => g.slug === slug)
  const [answers, setAnswers] = useState({})

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('answers')
      .select('id, question_key, nickname, body, status, user_id, character_slug, created_at')
      .eq('character_slug', slug)
      .order('created_at')
    if (error) {
      console.warn('[BlankQuestions] 답변을 불러오지 못했어요:', error)
      return
    }
    const grouped = {}
    for (const a of data || []) (grouped[a.question_key] ||= []).push(a)
    setAnswers(grouped)
  }, [slug])

  useEffect(() => {
    load()
  }, [load])

  if (!group) return null
  return (
    <div className="q-list">
      {group.questions.map((q) => (
        <QuestionCard key={q.key} q={q} characterSlug={slug} answers={answers[q.key]} onSubmitted={load} />
      ))}
    </div>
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

// 관계 칸을 맨 앞 '- ' 줄 단위 덩어리로 나눈다. 하위 줄(들여쓴 줄)은 위 덩어리에 붙는다.
// head: 맨 윗줄(상대 이름 등), parts: 하위 줄을 "접점:"·"생각:" 머리말로 나눈 것.
function relationBlocks(markdown) {
  const blocks = []
  for (const line of String(markdown || '').split('\n')) {
    if (/^- /.test(line)) blocks.push([line])
    else if (blocks.length && line.trim()) blocks[blocks.length - 1].push(line)
  }
  return blocks.map((lines) => {
    const parts = []
    for (const raw of lines.slice(1)) {
      const m = /^ {2}- (?:(접점|생각):\s*)?(.*)$/.exec(raw)
      if (m) parts.push({ kind: m[1] || null, text: m[2] })
      else if (parts.length) parts[parts.length - 1].text += ' ' + raw.trim()
    }
    return {
      head: lines[0].replace(/^- /, ''),
      parts,
      // 첫 줄에서 같은 폴더의 인물 파일 링크를 찾는다.
      slug: [...lines[0].matchAll(/\]\(([^)/#]+)\.md/g)].map((m) => decodeURIComponent(m[1])).find((s) => characterBySlug(s)) || null,
    }
  })
}

// 옆 칸에 보일 덩어리. 하위 줄이 없으면(옛 모양) 맨 윗줄을 그대로 보여 준다.
const shownBlock = (b) => ({ parts: b.parts.length ? b.parts : [{ kind: null, text: b.head }] })

// 관계도에서 사람을 눌렀을 때 보여 줄 글. 이 인물 파일의 글을 먼저 쓰고, 없으면 상대 파일에서 이 인물에 대해 적은 글을 쓴다.
// others: 인물 파일이 없는 관계(가족, 여러 사람 등). 아무도 누르지 않았을 때 보여 준다.
function relationTexts(center) {
  const bySlug = new Map()
  const others = []
  const own = (center.sections || []).find((s) => s.title === '관계')?.markdown
  for (const b of relationBlocks(own)) {
    if (!b.slug) others.push(b)
    else if (bySlug.has(b.slug)) bySlug.get(b.slug).blocks.push(shownBlock(b))
    else bySlug.set(b.slug, { blocks: [shownBlock(b)], file: `characters/${center.slug}.md` })
  }
  for (const c of world.characters) {
    if (c.slug === center.slug || bySlug.has(c.slug)) continue
    const md = (c.sections || []).find((s) => s.title === '관계')?.markdown
    const hits = relationBlocks(md).filter((b) => b.slug === center.slug)
    if (hits.length) bySlug.set(c.slug, { blocks: hits.map(shownBlock), file: `characters/${c.slug}.md`, from: c.name })
  }
  return { bySlug, others }
}

// 접점·생각을 이름표가 달린 칸으로 나눠 보여 준다. 머리말이 없는 줄은 이름표 없이 보여 준다.
function RelationParts({ parts, file }) {
  return (
    <div className="rel-parts">
      {parts.map((p, i) => (
        <div key={i} className={p.kind === '생각' ? 'rel-part think' : p.kind === '접점' ? 'rel-part meet' : 'rel-part'}>
          {p.kind && <span className="rel-part-label">{p.kind === '접점' ? '접점' : '생각'}</span>}
          <Markdown sourceFile={file} className="inline">{p.text}</Markdown>
        </div>
      ))}
    </div>
  )
}

// 전체 관계도(README)의 인물 사이 선을 모두 모은 목록. 방향·색·점선·이름을 그대로 가진다.
// 인물 파일이 없는 사람 칸(예: 후시미 아메)은 'x:이름'을 id로 쓰고, 이름은 extraPeople에 둔다.
let mapEdgeCache = null
const extraPeople = new Map()
function mapEdges() {
  if (mapEdgeCache) return mapEdgeCache
  mapEdgeCache = []
  ;(world.relationMaps || []).forEach((map, m) => {
    const slugOf = new Map(
      map.graph.nodes.map((n) => {
        const slug = characterForLabel(n.label)?.slug
        if (slug || n.shape !== 'person') return [n.id, slug]
        const id = `x:${n.label}`
        extraPeople.set(id, n.label)
        return [n.id, id]
      }),
    )
    map.graph.edges.forEach((e, i) => {
      const source = slugOf.get(e.source)
      const target = slugOf.get(e.target)
      if (!source || !target) return
      mapEdgeCache.push({ id: `m${m}-${i}`, source, target, label: e.label, color: e.color, dashed: e.dashed, directed: e.directed })
    })
  })
  return mapEdgeCache
}

// 이 인물과 바로 이어진 인물만 모은 작은 관계도. 전체 관계도와 같이 방향마다 화살표 하나씩 그린다.
// 전체 관계도에 선이 없는 두 사람만 인물 파일의 관계로 화살표를 긋는다(적은 쪽 → 상대).
function egoGraph(center) {
  const nodeOf = (c, isCenter = false) => ({
    id: c.slug,
    label: c.name,
    shape: 'person',
    center: isCenter,
    colors: colorForAffiliation(c.affiliation)?.colors,
  })
  const nodes = new Map([[center.slug, nodeOf(center, true)]])
  const edges = []
  const linked = new Set()
  const touch = (other) => {
    if (!nodes.has(other.slug)) nodes.set(other.slug, nodeOf(other))
  }
  for (const e of mapEdges()) {
    if (e.source !== center.slug && e.target !== center.slug) continue
    const otherId = e.source === center.slug ? e.target : e.source
    const other = characterBySlug(otherId) || (extraPeople.has(otherId) ? { slug: otherId, name: extraPeople.get(otherId) } : null)
    if (!other || other.slug === center.slug) continue
    touch(other)
    linked.add(other.slug)
    edges.push(e)
  }
  const ids = new Set()
  const addFromFile = (from, to, label) => {
    const other = from.slug === center.slug ? to : from
    if (!other || linked.has(other.slug)) return
    const id = `f-${from.slug}-${to.slug}`
    if (ids.has(id)) return
    ids.add(id)
    touch(other)
    edges.push({ id, source: from.slug, target: to.slug, label, directed: true })
  }
  for (const r of center.relations || []) addFromFile(center, characterBySlug(r.target), r.label)
  for (const c of world.characters) {
    if (c.slug === center.slug) continue
    const r = (c.relations || []).find((x) => x.target === center.slug)
    if (r) addFromFile(c, center, r.label)
  }
  return { groups: [], nodes: [...nodes.values()], edges }
}
