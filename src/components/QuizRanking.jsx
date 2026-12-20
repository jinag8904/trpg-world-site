import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth.jsx'
import { loadRanking, removeRow, RANKING_TOP } from '../lib/quizSocial.js'

// 퀴즈 시작 화면의 순위표: 문제 수(10문제·20문제·전부)마다 상위 RANKING_TOP명을 나란히 한 번에 보여 준다(2026-12-11).
// 진에게만 줄마다 [지우기].
// sizes: [{ id: '10', label: '10문제' }, …, { id: 'all', label: '전부' }]
export default function QuizRanking({ topic, sizes }) {
  return (
    <div className="quiz-ranking">
      <h2 className="quiz-sub-title">순위</h2>
      <div className="quiz-ranking-boards">
        {sizes.map((s) => <RankingBoard key={s.id} topic={topic} size={s.id} label={s.label} />)}
      </div>
    </div>
  )
}

function RankingBoard({ topic, size, label }) {
  const { isAdmin } = useAuth()
  const [rows, setRows] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    loadRanking(topic, size).then((list) => alive && setRows(list))
    return () => { alive = false }
  }, [topic, size, reload])

  const remove = async (row) => {
    if (!window.confirm(`${row.nickname}의 기록(${row.correct}/${row.total})을 지울까요? 되돌릴 수 없습니다.`)) return
    if (await removeRow('quiz_rankings', row.id)) setReload((n) => n + 1)
  }

  return (
    <section className="quiz-ranking-board" aria-label={`${label} 상위 ${RANKING_TOP}명`}>
      <h3 className="quiz-ranking-board-title">{label}</h3>
      {rows === null && <p className="muted">불러오는 중…</p>}
      {rows && rows.length === 0 && <p className="muted">아직 기록이 없어요.</p>}
      {rows && rows.length > 0 && (
        <ol className="quiz-ranking-list">
          {rows.map((row, i) => (
            <li key={row.id}>
              <span className="quiz-ranking-place">{i + 1}</span>
              <span className="quiz-ranking-name">{row.nickname}</span>
              <span className="quiz-ranking-score">{row.correct}/{row.total}</span>
              {isAdmin && <button type="button" className="quiz-delete" onClick={() => remove(row)} aria-label="지우기" title="지우기">✕</button>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
