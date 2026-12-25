import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { imageSrc, centerOnFace } from '../lib/world.js'
import { friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import WorldcupComments from '../components/WorldcupComments.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { SIZES, TOPICS, useWorldcupTopics, candidatesOf, filterLabel, newGame, pairOf, pick, champion, roundLabel, gameLabel, saveVote, loadMyVote, saveMatch, removeMatch, matchesSent, loadRanking, loadWinRates, deleteTopic, RANKING_TOP } from '../lib/worldcup.js'

// 이상형 월드컵 한 주제: 강 고르기 → 대결 → 우승. 순위는 시작 화면과 우승 화면에 나온다.
export default function WorldcupPage() {
  const { topic: topicId } = useParams()
  const { topics } = useWorldcupTopics()
  const topic = TOPICS.find((t) => t.id === topicId) || topics?.find((t) => t.id === topicId)
  if (!topic && topics === undefined) return <section className="page"><p className="muted">불러오는 중…</p></section>
  if (!topic) {
    return (
      <section className="page">
        <h1 className="page-title">{topics === null ? '주제를 불러오지 못했습니다' : '없는 주제입니다'}</h1>
        <p className="quiz-back"><Link to="/worldcup">← 월드컵 목록</Link></p>
      </section>
    )
  }
  return <Worldcup key={topic.id} topic={topic} />
}

function Worldcup({ topic }) {
  const characters = useEditedCharacters()
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])
  const candidates = useMemo(() => candidatesOf(topic, characters).map((c) => c.slug), [topic, characters])
  // 고를 때마다 상태를 쌓아 두어 되돌릴 수 있게 한다. 비어 있으면 시작 전.
  const [steps, setSteps] = useState([])
  const game = steps.at(-1)
  const winner = game && champion(game)

  // 전에 끝까지 한 적이 있으면 시작 화면에서도 그 1위로 댓글을 남길 수 있다
  const [myVote, setMyVote] = useState(null)
  const started = Boolean(game)
  useEffect(() => {
    if (started) return undefined
    let alive = true
    loadMyVote(topic.id).then((slug) => alive && setMyVote(slug))
    return () => { alive = false }
  }, [topic.id, started])

  const gameId = useRef(null)
  const start = (size) => {
    gameId.current = crypto.randomUUID()
    setSteps([newGame(candidates, size)])
  }
  // 대결은 고를 때마다 저장하고, 뒤로가기를 하면 그 대결을 뺀다
  const choose = (slug) => {
    const next = pick(game, slug)
    saveMatch(topic.id, next.matches.at(-1))
    setSteps([...steps, next])
  }
  const undo = () => {
    removeMatch(topic.id, game.matches.at(-1))
    setSteps(steps.slice(0, -1))
  }

  return (
    <section className="page worldcup">
      <p className="quiz-back"><Link to="/worldcup">← 월드컵 목록</Link></p>
      <h1 className="worldcup-title">{topic.label}</h1>
      {!game && filterLabel(topic) && <p className="worldcup-filter">후보: {filterLabel(topic)}</p>}
      {!game && candidates.length < 2 && <p className="muted">지금은 이 조건에 맞는 인물이 부족합니다.</p>}
      {!game && candidates.length >= 2 && <SizePicker count={candidates.length} onStart={start} />}
      {!game && <Ranking topic={topic.id} bySlug={bySlug} />}
      {!game && <WorldcupComments topic={topic.id} winner={bySlug.get(myVote) || null} bySlug={bySlug} />}
      {!game && topic.created_at && <DeleteTopic topic={topic} />}
      {game && !winner && <Match game={game} bySlug={bySlug} onChoose={choose} onUndo={steps.length > 1 ? undo : null} />}
      {winner && <Result key={winner} topic={topic.id} gameId={gameId.current} character={bySlug.get(winner)} bySlug={bySlug} onUndo={undo} onRestart={() => setSteps([])} />}
    </section>
  )
}

// 친구가 만든 주제 지우기. 만든 사람과 관리자에게만 보이고, 잘못 누르지 않게 시작 화면 맨 아래에 둔다.
function DeleteTopic({ topic }) {
  const { userId, isAdmin } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  if (!isAdmin && !(userId && userId === topic.user_id)) return null

  async function remove() {
    if (!window.confirm(`'${topic.label}' 주제를 지울까요?\n우승·승률 기록도 함께 지워지고 되돌릴 수 없습니다.`)) return
    setError('')
    const { error: err } = await deleteTopic(topic.id)
    if (err) return setError(friendlyError(err))
    navigate('/worldcup', { replace: true })
  }

  return (
    <div className="worldcup-delete">
      <button type="button" className="link-button" onClick={remove}>이 주제 지우기</button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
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

function Result({ topic, gameId, character, bySlug, onUndo, onRestart }) {
  // 우승 인물과 마지막 대결까지 저장한 뒤에 순위를 불러와야 이번 결과까지 보인다
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    let alive = true
    Promise.all([saveVote(topic, character.slug, gameId), matchesSent()]).then(() => alive && setSaved(true))
    return () => { alive = false }
  }, [topic, gameId, character.slug])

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
    {saved && <WorldcupComments topic={topic} winner={character} bySlug={bySlug} />}
    </>
  )
}

const RANKINGS = [
  { id: 'wins', label: '우승', load: loadRanking, empty: '아직 기록이 없습니다.', score: (r) => `우승 ${r.wins}번` },
  { id: 'rate', label: '승률', load: loadWinRates, empty: '아직 기록이 부족합니다.', score: (r) => `${Math.round((r.wins / r.matches) * 100)}% · ${r.matches}번 중 ${r.wins}번` },
]

// 우승이 많은 순과 승률이 높은 순. 지워져서 없는 인물은 건너뛴다.
function Ranking({ topic, bySlug }) {
  const [tab, setTab] = useState(RANKINGS[0].id)
  const [loaded, setLoaded] = useState({})
  const [open, setOpen] = useState(false) // 전체 보기
  useEffect(() => {
    let alive = true
    for (const { id, load } of RANKINGS) load(topic).then((list) => alive && setLoaded((all) => ({ ...all, [id]: list })))
    return () => { alive = false }
  }, [topic])

  const { empty, score } = RANKINGS.find((r) => r.id === tab)
  const rows = loaded[tab]
  const all = (rows || []).filter((r) => bySlug.has(r.character_slug))
  const shown = open ? all : all.slice(0, RANKING_TOP)
  return (
    <section className="worldcup-ranking">
      <h2 className="quiz-sub-title">순위</h2>
      <div className="char-tabs" role="tablist" aria-label="순위 종류">
        {RANKINGS.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={tab === r.id} className={tab === r.id ? 'char-tab active' : 'char-tab'} onClick={() => setTab(r.id)}>{r.label}</button>
        ))}
      </div>
      {rows === undefined && <p className="muted">불러오는 중…</p>}
      {rows === null && <p className="muted">순위를 불러오지 못했습니다.</p>}
      {rows && shown.length === 0 && <p className="muted">{empty}</p>}
      {shown.length > 0 && (
        <ol className={open ? 'quiz-ranking-list is-open' : 'quiz-ranking-list'} tabIndex={open ? 0 : undefined} aria-label={RANKINGS.find((r) => r.id === tab).label + ' 순위'}>
          {shown.map((r) => (
            <li key={r.character_slug}>
              <span className="quiz-ranking-place">{r.place}</span>
              <Link className="quiz-ranking-name" to={`/characters/${r.character_slug}`}>{bySlug.get(r.character_slug).name}</Link>
              <span className="quiz-ranking-score">{score(r)}</span>
            </li>
          ))}
        </ol>
      )}
      {all.length > RANKING_TOP && (
        <button type="button" className="link-button worldcup-ranking-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : `전체 보기 ${all.length}명`}</button>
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
