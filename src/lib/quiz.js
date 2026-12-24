import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import { shortNameOf } from './world.js'
import { useCharacterEdits, useEditedCharacters, overridesOf } from './characterEdits.jsx'
import settings from '../data/settings.json'

// 퀴즈: 주제별로 인물을 맞힌다. 문제 만들기, 이름 가리기, 정답 판단.
// 금주의 질문 답 문제는 창고(supabase/quiz.sql)에서 꺼내고, 나머지는 세계관 데이터로 만든다.

// 금주의 질문 답 주제는 질문이 많이 모일 때까지 가려 둔다(진, 2026-12-10). 다시 열려면 아래 줄의 주석을 푼다.
// 목록·종합 퀴즈 모두 이 목록에 있는 주제만 쓴다.
export const TOPICS = [
  { id: 'answer', icon: 'M4 5h16v11H9l-5 4zM10 9a2 2 0 1 1 2.5 1.9c-.4.2-.5.5-.5 1M12 14h.01', label: '금주의 질문 답으로 맞히기', desc: '지난 금주의 질문에 단 답을 보고 누구의 답인지 맞힙니다.' },
  { id: 'quote', icon: 'M10 7H5v6h5zM10 13c0 2.5-1.5 4-4 4.5M19 7h-5v6h5zM19 13c0 2.5-1.5 4-4 4.5', label: '대사로 맞히기', desc: '프로필의 대사를 보고 누구의 대사인지 맞힙니다.' },
  { id: 'profile', icon: 'M3 5h18v14H3zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.8 16.2c.3-1.6 1.6-2.7 3.2-2.7s2.9 1.1 3.2 2.7M15 10h3M15 14h3', label: '인적사항으로 맞히기', desc: '인적사항 몇 줄을 보고 누구인지 맞힙니다.' },
  { id: 'belief', icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.8.7 1.3 1.5 1.3 2.4h5c0-.9.5-1.7 1.3-2.4A6 6 0 0 0 12 3z', label: '사상/신념으로 맞히기', desc: '사상/신념 한 줄을 보고 누구인지 맞힙니다.' },
  { id: 'theme_song', icon: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', label: '테마곡으로 맞히기', desc: '테마곡을 듣고 누구의 곡인지 맞힙니다.' },
  { id: 'mixed', icon: 'M3 7h4l10 10h4M18 14l3 3-3 3M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3', label: '종합', desc: '모든 주제의 문제를 섞어서 냅니다.' },
]
export const topicOf = (id) => TOPICS.find((t) => t.id === id) || null

// 인적사항 출제 범위(진이 정함). 취미와 버릇이 둘 다 채워진 인물만 문제로 낸다.
const PROFILE_FIELDS = Array.isArray(settings.quizProfileFields) ? settings.quizProfileFields : ['취미', '버릇', '성별(여/남)']
const PROFILE_REQUIRED = ['취미', '버릇']
// 시작 화면에서 고르는 문제 수('전부'는 늘 함께)
export const QUIZ_COUNTS = (Array.isArray(settings.quizCounts) ? settings.quizCounts : [10, 20]).map(Number).filter((n) => n > 0)
// 테마곡을 들려주는 초
export const SONG_SECONDS = Number(settings.quizSongSeconds) > 0 ? Number(settings.quizSongSeconds) : 15

const filled = (v) => {
  const s = String(v ?? '').trim()
  return s && !s.includes('[미정]') ? s : ''
}
// 화면에 보이는 칸 이름: '성별(여/남)' → '성별'
export const fieldLabel = (key) => key.replace(/\s*\([^)]*\)/g, '').trim()

// ── 이름 ──
// 띄어쓰기·마침표·가운뎃점을 빼고 소문자로 맞춘다.
const norm = (s) => String(s || '').replace(/[\s.·・]/g, '').toLowerCase()

// 성+이름으로 나뉘는 인물(진이 설정 파일에 적음). 붙여 쓴 한글 이름(예: 한동우, 이원)이면 첫 글자를 뺀 이름(동우, 원)도 이름 낱말로 친다.
const SURNAME_NAMES = new Set(Array.isArray(settings.quizSurnameNames) ? settings.quizSurnameNames : [])
const isSurnameName = (name) => {
  const n = String(name || '').trim()
  return SURNAME_NAMES.has(n) && /^[가-힣]{2,}$/.test(n)
}
const givenNameOf = (name) => (isSurnameName(name) ? String(name).trim().slice(1) : '')
// 성(첫 글자). 정답으로는 치지 않고, 문제 글에서 가리기만 한다("성은 백," "구 설수").
const surnameOf = (name) => (isSurnameName(name) ? String(name).trim().slice(0, 1) : '')
// 한 글자 이름 뒤에 붙어도 가리는 조사("성은 이고", "이름이 원입니다"). 긴 것부터 맞춘다.
export const MASK_PARTICLES = (Array.isArray(settings.quizMaskParticles) ? settings.quizMaskParticles : [])
  .map((x) => String(x || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length)
// 이름 낱말: 띄어쓰기로 나눈 낱말 + 성을 뺀 이름
const nameWordsOf = (name) => [...String(name || '').split(/\s+/), givenNameOf(name)].filter(Boolean)

// 정답으로 치는 이름 목록을 만든다: 전체 이름·약칭·원어 이름과 이름 낱말 하나.
// 다른 인물과 겹치는 낱말(예: 헤비하라, 에네오르)은 정답으로 치지 않는다. 전체 이름·약칭·원어 이름은 겹쳐도 그 인물 것으로 친다.
export function buildNameIndex(characters, shortNameOf) {
  const words = new Map() // 낱말 → 그 낱말을 가진 인물 slug 모음
  for (const c of characters) {
    for (const w of nameWordsOf(c.name)) {
      const k = norm(w)
      if (!k) continue
      if (!words.has(k)) words.set(k, new Set())
      words.get(k).add(c.slug)
    }
  }
  const index = new Map() // 정답 글 → slug
  const add = (text, slug) => {
    const k = norm(text)
    if (k && !index.has(k)) index.set(k, slug)
  }
  // 전체 이름·약칭·원어 이름을 먼저 넣어서, 낱말보다 앞선다.
  for (const c of characters) {
    add(c.name, c.slug)
    add(shortNameOf(c), c.slug)
    add(c.nativeName, c.slug)
  }
  for (const [k, slugs] of words) if (slugs.size === 1) add(k, [...slugs][0])
  return index
}

// 입력한 이름 → 인물 slug (못 찾으면 null)
export const guessSlug = (index, input) => index.get(norm(input)) || null

// 이름 칸에 없어 자동으로는 못 가리는 별명 등, 인물마다 더 가릴 말(검토 때 찾아 settings.json quizExtraMaskWords에 적는다. 예: 사메하라 이토 → 사메)
const EXTRA_MASK_WORDS = settings.quizExtraMaskWords && typeof settings.quizExtraMaskWords === 'object' ? settings.quizExtraMaskWords : {}
const extraMaskWordsOf = (slug) => (Array.isArray(EXTRA_MASK_WORDS[slug]) ? EXTRA_MASK_WORDS[slug] : [])
// 이름 낱말이지만 가리지 않고 남길 말(진이 정함. settings.json quizKeepWords).
// 예: 이즈미 마이야 → 이즈미. 대사·신념·버릇의 "이즈미"는 다른 인물인 검성 이즈미다.
const KEEP_WORDS = settings.quizKeepWords && typeof settings.quizKeepWords === 'object' ? settings.quizKeepWords : {}
const keepWordsOf = (slug) => new Set(Array.isArray(KEEP_WORDS[slug]) ? KEEP_WORDS[slug] : [])

// 문제 글에서 가릴 그 인물의 이름들: 전체 이름·이름 낱말·약칭·원어 이름, 성+이름 인물은 성도. 긴 것부터.
// 금주의 질문 답 문제는 Claude가 검토할 때 이 가리기를 먼저 돌리고 눈으로 고쳐 창고에 넣는다(supabase/quiz.sql quiz_body).
export function maskWordsOf(character, shortNameOf) {
  const names = new Set([character.name, ...nameWordsOf(character.name), surnameOf(character.name), shortNameOf(character), character.nativeName, ...extraMaskWordsOf(character.slug)])
  const keep = keepWordsOf(character.slug)
  return [...names].map((n) => String(n || '').trim()).filter((n) => n && !keep.has(n)).sort((a, b) => b.length - a.length)
}

// 글 속 그 인물의 이름을 ○○로 가린다. 긴 것부터 바꾼다.
export function maskName(text, character, shortNameOf) {
  if (!text || !character) return text || ''
  const particles = MASK_PARTICLES.map(escapeRe).join('|')
  let out = text
  for (const n of maskWordsOf(character, shortNameOf)) {
    // 한 글자 이름(예: 본, 앤, 성 '백')은 다른 낱말 속 글자(본인)까지 가리지 않게, 앞에 글자가 붙지 않고
    // 뒤가 끝·글자 아닌 것이거나 조사 하나만 붙은 것만 가린다.
    const re = n.length === 1 ? new RegExp(`(^|[^가-힣A-Za-z])${escapeRe(n)}(?=(?:${particles})?(?:[^가-힣A-Za-z]|$))`, 'gi') : new RegExp(escapeRe(n), 'gi')
    out = n.length === 1 ? out.replace(re, '$1○○') : out.replace(re, '○○')
  }
  return out
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ── 문제 ──
// 문제 하나: { key, type, slug?, answerId?, ... 보여 줄 재료 }
// values(slug): 그 인물의 지금 칸 값(사이트 편집 모드로 고친 값 포함)

export function quoteQuestions(characters, shortNameOf) {
  return characters
    .filter((c) => filled(c.quote))
    .map((c) => ({ key: `quote-${c.slug}`, type: 'quote', slug: c.slug, text: maskName(c.quote, c, shortNameOf), reveal: c.quote }))
}

// 인적사항 글은 가리지 않는다(진이 정함 2026-12-15: 이즈미 마이야의 버릇 "이즈미와 관련된 추억"은 그대로 둔다).
export function profileQuestions(characters, values) {
  const out = []
  for (const c of characters) {
    const v = values(c.slug)
    if (!PROFILE_REQUIRED.every((k) => filled(v[k]))) continue
    const lines = PROFILE_FIELDS.filter((k) => filled(v[k])).map((k) => ({ label: fieldLabel(k), value: filled(v[k]) }))
    out.push({ key: `profile-${c.slug}`, type: 'profile', slug: c.slug, lines })
  }
  return out
}

// 신념 '아'·신념 '흉'처럼 시노비가미 신념 이름만 적힌 줄은 내용이 없어서 문제로 내지 않는다(2026-12-11). 뒤에 설명이 붙은 줄은 낸다.
const BARE_SHINOBIGAMI_BELIEF = /^신념\s*'[^']*'\s*$/

export function beliefQuestions(characters, values, shortNameOf) {
  const out = []
  for (const c of characters) {
    const belief = filled(values(c.slug)['사상/신념'])
    if (!belief || BARE_SHINOBIGAMI_BELIEF.test(belief.trim())) continue
    out.push({ key: `belief-${c.slug}`, type: 'belief', slug: c.slug, text: maskName(belief, c, shortNameOf), reveal: belief })
  }
  return out
}

// 테마곡이 여러 곡이면 문제마다 한 곡을 무작위로 고른다(문제를 만들 때 고름).
export function songQuestions(characters) {
  return characters
    .filter((c) => c.themeSongs?.length)
    .map((c) => {
      const i = Math.floor(Math.random() * c.themeSongs.length)
      const song = c.themeSongs[i]
      const title = song.title || (c.themeSongs.length > 1 ? `테마${i + 1}` : '테마곡')
      return { key: `song-${c.slug}`, type: 'theme_song', slug: c.slug, videoId: song.videoId, songTitle: title }
    })
}

// 창고에서 꺼낸 지난 금주의 질문 답(검토해서 이름을 가린 글) → 문제
export const answerQuestions = (rows) =>
  (rows || []).map((r) => ({ key: `answer-${r.id}`, type: 'answer', answerId: r.id, question: r.question_body, text: r.body }))

export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ── 문제 모음 ──
// 주제마다 낼 수 있는 문제 전부. 금주의 질문 답은 창고에서 불러온다(불러오는 동안 answer는 null).
export function useQuizPools() {
  const characters = useEditedCharacters()
  const { bySlug } = useCharacterEdits()
  const [answerRows, setAnswerRows] = useState(null)
  const [answerFailed, setAnswerFailed] = useState(false)

  const answerOn = TOPICS.some((t) => t.id === 'answer')

  useEffect(() => {
    if (!answerOn) return
    if (!supabase) {
      setAnswerRows([])
      return
    }
    let alive = true
    supabase.rpc('quiz_answer_questions').then(({ data, error }) => {
      if (!alive) return
      if (error) {
        console.warn('[퀴즈] 금주의 질문 답 문제를 불러오지 못했어요:', error)
        setAnswerFailed(true)
        setAnswerRows([])
        return
      }
      setAnswerRows(data || [])
    })
    return () => {
      alive = false
    }
  }, [answerOn])

  return useMemo(() => {
    const values = (slug) => {
      const c = characters.find((x) => x.slug === slug)
      return { ...(c?.editable || {}), ...overridesOf(bySlug[slug]) }
    }
    const pools = {
      answer: !answerOn ? [] : answerRows === null ? null : answerQuestions(answerRows),
      quote: quoteQuestions(characters, shortNameOf),
      profile: profileQuestions(characters, values),
      belief: beliefQuestions(characters, values, shortNameOf),
      theme_song: songQuestions(characters),
    }
    // 종합: 목록에 있는 주제의 문제만 섞는다(가려 둔 주제는 빠진다).
    pools.mixed = pools.answer === null ? null : TOPICS.filter((t) => t.id !== 'mixed').flatMap((t) => pools[t.id])
    return { pools, characters, answerFailed }
  }, [characters, bySlug, answerRows, answerFailed, answerOn])
}
