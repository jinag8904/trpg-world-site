// 창고(Supabase) 연결. .env.local에 주소와 공개용 열쇠가 없으면 null이 되고,
// 사이트는 제출 기능만 잠근 채 구경 페이지는 그대로 보여 준다.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
// 새 방식의 Publishable key를 쓴다. 예전 이름(ANON_KEY)으로 넣어도 읽는다.
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = url && key ? createClient(url, key) : null

if (!supabase) {
  console.warn('[supabase] .env.local에 VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY가 없어 제출 기능을 잠가 둡니다.')
}

export const STATUS_LABEL = {
  new: '새로 들어옴',
  approved: '창조자 승인',
  accepted: '반영함',
  held: '보류함',
  rejected: '반영 안 함',
}

// 창고에서 온 오류를 사람이 읽을 수 있는 말로 바꾼다.
export function friendlyError(error) {
  const msg = String(error?.message || error || '')
  if (msg.includes('invalid_invite_code')) return '초대 코드가 맞지 않아요. 진에게 받은 코드를 다시 확인해 주세요.'
  if (msg.includes('not_member')) return '창조자로 등록한 뒤에 쓸 수 있어요. 내 정보에서 등록해 주세요.'
  if (msg.includes('unknown_creator')) return '그 창작자 이름은 아직 세계관에 없어요. 진에게 알려 주세요.'
  if (msg.includes('not_your_character')) return '내가 만든 캐릭터에 대한 글만 처리할 수 있어요.'
  if (msg.includes('admin_only_status')) return '반영함은 진만 표시할 수 있어요.'
  if (msg.includes('check constraint')) return '글이 너무 길거나 비어 있어요. 길이를 확인해 주세요.'
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) return '창고에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
  return '저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.'
}
