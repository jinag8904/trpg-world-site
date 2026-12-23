import topics from '../data/worldcupTopics.json'
import settings from '../data/settings.json'
import { supabase } from './supabase.js'

// 이상형 월드컵 (2026-12-23 진이 정함)
// - 주제는 진이 정한다(src/data/worldcupTopics.json). 모든 주제에 모든 인물이 후보로 나온다.
// - 32강·16강·8강(settings.worldcupSizes) 중에서 고르고, 후보는 할 때마다 무작위로 뽑는다.
// - 순위(supabase/worldcup.sql): 로그인 없이 우승 인물만 저장하고, 브라우저마다 주제별 마지막 결과 하나만 센다.
export const TOPICS = (Array.isArray(topics) ? topics : []).filter((t) => {
  if (t?.id && t?.label) return true
  console.warn('[월드컵] 잘못된 주제', t)
  return false
})
export const topicOf = (id) => TOPICS.find((t) => t.id === id)

// 대결 수는 2의 거듭제곱이어야 짝이 맞는다
const isBracket = (n) => Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0
const sizes = (Array.isArray(settings.worldcupSizes) ? settings.worldcupSizes : []).filter((n) => {
  if (isBracket(n)) return true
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

// 한 판의 상태: round = 이번 강의 후보들(둘씩 짝), index = 지금 대결 번호, winners = 이번 강에서 이긴 후보
export const newGame = (slugs, size) => ({ round: shuffled(slugs).slice(0, size), index: 0, winners: [] })

export const pairOf = (game) => game.round.slice(game.index * 2, game.index * 2 + 2)

// 하나를 고른 다음 상태. 마지막 대결이면 round에 우승자 하나만 남는다.
export function pick(game, slug) {
  const winners = [...game.winners, slug]
  if (winners.length < game.round.length / 2) return { ...game, index: game.index + 1, winners }
  return { round: winners, index: 0, winners: [] }
}

export const champion = (game) => (game.round.length === 1 ? game.round[0] : null)
export const roundLabel = (size) => (size === 2 ? '결승' : `${size}강`)

// ── 순위 ──
export const RANKING_TOP = Number(settings.worldcupRankingTop) > 0 ? Number(settings.worldcupRankingTop) : 5

// 이 브라우저의 무작위 번호. 저장소를 못 쓰면 null(그때는 저장하지 않는다).
const VOTER_KEY = 'worldcup-voter'
function voterId() {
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

export async function saveVote(topic, slug) {
  const voter = voterId()
  if (!supabase || !voter) return false
  const { error } = await supabase.rpc('save_worldcup_vote', { p_topic: topic, p_voter: voter, p_slug: slug })
  if (error) console.warn('[월드컵] 결과를 저장하지 못했어요:', error)
  return !error
}

// 주제 하나의 상위 RANKING_TOP명 [{ place, character_slug, wins }]. 못 불러오면 null
export async function loadRanking(topic) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('worldcup_ranking', { p_topic: topic, p_limit: RANKING_TOP })
  if (error) {
    console.warn('[월드컵] 순위를 불러오지 못했어요:', error)
    return null
  }
  return data || []
}
