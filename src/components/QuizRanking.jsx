import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth.jsx'
import { loadRanking, removeRow, RANKING_TOP } from '../lib/quizSocial.js'

// 퀴즈 시작 화면의 순위표: 문제 수 탭마다 상위 RANKING_TOP명. 진에게만 줄마다 [지우기].
// sizes: [{ id: '10', label: '10문제' }, …, { id: 'all', label: '전부' }]
export default function QuizRanking({ topic, sizes }) {
  const { isAdmin } = useAuth()
  const [size, setSize] = useState(sizes[0]?.id)
  const [rows, setRows] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!size) return
    let alive = true
    loadRanking(topic, size).then((list) => alive && setRows(list))
    return () => { alive = false }
  }, [topic, size, reload])

  const pick = (id) => {
    setRows(null)
    setSize(id)
  }
  const remove = async (row) => {
    if (!window.confirm(`${row.nickname}의 기록(${row.correct}/${row.total})을 지울까요? 되돌릴 수 없습니다.`)) return
    if (await removeRow('quiz_rankings', row.id)) setReload((n) => n + 1)
  }

  return (
    <div className="quiz-ranking">
      <h2 className="quiz-sub-title">순위</h2>
      <div className="quiz-ranking-tabs" role="tablist">
        {sizes.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={s.id === size} className={s.id === size ? 'is-on' : ''} onClick={() => pick(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      {rows === null && <p className="muted">불러오는 중…</p>}
      {rows && rows.length === 0 && <p className="muted">첫 기록을 남겨 보세요.</p>}
      {rows && rows.length > 0 && (
        <ol className="quiz-ranking-list" aria-label={`상위 ${RANKING_TOP}명`}>
          {rows.map((row, i) => (
            <li key={row.id}>
              <span className="quiz-ranking-place">{i + 1}</span>
              <span className="quiz-ranking-name">{row.nickname}</span>
              <span className="quiz-ranking-score">{row.correct}/{row.total}</span>
              {isAdmin && <button type="button" className="quiz-delete" onClick={() => remove(row)}>지우기</button>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
