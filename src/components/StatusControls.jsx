import { useState } from 'react'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'

// 답·제안의 처리 상태 버튼. 그 캐릭터의 창작자와 진에게만 보인다.
// kind: 'answers' | 'proposals'
export default function StatusControls({ kind, item, onChanged }) {
  const { canModerate, isAdmin } = useAuth()
  const [error, setError] = useState('')
  if (!supabase || !canModerate(item.character_slug)) return null

  const options = isAdmin ? ['approved', 'held', 'rejected', 'accepted', 'new'] : ['approved', 'held', 'rejected', 'new']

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
      {options.map((s) => (
        <button
          key={s}
          type="button"
          className={item.status === s ? `state-button active state-${s}` : 'state-button'}
          onClick={() => change(s)}
        >
          {s === 'new' ? '되돌리기' : STATUS_LABEL[s]}
        </button>
      ))}
      {error && <span className="form-error" role="alert">{error}</span>}
    </div>
  )
}
