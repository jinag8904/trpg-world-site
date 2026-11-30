import { Link, useParams } from 'react-router-dom'
import world, { bodyOf, characterBySlug, colorForAffiliation } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import FactionBadge from '../components/FactionBadge.jsx'

export default function CharacterDetailPage() {
  const { slug } = useParams()
  const character = characterBySlug(slug)
  const file = `characters/${slug}.md`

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

  return (
    <section className="page character" style={style}>
      <p className="eyebrow"><Link to="/characters">인물</Link></p>
      <header className={hit ? 'char-hero has-color' : 'char-hero'}>
        <h1 className="page-title">{world.files[file].title}</h1>
        <div className="char-tags">
          <FactionBadge text={character.affiliation} />
          <span className="tag">세션 · {character.session.replace('[미정]', '미정')}</span>
          <span className="tag">창작자 · {character.creator.replace('[미정]', '미정')}</span>
        </div>
      </header>
      <article className="panel prose">
        <Markdown sourceFile={file}>{bodyOf(file)}</Markdown>
      </article>
      {blanks && (
        <aside className="panel blank-panel">
          <h2 className="panel-title">이 인물의 빈칸 {blanks.items.length}개</h2>
          <p className="muted">아직 정해지지 않은 부분이에요. 질문함에서 의견을 낼 수 있게 될 거예요.</p>
          <Link className="button" to={`/questions?s=${encodeURIComponent(character.name)}`}>질문함에서 보기</Link>
        </aside>
      )}
    </section>
  )
}
