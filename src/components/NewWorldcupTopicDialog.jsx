import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { groupList, schoolList } from '../lib/characterGroups.js'
import CharacterCheckList from './CharacterCheckList.jsx'
import { createTopic, candidatesOf, NO_FILTER, GENDERS, NINJA_ID, MIN_CANDIDATES, TOPIC_MAX_LENGTH } from '../lib/worldcup.js'

const EMPTY = { label: '', groupIds: [], schoolIds: [], gender: '', direct: false, slugs: null }

// 월드컵 목록 위 [주제 만들기]: 제목을 적고, 원하면 소속·유파·성별로 후보를 나누거나 인물을 직접 고른다. 만들면 그 주제로 간다. (supabase/worldcup.sql)
export default function NewWorldcupTopicDialog() {
  const { member } = useAuth()
  const characters = useEditedCharacters()
  const navigate = useNavigate()
  const dialogRef = useRef(null)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { label, groupIds, schoolIds, gender, direct, slugs } = form
  const everyone = useMemo(() => candidatesOf(NO_FILTER, characters), [characters])
  const matched = useMemo(
    () => candidatesOf({ ...NO_FILTER, group_ids: groupIds, school_ids: schoolIds, gender }, characters),
    [groupIds, schoolIds, gender, characters],
  )
  const count = direct ? slugs.length : matched.length
  if (!supabase) return null

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  // 조건을 바꾸면 직접 고른 것은 버리고, 다음에 직접 고르기를 열 때 새 조건에 맞는 인물을 미리 체크한다
  const setFilter = (patch) => set({ ...patch, slugs: null })
  const openDirect = () => set({ direct: true, slugs: slugs || matched.map((c) => c.slug) })
  const open = () => {
    setForm(EMPTY)
    setError('')
    dialogRef.current?.showModal()
  }
  async function create(e) {
    e.preventDefault()
    const v = label.trim().replace(/\s+/g, ' ')
    if (!v) return setError('제목을 적어 주세요.')
    if (count < MIN_CANDIDATES) return setError(`후보가 ${MIN_CANDIDATES}명보다 적어서 만들 수 없습니다.`)
    setBusy(true)
    setError('')
    const { id, error: err } = await createTopic(direct
      ? { label: v, groupIds: [], schoolIds: [], gender: '', slugs }
      : { label: v, groupIds, schoolIds, gender, slugs: [] })
    setBusy(false)
    if (err || !id) return setError(friendlyError(err))
    dialogRef.current?.close()
    navigate(`/worldcup/${id}`)
  }

  return (
    <>
      <button type="button" className="button worldcup-new" onClick={open}>+ 주제 만들기</button>
      <dialog ref={dialogRef} className={direct ? 'new-character-dialog worldcup-dialog-wide' : 'new-character-dialog'} aria-labelledby="new-worldcup-title">
        {member ? (
          <form onSubmit={create}>
            <h2 id="new-worldcup-title">주제 만들기</h2>
            <div className="worldcup-form">
              <label className="field" htmlFor="new-worldcup-label">
                <span>제목</span>
                <input id="new-worldcup-label" type="text" maxLength={TOPIC_MAX_LENGTH} autoFocus value={label} onChange={(e) => set({ label: e.target.value })} />
                <span>캐릭터가 어떤 사람인지 묻는 제목으로 적어 주세요. 만든 뒤에는 고칠 수 없습니다.</span>
              </label>
              <div className="char-tabs" role="tablist" aria-label="후보 정하는 방법">
                <button type="button" role="tab" aria-selected={!direct} className={direct ? 'char-tab' : 'char-tab active'} onClick={() => set({ direct: false })}>조건으로</button>
                <button type="button" role="tab" aria-selected={direct} className={direct ? 'char-tab active' : 'char-tab'} onClick={openDirect}>직접 고르기</button>
              </div>
              {direct ? <CharacterCheckList characters={everyone} value={slugs} onChange={(list) => set({ slugs: list })} /> : (
                <>
                  <ChipField label="소속" options={groupList()} value={groupIds} onChange={(ids) => setFilter({ groupIds: ids, schoolIds: ids.includes(NINJA_ID) ? schoolIds : [] })} />
                  {groupIds.includes(NINJA_ID) && (
                    <ChipField label="닌자 유파" options={schoolList()} value={schoolIds} onChange={(ids) => setFilter({ schoolIds: ids })} />
                  )}
                  <label className="field" htmlFor="new-worldcup-gender">
                    <span>성별</span>
                    <select id="new-worldcup-gender" value={gender} onChange={(e) => setFilter({ gender: e.target.value })}>
                      <option value="">전체</option>
                      {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </label>
                </>
              )}
            </div>
            <div className="worldcup-dialog-foot">
              <p className="muted new-character-note" role="status">
                후보 {count}명{count < MIN_CANDIDATES && ` · ${MIN_CANDIDATES}명 이상이어야 만들 수 있습니다`}
              </p>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="new-character-actions">
                <button type="button" className="link-button" onClick={() => dialogRef.current?.close()} disabled={busy}>닫기</button>
                <button type="submit" className="button primary" disabled={busy || count < MIN_CANDIDATES}>{busy ? '만드는 중…' : '만들기'}</button>
              </div>
            </div>
          </form>
        ) : (
          <>
            <h2 id="new-worldcup-title">주제 만들기</h2>
            <p className="muted">로그인한 뒤에 만들 수 있습니다.</p>
            <div className="new-character-actions">
              <button type="button" className="link-button" onClick={() => dialogRef.current?.close()}>닫기</button>
              <Link className="button primary" to="/account">로그인하기</Link>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}

// 여러 개 고르는 칸. 하나도 고르지 않으면 '전체'
function ChipField({ label, options, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  const chip = (key, text, active, onClick) => (
    <button key={key} type="button" aria-pressed={active} className={active ? 'chip chip-btn active' : 'chip chip-btn'} onClick={onClick}>{text}</button>
  )
  return (
    <div className="field" role="group" aria-label={label}>
      <span>{label} (여러 개 고를 수 있음)</span>
      <div className="chips">
        {chip('all', '전체', value.length === 0, () => onChange([]))}
        {options.map((o) => chip(o.id, o.label, value.includes(o.id), () => toggle(o.id)))}
      </div>
    </div>
  )
}
