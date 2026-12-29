// 메뉴 목록 한 곳 (2026-12-19). PC 왼쪽 세로 메뉴, 휴대폰 아래 탭, ☰ 더보기가 모두 이걸 읽는다.
// - 홈은 늘 있고, 휴대폰 아래 탭에서는 가운데에 고정된다.
// - 아래 탭 넷은 각자 고른다(☰ → 탭 편집, src/lib/userPrefs.js). 고르지 않았으면 DEFAULT_TABS.
// - 나머지 메뉴는 PC에서는 '더보기' 묶음, 휴대폰에서는 ☰ 목록에 나온다.
// icon: 24칸 그림판 위의 선 그림(path d). newUntil: 그 날짜(한국 시간)까지 NEW 표시.

export const HOME = { id: 'home', to: '/', label: '홈', end: true, icon: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5' }

export const MENUS = [
  { id: 'characters', to: '/characters', label: '인물', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c1.8.8 3 2.7 3 5.5' },
  { id: 'events', to: '/events', label: '사건', icon: 'M5 4v16M5 6h11l-2 3 2 3H5' },
  { id: 'weekly', to: '/weekly', label: '금주의 질문', icon: 'M4 5h16v11H9l-5 4zM10 9a2 2 0 1 1 2.5 1.9c-.4.2-.5.5-.5 1M12 14h.01' },
  { id: 'quiz', to: '/quiz', label: '퀴즈', newUntil: '2026-12-17', icon: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z' },
  { id: 'worldcup', to: '/worldcup', label: '월드컵', icon: 'M8 4h8v5a4 4 0 0 1-8 0zM8 5H4v1a4 4 0 0 0 4 4M16 5h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8M10 20v-3h4v3' },
  { id: 'balance', to: '/balance', label: '밸런스 게임', icon: 'M12 4v16M8 20h8M5 7h14M5 7l-3 6.5a3 3 0 0 0 6 0zM19 7l-3 6.5a3 3 0 0 0 6 0z' },
  { id: 'creators', to: '/creators', label: '창작자 분석', newUntil: '2027-01-05', icon: 'M12 3l8.6 6.2-3.3 10H6.7l-3.3-10zM12 8l4 3-1.5 4.8h-5L8 11z' },
  { id: 'playlist', to: '/playlist', label: '테마곡', newUntil: '2026-12-19', icon: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  { id: 'factions', to: '/factions', label: '세력', icon: 'M5 21V4M5 4h12l-2 4 2 4H5' },
  { id: 'places', to: '/places', label: '장소', icon: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
  { id: 'relations', to: '/relations', label: '관계도', icon: 'M6 6m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M18 6m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 18m-2.5 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M8.5 6h7M7.3 8.2l3.4 7.6M16.7 8.2l-3.4 7.6' },
  { id: 'about', to: '/about', label: '자료', icon: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6' },
  { id: 'questions', to: '/questions', label: '설정 채우기', icon: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' },
  { id: 'proposals', to: '/proposals', label: '설정 제안하기', icon: 'M12 5v14M5 12h14' },
]

export const DEFAULT_TABS = ['characters', 'events', 'weekly', 'quiz']
export const TAB_COUNT = 4

const byId = Object.fromEntries(MENUS.map((m) => [m.id, m]))
export const menuById = (id) => (id === 'home' ? HOME : byId[id])

// 저장된 탭 목록을 믿을 수 있는 모양으로: 아는 메뉴만, 겹치지 않게, 정확히 넷. 모자라면 기본 탭으로 채운다.
export function cleanTabs(list) {
  const out = []
  for (const id of Array.isArray(list) ? list : []) {
    if (byId[id] && !out.includes(id)) out.push(id)
    else if (id !== undefined) console.warn('[navMenus] 모르는 탭이라 뺐어요:', id)
  }
  for (const id of DEFAULT_TABS) if (out.length < TAB_COUNT && !out.includes(id)) out.push(id)
  return out.slice(0, TAB_COUNT)
}

// 아래 탭 줄의 순서(쓸어 넘기기 순서): 앞 둘 | 홈 | 뒤 둘
export const tabOrder = (tabs) => [tabs[0], tabs[1], 'home', tabs[2], tabs[3]].map(menuById)

const todayKst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
export const isNew = (item) => Boolean(item?.newUntil) && todayKst() <= item.newUntil

// 주소가 이 메뉴의 화면(첫 화면이나 그 안쪽)인지
export const isActive = (item, pathname) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(item.to + '/'))
