import { useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { groupList, schoolList } from '../lib/characterGroups.js'

// 인물 페이지 [무리 관리] 창 (supabase/character_groups.sql)
// 무리 목록과 닌자 유파·하위 유파 목록을 줄마다 "이름 · 인원 · 설명 · [고치기] [지우기]"로 보여 준다.
// 새 무리·하위 유파는 로그인한 친구 누구나. 고치기·지우기는 만든 사람과 진
// (처음부터 있던 무리는 진만 이름·설명 고치기, 여섯 유파는 진만 설명 고치기, 둘 다 지우기 없음).
// 바꾸면 페이지를 새로 불러온다(목록을 처음 화면 그리기 전에 읽어 두기 때문).

const BAD_CHARS = /[·|[\]()#]/
const oneLine = (s) => String(s || '').trim().replace(/\s+/g, ' ')

function checkName(v, exceptKey) {
  if (!v) return '이름을 적어 주세요.'
  if (v.length > 20) return '이름은 20자까지 쓸 수 있습니다.'
  if (BAD_CHARS.test(v)) return '이름에는 · | [ ] ( ) # 를 쓸 수 없습니다.'
  const taken = [...groupList(), ...schoolList(), ...schoolList().flatMap((s) => s.subs)]
    .some((g) => g.key !== exceptKey && (g.key === v || g.label === v))
  return taken ? '같은 이름의 무리나 유파가 이미 있습니다.' : ''
}

function reloadAt(hash) {
  window.location.hash = hash
  window.location.reload()
}
const groupHash = (id) => (id ? `#/characters?tab=${encodeURIComponent(id)}` : '#/characters')
const schoolHash = (schoolId, subId) => `#/characters?tab=ninja&ryu=${schoolId}${subId ? `&sub=${encodeURIComponent(subId)}` : ''}`

// 한 줄: 보기(이름·인원·설명·버튼) ↔ 고치기(이름 칸·설명 칸·저장·취소)
function Row({ item, count, nameFixed, canEdit, canRemove, busy, editing, onEdit, onCancel, onSave, onRemove, sub }) {
  const [name, setName] = useState(item.label)
  const [desc, setDesc] = useState(item.description)
  if (editing) {
    return (
      <li className={sub ? 'is-sub' : undefined}>
        <form className="group-manager-edit" onSubmit={(e) => { e.preventDefault(); onSave(oneLine(name), oneLine(desc)) }}>
          {nameFixed ? (
            <span className="group-manager-name">{item.label}</span>
          ) : (
            <input type="text" maxLength={20} autoFocus aria-label="이름" value={name} onChange={(e) => setName(e.target.value)} />
          )}
          <input type="text" maxLength={100} autoFocus={nameFixed} aria-label="한 줄 설명" placeholder="한 줄 설명 (비우면 안 보임)" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <span className="group-manager-edit-buttons">
            <button type="submit" className="button primary" disabled={busy}>저장</button>
            <button type="button" className="link-button" onClick={onCancel} disabled={busy}>취소</button>
          </span>
        </form>
      </li>
    )
  }
  return (
    <li className={sub ? 'is-sub' : undefined}>
      <span className="group-manager-main">
        <span className="group-manager-name">{item.label}</span>
        {count != null && <span className="group-manager-count">{count}명</span>}
        {item.description && <span className="group-manager-desc">{item.description}</span>}
      </span>
      {canEdit && (
        <span className="group-manager-actions">
          <button type="button" className="link-button" onClick={() => { setName(item.label); setDesc(item.description); onEdit() }} disabled={busy}>고치기</button>
          {canRemove && <button type="button" className="link-button danger" onClick={onRemove} disabled={busy}>지우기</button>}
        </span>
      )}
    </li>
  )
}

// 이름 하나를 받아 만드는 줄
function NewRow({ placeholder, busy, onCreate, sub }) {
  const [name, setName] = useState('')
  return (
    <li className={`group-manager-new-row${sub ? ' is-sub' : ''}`}>
      <form className="group-manager-new" onSubmit={(e) => { e.preventDefault(); onCreate(oneLine(name)) }}>
        <input type="text" maxLength={20} aria-label={placeholder} placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button" disabled={busy}>만들기</button>
      </form>
    </li>
  )
}

// counts: 무리 id → 인원, subCounts: 하위 유파 key → 인원, schoolCounts: 유파 key → 인원
export default function GroupManager({ counts, schoolCounts, subCounts }) {
  const { userId, isAdmin } = useAuth()
  const dialogRef = useRef(null)
  const [editing, setEditing] = useState(null) // 고치는 줄의 key
  const [adding, setAdding] = useState(null) // 하위 유파를 더하는 유파 key
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!supabase || !userId) return null

  const groups = groupList()
  const schools = schoolList()
  const owns = (x) => isAdmin || x.ownerId === userId

  const open = () => {
    setEditing(null)
    setAdding(null)
    setError('')
    dialogRef.current?.showModal()
  }

  async function call(rpc, args, hash) {
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.rpc(rpc, args)
    setBusy(false)
    if (err) {
      console.warn(`[GroupManager] ${rpc} 실패:`, err)
      setError(friendlyError(err))
      return
    }
    reloadAt(typeof hash === 'function' ? hash(data) : hash)
  }

  function save(item, name, desc, hash, nameFixed) {
    if (!nameFixed) {
      const problem = checkName(name, item.key)
      if (problem) return setError(problem)
    }
    if (desc.length > 100) return setError('설명은 100자까지 쓸 수 있습니다.')
    if ((nameFixed || name === item.label) && desc === item.description) return setEditing(null)
    call('rename_character_group', { p_key: item.key, p_name: nameFixed ? item.key : name, p_description: desc }, hash)
  }

  function remove(item, n, hash) {
    const ask = n > 0
      ? `'${item.label}'를 지우시겠습니까?\n여기에 든 ${n}명은 표를 보고 원래 자리로 돌아갑니다.`
      : `'${item.label}'를 지우시겠습니까?`
    if (!window.confirm(ask)) return
    call('remove_character_group', { p_key: item.key }, hash)
  }

  function create(name, parent, hash) {
    const problem = checkName(name, null)
    if (problem) return setError(problem)
    call('create_character_group', { p_name: name, p_parent: parent }, hash)
  }

  const rowProps = (item) => ({
    item,
    busy,
    editing: editing === item.key,
    onEdit: () => { setEditing(item.key); setError('') },
    onCancel: () => { setEditing(null); setError('') },
  })

  return (
    <>
      <button type="button" className="group-manage-button" onClick={open}>
        <span aria-hidden="true">⚙</span> 무리 관리
      </button>
      <dialog ref={dialogRef} className="new-character-dialog group-manager" aria-labelledby="group-manager-title">
        <h2 id="group-manager-title">무리 관리</h2>

        <h3 className="group-manager-heading">무리</h3>
        <ul className="group-manager-list">
          {groups.map((g) => (
            <Row
              key={g.key}
              {...rowProps(g)}
              count={counts[g.id] || 0}
              canEdit={g.builtin ? isAdmin : owns(g)}
              canRemove={!g.builtin}
              onSave={(name, desc) => save(g, name, desc, groupHash(g.id), false)}
              onRemove={() => remove(g, counts[g.id] || 0, groupHash(null))}
            />
          ))}
          <NewRow placeholder="새 무리 이름 (예: C-1팀)" busy={busy} onCreate={(name) => create(name, null, (key) => groupHash(`g-${key || name}`))} />
        </ul>

        <h3 className="group-manager-heading">닌자 유파</h3>
        <ul className="group-manager-list">
          {schools.map((s) => [
            <Row
              key={s.key}
              {...rowProps(s)}
              count={schoolCounts[s.key] || 0}
              nameFixed
              canEdit={isAdmin}
              canRemove={false}
              onSave={(name, desc) => save(s, name, desc, schoolHash(s.id), true)}
            />,
            ...s.subs.map((x) => (
              <Row
                key={x.key}
                {...rowProps(x)}
                sub
                count={subCounts[x.key] || 0}
                canEdit={owns(x)}
                canRemove
                onSave={(name, desc) => save(x, name, desc, schoolHash(s.id, x.id), false)}
                onRemove={() => remove(x, subCounts[x.key] || 0, schoolHash(s.id))}
              />
            )),
            adding === s.key ? (
              <NewRow key={`${s.key}-new`} sub placeholder={`${s.label}의 새 하위 유파 이름`} busy={busy} onCreate={(name) => create(name, s.key, (key) => schoolHash(s.id, `s-${key || name}`))} />
            ) : (
              <li key={`${s.key}-add`} className="is-sub group-manager-add">
                <button type="button" className="link-button" onClick={() => { setAdding(s.key); setError('') }} disabled={busy}>+ 하위 유파</button>
              </li>
            ),
          ])}
        </ul>

        <p className="muted new-character-note">인물은 각 프로필 편집 모드의 '목록 분류'에서 무리·유파·하위 유파에 넣습니다.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="new-character-actions">
          <button type="button" className="link-button" onClick={() => dialogRef.current?.close()} disabled={busy}>닫기</button>
        </div>
      </dialog>
    </>
  )
}
