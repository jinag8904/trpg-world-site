import { useId, useMemo, useRef, useState } from 'react'
import world from '../lib/world.js'

// 캐릭터 고르기 칸: 글자 일부를 치면 맞는 캐릭터만 아래에 추려 보여 준다. 비워 두고 열면 전체 목록.
// 앞의 전환 버튼으로 이름으로 찾을지, 소속으로 찾을지 고른다.
// - 이름: 가나다순, 띄어쓰기는 무시하고 이름에서 찾는다.
// - 소속: 인물 목록(_index.md)의 소속 글과 인물 파일의 소속 칸에서 찾는다. 세력(유파) 단위로 모아서 보여 주고, 이름 옆에 세력 아래 소속을 작게 단다.
// value: 고른 인물의 파일 이름(slug), 안 골랐으면 ''. onChange(slug): 고르거나 지울 때 부른다.
// exclude: 목록에서 뺄 인물(예: 관계 편집에서 자기 자신)
const ALL_PEOPLE = [...world.characters].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
const NO_AFFILIATION = '소속 미정'
const affiliationOf = (p) => {
  const a = (p.affiliation || '').trim()
  return !a || a === '[미정]' ? '' : a
}
// 세력 이름: 세력 목록 순서 그대로 ('유파: ' 머리는 뗀다)
const FACTIONS = world.factions.map((f) => f.name.replace(/^유파:\s*/, ''))
// 맞춰 볼 때는 긴 이름(유파·조직)을 먼저, '도사'·'닌자'처럼 넓은 이름은 나중에 본다
const MATCH_ORDER = [...FACTIONS].sort((a, b) => b.length - a.length)
const OTHER = '그 밖'
// 소속 글이 어느 세력인지: 괄호 밖에서 먼저 찾고, 없으면 괄호 속(예: '사실상 무소속 (시스템상 오니의 혈통 · …)')에서 찾는다
const factionOf = (p) => {
  const a = affiliationOf(p)
  if (!a) return NO_AFFILIATION
  const head = a.replace(/\s*[([].*$/, '')
  return MATCH_ORDER.find((f) => head.includes(f)) || MATCH_ORDER.find((f) => a.includes(f)) || OTHER
}
// 소속으로 찾을 글: 인물 목록의 소속 칸 + 인물 파일의 소속 칸(링크 문법은 빼고 글자만)
const SECTION_LINK = /\[([^\]]+)\]\([^)]+\)/g
const searchTextOf = (p) => {
  const section = (p.sections || []).find((s) => s.title === '소속')?.markdown || ''
  return `${affiliationOf(p)} ${section.replace(SECTION_LINK, '$1')}`
}
// 이름 옆에 작게 다는 글: 소속 글에서 '닌자 세력 · '과 세력 이름이 든 첫 마디(예: '도사 학교')를 뗀 나머지
// 괄호 속에서 세력을 찾은 사람(예: 사실상 무소속)은 소속 글을 그대로 단다.
const subOf = (p, faction) => {
  if (!affiliationOf(p).replace(/\s*[([].*$/, '').includes(faction)) return affiliationOf(p)
  const parts = affiliationOf(p).replace(/^닌자 세력\s*·\s*/, '').split(/\s*·\s*/)
  if (parts[0].includes(faction)) parts.shift()
  return parts.join(' · ')
}
const GROUP_ORDER = [...FACTIONS, OTHER, NO_AFFILIATION]
// 소속 모드 전체 목록: 세력 목록 순서(그 밖·미정은 맨 뒤), 같은 세력 안에서는 이름순
const BY_AFFILIATION = [...ALL_PEOPLE].sort((a, b) => GROUP_ORDER.indexOf(factionOf(a)) - GROUP_ORDER.indexOf(factionOf(b)) || a.name.localeCompare(b.name, 'ko'))
const MODES = [
  { key: 'name', label: '이름', placeholder: '이름으로 찾기 (예: 동우)' },
  { key: 'affiliation', label: '소속', placeholder: '소속으로 찾기 (예: 히라사카)' },
]
const squash = (s) => s.replace(/\s+/g, '')

export default function CharacterPicker({ value, onChange, exclude = null, id, ariaLabel = '캐릭터' }) {
  const listId = useId()
  const [mode, setMode] = useState('name')
  const byAff = mode === 'affiliation'
  const people = useMemo(() => (byAff ? BY_AFFILIATION : ALL_PEOPLE).filter((p) => p.slug !== exclude), [exclude, byAff])
  const picked = people.find((p) => p.slug === value) || null
  const [text, setText] = useState(null) // 치는 중인 글. null이면 고른 이름을 보여 준다.
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listRef = useRef(null)
  const inputRef = useRef(null)

  const query = squash(text ?? '')
  const matches = query ? people.filter((p) => squash(byAff ? searchTextOf(p) : p.name).includes(query)) : people

  function choose(p) {
    onChange(p.slug)
    setText(null)
    setOpen(false)
  }

  function switchMode(next) {
    setMode(next)
    setText(null)
    setActive(0)
    setOpen(true)
    inputRef.current?.focus()
  }

  function move(step) {
    if (!matches.length) return
    const next = (active + step + matches.length) % matches.length
    setActive(next)
    // 소속 모드에는 소속 제목 줄이 섞여 있어서, 고를 수 있는 줄(option)만 센다.
    listRef.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' })
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      else move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      if (matches[active]) choose(matches[active])
    } else if (e.key === 'Escape') {
      if (open) e.preventDefault() // 창(dialog) 안에서 쓸 때 목록만 닫히고 창은 남게
      setOpen(false)
      setText(null)
    }
  }

  const items = []
  matches.forEach((p, i) => {
    // 소속 모드: 세력이 바뀌는 자리에 세력 제목 줄을 넣는다
    const group = factionOf(p)
    if (byAff && (i === 0 || group !== factionOf(matches[i - 1]))) {
      items.push(<li key={`g-${group}`} role="presentation" className="char-picker-group">{group}</li>)
    }
    const sub = byAff && group !== NO_AFFILIATION ? subOf(p, group) : ''
    items.push(
      <li
        key={p.slug}
        role="option"
        aria-selected={p.slug === value}
        className={i === active ? 'char-picker-item active' : 'char-picker-item'}
        // 입력 칸의 blur보다 먼저 고르도록 mousedown에서 처리한다.
        onMouseDown={(e) => {
          e.preventDefault()
          choose(p)
        }}
        onMouseEnter={() => setActive(i)}
      >
        <span>
          {p.name}
          {sub && <span className="char-picker-sub">{sub}</span>}
        </span>
        {p.creatorName && <span className="char-picker-creator">{p.creatorName}</span>}
      </li>,
    )
  })

  return (
    <div className="char-picker">
      <span className="char-picker-mode" role="group" aria-label="찾는 방식">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={mode === m.key}
            className={mode === m.key ? 'active' : ''}
            // 누르는 동안 입력 칸이 포커스를 잃어 목록이 닫히지 않게 mousedown에서 막는다.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => switchMode(m.key)}
          >
            {m.label}
          </button>
        ))}
      </span>
      <input
        id={id}
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={MODES.find((m) => m.key === mode).placeholder}
        value={text ?? picked?.name ?? ''}
        onChange={(e) => {
          setText(e.target.value)
          setActive(0)
          setOpen(true)
          // 글을 다 지우면 고른 것도 지운다.
          if (!e.target.value.trim() && value) onChange('')
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setText(null)
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul className="char-picker-list" id={listId} role="listbox" ref={listRef}>
          {matches.length === 0 && <li className="char-picker-none">맞는 캐릭터가 없습니다.</li>}
          {items}
        </ul>
      )}
    </div>
  )
}
