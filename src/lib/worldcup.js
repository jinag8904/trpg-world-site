import topics from '../data/worldcupTopics.json'
import settings from '../data/settings.json'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { COMMENTS_PER_PAGE } from './quizSocial.js'
import { groupList, schoolList, groupKeyOf, schoolKeyOf } from './characterGroups.js'

// 이상형 월드컵 (2026-12-23 진이 정함)
// - 주제는 진이 정한 것(src/data/worldcupTopics.json)과 로그인한 친구가 만든 것(창고 worldcup_topics)이 있다. 모든 주제에 창작자가 있는 모든 인물이 후보로 나온다.
// - 32강·16강·8강(settings.worldcupSizes) 중에서 고르고, 후보는 할 때마다 무작위로 뽑는다.
// - "all"은 전원 참가. 예선을 치러 2의 거듭제곱으로 줄이고, 예선에 안 뽑힌 인물은 부전승으로 올라간다.
// - 순위(supabase/worldcup.sql): 로그인 없이 우승 인물만 저장하고, 끝까지 한 판마다 하나씩 모두 센다(2026-12-25 진이 정함).
// - 승률: 고를 때마다 대결을 저장하고(뒤로가기를 하면 뺀다), 브라우저마다 같은 두 인물의 대결은 마지막 선택만 센다. 부전승은 대결이 아니다.
// 후보를 나누지 않음 = 전원
export const NO_FILTER = { group_ids: [], school_ids: [], gender: null, character_slugs: [] }
export const TOPICS = (Array.isArray(topics) ? topics : []).filter((t) => {
  if (t?.id && t?.label) return true
  console.warn('[월드컵] 잘못된 주제', t)
  return false
}).map((t) => ({ ...NO_FILTER, ...t }))

// ── 친구들이 만든 주제 ──
// { id, label, group_ids, school_ids, gender, character_slugs, user_id, nickname, created_at }. 소속·유파는 여러 개 고를 수 있고, 비어 있으면 나누지 않는다.
// character_slugs(직접 고른 인물)가 있으면 그 인물들만 나오고 나머지 조건은 보지 않는다.
// 유파는 닌자에게만 적용한다: 닌자(하스바) + 일반인 = 하스바 닌자와 모든 일반인
export const MIN_CANDIDATES = Number(settings.worldcupMinCandidates) >= 2 ? Number(settings.worldcupMinCandidates) : 4
export const TOPIC_MAX_LENGTH = Number(settings.worldcupTopicMaxLength) > 0 ? Number(settings.worldcupTopicMaxLength) : 40
export const GENDERS = ['남', '여']
export const NINJA_ID = 'ninja'

// 최신순. topics: undefined = 불러오는 중, null = 못 불러옴
export function useWorldcupTopics() {
  const [topics, setTopics] = useState(supabase ? undefined : [])
  const reload = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('worldcup_topics')
      .select('id, label, group_ids, school_ids, gender, character_slugs, user_id, nickname, created_at').order('created_at', { ascending: false })
    if (error) console.warn('[월드컵] 친구들이 만든 주제를 불러오지 못했어요:', error)
    setTopics(error ? null : data || [])
  }, [])
  useEffect(() => { reload() }, [reload])
  return { topics, reload }
}

// 만든 주제의 id를 돌려준다. 실패하면 error
export async function createTopic({ label, groupIds, schoolIds, gender, slugs }) {
  const { data, error } = await supabase.rpc('create_worldcup_topic', {
    p_label: label, p_group_ids: groupIds, p_school_ids: schoolIds, p_gender: gender || null, p_character_slugs: slugs,
  })
  if (error) console.warn('[월드컵] 주제를 만들지 못했어요:', error)
  return { id: data, error }
}

export async function deleteTopic(id) {
  const { error } = await supabase.rpc('delete_worldcup_topic', { p_id: id })
  if (error) console.warn('[월드컵] 주제를 지우지 못했어요:', error)
  return { error }
}

// 외면 칸의 성별 줄은 '남', '남성', '여', '여성'처럼 적혀 있다. 그 밖의 값과 [미정]은 빈칸.
// (c.editable은 파일 값이라, 사이트에서 고친 값이 들어 있는 칸 글에서 읽는다)
function genderOf(c) {
  const line = (c.sections || []).map((s) => s.markdown.match(/^- 성별\(여\/남\):[ \t]*(.*)$/m)).find(Boolean)
  return GENDERS.find((g) => line?.[1].startsWith(g)) || ''
}

// 주제에 나올 인물들. 창작자가 없는 NPC는 창고 캐릭터 명단에 없어 결과를 저장할 수 없으니 뺀다 (2026-12-23 진이 정함)
export function candidatesOf(topic, characters) {
  if (topic.character_slugs.length) {
    const slugs = new Set(topic.character_slugs)
    return characters.filter((c) => c.creatorName && slugs.has(c.slug))
  }
  const groups = groupList()
  const picked = groups.filter((g) => topic.group_ids.includes(g.id))
  const schools = schoolList().filter((s) => topic.school_ids.includes(s.id))
  if (picked.length < topic.group_ids.length || schools.length < topic.school_ids.length) console.warn('[월드컵] 주제에 적힌 소속 가운데 지금은 없는 것이 있어요:', topic)
  const inGroups = (c) => {
    if (!topic.group_ids.length) return true
    const g = picked.find((x) => x.key === groupKeyOf(c, groups))
    if (!g) return false
    if (g.id !== NINJA_ID || !topic.school_ids.length) return true
    const key = schoolKeyOf(c, groups)
    return schools.some((s) => s.key === key)
  }
  return characters.filter((c) => c.creatorName && inGroups(c) && (!topic.gender || genderOf(c) === topic.gender))
}

// 고른 후보를 짧게: '닌자(하스바, 쿠라마) · 일반인 · 여'. 전원이면 빈칸
export function filterLabel(topic) {
  if (topic.character_slugs.length) return `직접 고른 ${topic.character_slugs.length}명`
  const schools = schoolList().filter((s) => topic.school_ids.includes(s.id)).map((s) => s.label).join(', ')
  const groups = groupList().filter((g) => topic.group_ids.includes(g.id))
    .map((g) => (g.id === NINJA_ID && schools ? `${g.label}(${schools})` : g.label))
  if (topic.group_ids.length && !groups.length) groups.push('없어진 소속')
  return [...groups, topic.gender].filter(Boolean).join(' · ')
}

// 대결 수는 2의 거듭제곱이어야 짝이 맞는다
const isBracket = (n) => Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0
const sizes = (Array.isArray(settings.worldcupSizes) ? settings.worldcupSizes : []).filter((n) => {
  if (n === 'all' || isBracket(n)) return true
  console.warn('[월드컵] 쓸 수 없는 강 수', n)
  return false
})
export const SIZES = sizes.length ? sizes : [32, 16, 8]

function shuffled(list) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// 한 판의 상태: round = 이번 강의 후보들(둘씩 짝), index = 지금 대결 번호, winners = 이번 강에서 이긴 후보,
// byes = 예선을 건너뛴 부전승 후보(예선에만 있다), matches = 지금까지의 대결 [이긴 후보, 진 후보]
export function newGame(slugs, size) {
  const list = shuffled(slugs).slice(0, size === 'all' ? slugs.length : size)
  const bracket = 2 ** Math.floor(Math.log2(list.length))
  const over = list.length - bracket
  // 넘치는 수만큼 예선 대결을 하면 bracket명이 남는다
  return over
    ? { round: list.slice(0, over * 2), index: 0, winners: [], byes: list.slice(over * 2), matches: [] }
    : { round: list, index: 0, winners: [], byes: [], matches: [] }
}

export const pairOf = (game) => game.round.slice(game.index * 2, game.index * 2 + 2)

// 하나를 고른 다음 상태. 마지막 대결이면 round에 우승자 하나만 남는다.
export function pick(game, slug) {
  const winners = [...game.winners, slug]
  const matches = [...game.matches, [slug, pairOf(game).find((s) => s !== slug)]]
  if (winners.length < game.round.length / 2) return { ...game, index: game.index + 1, winners, matches }
  // 예선이 끝나면 부전승 후보와 섞어야 예선을 치른 후보끼리만 붙지 않는다
  const round = game.byes.length ? shuffled([...winners, ...game.byes]) : winners
  return { round, index: 0, winners: [], byes: [], matches }
}

export const champion = (game) => (game.round.length === 1 ? game.round[0] : null)
export const roundLabel = (size) => (size === 2 ? '결승' : `${size}강`)
export const gameLabel = (game) => (game.byes.length ? '예선' : roundLabel(game.round.length))

// ── 순위 ──
// 순위는 끝까지 불러와 두고, 화면에서 처음에는 RANKING_TOP명만 보여 준다
const RANKING_ALL = 500
export const RANKING_TOP = Number(settings.worldcupRankingTop) > 0 ? Number(settings.worldcupRankingTop) : 5

// 홈에 보여 줄 주제 수(최신순)
export const HOME_TOPICS = Number(settings.worldcupHomeTopics) > 0 ? Number(settings.worldcupHomeTopics) : 6

// 이만큼 붙은 인물만 승률 순위에 오른다
export const MIN_MATCHES = Number(settings.worldcupMinMatches) > 0 ? Number(settings.worldcupMinMatches) : 5

// 이 브라우저의 무작위 번호. 저장소를 못 쓰면 null(그때는 저장하지 않는다). 밸런스 게임(balance.js)도 같은 번호를 쓴다.
const VOTER_KEY = 'worldcup-voter'
export function voterId() {
  try {
    let id = localStorage.getItem(VOTER_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(VOTER_KEY, id)
    }
    return id
  } catch {
    return null
  }
}

// game = 이번 판의 번호(uuid). 뒤로가기로 1위를 바꾸면 같은 판의 기록이 바뀐다
export async function saveVote(topic, slug, game) {
  const voter = voterId()
  if (!supabase || !voter) return false
  const { error } = await supabase.rpc('save_worldcup_vote', { p_topic: topic, p_voter: voter, p_slug: slug, p_game: game })
  if (error) console.warn('[월드컵] 결과를 저장하지 못했어요:', error)
  return !error
}

// 주제 하나의 상위 RANKING_TOP명 [{ place, character_slug, wins }]. 못 불러오면 null
export async function loadRanking(topic) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('worldcup_ranking', { p_topic: topic, p_limit: RANKING_ALL })
  if (error) {
    console.warn('[월드컵] 순위를 불러오지 못했어요:', error)
    return null
  }
  return data || []
}

// 대결 저장과 빼기는 누른 순서대로 하나씩 보낸다. 섞이면 뒤로가기로 뺀 대결이 다시 남을 수 있다.
let matchQueue = Promise.resolve()
function sendMatch(name, args) {
  const voter = voterId()
  if (!supabase || !voter) return
  matchQueue = matchQueue.then(async () => {
    const { error } = await supabase.rpc(name, { ...args, p_voter: voter })
    if (error) console.warn('[월드컵] 대결 기록을 바꾸지 못했어요:', error)
  }).catch((err) => console.warn('[월드컵] 대결 기록을 바꾸지 못했어요:', err))
}
// match = [이긴 후보, 진 후보]
export const saveMatch = (topic, match) => sendMatch('save_worldcup_matches', { p_topic: topic, p_matches: [match] })
export const removeMatch = (topic, match) => sendMatch('delete_worldcup_match', { p_topic: topic, p_slugs: match })
// 지금까지 보낸 대결이 다 저장될 때까지 기다린다
export const matchesSent = () => matchQueue

// 주제 하나의 승률 상위 RANKING_TOP명 [{ place, character_slug, wins, matches }]. 못 불러오면 null
export async function loadWinRates(topic) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('worldcup_win_rates', { p_topic: topic, p_min: MIN_MATCHES, p_limit: RANKING_ALL })
  if (error) {
    console.warn('[월드컵] 승률을 불러오지 못했어요:', error)
    return null
  }
  return data || []
}

// 이 브라우저가 이 주제에서 마지막으로 뽑은 1위. 없거나 불러오지 못하면 null
export async function loadMyVote(topic) {
  const voter = voterId()
  if (!supabase || !voter) return null
  const { data, error } = await supabase.rpc('my_worldcup_vote', { p_topic: topic, p_voter: voter })
  if (error) console.warn('[월드컵] 내 우승 기록을 불러오지 못했어요:', error)
  return error ? null : data
}

// 댓글 한 쪽(page는 1부터) → { rows, count }, 불러오지 못하면 null
// 글마다 쓴 사람이 1위로 뽑은 인물(character_slug, 없으면 null), 내 글인지(mine), 하트 수(likes)와 내가 눌렀는지(liked)가 붙는다.
export async function loadWorldcupComments(topic, page) {
  if (!supabase) return null
  const from = (page - 1) * COMMENTS_PER_PAGE
  const [list, mine, likes] = await Promise.all([
    supabase
      .from('worldcup_comments')
      .select('id, character_slug, nickname, body, created_at, updated_at', { count: 'exact' })
      .eq('topic', topic)
      .order('created_at', { ascending: false })
      .range(from, from + COMMENTS_PER_PAGE - 1),
    supabase.rpc('my_worldcup_comments', { p_topic: topic, p_voter: voterId() }),
    supabase.rpc('worldcup_comment_likes_of', { p_topic: topic, p_voter: voterId() }),
  ])
  if (list.error) {
    console.warn('[월드컵 댓글] 불러오지 못했어요:', list.error)
    return null
  }
  if (mine.error) console.warn('[월드컵 댓글] 내 글을 확인하지 못했어요:', mine.error)
  if (likes.error) console.warn('[월드컵 댓글] 하트를 불러오지 못했어요:', likes.error)
  const ids = new Set(mine.data || [])
  const likeOf = new Map((likes.data || []).map((l) => [l.comment_id, l]))
  return { rows: (list.data || []).map((r) => ({ ...r, mine: ids.has(r.id), likes: likeOf.get(r.id)?.likes || 0, liked: Boolean(likeOf.get(r.id)?.liked) })), count: list.count || 0 }
}

// 댓글 쓰기·수정·지우기. 되면 true
async function sendComment(name, args) {
  if (!supabase) return false
  const { error } = await supabase.rpc(name, { ...args, p_voter: voterId() })
  if (error) console.warn(`[월드컵 댓글] ${name}:`, error)
  return !error
}
export const addWorldcupComment = (topic, nickname, body) => sendComment('add_worldcup_comment', { p_topic: topic, p_nickname: nickname, p_body: body })
export const updateWorldcupComment = (id, body) => sendComment('update_worldcup_comment', { p_id: id, p_body: body })
export const deleteWorldcupComment = (id) => sendComment('delete_worldcup_comment', { p_id: id })
// 하트 누르기·취소 (LikeButton의 send)
export const toggleWorldcupCommentLike = (id) => supabase.rpc('toggle_worldcup_comment_like', { p_id: id, p_voter: voterId() })
