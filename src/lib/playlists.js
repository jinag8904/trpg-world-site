// 재생목록 (2026-12-19, supabase/playlists.sql)
// 창작자 등록을 마친 친구가 테마곡 재생목록을 만들고 고친다. 공개/비공개를 고른다.
// 곡은 { slug, videoId }로 기억한다(인물 파일에서 곡 순서가 바뀌어도 같은 곡을 찾도록).
import { useCallback, useEffect, useState } from 'react'
import { supabase, friendlyError } from './supabase.js'
import { useAuth } from './auth.jsx'
import settings from '../data/settings.json'

const FALLBACK_COLORS = ['#e0a84e']
export const PLAYLIST_COLORS = Array.isArray(settings.playlistColors) && settings.playlistColors.length ? settings.playlistColors : FALLBACK_COLORS
export const TITLE_MAX = Number(settings.playlistTitleMax) || 40
export const MAX_TRACKS = Number(settings.playlistMaxTracks) || 200
const COLOR_RE = /^#[0-9a-fA-F]{6}$/

// 창고에서 받은 곡 목록을 확인한다. 모양이 이상한 줄은 경고를 남기고 뺀다.
function cleanTracks(tracks, id) {
  if (!Array.isArray(tracks)) {
    console.warn('[playlists] 곡 목록이 배열이 아니에요:', id)
    return []
  }
  return tracks.filter((t) => {
    const ok = t && typeof t.slug === 'string' && typeof t.videoId === 'string' && t.slug && t.videoId
    if (!ok) console.warn('[playlists] 곡 한 줄을 읽지 못했어요:', id, t)
    return ok
  })
}

function cleanRow(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: String(row.title || '').trim() || '이름 없는 재생목록',
    color: COLOR_RE.test(row.color || '') ? row.color : PLAYLIST_COLORS[0],
    isPublic: row.is_public !== false,
    tracks: cleanTracks(row.tracks, row.id),
  }
}

export function usePlaylists() {
  const { userId } = useAuth()
  const [list, setList] = useState(null) // null = 불러오는 중

  const reload = useCallback(async () => {
    if (!supabase) {
      setList([])
      return
    }
    const { data, error } = await supabase
      .from('playlists')
      .select('id, owner_id, title, color, is_public, tracks')
      .order('created_at', { ascending: true })
    if (error) {
      console.warn('[playlists] 재생목록을 불러오지 못했어요:', error)
      setList([])
      return
    }
    setList((data || []).map(cleanRow))
  }, [])

  useEffect(() => { reload() }, [reload, userId])

  // 새로 만들거나(id 없음) 고친다. 성공하면 { id }, 실패하면 { error: 보여 줄 글 }.
  const save = useCallback(async (p) => {
    if (!supabase) return { error: '창고에 연결되지 않았어요.' }
    const row = {
      title: String(p.title || '').trim().slice(0, TITLE_MAX),
      color: COLOR_RE.test(p.color || '') ? p.color : PLAYLIST_COLORS[0],
      is_public: p.isPublic !== false,
      tracks: cleanTracks(p.tracks, p.id).slice(0, MAX_TRACKS).map(({ slug, videoId }) => ({ slug, videoId })),
    }
    if (!row.title) return { error: '이름을 적어 주세요.' }
    const query = p.id
      ? supabase.from('playlists').update({ ...row, updated_at: new Date().toISOString() }).eq('id', p.id).select('id').single()
      : supabase.from('playlists').insert(row).select('id').single()
    const { data, error } = await query
    if (error || !data) {
      console.warn('[playlists] 재생목록을 저장하지 못했어요:', error)
      return { error: friendlyError(error) }
    }
    await reload()
    return { id: data.id }
  }, [reload])

  const remove = useCallback(async (id) => {
    if (!supabase || !id) return { error: '지울 재생목록이 없어요.' }
    const { error } = await supabase.from('playlists').delete().eq('id', id)
    if (error) {
      console.warn('[playlists] 재생목록을 지우지 못했어요:', error)
      return { error: friendlyError(error) }
    }
    await reload()
    return {}
  }, [reload])

  return { list, reload, save, remove }
}
