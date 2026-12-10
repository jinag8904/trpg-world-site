import { useState } from 'react'
import { COMPLETE_LABELS, setCompleteBadge } from '../lib/completeness.js'

// 정보를 다 채운 인물 표시: 은색(basic)·금색(all) 동그라미 ✓. withLabel이면 옆에 이름표도 붙인다(프로필용).
export default function CompleteBadge({ level, withLabel = false, className = '' }) {
  if (!level || !COMPLETE_LABELS[level]) return null
  const label = COMPLETE_LABELS[level]
  return (
    <span className={`complete-mark ${className}`.trim()}>
      <span className={`complete-badge is-${level}`} role="img" aria-label={label}>✓</span>
      {withLabel && <span className={`complete-label is-${level}`} aria-hidden="true">{label}</span>}
    </span>
  )
}

const LEVEL_NAMES = { basic: '은색', all: '금색' }
const RANK = { basic: 1, all: 2 }

// 진만 보는 완성 표시 설정 줄(프로필 이름 위). approved: 승인한 단계, auto: 자동 판정.
export function CompleteBadgeAdmin({ slug, approved, auto }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const choose = async (level) => {
    if (saving || level === (approved || null)) return
    setSaving(true)
    setError('')
    const { error: err } = await setCompleteBadge(slug, level)
    setSaving(false)
    if (err) setError('저장하지 못했어요. 다시 해 주세요.')
  }
  const hidden = approved && !(RANK[auto] >= 1)
  const options = [[null, '표시 없음'], ['basic', '은색'], ['all', '금색']]
  return (
    <div className="complete-admin" role="group" aria-label="완성 표시 설정 (진만 보임)">
      <span className="complete-admin-title">완성 표시</span>
      <span className="complete-admin-auto">자동 판정: {auto ? LEVEL_NAMES[auto] : '없음'}</span>
      <span className="complete-admin-buttons">
        {options.map(([level, label]) => {
          const on = (approved || null) === level
          const blocked = level && !(RANK[auto] >= RANK[level]) && !on
          return (
            <button key={label} type="button" className={on ? 'complete-admin-button is-on' : 'complete-admin-button'} aria-pressed={on} disabled={saving || blocked} onClick={() => choose(level)}>
              {label}
            </button>
          )
        })}
      </span>
      {hidden && <span className="complete-admin-note">칸이 비어 지금은 숨겨짐</span>}
      {approved === 'all' && auto === 'basic' && <span className="complete-admin-note">긴 칸이 비어 지금은 은색으로 보임</span>}
      {error && <span className="complete-admin-note is-error">{error}</span>}
    </div>
  )
}
