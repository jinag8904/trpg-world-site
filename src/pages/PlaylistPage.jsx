import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import world, { colorForAffiliation, factionMembers, imageSrc, centerOnFace } from '../lib/world.js'
import settings from '../data/settings.json'
import videoTitles from '../data/videoTitles.json'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { useThemeSong, VolumeBar } from '../lib/themeSong.jsx'
import { useAuth } from '../lib/auth.jsx'
import { usePlaylists } from '../lib/playlists.js'
import PlaylistLibrary from '../components/PlaylistLibrary.jsx'
import PlaylistEditor from '../components/PlaylistEditor.jsx'

// 테마곡 플레이리스트 (2026-12-12 진이 정함)
// - 묶음: 전체, 세력별(인물 소속으로 자동), 무리별(세계관 폴더 playlists.md). 곡이 없는 묶음은 숨긴다.
// - 곡 이름에 settings.playlistExcludeWords의 낱말(처음 값: cv, 전투)이 들어간 곡은 뺀다(보이스·전투곡).
// - 목록에는 배포 때 가져온 유튜브 영상 제목을 쓴다(파일의 곡 이름 '테마1' 등보다 먼저, 2026-12-13 진이 정함). 제목을 못 가져온 곡만 파일 이름이나 번호.
// - 보관함(2026-12-19): 왼쪽에 전체 / 세력 / 무리 / 창작자(자동, 공개) / 재생목록(친구들이 만든 것, 공개·나만 보기).
// - 곡이 끝나면 다음 곡. 고른 묶음 안에서 돌고, 마지막 곡 뒤는 [반복]에 따른다.
// - [셔플](12-21)은 켜고 끄는 모드: 켜면 ▶는 아무 곡부터, 목록에서 고른 곡은 바로 틀고 나머지를 섞어 잇는다(src/lib/themeSong.jsx).
const EXCLUDE = (Array.isArray(settings.playlistExcludeWords) ? settings.playlistExcludeWords : ['cv', '전투'])
  .map((w) => String(w).trim().toLowerCase())
  .filter(Boolean)
const HERO_DEFAULT = '#e0473c'
const AUTO_COLOR = '#e0a84e' // 전체·창작자 자동 재생목록 색 (사이트 금색)

const isExcluded = (song) => {
  const title = String(song.title || '').toLowerCase()
  return Boolean(title) && EXCLUDE.some((w) => title.includes(w))
}

function isLight(hex) {
  let h = String(hex).replace('#', '')
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  if ([r, g, b].some(Number.isNaN)) return false
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6
}

// 배포 뒤에 사이트에서 넣은 곡은 videoTitles.json에 제목이 없다. 이 화면을 열 때 유튜브에서 바로 받아 둔다.
const liveTitles = new Map() // videoId → 영상 제목
const requested = new Set()
async function fetchVideoTitle(id) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`)
    if (!res.ok) {
      console.warn(`[Playlist] 영상 제목을 받지 못했어요 (${id}): ${res.status}`)
      return ''
    }
    return (await res.json())?.title || ''
  } catch (err) {
    console.warn(`[Playlist] 영상 제목을 받지 못했어요 (${id}):`, err)
    return ''
  }
}

// 인물 하나의 곡들 → 플레이리스트 줄들
function tracksOf(c) {
  const songs = c.themeSongs || []
  const hero = c.themeColor || colorForAffiliation(c.affiliation)?.colors.stroke || HERO_DEFAULT
  const heroInk = isLight(hero) ? '#1b1d2a' : '#ffffff'
  return songs
    .map((song, index) => ({ song, index }))
    .filter(({ song }) => song.videoId && !isExcluded(song))
    .map(({ song, index }) => ({
      key: `${c.slug}-${index}`,
      slug: c.slug,
      videoId: song.videoId,
      name: c.name,
      songs,
      index,
      hero,
      heroInk,
      character: c,
      label: song.videoTitle || videoTitles[song.videoId] || liveTitles.get(song.videoId) || song.title || (songs.length > 1 ? `테마${index + 1}` : '테마곡'),
    }))
}

export default function PlaylistPage() {
  const characters = useEditedCharacters()
  const { current, queue, repeat, shuffle, volume, playQueue, stop, setRepeat, setShuffle, setVolume } = useThemeSong()
  const [titleTick, setTitleTick] = useState(0) // 영상 제목을 새로 받으면 목록을 다시 만든다

  useEffect(() => {
    const missing = [...new Set(characters.flatMap((c) => (c.themeSongs || []).filter((x) => !x.videoTitle).map((x) => x.videoId)))]
      .filter((id) => id && !videoTitles[id] && !requested.has(id))
    if (!missing.length) return
    let alive = true
    for (const id of missing) {
      requested.add(id)
      fetchVideoTitle(id).then((title) => {
        if (!title) return
        liveTitles.set(id, title)
        if (alive) setTitleTick((n) => n + 1)
      })
    }
    return () => { alive = false }
  }, [characters])

  const { userId, member, members, isAdmin, nameOf } = useAuth()
  const { list: playlists, save, remove } = usePlaylists()
  const [editor, setEditor] = useState(null) // null | { initial }

  const { sections, groups } = useMemo(() => {
    const bySlug = Object.fromEntries(characters.map((c) => [c.slug, c]))
    const allTracks = characters.flatMap(tracksOf)
    const all = { id: 'all', label: '전체', color: AUTO_COLOR, tracks: allTracks }
    const factionGroups = world.factions.map((f) => ({
      id: `faction:${f.name}`,
      label: f.name.replace(/^유파:\s*/, ''),
      color: colorForAffiliation(f.name)?.colors.stroke || AUTO_COLOR,
      tracks: factionMembers(f, characters).flatMap(tracksOf),
    })).filter((g) => g.tracks.length > 0)
    const crowdGroups = (world.playlistGroups || []).map((g) => ({
      id: `group:${g.name}`,
      label: g.name,
      color: AUTO_COLOR,
      tracks: g.slugs.map((s) => bySlug[s]).filter(Boolean).flatMap(tracksOf),
    })).filter((g) => g.tracks.length > 0)
    // 창작자별 자동 재생목록: 인물 파일의 창작자로 묶는다. 이름은 사이트 닉네임이 있으면 그것.
    const creatorNames = [...new Set(characters.map((c) => c.creatorName).filter(Boolean))]
    const creatorGroups = creatorNames.map((name) => ({
      id: `creator:${name}`,
      label: members.find((m) => m.creator_name === name)?.display_name || name,
      color: AUTO_COLOR,
      tracks: characters.filter((c) => c.creatorName === name).flatMap(tracksOf),
    })).filter((g) => g.tracks.length > 0)
    // 친구들이 만든 재생목록. 찾을 수 없는 곡(인물 파일에서 빠진 곡)은 경고를 남기고 건너뛴다.
    const byTrack = new Map(allTracks.map((t) => [`${t.slug}|${t.videoId}`, t]))
    const userGroups = (playlists || []).map((pl) => {
      const tracks = pl.tracks.map((t) => {
        const hit = byTrack.get(`${t.slug}|${t.videoId}`)
        if (!hit) console.warn('[Playlist] 재생목록의 곡을 찾지 못했어요:', pl.title, t)
        return hit
      }).filter(Boolean)
      const mine = pl.ownerId === userId
      return {
        id: `list:${pl.id}`,
        label: pl.title,
        sub: [mine ? '내 재생목록' : nameOf(pl.ownerId), !pl.isPublic && '나만 보기'].filter(Boolean).join(' · '),
        color: pl.color,
        tracks,
        playlist: pl,
        editable: mine || isAdmin,
      }
    }).filter((g) => g.tracks.length > 0 || g.editable)
    const sections = [
      { title: '', items: [all] },
      { title: '세력', items: factionGroups },
      { title: '무리', items: crowdGroups },
      { title: '창작자', items: creatorGroups },
      { title: '재생목록', items: userGroups },
    ].filter((sec) => sec.items.length > 0)
    return { sections, groups: sections.flatMap((sec) => sec.items) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- titleTick: 새로 받은 영상 제목(liveTitles)을 넣으려고 다시 만든다
  }, [characters, titleTick, playlists, members, userId, isAdmin, nameOf])

  // 작은 창의 ☰ 재생목록으로 단추로 오면 지금 트는 묶음을 고른 채로 연다(state.group).
  const location = useLocation()
  const [groupId, setGroupId] = useState(() => location.state?.group || 'all')
  useEffect(() => {
    if (location.state?.group) setGroupId(location.state.group)
  }, [location.key, location.state])
  const group = groups.find((g) => g.id === groupId) || groups[0]
  const playingKey = current ? `${current.slug}-${current.index}` : ''
  const playingThis = Boolean(queue && group && queue.id.startsWith(`${group.id}|`))
  const allTracks = groups[0]?.id === 'all' ? groups[0].tracks : []

  if (!group) {
    return (
      <section className="page playlist-page">
        <h1>테마곡</h1>
        <p className="muted">아직 플레이리스트에 넣을 테마곡이 없어요.</p>
      </section>
    )
  }

  const playFrom = (pos) => playQueue(`${group.id}|list`, group.tracks, pos)

  const onSave = async (p) => {
    const res = await save(p)
    if (res.id) {
      setEditor(null)
      setGroupId(`list:${res.id}`)
    }
    return res
  }
  const onDelete = async () => {
    const res = await remove(editor?.initial?.id)
    if (!res.error) {
      setEditor(null)
      setGroupId('all')
    }
    return res
  }

  return (
    <section className="page playlist-page">
      <h1>테마곡</h1>

      <div className="pl-layout">
        <PlaylistLibrary
          sections={sections}
          current={group}
          onPick={setGroupId}
          canCreate={Boolean(member)}
          onCreate={() => setEditor({ initial: null })}
        />

        <div className="pl-main" style={{ '--pl-color': group.color }}>
          <div className="playlist-controls">
            <button type="button" className="playlist-play" onClick={() => playFrom(shuffle ? 'random' : 0)} aria-label={shuffle ? '섞어서 듣기' : '처음부터 순서대로 듣기'} disabled={group.tracks.length === 0}>
              <Icon name="play" />
            </button>
            <div className="playlist-heading">
              <strong>{group.label}</strong>
              <span>{[group.sub, `${group.tracks.length}곡`].filter(Boolean).join(' · ')}</span>
            </div>
            {group.editable && (
              <button type="button" className="pl-edit" onClick={() => setEditor({ initial: group.playlist })}>편집</button>
            )}
            <button type="button" className={shuffle ? 'playlist-icon is-on' : 'playlist-icon'} aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)} aria-label={shuffle ? '셔플 켜짐' : '셔플 꺼짐'} title={shuffle ? '셔플 켜짐' : '셔플 꺼짐'}>
              <Icon name="shuffle" />
            </button>
            <button type="button" className={repeat ? 'playlist-icon is-on' : 'playlist-icon'} aria-pressed={repeat} onClick={() => setRepeat(!repeat)} aria-label={repeat ? '반복 켜짐' : '반복 꺼짐'} title={repeat ? '반복 켜짐' : '반복 꺼짐'}>
              <Icon name="repeat" />
            </button>
            {playingThis && (
              <button type="button" className="playlist-icon" onClick={stop} aria-label="멈추기" title="멈추기">
                <Icon name="stop" />
              </button>
            )}
            <VolumeBar volume={volume} onChange={setVolume} />
          </div>

          {group.tracks.length === 0 && <p className="muted">아직 곡이 없어요. [편집]에서 곡을 넣어 주세요.</p>}
          <ol className="playlist-list">
            {group.tracks.map((t, i) => {
              const on = t.key === playingKey
              return (
                <li key={t.key} className={on ? 'is-playing' : undefined} style={{ '--hero': t.hero }}>
                  <button type="button" className="playlist-track" onClick={() => playFrom(i)} aria-current={on || undefined}>
                    <span className="playlist-num" aria-hidden="true">{on ? <span className="playlist-eq"><i /><i /><i /></span> : i + 1}</span>
                    <Avatar character={t.character} />
                    <span className="playlist-text">
                      <span className="playlist-name">{t.name}</span>
                      <span className="playlist-title">{t.label}</span>
                    </span>
                  </button>
                  <Link className="playlist-profile" to={`/characters/${t.slug}`} aria-label={`${t.name} 프로필`}>프로필</Link>
                </li>
              )
            })}
          </ol>
        </div>
      </div>

      <PlaylistEditor
        open={Boolean(editor)}
        initial={editor?.initial || null}
        allTracks={allTracks}
        onSave={onSave}
        onDelete={onDelete}
        onClose={() => setEditor(null)}
      />
    </section>
  )
}

// 동그란 얼굴 그림(없으면 실루엣). 얼굴 자리를 가운데에 둔다.
function Avatar({ character }) {
  const art = character?.illustrationSmall || character?.illustration
  return (
    <span className={art ? 'playlist-avatar' : 'playlist-avatar is-placeholder'} aria-hidden="true">
      <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
    </span>
  )
}

// 버튼 그림(선 아이콘). 글자 이모지 대신 쓴다.
function Icon({ name }) {
  const common = { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (name === 'play') return <svg {...common} stroke="none" fill="currentColor"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" /></svg>
  if (name === 'stop') return <svg {...common} stroke="none" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg>
  if (name === 'shuffle') return <svg {...common}><path d="M16 3h5v5" /><path d="M4 20 21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" /></svg>
  return <svg {...common}><path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></svg>
}
