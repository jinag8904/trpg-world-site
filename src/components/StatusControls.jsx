import { useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'

// 답변·제안의 처리 상태 버튼. 그 캐릭터의 창작자와 관리자에게만 보인다.
// kind: 'answers' | 'proposals'
const BUTTON_LABEL = { approved: '승인', rejected: '거절' }
export default function StatusControls({ kind, item, onChanged }) {
  const { canModerate, isAdmin } = useAuth()
  const [error, setError] = useState('')
  if (!supabase || !canModerate(item.character_slug)) return null

  // 이미 켜진 버튼을 다시 누르면 처리를 취소하고 '새로 들어옴'으로 돌아간다.
  // 답변·제안 카드에서는 승인과 거절만 고른다. 반영됨은 관리 화면에서만 표시한다.
  const options = ['approved', 'rejected']

  async function change(status) {
    setError('')
    const { error: err } = await supabase.rpc('set_status', { p_kind: kind, p_id: item.id, p_status: status })
    if (err) {
      console.warn('[StatusControls] 상태를 바꾸지 못했어요:', err)
      return setError(friendlyError(err))
    }
    onChanged?.()
  }

  return (
    <div className="status-row" role="group" aria-label="처리 상태 바꾸기">
      <span className="status-row-label">{isAdmin ? '관리자 처리' : '창작자 처리'}</span>
      {options.map((s) => (
        <button
          key={s}
          type="button"
          className={item.status === s ? `state-button active state-${s}` : 'state-button'}
          aria-pressed={item.status === s}
          title={item.status === s ? '다시 누르면 취소됩니다' : undefined}
          onClick={() => change(item.status === s ? 'new' : s)}
        >
          {BUTTON_LABEL[s]}
        </button>
      ))}
      {error && <span className="form-error" role="alert">{error}</span>}
    </div>
  )
}
