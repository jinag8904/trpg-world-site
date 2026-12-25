import { CommentBoard } from './WorldcupComments.jsx'
import { balanceCommentApi, optionOf } from '../lib/balance.js'

// 밸런스 게임 질문마다 댓글. 쓴 사람이 고른 쪽이 글에 붙는다. mine: 내가 고른 쪽('a'·'b'), 안 골랐으면 없음
export default function BalanceComments({ question, mine }) {
  const badge = (side) => side && <span className={`balance-side is-${side}`}>{optionOf(question, side).text}</span>
  return (
    <CommentBoard
      target={question.id}
      api={balanceCommentApi}
      pickOf={(row) => badge(row.side)}
      myPick={badge(mine)}
      placeholder={mine ? '왜 이쪽을 골랐나요?' : '이 질문 어떻게 생각하나요?'}
    />
  )
}
