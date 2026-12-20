import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth.jsx'
import {
  loadComments, addComment, removeRow, cooldownLeft, markCommented, savedNickname, rememberNickname,
  COMMENTS_PER_PAGE, COMMENT_MAX_LENGTH, NICKNAME_MAX_LENGTH,
} from '../lib/quizSocial.js'

// 퀴즈 주제마다 댓글: 닉네임+글을 남긴다. 새 글이 위, COMMENTS_PER_PAGE개씩 쪽 번호로 나눈다.
// 쓴 사람은 고치거나 지울 수 없고, 진만 [지우기]. 같은 브라우저에서는 정해진 초에 한 번만 쓴다.
export default function QuizComments({ topic }) {
  const { isAdmin } = useAuth()
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null) // { rows, count }
  const [reload, setReload] = useState(0)
  const [nickname, setNickname] = useState(savedNickname)
  const [body, setBody] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    loadComments(topic, page).then((d) => alive && setData(d))
    return () => { alive = false }
  }, [topic, page, reload])

  const pages = data ? Math.max(1, Math.ceil(data.count / COMMENTS_PER_PAGE)) : 1

  const submit = async (e) => {
    e.preventDefault()
    const nick = nickname.trim()
    const text = body.trim()
    if (!nick || !text) {
      setNote('닉네임과 내용을 적어 주세요.')
      return
    }
    const wait = cooldownLeft()
    if (wait > 0) {
      setNote(`${wait}초 뒤에 다시 남길 수 있어요.`)
      return
    }
    setBusy(true)
    const ok = await addComment(topic, nick, text)
    setBusy(false)
    if (!ok) {
      setNote('남기지 못했어요. 잠시 뒤에 다시 해 주세요.')
      return
    }
    markCommented()
    rememberNickname(nick)
    setBody('')
    setNote('')
    setPage(1)
    setReload((n) => n + 1)
  }

  const remove = async (row) => {
    if (!window.confirm(`${row.nickname}의 댓글을 지울까요? 되돌릴 수 없습니다.`)) return
    if (await removeRow('quiz_comments', row.id)) setReload((n) => n + 1)
  }

  return (
    <div className="quiz-comments">
      <h2 className="quiz-sub-title">댓글{data ? ` ${data.count}` : ''}</h2>
      <form className="quiz-comment-form" onSubmit={submit}>
        <input
          className="quiz-comment-nick"
          value={nickname}
          maxLength={NICKNAME_MAX_LENGTH}
          placeholder="닉네임"
          aria-label="닉네임"
          onChange={(e) => setNickname(e.target.value)}
        />
        <textarea
          className="quiz-comment-body"
          value={body}
          maxLength={COMMENT_MAX_LENGTH}
          rows={2}
          placeholder="이 퀴즈 어땠나요?"
          aria-label="댓글 내용"
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="quiz-comment-actions">
          <span className="muted">{body.length}/{COMMENT_MAX_LENGTH}</span>
          {note && <span className="quiz-comment-note">{note}</span>}
          <button type="submit" className="button primary" disabled={busy}>남기기</button>
        </div>
      </form>
      {data === null && <p className="muted">불러오는 중…</p>}
      {data && data.count === 0 && <p className="muted">아직 댓글이 없습니다.</p>}
      {data && data.rows.length > 0 && (
        <ul className="quiz-comment-list">
          {data.rows.map((row) => (
            <li key={row.id}>
              <p className="quiz-comment-meta">
                <strong>{row.nickname}</strong>
                <span className="muted">{new Date(row.created_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                {isAdmin && <button type="button" className="quiz-delete" onClick={() => remove(row)} aria-label="지우기" title="지우기">✕</button>}
              </p>
              <p className="quiz-comment-text">{row.body}</p>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="quiz-pages" aria-label="댓글 쪽">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={n === page ? 'is-on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => setPage(n)}>
              {n}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
