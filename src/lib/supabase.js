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
  approved: '승인됨',
  accepted: '반영됨',
  held: '보류함',
  rejected: '거절됨',
}

// 창고에서 온 오류를 사람이 읽을 수 있는 말로 바꾼다.
export function friendlyError(error) {
  const msg = String(error?.message || error || '')
  if (msg.includes('invalid_invite_code')) return '초대 코드가 맞지 않습니다. 관리자에게 받은 코드를 다시 확인해 주세요.'
  if (msg.includes('not_member')) return '창작자로 등록한 뒤에 쓸 수 있습니다. 내 정보에서 등록해 주세요.'
  if (msg.includes('unknown_creator')) return '그 창작자 이름은 아직 세계관에 없습니다. 관리자에게 알려 주세요.'
  if (msg.includes('not_your_character')) return '내가 만든 캐릭터에 대한 글만 처리할 수 있습니다.'
  if (msg.includes('admin_only_status')) return '반영됨은 관리자만 표시할 수 있습니다.'
  if (msg.includes('not_your_answer')) return '내가 쓴 답변만 수정하거나 삭제할 수 있습니다.'
  if (msg.includes('answer_locked')) return '이미 처리된 답변이라 수정하거나 삭제할 수 없습니다. 바꾸고 싶으면 새 답변을 남겨 주세요.'
  if (msg.includes('not_your_question')) return '내가 올린 질문만 수정하거나 삭제할 수 있습니다.'
  if (msg.includes('question_locked')) return '창작자 답변이나 채택된 답이 달린 질문이라 삭제할 수 없습니다.'
  if (msg.includes('not_your_proposal')) return '내가 낸 제안만 수정하거나 삭제할 수 있습니다.'
  if (msg.includes('proposal_locked')) return '이미 처리된 제안이라 수정하거나 삭제할 수 없습니다. 바꾸고 싶으면 댓글로 남겨 주세요.'
  if (msg.includes('not_your_comment')) return '내가 쓴 댓글만 수정하거나 삭제할 수 있습니다.'
  if (msg.includes('bad_name_char')) return '이름에 쓸 수 없는 글자가 있습니다. / ? # % : 따옴표, 괄호는 빼 주세요.'
  if (msg.includes('bad_name')) return '이름은 1~40자로 적어 주세요.'
  if (msg.includes('name_taken')) return '같은 이름의 인물이 이미 있습니다.'
  if (msg.includes('bad_group_name_char')) return '무리 이름에는 · | [ ] ( ) # 를 쓸 수 없습니다.'
  if (msg.includes('bad_group_name')) return '무리 이름은 1~20자로 적어 주세요.'
  if (msg.includes('group_name_taken')) return '같은 이름의 무리가 이미 있습니다.'
  if (msg.includes('not_your_group')) return '이 무리는 만든 사람과 관리자만 바꿀 수 있습니다.'
  if (msg.includes('no_group')) return '그 무리를 찾지 못했습니다. 페이지를 새로 불러와 주세요.'
  if (msg.includes('bad_event_name_char')) return '사건 이름에는 [ ] ( ) # | 를 쓸 수 없습니다.'
  if (msg.includes('bad_event_name')) return '사건 이름은 1~60자로 적어 주세요.'
  if (msg.includes('event_name_taken')) return '같은 이름의 사건이 이미 있습니다.'
  if (msg.includes('bad_topic')) return '제목은 1~40자로 적어 주세요.'
  if (msg.includes('not_your_topic')) return '이 주제는 만든 사람과 관리자만 지울 수 있습니다.'
  if (msg.includes('bad_option')) return '선택지는 둘 다 1~60자로 적어 주세요.'
  if (msg.includes('not_your_balance')) return '이 질문은 만든 사람과 관리자만 지울 수 있습니다.'
  if (msg.includes('bad_order')) return '순서 목록이 올바르지 않습니다. 새로고침한 뒤 다시 해 주세요.'
  if (msg.includes('already_filed')) return '이미 파일에서 지운 인물이라 되살릴 수 없습니다. 관리자에게 알려 주세요.'
  if (msg.includes('empty_body')) return '답변을 적어 주세요.'
  if (msg.includes('no_change')) return '바뀐 칸이 없습니다.'
  if (msg.includes('bad_field')) return '고칠 수 없는 칸이거나 글이 너무 깁니다(칸마다 300자까지).'
  if (msg.includes('question_not_found')) return '그 질문이나 답변을 찾지 못했습니다. 새로고침해 주세요.'
  if (msg.includes('edit_not_found')) return '그 수정 기록을 찾지 못했습니다. 새로고침해 주세요.'
  if (msg.includes('admin_only')) return '관리자만 할 수 있습니다.'
  if (msg.includes('character_edits') || msg.includes('save_character_edit')) return '창고에 편집 기능이 아직 준비되지 않았습니다. 관리자에게 알려 주세요.'
  if (msg.includes('check constraint')) return '글이 너무 길거나 비어 있습니다. 길이를 확인해 주세요.'
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) return '창고에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'
  return '저장하지 못했습니다. 잠시 뒤에 다시 시도해 주세요.'
}
