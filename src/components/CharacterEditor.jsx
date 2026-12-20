import { Fragment, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { supabase, friendlyError } from '../lib/supabase.js'
import world from '../lib/world.js'
import CharacterPicker from './CharacterPicker.jsx'
import IllustrationUpload from './IllustrationUpload.jsx'
import ArtColorPicker from './ArtColorPicker.jsx'
import { imageSrc } from '../lib/world.js'
import { groupList, schoolList, defaultGroupKey, defaultSchoolKey, defaultSubKey, parseListValue, writeListValue } from '../lib/characterGroups.js'
import { splitBackgrounds, joinBackgrounds } from '../lib/backgrounds.js'
import { EDITABLE_KEYS, EDITABLE_SECTIONS, LIST_KEY, UNSET_WHEN_EMPTY, LINE_COLORS, LINE_MEANINGS, parseRelations, writeRelations, parseOthers, writeOthers, useCharacterEdits, parseIllustration, isUploadedArt } from '../lib/characterEdits.jsx'

// 한 줄짜리 칸 (긴 칸은 아래 글 상자로, 관계는 맨 아래 입력 줄로 따로 보여 준다)
const LINE_KEYS = EDITABLE_KEYS.filter((k) => !EDITABLE_SECTIONS.includes(k) && k !== '관계' && k !== LIST_KEY)
const SLUGS = new Set(world.characters.map((c) => c.slug))
const PEOPLE = [...world.characters].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
const EMPTY_ROW = { name: '', target: '', label: '', color: '', meet: '', thought: '' }
// 관계 입력 줄: 줄마다 고유 번호(id)를 붙여 둔다 (지우기·순서 유지용)
let rowSeq = 0
// 접점·속마음 칸에서는 [글자](링크) 문법을 숨기고 글자만 보여 준다.
// 저장할 때는 원래 링크 글자가 그대로 남아 있으면 그 자리에 링크를 다시 씌운다.
const LINK = /\[([^\]]+)\]\(([^)]+)\)/g
const hideLinks = (raw) => ({ text: raw.replace(LINK, '$1'), raw, links: [...raw.matchAll(LINK)].map((m) => ({ text: m[1], md: m[0] })) })
function restoreLinks(text, hidden) {
  if (!hidden) return text
  if (text === hidden.text) return hidden.raw
  let out = text
  for (const l of hidden.links) {
    const i = out.indexOf(l.text)
    // 이미 링크 안에 들어간 글자는 건너뛴다
    if (i >= 0 && out[i - 1] !== '[') out = out.slice(0, i) + l.md + out.slice(i + l.text.length)
  }
  return out
}
// 칸 글에서 링크를 숨겨 입력 칸에 보여 줄 값과, 저장할 때 되살릴 정보(hidden)를 만든다
const withHidden = (row, keys) => {
  const hidden = {}
  const out = { ...row, id: ++rowSeq }
  for (const k of keys) {
    hidden[k] = hideLinks(row[k])
    out[k] = hidden[k].text
  }
  return { ...out, hidden }
}
const withLinks = (row, keys) => ({ ...row, ...Object.fromEntries(keys.map((k) => [k, restoreLinks(row[k], row.hidden?.[k])])) })
const REL_TEXT_KEYS = ['meet', 'thought']
// 그 밖의 관계 입력 줄: 대상·관계 이름·접점·속마음, 덧붙임(이름표 없는 하위 줄)은 원래 있을 때만 보인다
const OTHER_TEXT_KEYS = ['who', 'label', 'meet', 'thought', 'note']
const EMPTY_OTHER = { who: '', label: '', color: '', meet: '', thought: '', note: '' }
export const toRelForm = (text) => {
  const { rows, others } = parseRelations(text, SLUGS)
  return {
    rows: rows.map((r) => withHidden(r, REL_TEXT_KEYS)),
    otherRows: parseOthers(others).map((r) => ({ ...withHidden(r, OTHER_TEXT_KEYS), hasNote: Boolean(r.note) })),
  }
}
// 입력 줄의 관계 글. 숨긴 링크를 되살리고, 처음 불러온 글과 내용이 같으면 원래 글(줄 모양 그대로)을 쓴다.
export const relationText = (relForm, original) => {
  const rows = relForm.rows.map((r) => withLinks(r, REL_TEXT_KEYS))
  const others = writeOthers(relForm.otherRows.map((r) => withLinks(r, OTHER_TEXT_KEYS)))
  const text = writeRelations({ rows, others })
  const base = parseRelations(original, SLUGS)
  return text === writeRelations({ rows: base.rows, others: writeOthers(parseOthers(base.others)) }) ? original || '' : text
}
// 테마곡 입력 줄: 곡마다 주소·곡 이름 칸. 저장할 때는 파일 모양 글([곡 이름](주소), 주소 …)로 바꾼다.
const MAX_SONGS = 3
const SONG_PART = /\[([^\]]*)\]\(([^)\s]+)\)|([^,\s][^,]*)/g
let songSeq = 0
const blankSong = () => ({ id: ++songSeq, url: '', title: '' })
const parseSongs = (text) => (isUnset(text) ? [] : [...String(text).matchAll(SONG_PART)])
  .map((m) => ({ id: ++songSeq, title: (m[1] || '').trim(), url: (m[2] || m[3] || '').trim() }))
const toSongForm = (text) => {
  const rows = parseSongs(text)
  return rows.length ? rows : [blankSong()]
}
const writeSongs = (rows) => rows
  .filter((r) => r.url.trim())
  .map((r) => {
    const title = r.title.replace(/[[\]()]/g, '').trim()
    return title ? `[${title}](${r.url.trim()})` : r.url.trim()
  })
  .join(', ')
// 처음 불러온 글과 내용이 같으면 원래 글을 쓴다 (띄어쓰기만 달라 바뀐 것으로 잡히지 않게)
const songText = (rows, original) => {
  const text = writeSongs(rows)
  return text === writeSongs(parseSongs(original)) ? original || '' : text
}
// 외면·내면·소속 글 상자 도움말: 인적사항 줄은 위 칸에서 고친다
const FACT_HOME_HINT = { '소속': '지위나 계급, 연관된 단체, 과거에 소속된 곳 등', '외면': '겉모습, 옷차림, 체격, 분위기 등', '내면': '성격, 좋아하는 것, 싫어하는 것, 두려워하는 것 등' }
// 수정 기록에서 긴 글은 앞부분만 보여 준다
const PREVIEW_MAX = 60
const preview = (v) => (v.length > PREVIEW_MAX ? `${v.slice(0, PREVIEW_MAX).replace(/\s+/g, ' ')}…` : v.replace(/\s+/g, ' '))

// 칸 이름 옆 도움말(입력 칸 안 흐린 글씨)
const HINT = {
  '이름': '바꾸면 파일 맨 위 제목 줄을 고칩니다 (주소는 그대로)',
  '약칭': '인물 목록 카드에 나오는 짧은 이름',
  '원어 이름': '페이지 뒤에 흐리게 까는 이름 (예: 한자, 영어)',
  '테마색': '#7B4FD6',
}
// 편집 칸에서는 [미정]을 빈칸으로 보여 준다.
// 긴 칸은 파일에 '- [미정]'처럼 목록 줄로 적혀 있기도 하다.
const isUnset = (v) => !v || /^(-\s*)?\[미정\]$/.test(v.trim())
const shown = (v) => (isUnset(v) ? '' : v)
// 저장할 값: 앞뒤 빈칸을 자르고, 비운 칸은 [미정](또는 빈 줄)으로
const normalize = (key, v) => {
  const t = String(v || '').trim()
  return t ? t : UNSET_WHEN_EMPTY.includes(key) ? '[미정]' : ''
}
// 둘 다 비었거나 [미정]이면 같은 값으로 본다.
const differs = (a, b) => !(isUnset(a) && isUnset(b)) && (a || '') !== (b || '')
const when = (iso) => new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })

// 검증 전 수정 표시: 금색 점, 가리키면 설명
export function EditDot() {
  return <span className="edit-dot" title="검증 전 수정" aria-label="검증 전 수정" />
}

// 편집 상태: 맨 위 13칸·긴 칸·관계를 한꺼번에 고치고 저장 한 번으로 저장한다.
// 입력 칸은 페이지 여러 곳(맨 위, 각 탭)에 나뉘어 보이고, 상태는 여기 하나에 모은다.
export function useCharacterEditForm({ character, values, base, onSaved }) {
  const { reload } = useCharacterEdits()
  const [form, setForm] = useState(() => Object.fromEntries(EDITABLE_KEYS.map((k) => [k, shown(values[k])])))
  const [rel, setRel] = useState(() => toRelForm(values['관계']))
  const [songs, setSongs] = useState(() => toSongForm(values['테마곡']))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  // 일러스트 칸이 { pending(), upload() }를 넣어 둔다. 그림을 바꿨으면 저장할 때 먼저 올린다.
  const artRef = useRef(null)

  const resetForms = useCallback((next) => {
    setForm(Object.fromEntries(EDITABLE_KEYS.map((k) => [k, shown(next[k])])))
    setRel(toRelForm(next['관계']))
    setSongs(toSongForm(next['테마곡']))
    setError('')
    setMsg('')
  }, [])
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setRow = (id, patch) => setRel((r) => ({ ...r, rows: r.rows.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  const addRow = () => setRel((r) => ({ ...r, rows: [...r.rows, { ...EMPTY_ROW, id: ++rowSeq }] }))
  const removeRow = (id) => setRel((r) => ({ ...r, rows: r.rows.filter((x) => x.id !== id) }))
  // 관계 줄 순서 바꾸기: list는 'rows' 또는 'otherRows', to는 옮길 자리(0부터)
  const moveRel = (list, id, to) => setRel((r) => {
    const arr = [...r[list]]
    const i = arr.findIndex((x) => x.id === id)
    if (i < 0 || i === to) return r
    const [item] = arr.splice(i, 1)
    arr.splice(Math.max(0, Math.min(to, arr.length)), 0, item)
    return { ...r, [list]: arr }
  })
  const setOther = (id, patch) => setRel((r) => ({ ...r, otherRows: r.otherRows.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  const addOther = () => setRel((r) => ({ ...r, otherRows: [...r.otherRows, { ...EMPTY_OTHER, id: ++rowSeq }] }))
  const removeOther = (id) => setRel((r) => ({ ...r, otherRows: r.otherRows.filter((x) => x.id !== id) }))
  const setSong = (id, patch) => setSongs((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  // 곡 순서 바꾸기: to는 옮길 자리(0부터)
  const moveSong = (id, to) => setSongs((s) => {
    const i = s.findIndex((x) => x.id === id)
    if (i < 0 || i === to) return s
    const arr = [...s]
    const [item] = arr.splice(i, 1)
    arr.splice(Math.max(0, Math.min(to, arr.length)), 0, item)
    return arr
  })
  const addSong = () => setSongs((s) => (s.length < MAX_SONGS ? [...s, blankSong()] : s))
  const removeSong = (id) => setSongs((s) => {
    const rest = s.filter((x) => x.id !== id)
    return rest.length ? rest : [blankSong()]
  })

  const snapshot = () => ({
    ...Object.fromEntries(EDITABLE_KEYS.map((k) => [k, normalize(k, form[k])])),
    '테마곡': normalize('테마곡', songText(songs, values['테마곡'])),
    '관계': relationText(rel, values['관계']),
  })
  const changedFrom = (next) => EDITABLE_KEYS.filter((k) => differs(next[k], values[k]))

  async function run(call, okMsg) {
    setBusy(true)
    setError('')
    setMsg('')
    const { error: err } = await call()
    setBusy(false)
    if (err) {
      console.warn('[CharacterEditor] 저장하지 못했어요:', err)
      setError(friendlyError(err))
      return false
    }
    await reload()
    setMsg(okMsg)
    return true
  }

  async function save(e) {
    e?.preventDefault()
    let next = snapshot()
    const art = artRef.current
    if (art?.pending()) {
      setBusy(true)
      setError('')
      setMsg('')
      try {
        const text = await art.upload()
        next = { ...next, '일러스트': normalize('일러스트', text) }
        setField('일러스트', text)
      } catch (err) {
        setBusy(false)
        return setError(err.userMessage || friendlyError(err) || '그림을 올리지 못했습니다.')
      }
      setBusy(false)
    }
    if (!next['이름']) return setError('이름은 비워 둘 수 없습니다.')
    const changed = changedFrom(next)
    if (changed.length === 0) return setMsg('바뀐 칸이 없습니다.')
    // 저장 직전에 서버의 최신 저장 값을 다시 읽고, 그 위에 이 화면에서 바꾼 칸만 얹는다.
    // 편집 화면을 오래 열어 둔 사이 다른 탭·기기에서 저장한 칸이 옛 값으로 덮이지 않게 하려는 것.
    setBusy(true)
    const { data: latest, error: readErr } = await supabase
      .from('character_edits')
      .select('fields')
      .eq('character_slug', character.slug)
      .order('created_at', { ascending: false })
      .limit(1)
    setBusy(false)
    if (readErr) {
      console.warn('[CharacterEditor] 최신 저장 값을 읽지 못했어요:', readErr)
      return setError(friendlyError(readErr))
    }
    // 긴 칸·관계가 생기기 전 기록에는 그 칸 값이 없다. 그 칸은 파일 값으로 본다.
    const current = Object.fromEntries(EDITABLE_KEYS.map((k) => [k, latest?.[0]?.fields?.[k] ?? base[k] ?? '']))
    const merged = { ...current, ...Object.fromEntries(changed.map((k) => [k, next[k]])) }
    const ok = await run(
      () => supabase.rpc('save_character_edit', { p_character_slug: character.slug, p_fields: merged, p_changed_keys: changed }),
      '저장했습니다.',
    )
    if (ok) onSaved()
  }

  async function restore(row) {
    // 긴 칸·관계가 생기기 전 기록에는 그 칸 값이 없다. 그 칸은 파일 값으로 본다.
    const next = Object.fromEntries(EDITABLE_KEYS.map((k) => [k, row.fields?.[k] ?? base[k] ?? '']))
    const changed = changedFrom(next)
    if (changed.length === 0) return setMsg('지금과 같은 상태입니다.')
    if (!window.confirm(`${when(row.created_at)}에 저장한 상태로 되돌리시겠습니까?`)) return
    const ok = await run(() => supabase.rpc('restore_character_edit', { p_id: row.id, p_changed_keys: changed }), '되돌렸습니다.')
    if (ok) resetForms(next)
  }

  async function restoreFile() {
    const next = Object.fromEntries(EDITABLE_KEYS.map((k) => [k, base[k] ?? '']))
    const changed = changedFrom(next)
    if (changed.length === 0) return setMsg('지금과 같은 상태입니다.')
    if (!window.confirm('사이트에서 고치기 전(세계관 파일)의 값으로 되돌리시겠습니까?')) return
    const ok = await run(
      () => supabase.rpc('save_character_edit', { p_character_slug: character.slug, p_fields: next, p_changed_keys: changed }),
      '파일 값으로 되돌렸습니다.',
    )
    if (ok) resetForms(next)
  }

  return { slug: character?.slug, artRef, form, setField, rel, setRow, addRow, removeRow, moveRel, setOther, addOther, removeOther, songs, setSong, moveSong, addSong, removeSong, busy, error, msg, save, restore, restoreFile, resetForms }
}

// 목록 분류: 인물 목록의 무리와(닌자면) 유파·하위 유파. 편집 모드 맨 위 인적사항의 직업/소속 칸 바로 뒤에 둔다. 처음 값은 표(characters/_index.md 등)로 나눈 자리이고,
// 표와 같은 자리를 고르면 빈 값으로 둔다(그대로 두면 저장되지 않음). (src/lib/characterGroups.js)
const LIST_GROUPS = groupList()
const LIST_SCHOOLS = schoolList()
function ListGroupField({ ed, dotKeys }) {
  const { form, setField, slug } = ed
  const baseChar = world.characters.find((c) => c.slug === slug)
  if (!baseChar) return null
  const defGroup = defaultGroupKey(baseChar, LIST_GROUPS)
  const defSchool = defGroup === '닌자' ? defaultSchoolKey(baseChar) : ''
  const defSub = defSchool ? defaultSubKey(baseChar, LIST_SCHOOLS) : ''
  const picked = parseListValue(form[LIST_KEY])
  const known = picked.group && LIST_GROUPS.some((g) => g.key === picked.group)
  const group = known ? picked.group : defGroup
  const school = known ? picked.school : defSchool
  const subs = LIST_SCHOOLS.find((x) => x.key === school)?.subs || []
  const sub = known ? (subs.some((x) => x.key === picked.sub) ? picked.sub : '') : defSub
  const set = (g, sc, sb) => {
    const nextSchool = g === '닌자' ? sc : ''
    const nextSub = nextSchool && (LIST_SCHOOLS.find((x) => x.key === nextSchool)?.subs || []).some((x) => x.key === sb) ? sb : ''
    const same = g === defGroup && nextSchool === defSchool && nextSub === defSub
    setField(LIST_KEY, same ? '' : writeListValue(g, nextSchool, nextSub))
  }
  return (
    <div className="field list-group-field" role="group" aria-label={LIST_KEY}>
      <span>
        {LIST_KEY}
        {dotKeys.has(LIST_KEY) && <EditDot />}
      </span>
      <span className="char-editor-input">
        <select id="edit-list-group" aria-label="무리" value={group} onChange={(e) => set(e.target.value, school, sub)}>
          {LIST_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
        </select>
        {group === '닌자' && (
          <select id="edit-list-school" aria-label="유파" value={school} onChange={(e) => set(group, e.target.value, '')}>
            <option value="">유파 없음</option>
            {LIST_SCHOOLS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        )}
        {group === '닌자' && subs.length > 0 && (
          <select id="edit-list-sub" aria-label="하위 유파" value={sub} onChange={(e) => set(group, school, e.target.value)}>
            <option value="">하위 유파 없음</option>
            {subs.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        )}
      </span>
    </div>
  )
}

// 스포이드 그림
function DropperIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4.5l5 5" />
      <path d="M17 2.5a2.1 2.1 0 0 1 3 3L17.5 8 16 6.5z" />
      <path d="M15.5 7.5L6 17l-1 3 3-1 9.5-9.5" />
    </svg>
  )
}

// 페이지 맨 위: 한 줄짜리 13칸 + 테마곡 + 일러스트 + 수정 기록
export function EditTopFields({ ed, dotKeys, history }) {
  const { form, setField, busy, songs, setSong, moveSong, addSong, removeSong } = ed
  const songDrag = useRowDrag((list, id, to) => moveSong(id, to), songs)
  // 테마색 스포이드: 지금 일러스트(올린 그림은 그 주소, 세계관 폴더 그림은 images/)나 저장 전 새 그림에서 찍는다
  const [colorPick, setColorPick] = useState(null)
  const artFile = parseIllustration(form['일러스트']).file
  const artSrc = !artFile ? null : isUploadedArt(artFile) ? artFile : /^https?:/i.test(artFile) ? null : imageSrc(`images/${encodeURIComponent(artFile)}`)
  const openColorPick = () => setColorPick({ source: ed.artRef?.current?.canvas?.() || null })
  const hexOk = (v) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())
  const fullHex = (v) => { const t = v.trim(); return t.length === 4 ? '#' + [...t.slice(1)].map((x) => x + x).join('') : t }
  return (
    <section className="char-editor" aria-label="한 줄짜리 칸 편집">
      <div className="char-editor-grid">
        {LINE_KEYS.filter((k) => k !== '테마곡' && k !== '일러스트').map((k) => (
          <Fragment key={k}>
          <label className="field" htmlFor={`edit-${k}`}>
            <span>
              {k}
              {dotKeys.has(k) && <EditDot />}
            </span>
            <span className="char-editor-input">
              {k === '테마색' && (
                // 색 네모를 누르면 색 고르기 판이 열린다
                <span className="char-editor-swatch is-picker" style={{ background: hexOk(form[k]) ? form[k].trim() : 'transparent' }} title="색 고르기 판">
                  <input type="color" value={hexOk(form[k]) ? fullHex(form[k]).toLowerCase() : '#7b4fd6'} onChange={(e) => setField(k, e.target.value.toUpperCase())} aria-label="테마색 고르기 판" />
                </span>
              )}
              {k === '한 줄 소개' ? (
                // 한 줄 소개는 Enter로 줄을 바꿀 수 있다. 파일에는 한 줄로 두고 줄바꿈 자리를 <br>로 적는다.
                <textarea id={`edit-${k}`} rows={2} maxLength={300} value={form[k].replace(/<br\s*\/?>/gi, '\n')} placeholder={HINT[k] || '미정'} onChange={(e) => setField(k, e.target.value.replace(/\r?\n/g, '<br>'))} />
              ) : (
                <input id={`edit-${k}`} type="text" maxLength={300} value={form[k]} placeholder={HINT[k] || '미정'} onChange={(e) => setField(k, e.target.value)} />
              )}
              {k === '테마색' && (artSrc || ed.artRef?.current?.pending?.()) && (
                <button type="button" className="char-editor-dropper" onClick={(e) => { e.preventDefault(); openColorPick() }} title="그림에서 색 고르기" aria-label="그림에서 테마색 고르기">
                  <DropperIcon />
                </button>
              )}
            </span>
          </label>
          {k === '직업/소속' && <ListGroupField ed={ed} dotKeys={dotKeys} />}
          </Fragment>
        ))}
      </div>
      <ArtColorPicker open={Boolean(colorPick)} src={artSrc} source={colorPick?.source} onPick={(hex) => setField('테마색', hex)} onClose={() => setColorPick(null)} />

      <div className="song-editor" role="group" aria-label="테마곡" data-drag-box>
        <span className="song-editor-label">
          테마곡
          {dotKeys.has('테마곡') && <EditDot />}
        </span>
        {songs.map((s, i) => (
          <div key={s.id} {...songDrag.rowProps('songs', s.id, 'song-editor-row')}>
            <input type="text" aria-label={`${i + 1}번째 곡 유튜브 주소`} placeholder="유튜브 주소" maxLength={120} value={s.url} onChange={(e) => setSong(s.id, { url: e.target.value })} />
            <input type="text" aria-label={`${i + 1}번째 곡 이름`} placeholder={`곡 이름 (비우면 테마${i + 1})`} maxLength={30} value={s.title} onChange={(e) => setSong(s.id, { title: e.target.value })} />
            <RowActions grip={songDrag.grip('songs', s.id)} what="곡" onRemove={() => removeSong(s.id)} />
          </div>
        ))}
        {songs.length < MAX_SONGS && <button type="button" className="link-button song-editor-add" onClick={addSong}>+ 곡 더하기</button>}
        <p className="song-editor-note">곡은 3곡까지 넣을 수 있습니다. 곡 이름을 비우면 '테마1'처럼 번호로 나옵니다.</p>
      </div>

      <div className="song-editor art-editor" role="group" aria-label="일러스트">
        <span className="song-editor-label">
          일러스트
          {dotKeys.has('일러스트') && <EditDot />}
        </span>
        <IllustrationUpload slug={ed.slug} value={form['일러스트']} onChange={(v) => setField('일러스트', v)} uploaderRef={ed.artRef} />
      </div>

      <details className="char-editor-history">
        <summary>수정 기록 {history.length}</summary>
        {history.length === 0 && <p className="muted">아직 사이트에서 고친 기록이 없습니다.</p>}
        <ol className="edit-history">
          {history.map((row, i) => (
            <li key={row.id} className="edit-row">
              <div className="edit-row-head">
                <span>{when(row.created_at)} · {row.nickname}</span>
                {!row.verified_at && <EditDot />}
                {i === 0 ? <span className="muted">지금 상태</span> : (
                  <button type="button" className="link-button" disabled={busy} onClick={() => ed.restore(row)}>이 상태로 되돌리기</button>
                )}
              </div>
              <ul className="edit-row-changes">
                {(row.changed_keys || []).map((k) => (
                  <li key={k}><span className="edit-key">{k}</span> {k === '일러스트' ? (row.fields?.[k] ? '그림을 바꿈' : '그림을 뺌') : preview(shown(row.fields?.[k])) || <span className="muted">미정</span>}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        {history.length > 0 && (
          <button type="button" className="link-button" disabled={busy} onClick={ed.restoreFile}>세계관 파일 값으로 되돌리기</button>
        )}
      </details>
    </section>
  )
}

// 탭 안: 긴 칸 글 상자 (칸 제목은 페이지의 칸 제목 모양 그대로)
export function EditSections({ ed, keys, dotKeys }) {
  const { form, setField } = ed
  return (
    <div className="char-editor-long">
      {keys.map((k) => k === '배경 이야기' ? <EditStory key={k} ed={ed} dot={dotKeys.has(k)} /> : (
        <section key={k} className="char-section">
          <div className="char-section-head">
            <h2><label htmlFor={`edit-${k}`}>{k}</label>{dotKeys.has(k) && <EditDot />}</h2>
          </div>
          <textarea
            id={`edit-${k}`}
            maxLength={3000}
            rows={Math.min(18, Math.max(3, form[k].split('\n').length + Math.floor(form[k].length / 70) + 1))}
            value={form[k]}
            placeholder={FACT_HOME_HINT[k] || '미정'}
            onChange={(e) => setField(k, e.target.value)}
          />
        </section>
      ))}
    </div>
  )
}

// 배경 이야기 편집: 글 상자 + 배경 목록(장점·단점). 둘을 합쳐 '배경 이야기' 칸 하나로 저장한다. (src/lib/backgrounds.js)
let bgSeq = 0
const EMPTY_BG = { plus: true, name: '', points: '', desc: '', effect: '' }
function EditStory({ ed, dot }) {
  const k = '배경 이야기'
  const { setField } = ed
  // 처음 한 번 나눠 두고, 바뀔 때마다 다시 합쳐 칸에 넣는다 (이름 빈 줄은 입력 중에도 화면에 남긴다)
  const [story, setStory] = useState(() => splitBackgrounds(ed.form[k]).story)
  const [items, setItems] = useState(() => splitBackgrounds(ed.form[k]).items.map((b) => ({ ...b, id: ++bgSeq })))
  const save = (nextStory, nextItems) => {
    setStory(nextStory)
    setItems(nextItems)
    setField(k, joinBackgrounds(nextStory, nextItems))
  }
  const change = (id, patch) => save(story, items.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  const move = (id, to) => {
    const i = items.findIndex((x) => x.id === id)
    if (i < 0 || i === to) return
    const arr = [...items]
    const [item] = arr.splice(i, 1)
    arr.splice(Math.max(0, Math.min(to, arr.length)), 0, item)
    save(story, arr)
  }
  const { grip, rowProps } = useRowDrag((list, id, to) => move(id, to), items)
  return (
    <>
      <section className="char-section bg-section">
        <div className="char-section-head">
          <h2>배경</h2>
        </div>
        <div className="rel-editor" data-drag-box>
          {items.map((b) => (
            <div key={b.id} {...rowProps('bg', b.id, `rel-editor-row bg-edit-row ${b.plus ? 'plus' : 'minus'}`)}>
              <div className="bg-edit-head">
                <span className="bg-edit-kind" role="group" aria-label="장점·단점">
                  <button type="button" className={b.plus ? 'on' : ''} aria-pressed={b.plus} onClick={() => change(b.id, { plus: true })}>장점</button>
                  <button type="button" className={b.plus ? '' : 'on'} aria-pressed={!b.plus} onClick={() => change(b.id, { plus: false })}>단점</button>
                </span>
                <input type="text" aria-label="배경 이름" placeholder="배경 이름" maxLength={30} value={b.name} onChange={(e) => change(b.id, { name: e.target.value })} />
                <input type="text" className="bg-edit-points" aria-label="공적점" placeholder="공적점" inputMode="numeric" maxLength={3} value={b.points} onChange={(e) => change(b.id, { points: e.target.value.replace(/\D/g, '') })} />
                <RowActions grip={grip('bg', b.id)} what="배경" onRemove={() => save(story, items.filter((x) => x.id !== b.id))} />
              </div>
              <label className="rel-editor-sub">
                <span>설명</span>
                <input type="text" placeholder="왜 이런 배경이 붙었는지 한 줄" maxLength={200} value={b.desc} onChange={(e) => change(b.id, { desc: e.target.value })} />
              </label>
              <label className="rel-editor-sub bg-edit-effect">
                <span>효과</span>
                <textarea rows={Math.max(2, b.effect.split('\n').reduce((n, l) => n + 1 + Math.floor(l.length / 42), 0))} maxLength={1000} placeholder="줄마다 한 문장" value={b.effect} onChange={(e) => change(b.id, { effect: e.target.value })} />
              </label>
            </div>
          ))}
          <button type="button" className="link-button rel-editor-add" onClick={() => save(story, [...items, { ...EMPTY_BG, id: ++bgSeq }])}>+ 배경 추가</button>
        </div>
      </section>
      <section className="char-section">
        <div className="char-section-head">
          <h2><label htmlFor="edit-배경-이야기">{k}</label>{dot && <EditDot />}</h2>
        </div>
        <textarea
          id="edit-배경-이야기"
          maxLength={3000}
          rows={Math.min(18, Math.max(3, story.split('\n').length + Math.floor(story.length / 70) + 1))}
          value={story}
          placeholder="미정"
          onChange={(e) => save(e.target.value, items)}
        />
      </section>
    </>
  )
}

// 줄 끌어 옮기기(관계·테마곡 공용): 손잡이(⠿)를 누른 채 위아래로 끌면 줄이 포인터를 따라 움직이고,
// 자리를 내주는 다른 줄은 미끄러지듯 옮겨 간다. 마우스·터치 모두 포인터 이벤트로 처리한다.
// 위치 계산은 offsetTop(움직이는 효과를 뺀 원래 자리)으로 하고, 움직임은 transform으로만 보여 준다.
const SLIDE = 'transform 180ms ease'
// 끄는 중 포인터가 화면 위·아래 끝에서 이만큼(px) 안에 들어오면 화면을 굴린다. 끝에 붙을수록 빨라지고, 한 프레임에 최대 SCROLL_MAX px.
const EDGE = 80
const SCROLL_MAX = 18
// onMove(list, id, to)로 순서를 바꾸고, items가 바뀌면(다시 그린 뒤) 다른 줄을 미끄러뜨린다.
// 줄 요소에는 rowProps(list, id, 기본 class)를, 줄들을 감싼 요소에는 data-drag-box를 단다.
function useRowDrag(onMove, items) {
  const [dragging, setDragging] = useState(null)
  // 이벤트 처리용: { list, id, el, box, startY, startScroll, startTop, lastY, raf }
  const dragRef = useRef(null)
  // 순서를 바꾸기 직전 다른 줄들이 화면에 있던 자리 (id → top)
  const prevTops = useRef(null)
  const rowsOf = (d) => [...d.box.querySelectorAll(`[data-drag-list="${d.list}"]`)]
  // 끌고 있는 줄을 포인터 자리에 둔다 (화면을 굴린 만큼도 더한다)
  const follow = (d) => {
    const ty = d.lastY + window.scrollY - (d.startY + d.startScroll) - (d.el.offsetTop - d.startTop)
    d.el.style.transform = `translateY(${ty}px)`
    return ty
  }
  const start = (e, list, id) => {
    e.preventDefault()
    const el = e.currentTarget.closest('[data-drag-id]')
    el.style.transition = 'none'
    dragRef.current = { list, id, el, box: el.closest('[data-drag-box]'), startY: e.clientY, startScroll: window.scrollY, startTop: el.offsetTop, lastY: e.clientY, raf: 0 }
    setDragging({ list, id })
    // 움직임은 손잡이가 아니라 화면 전체(window)에서 받는다.
    // 줄 순서가 바뀌면 브라우저가 손잡이의 포인터 잡기(pointer capture)를 풀어 버려서, 빨리 끌면 손잡이 밖의 움직임을 놓쳤다.
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', stop)
    // 휠이나 자동 굴림으로 화면이 움직여도 끄는 줄이 포인터를 따라오게 한다
    window.addEventListener('scroll', onScroll, { passive: true })
    document.body.style.userSelect = 'none'
    dragRef.current.raf = requestAnimationFrame(autoScroll)
  }
  // 포인터가 화면 위·아래 끝 근처에 있으면 매 프레임 조금씩 화면을 굴린다
  const autoScroll = () => {
    const d = dragRef.current
    if (!d) return
    const h = window.innerHeight
    const near = d.lastY < EDGE ? -(EDGE - d.lastY) : d.lastY > h - EDGE ? d.lastY - (h - EDGE) : 0
    if (near) window.scrollBy(0, Math.max(-1, Math.min(1, near / EDGE)) * SCROLL_MAX)
    d.raf = requestAnimationFrame(autoScroll)
  }
  const onScroll = () => {
    if (dragRef.current) place(dragRef.current)
  }
  const move = (e) => {
    const d = dragRef.current
    if (!d) return
    d.lastY = e.clientY
    place(d)
  }
  // 끄는 줄을 포인터 자리에 두고, 다른 줄의 가운데를 넘었으면 순서를 바꾼다
  const place = (d) => {
    const ty = follow(d)
    const center = d.el.offsetTop + ty + d.el.offsetHeight / 2
    const rows = rowsOf(d)
    const others = rows.filter((el) => el !== d.el)
    // 끌고 있는 줄을 뺀 나머지 중 가운데가 끄는 줄 가운데보다 위에 있는 줄 수 = 들어갈 자리
    const to = others.filter((el) => el.offsetTop + el.offsetHeight / 2 < center).length
    if (to === rows.indexOf(d.el)) return
    prevTops.current = new Map(others.map((el) => [el.dataset.dragId, el.getBoundingClientRect().top]))
    onMove(d.list, d.id, to)
  }
  // 순서가 바뀐 뒤 그리기 전에: 다른 줄은 예전 자리에서 새 자리로 미끄러지게, 끄는 줄은 포인터 자리에 다시 둔다
  useLayoutEffect(() => {
    const d = dragRef.current
    const prev = prevTops.current
    if (!d || !prev) return
    prevTops.current = null
    for (const el of rowsOf(d)) {
      if (el === d.el || !prev.has(el.dataset.dragId)) continue
      el.style.transition = 'none'
      el.style.transform = ''
      const delta = prev.get(el.dataset.dragId) - el.getBoundingClientRect().top
      if (!delta) continue
      el.style.transform = `translateY(${delta}px)`
      void el.offsetHeight // 시작 자리를 먼저 그리게 한다
      el.style.transition = SLIDE
      el.style.transform = ''
    }
    follow(d)
  }, [items])
  const stop = () => {
    const d = dragRef.current
    if (!d) return
    dragRef.current = null
    setDragging(null)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', stop)
    window.removeEventListener('scroll', onScroll)
    cancelAnimationFrame(d.raf)
    document.body.style.userSelect = ''
    // 놓으면 제자리로 미끄러져 들어간다
    d.el.style.transition = SLIDE
    d.el.style.transform = ''
    d.el.addEventListener('transitionend', () => { d.el.style.transition = '' }, { once: true })
  }
  const end = (e) => {
    move(e)
    stop()
  }
  const grip = (list, id) => ({ onPointerDown: (e) => start(e, list, id) })
  const rowProps = (list, id, base) => ({ 'data-drag-list': list, 'data-drag-id': id, className: `${base}${dragging?.list === list && dragging.id === id ? ' is-dragging' : ''}` })
  return { grip, rowProps }
}

// 입력 줄 오른쪽(관계·테마곡): 끌기 손잡이·지우기
function RowActions({ grip, onRemove, what }) {
  return (
    <span className="rel-editor-actions">
      <span className="rel-editor-grip" role="button" aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기" {...grip}>⠿</span>
      <button type="button" className="rel-editor-delete" aria-label={`이 ${what} 지우기`} title="지우기" onClick={onRemove}>✕</button>
    </span>
  )
}

// 관계 탭: 관계마다 입력 줄 + 그 밖의 관계
export function EditRelations({ ed, character, dotKeys }) {
  const { rel, setRow, addRow, removeRow, moveRel, setOther, addOther, removeOther } = ed
  const { grip, rowProps } = useRowDrag(moveRel, rel)
  return (
    <section className="char-section">
      <div className="char-section-head">
        <h2>관계{dotKeys.has('관계') && <EditDot />}</h2>
      </div>
      <div className="rel-editor" data-drag-box>
        {rel.rows.map((r) => (
          <div key={r.id} {...rowProps('rows', r.id, 'rel-editor-row')}>
            <div className="rel-editor-head">
              <CharacterPicker
                ariaLabel="상대"
                value={r.target}
                exclude={character.slug}
                onChange={(slug) => {
                  const person = PEOPLE.find((p) => p.slug === slug)
                  setRow(r.id, { target: slug, name: person?.name || '' })
                }}
              />
              <input type="text" aria-label="선 이름" placeholder="선 이름 (예: 옛 동료)" maxLength={40} value={r.label} onChange={(e) => setRow(r.id, { label: e.target.value })} />
              <span className="rel-editor-color">
                <span className="rel-editor-swatch" style={{ background: LINE_COLORS[r.color] || 'transparent' }} aria-hidden="true" />
                <select aria-label="선 종류" value={r.color} onChange={(e) => setRow(r.id, { color: e.target.value })}>
                  <option value="">선 종류 고르기</option>
                  {Object.keys(LINE_COLORS).map((c) => <option key={c} value={c}>{LINE_MEANINGS[c]}</option>)}
                </select>
              </span>
              <RowActions grip={grip('rows', r.id)} what="관계" onRemove={() => removeRow(r.id)} />
            </div>
            <label className="rel-editor-sub">
              <span>접점</span>
              <input type="text" placeholder="만난 사건이나 한두 단어" value={r.meet} onChange={(e) => setRow(r.id, { meet: e.target.value })} />
            </label>
            <label className="rel-editor-sub">
              <span>속마음</span>
              <input type="text" placeholder="그 인물 목소리의 혼잣말 (따옴표 없이)" value={r.thought} onChange={(e) => setRow(r.id, { thought: e.target.value })} />
            </label>
          </div>
        ))}
        <button type="button" className="link-button rel-editor-add" onClick={addRow}>+ 관계 추가</button>
        <h3 className="rel-editor-others-title">그 밖의 관계 <span className="muted">인물 파일이 없는 관계 (예: 가족, 단체)</span></h3>
        {rel.otherRows.map((r) => (
          <div key={r.id} {...rowProps('otherRows', r.id, 'rel-editor-row')}>
            <div className="rel-editor-head rel-editor-head-other">
              <input type="text" aria-label="대상" placeholder="대상 (예: 어머니, 반 친구들)" value={r.who} onChange={(e) => setOther(r.id, { who: e.target.value })} />
              <input type="text" aria-label="관계 이름" placeholder="관계 이름 (예: 가족)" maxLength={60} value={r.label} onChange={(e) => setOther(r.id, { label: e.target.value })} />
              <RowActions grip={grip('otherRows', r.id)} what="관계" onRemove={() => removeOther(r.id)} />
            </div>
            <label className="rel-editor-sub">
              <span>접점</span>
              <input type="text" placeholder="만난 사건이나 한두 단어" value={r.meet} onChange={(e) => setOther(r.id, { meet: e.target.value })} />
            </label>
            <label className="rel-editor-sub">
              <span>속마음</span>
              <input type="text" placeholder="이 인물 목소리의 혼잣말 (따옴표 없이)" value={r.thought} onChange={(e) => setOther(r.id, { thought: e.target.value })} />
            </label>
            {r.hasNote && (
              <label className="rel-editor-sub">
                <span>덧붙임</span>
                <input type="text" placeholder="그 밖에 적을 것" value={r.note} onChange={(e) => setOther(r.id, { note: e.target.value })} />
              </label>
            )}
          </div>
        ))}
        <button type="button" className="link-button rel-editor-add" onClick={addOther}>+ 그 밖의 관계 추가</button>
      </div>
    </section>
  )
}

// 화면 아래에 붙어 있는 저장 줄: 어느 탭에서든 저장 한 번으로 전부 저장한다.
// 편집 모드 맨 아래: 이 인물 지우기 (만든 사람·진만 편집 모드를 열 수 있다). 지우면 정리 전까지 내 글에서 되살릴 수 있다.
export function RemoveCharacter({ character }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    if (!window.confirm(`'${character.name}'을(를) 지울까요?\n사이트에서 바로 사라지고, 정리 전까지 '내 글'에서 되살릴 수 있습니다.`)) return
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('remove_character', { p_slug: character.slug })
    setBusy(false)
    if (err) {
      console.warn('[CharacterEditor] 인물을 지우지 못했어요:', err)
      return setError(friendlyError(err))
    }
    window.location.hash = '#/characters'
    window.location.reload()
  }
  return (
    <section className="char-remove" aria-label="인물 지우기">
      <button type="button" className="link-button char-remove-button" onClick={remove} disabled={busy}>{busy ? '지우는 중…' : '이 인물 지우기'}</button>
      <p className="muted char-remove-note">지운 인물은 정리 전까지 '내 글'에서 되살릴 수 있습니다.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}

export function EditBar({ ed, onCancel }) {
  return (
    <div className="char-edit-bar">
      <span className="char-edit-bar-note">편집 모드 · 탭을 옮겨도 수정 중인 내용은 유지됩니다.</span>
      {ed.error && <span className="form-error" role="alert">{ed.error}</span>}
      {ed.msg && <span className="form-ok" role="status">{ed.msg}</span>}
      <button type="button" className="button" onClick={onCancel} disabled={ed.busy}>취소</button>
      <button type="button" className="button primary" onClick={ed.save} disabled={ed.busy}>{ed.busy ? '저장 중…' : '저장'}</button>
    </div>
  )
}
