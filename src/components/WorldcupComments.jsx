import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { imageSrc, centerOnFace } from '../lib/world.js'
import LikeButton from './LikeButton.jsx'
import { loadWorldcupComments, addWorldcupComment, updateWorldcupComment, deleteWorldcupComment, toggleWorldcupCommentLike } from '../lib/worldcup.js'
import {
  cooldownLeft, markCommented, savedNickname, rememberNickname,
  COMMENTS_PER_PAGE, COMMENT_MAX_LENGTH, NICKNAME_MAX_LENGTH,
} from '../lib/quizSocial.js'

// 월드컵 주제마다 댓글: 로그인 없이 누구나 쓴다. 쓴 사람이 뽑은 1위가 글에 붙는다. 새 글이 위.
// 내 글은 수정하고 지울 수 있고, 진은 모든 글을 지울 수 있다.
// winner: 이 사람이 뽑은 1위(방금 우승했거나 전에 뽑은 인물). 아직 끝까지 한 적이 없으면 null이고, 그때는 1위 없이 남는다.
export default function WorldcupComments({ topic, winner = null, bySlug }) {
  const pickOf = (row) => {
    const picked = bySlug.get(row.character_slug)
    return picked && <Link className="worldcup-comment-pick" to={`/characters/${picked.slug}`}><Pick character={picked} /></Link>
  }
  return (
    <CommentBoard
      target={topic}
      api={WORLDCUP_API}
      pickOf={pickOf}
      myPick={winner && <span className="worldcup-comment-pick"><Pick character={winner} /></span>}
      placeholder={winner ? `왜 ${withObject(winner.name)} 뽑았나요?` : '이 주제 어떻게 생각하나요?'}
    />
  )
}

const WORLDCUP_API = {
  load: loadWorldcupComments, add: addWorldcupComment, update: updateWorldcupComment, remove: deleteWorldcupComment, toggleLike: toggleWorldcupCommentLike,
}

// 댓글 칸. 월드컵과 밸런스 게임(BalanceComments)이 함께 쓴다.
// target: 댓글이 달리는 주제·질문의 id, api: { load, add, update, remove, toggleLike }
// pickOf(row): 글에 붙일 '쓴 사람이 고른 것', myPick: 쓰는 칸에 붙일 '내가 고른 것'
export function CommentBoard({ target, api, pickOf, myPick, placeholder }) {
  const { isAdmin } = useAuth()
  const [page, setPage] = useState(1)
  const [data, setData] = useState(undefined) // { rows, count }, 불러오지 못하면 null
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    api.load(target, page).then((d) => alive && setData(d))
    return () => { alive = false }
  }, [api, target, page, reload])

  const pages = data ? Math.max(1, Math.ceil(data.count / COMMENTS_PER_PAGE)) : 1

  const added = () => {
    setPage(1)
    setReload((n) => n + 1)
  }
  const remove = async (row) => {
    if (!window.confirm(`${row.nickname}의 댓글을 지울까요? 되돌릴 수 없습니다.`)) return
    if (!(await api.remove(row.id))) return window.alert('지우지 못했습니다. 잠시 뒤에 다시 해 주세요.')
    // 그 쪽의 마지막 글이었으면 앞쪽으로 옮긴다
    if (data.rows.length === 1 && page > 1) setPage(page - 1)
    else setReload((n) => n + 1)
  }

  return (
    <section className="quiz-comments worldcup-comments">
      <h2 className="quiz-sub-title">댓글{data ? ` ${data.count}` : ''}</h2>
      <CommentForm target={target} add={api.add} myPick={myPick} placeholder={placeholder} onAdded={added} />
      {data === undefined && <p className="muted">불러오는 중…</p>}
      {data === null && <p className="muted">댓글을 불러오지 못했습니다.</p>}
      {data && data.count === 0 && <p className="muted">아직 댓글이 없습니다.</p>}
      {data && data.rows.length > 0 && (
        <ul className="quiz-comment-list">
          {data.rows.map((row) => (
            <Comment key={row.id} row={row} api={api} pick={pickOf(row)} canDelete={row.mine || isAdmin} onRemove={() => remove(row)} onSaved={() => setReload((n) => n + 1)} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="quiz-pages" aria-label="댓글 쪽">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={n === page ? 'is-on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
          ))}
        </nav>
      )}
    </section>
  )
}

function Comment({ row, api, pick, canDelete, onRemove, onSaved }) {
  const [like, setLike] = useState(row) // { likes, liked }
  useEffect(() => setLike(row), [row])
  const [draft, setDraft] = useState(null) // 고치는 중인 글. null이면 보기
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return setNote('내용을 적어 주세요.')
    setBusy(true)
    const ok = await api.update(row.id, text)
    setBusy(false)
    if (!ok) return setNote('저장하지 못했어요. 잠시 뒤에 다시 해 주세요.')
    setDraft(null)
    setNote('')
    onSaved()
  }

  return (
    <li>
      <p className="quiz-comment-meta">
        <strong>{row.nickname}</strong>
        <span className="muted">{new Date(row.created_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}{row.updated_at && ' (수정됨)'}</span>
        <span className="worldcup-comment-tools">
          {row.mine && draft === null && <button type="button" className="link-button" onClick={() => setDraft(row.body)}>수정</button>}
          {canDelete && draft === null && <button type="button" className="link-button" onClick={onRemove}>지우기</button>}
        </span>
      </p>
      {pick}
      {draft === null ? (
        <>
          <p className="quiz-comment-text">{row.body}</p>
          <LikeButton answerId={row.id} likes={like.likes} liked={like.liked} canLike={!row.mine} onChange={setLike} send={api.toggleLike} />
        </>
      ) : (
        <form className="quiz-comment-form" onSubmit={save}>
          <textarea className="quiz-comment-body" value={draft} maxLength={COMMENT_MAX_LENGTH} rows={2} aria-label="댓글 수정" autoFocus onChange={(e) => setDraft(e.target.value)} />
          <div className="quiz-comment-actions">
            <span className="muted">{draft.length}/{COMMENT_MAX_LENGTH}</span>
            {note && <span className="quiz-comment-note" role="status">{note}</span>}
            <button type="button" className="button" onClick={() => { setDraft(null); setNote('') }}>취소</button>
            <button type="submit" className="button primary" disabled={busy}>저장</button>
          </div>
        </form>
      )}
    </li>
  )
}

function CommentForm({ target, add, myPick, placeholder, onAdded }) {
  const [nickname, setNickname] = useState(savedNickname)
  const [body, setBody] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const nick = nickname.trim()
    const text = body.trim()
    if (!nick || !text) return setNote('닉네임과 내용을 적어 주세요.')
    const wait = cooldownLeft()
    if (wait > 0) return setNote(`${wait}초 뒤에 다시 남길 수 있어요.`)
    setBusy(true)
    const ok = await add(target, nick, text)
    setBusy(false)
    if (!ok) return setNote('남기지 못했어요. 잠시 뒤에 다시 해 주세요.')
    markCommented()
    rememberNickname(nick)
    setBody('')
    setNote('')
    onAdded()
  }

  return (
    <form className="quiz-comment-form" onSubmit={submit}>
      {myPick}
      <input className="quiz-comment-nick" value={nickname} maxLength={NICKNAME_MAX_LENGTH} placeholder="닉네임" aria-label="닉네임" onChange={(e) => setNickname(e.target.value)} />
      <textarea className="quiz-comment-body" value={body} maxLength={COMMENT_MAX_LENGTH} rows={2} placeholder={placeholder} aria-label="댓글 내용" onChange={(e) => setBody(e.target.value)} />
      <div className="quiz-comment-actions">
        <span className="muted">{body.length}/{COMMENT_MAX_LENGTH}</span>
        {note && <span className="quiz-comment-note" role="status">{note}</span>}
        <button type="submit" className="button primary" disabled={busy}>남기기</button>
      </div>
    </form>
  )
}

// 1위로 뽑은 인물: 작은 얼굴과 이름
function Pick({ character }) {
  const art = character.illustrationSmall || character.illustration
  return (
    <>
      <span className="worldcup-comment-face" aria-hidden="true">
        <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
      </span>
      <span>1위 <strong>{character.name}</strong></span>
    </>
  )
}

// 이름 뒤에 을/를: 받침이 있으면 을. 한글로 끝나지 않으면 '을(를)'
function withObject(name) {
  const code = name.charCodeAt(name.length - 1) - 0xac00
  if (!(code >= 0 && code < 11172)) return `${name}을(를)`
  return name + (code % 28 ? '을' : '를')
}
