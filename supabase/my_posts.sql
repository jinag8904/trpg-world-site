-- 내가 쓴 글 수정·삭제: 설정 제안, 제안 토론 댓글, 자유 질문, 자유 질문 답.
-- (설정 채우기 답과 문단 의견은 schema.sql에 이미 있다)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql과 user_questions.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 잠금 규칙
--  설정 제안: 처리 전('new')일 때만 수정·삭제. 지우면 그 제안의 토론 댓글도 같이 지워진다.
--  토론 댓글: 쓴 사람이 언제든.
--  자유 질문: 수정은 언제든. 삭제는 공식 답(창작자 답변·채택·반영됨)이 달리기 전까지만. 지우면 달린 답도 같이 지워진다.
--  자유 질문 답: 수정과 같은 규칙(다른 사람이 채택한 답과 반영된 답은 잠금).

alter table public.comments add column if not exists updated_at timestamptz;
alter table public.proposals add column if not exists updated_at timestamptz;

-- 설정 제안 고치기. p_title이 비어 있으면 제목은 그대로 둔다(문단 의견 칸에서 고칠 때).
create or replace function public.update_my_proposal(p_id uuid, p_body text, p_title text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare p public.proposals;
begin
  perform private.require_member();
  select * into p from public.proposals where id = p_id;
  if p.id is null or p.user_id is distinct from auth.uid() then
    raise exception 'not_your_proposal' using errcode = 'P0001';
  end if;
  if p.status <> 'new' then
    raise exception 'proposal_locked' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.proposals
  set body = trim(p_body),
      title = coalesce(nullif(trim(p_title), ''), title),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.delete_my_proposal(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare p public.proposals;
begin
  perform private.require_member();
  select * into p from public.proposals where id = p_id;
  if p.id is null or p.user_id is distinct from auth.uid() then
    raise exception 'not_your_proposal' using errcode = 'P0001';
  end if;
  if p.status <> 'new' then
    raise exception 'proposal_locked' using errcode = 'P0001';
  end if;
  delete from public.proposals where id = p_id;
end;
$$;

-- 제안 토론 댓글
create or replace function public.update_my_comment(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.comments set body = trim(p_body), updated_at = now() where id = p_id and user_id = auth.uid();
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.delete_my_comment(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  delete from public.comments where id = p_id and user_id = auth.uid();
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

-- 자유 질문 지우기
create or replace function public.delete_my_user_question(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare q public.user_questions;
begin
  perform private.require_member();
  select * into q from public.user_questions where id = p_id;
  if q.id is null or q.user_id is distinct from auth.uid() then
    raise exception 'not_your_question' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.user_question_answers a
    where a.question_id = p_id and (a.by_creator or a.adopted_at is not null or a.status = 'accepted')
  ) then
    raise exception 'question_locked' using errcode = 'P0001';
  end if;
  delete from public.user_questions where id = p_id;
end;
$$;

-- 자유 질문 답 지우기 (고치기와 같은 잠금)
create or replace function public.delete_my_user_question_answer(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare a public.user_question_answers;
begin
  perform private.require_member();
  select * into a from public.user_question_answers where id = p_id;
  if a.id is null or a.user_id is distinct from auth.uid() then
    raise exception 'not_your_answer' using errcode = 'P0001';
  end if;
  if a.status = 'accepted' or (a.adopted_at is not null and not a.by_creator) then
    raise exception 'answer_locked' using errcode = 'P0001';
  end if;
  delete from public.user_question_answers where id = p_id;
end;
$$;

revoke all on function public.update_my_proposal(uuid, text, text) from public, anon;
revoke all on function public.delete_my_proposal(uuid) from public, anon;
revoke all on function public.update_my_comment(uuid, text) from public, anon;
revoke all on function public.delete_my_comment(uuid) from public, anon;
revoke all on function public.delete_my_user_question(uuid) from public, anon;
revoke all on function public.delete_my_user_question_answer(uuid) from public, anon;
grant execute on function public.update_my_proposal(uuid, text, text) to authenticated;
grant execute on function public.delete_my_proposal(uuid) to authenticated;
grant execute on function public.update_my_comment(uuid, text) to authenticated;
grant execute on function public.delete_my_comment(uuid) to authenticated;
grant execute on function public.delete_my_user_question(uuid) to authenticated;
grant execute on function public.delete_my_user_question_answer(uuid) to authenticated;
