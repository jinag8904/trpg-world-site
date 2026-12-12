// 사이트에서 만든 인물·지운 인물을 인물 목록(world.characters)에 합친다. (supabase/site_characters.sql)
// 여러 페이지가 world.characters를 처음 불러올 때 한 번 읽어 두므로, 화면을 그리기 전에(main.jsx) 한 번 불러와 목록을 고친다.
// 이름 칸을 사이트에서 바꾼 인물도 여기서 이름을 바꿔 둔다. 그래야 링크·목록·퀴즈 어디서나 새 이름이 보인다.
// 만들기·지우기·되살리기 뒤에는 페이지를 새로 불러와 다시 합친다.
import { supabase } from './supabase.js'
import world from './world.js'
import { overridesOf } from './characterEdits.jsx'

// 창고가 늦게 답하면 이만큼만 기다리고 파일 내용만으로 화면을 그린다.
const LOAD_TIMEOUT_MS = 4000

let editsRows = null
// 화면을 그리기 전에 불러 둔 편집 기록 (편집 기록 Provider가 처음 값으로 쓴다). 못 불러왔으면 null.
export const preloadedEdits = () => editsRows

// 지운 인물(정리 전): [{ slug, name, creatorName, nickname, removedAt, siteCreated }]
export const removedCharacters = []
// 사이트에서 만든 인물(정리 전): [{ slug, name, creatorName, nickname, createdAt }]
export const siteCreatedCharacters = []

// 이름만 있는 새 인물: 모든 칸이 비어 있다(인물 파일 양식과 같은 칸). 나머지는 편집 모드로 채운다.
const FACT_LINES = {
  소속: ['직업/소속'],
  외면: ['종족', '성별(여/남)', '나이'],
  내면: ['취미', '버릇', '사상/신념'],
}
const SECTION_ORDER = ['소속', '관계', '능력', '배경 이야기', '외면', '내면', '연관 자료']
export function blankCharacter({ slug, name, creatorName }) {
  const sections = SECTION_ORDER.map((title) => ({
    title,
    markdown: FACT_LINES[title] ? FACT_LINES[title].map((k) => `- ${k}: [미정]`).join('\n') : '- [미정]',
  }))
  const editable = {
    '이름': name, '한 줄 소개': '[미정]', '대사': '[미정]', '약칭': '', '원어 이름': '', '테마색': '', '테마곡': '', '일러스트': '',
    ...Object.fromEntries(Object.values(FACT_LINES).flat().map((k) => [k, '[미정]'])),
    '소속': '', '능력': '- [미정]', '배경 이야기': '- [미정]', '외면': '', '내면': '', '연관 자료': '- [미정]', '관계': '- [미정]',
  }
  const markdown = [
    `# ${name}`, '', `- 창작자: ${creatorName}`, '- 한 줄 소개: [미정]', "- 대사: [미정]", '- 약칭:', '- 원어 이름:', '- 테마색:', '- 일러스트:', '- 테마곡:', '',
    ...sections.flatMap((s) => [`## ${s.title}`, s.markdown, '']),
  ].join('\n')
  return {
    character: {
      slug, name, creator: creatorName, creatorName, session: '', affiliation: '[미정]', file: `characters/${slug}.md`,
      intro: '[미정]', background: false, quote: '', themeSongs: [], illustration: null, illustrationSmall: null, illustrationFace: null,
      themeColor: null, nativeName: '', shortName: '', fields: [], editable, sections, relations: [], siteCreated: true,
    },
    file: { title: name, markdown },
  }
}

async function fetchAll() {
  const [created, removed, edits] = await Promise.all([
    supabase.from('site_characters').select('*').is('filed_at', null).order('created_at'),
    supabase.from('character_removals').select('*').is('filed_at', null),
    supabase.from('character_edits').select('*').order('created_at', { ascending: false }),
  ])
  return { created, removed, edits }
}

export async function loadSiteCharacters() {
  if (!supabase) return
  let result
  try {
    result = await Promise.race([fetchAll(), new Promise((resolve) => setTimeout(() => resolve(null), LOAD_TIMEOUT_MS))])
  } catch (err) {
    console.warn('[siteCharacters] 창고를 읽지 못해 파일 내용만 보여 줘요:', err)
    return
  }
  if (!result) {
    console.warn('[siteCharacters] 창고가 늦게 답해서 사이트에서 만든·지운 인물은 빼고 보여 줘요.')
    return
  }
  const { created, removed, edits } = result
  if (edits.error) console.warn('[siteCharacters] 편집 기록을 읽지 못했어요:', edits.error)
  else editsRows = edits.data || []

  // 사이트에서 만든 인물 (아직 파일이 없는 것만. 파일이 생겼으면 파일 쪽을 쓴다)
  if (created.error) {
    // 창고에 표가 아직 없으면(site_characters.sql 실행 전) 조용히 넘어간다
    if (created.error.code !== 'PGRST205') console.warn('[siteCharacters] 사이트에서 만든 인물을 읽지 못했어요:', created.error)
  } else {
    const have = new Set(world.characters.map((c) => c.slug))
    for (const row of created.data || []) {
      if (!row.slug || !row.name) {
        console.warn('[siteCharacters] 주소나 이름이 빈 새 인물은 건너뛰어요:', row)
        continue
      }
      siteCreatedCharacters.push({ slug: row.slug, name: row.name, creatorName: row.creator_name, nickname: row.nickname, createdAt: row.created_at })
      if (have.has(row.slug)) continue
      const { character, file } = blankCharacter({ slug: row.slug, name: row.name, creatorName: row.creator_name })
      world.characters.push(character)
      world.files[character.file] = file
      have.add(row.slug)
    }
  }

  // 이름 칸을 사이트에서 바꾼 인물 (검증 전)
  if (editsRows) {
    const bySlug = {}
    for (const r of editsRows) (bySlug[r.character_slug] ||= []).push(r)
    for (const c of world.characters) {
      const name = overridesOf(bySlug[c.slug])['이름']?.trim()
      if (name && name !== c.name) {
        c.name = name
        if (world.files[c.file]) world.files[c.file] = { ...world.files[c.file], title: name }
      }
    }
  }

  // 새 인물 목록에도 바뀐 이름을 쓴다
  for (const sc of siteCreatedCharacters) sc.name = world.characters.find((c) => c.slug === sc.slug)?.name || sc.name

  // 지운 인물: 목록에서 빼고 따로 모아 둔다 (내 글·관리 화면에서 되살리기)
  if (removed.error) {
    if (removed.error.code !== 'PGRST205') console.warn('[siteCharacters] 지운 인물을 읽지 못했어요:', removed.error)
  } else {
    const gone = new Map((removed.data || []).map((r) => [r.character_slug, r]))
    for (let i = world.characters.length - 1; i >= 0; i--) {
      const c = world.characters[i]
      const row = gone.get(c.slug)
      if (!row) continue
      removedCharacters.push({ slug: c.slug, name: c.name, creatorName: c.creatorName, nickname: row.nickname, removedAt: row.removed_at, siteCreated: Boolean(c.siteCreated) })
      world.characters.splice(i, 1)
    }
    removedCharacters.sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt)))
  }
}
