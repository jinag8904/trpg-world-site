import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { imageSrc, centerOnFace } from '../lib/world.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { SIZES, topicOf, newGame, pairOf, pick, champion, roundLabel, gameLabel, saveVote, loadRanking } from '../lib/worldcup.js'

// 이상형 월드컵 한 주제: 강 고르기 → 대결 → 우승. 순위는 시작 화면과 우승 화면에 나온다.
export default function WorldcupPage() {
  const { topic: topicId } = useParams()
  const topic = topicOf(topicId)
  if (!topic) {
    return (
      <section className="page">
        <h1 className="page-title">없는 주제입니다</h1>
        <p className="quiz-back"><Link to="/worldcup">← 월드컵 목록</Link></p>
      </section>
    )
  }
  return <Worldcup key={topic.id} topic={topic} />
}

function Worldcup({ topic }) {
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])
  // 고를 때마다 상태를 쌓아 두어 되돌릴 수 있게 한다. 비어 있으면 시작 전.
  const [steps, setSteps] = useState([])
  const game = steps.at(-1)
  const winner = game && champion(game)

  const start = (size) => setSteps([newGame([...bySlug.keys()], size)])
  const choose = (slug) => setSteps((list) => [...list, pick(list.at(-1), slug)])
  const undo = () => setSteps((list) => list.slice(0, -1))

  return (
    <section className="page worldcup">
      <p className="quiz-back"><Link to="/worldcup">← 월드컵 목록</Link></p>
      <h1 className="worldcup-title">{topic.label}</h1>
      {!game && <SizePicker count={bySlug.size} onStart={start} />}
      {!game && <Ranking topic={topic.id} bySlug={bySlug} />}
      {game && !winner && <Match game={game} bySlug={bySlug} onChoose={choose} onUndo={steps.length > 1 ? undo : null} />}
      {winner && <Result key={winner} topic={topic.id} character={bySlug.get(winner)} bySlug={bySlug} onUndo={undo} onRestart={() => setSteps([])} />}
    </section>
  )
}

function SizePicker({ count, onStart }) {
  return (
    <div className="quiz-counts">
      {SIZES.filter((n) => n === 'all' || n <= count).map((n) => (
        <button key={n} type="button" className="button" onClick={() => onStart(n)}>{n === 'all' ? `전원 ${count}명` : roundLabel(n)}</button>
      ))}
    </div>
  )
}

function Match({ game, bySlug, onChoose, onUndo }) {
  const pair = pairOf(game)
  const total = game.round.length / 2

  // 다음 대결의 그림을 미리 불러 둔다
  useEffect(() => {
    for (const slug of game.round.slice(game.index * 2 + 2, game.index * 2 + 4)) {
      const art = bySlug.get(slug)?.illustration
      if (art) new Image().src = imageSrc(art)
    }
  }, [game, bySlug])

  return (
    <>
      <div className="worldcup-status">
        <strong>{gameLabel(game)}</strong>
        {total > 1 && <span>{game.index + 1} / {total}</span>}
        {game.byes.length > 0 && <span>부전승 {game.byes.length}명</span>}
        <button type="button" className="link-button" onClick={onUndo || undefined} disabled={!onUndo}>↶ 뒤로가기</button>
      </div>
      <div className="worldcup-match">
        {pair.map((slug) => (
          <button key={slug} type="button" className="worldcup-pick" onClick={() => onChoose(slug)}>
            <Art character={bySlug.get(slug)} />
            <span className="worldcup-name">{bySlug.get(slug).name}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function Result({ topic, character, bySlug, onUndo, onRestart }) {
  // 우승 인물을 저장한 뒤에 순위를 불러와야 이번 결과까지 보인다
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    let alive = true
    saveVote(topic, character.slug).then(() => alive && setSaved(true))
    return () => { alive = false }
  }, [topic, character.slug])

  return (
    <>
    <div className="worldcup-result">
      <p className="worldcup-result-label">우승</p>
      <Art character={character} />
      <strong className="worldcup-name">{character.name}</strong>
      <div className="quiz-result-actions">
        <Link className="button primary" to={`/characters/${character.slug}`}>프로필 보기</Link>
        <button type="button" className="button" onClick={onRestart}>다시 하기</button>
        <button type="button" className="button" onClick={onUndo}>↶ 뒤로가기</button>
      </div>
    </div>
    {saved && <Ranking topic={topic} bySlug={bySlug} />}
    </>
  )
}

// 우승이 많은 순. 지워져서 없는 인물은 건너뛴다.
function Ranking({ topic, bySlug }) {
  const [rows, setRows] = useState(undefined)
  useEffect(() => {
    let alive = true
    loadRanking(topic).then((list) => alive && setRows(list))
    return () => { alive = false }
  }, [topic])

  const shown = (rows || []).filter((r) => bySlug.has(r.character_slug))
  return (
    <section className="worldcup-ranking">
      <h2 className="quiz-sub-title">순위</h2>
      {rows === undefined && <p className="muted">불러오는 중…</p>}
      {rows === null && <p className="muted">순위를 불러오지 못했습니다.</p>}
      {rows && shown.length === 0 && <p className="muted">아직 기록이 없습니다.</p>}
      {shown.length > 0 && (
        <ol className="quiz-ranking-list">
          {shown.map((r) => (
            <li key={r.character_slug}>
              <span className="quiz-ranking-place">{r.place}</span>
              <Link className="quiz-ranking-name" to={`/characters/${r.character_slug}`}>{bySlug.get(r.character_slug).name}</Link>
              <span className="quiz-ranking-score">우승 {r.wins}번</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

// 일러스트를 칸에 꽉 채우고 얼굴 자리를 가운데에 둔다(확대는 하지 않으려고 얼굴 틀 크기는 뺀다). 없으면 실루엣.
function Art({ character }) {
  const art = character.illustration || character.illustrationSmall
  const face = (character.illustrationFace || '').split(' ').slice(0, 2).join(' ')
  return (
    <span className={art ? 'worldcup-art' : 'worldcup-art is-placeholder'} aria-hidden="true">
      <img src={imageSrc(art || 'silhouette.svg')} alt="" onLoad={(e) => art && centerOnFace(e.currentTarget, face)} />
    </span>
  )
}
