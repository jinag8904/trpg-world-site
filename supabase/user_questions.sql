-- 자유 질문: 가입한 친구가 직접 질문을 올리고, 누구나 답을 단다.
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 질문 올림 → 친구들이 답 → 창작자(세계 질문은 진)가 직접 답하거나 다른 답을 채택(여러 개 가능)
--       → 공식 답(창작자 답변·채택)은 '승인됨'이 되어 관리 → 받은 글에 모임 → 진이 '반영됨' 표시 → Claude가 세계관 파일에 옮김
-- 인물 질문의 창작자: public.characters의 creator_name. 세계 질문(인물 아님)의 창작자는 진(관리자).

create table if not exists public.user_questions (
  id uuid primary key default gen_random_uuid(),
  target text not null check (char_length(target) between 1 and 100),   -- 무엇에 대한 질문인지 (예: "인물 · 한동우", "장소 · 캐피톨")
  character_slug text,                                                  -- 인물 질문이면 그 인물 파일 이름
  body text not null check (char_length(body) between 1 and 1000),
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now()
);
create index if not exists user_questions_slug_idx on public.user_questions (character_slug, created_at desc);

create table if not exists public.user_question_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.user_questions (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  by_creator boolean not null default false,          -- 창작자(세계 질문은 진)가 직접 쓴 답
  adopted_at timestamptz,                              -- 창작자가 채택한 때. 비어 있으면 채택 안 됨
  status text not null default 'new' check (status in ('new', 'approved', 'accepted', 'held', 'rejected')),
  admin_note text,
  created_at timestamptz not null default now()
);
create index if not exists user_question_answers_q_idx on public.user_question_answers (question_id, created_at);

-- 보안 규칙: 읽기는 누구나, 쓰기는 아래 함수로만, 지우기는 진만
alter table public.user_questions enable row level security;
alter table public.user_question_answers enable row level security;
drop policy if exists "user_questions_read" on public.user_questions;
create policy "user_questions_read" on public.user_questions for select using (true);
drop policy if exists "user_questions_admin_delete" on public.user_questions;
create policy "user_questions_admin_delete" on public.user_questions for delete using (public.is_admin());
drop policy if exists "user_question_answers_read" on public.user_question_answers;
create policy "user_question_answers_read" on public.user_question_answers for select using (true);
drop policy if exists "user_question_answers_admin_update" on public.user_question_answers;
create policy "user_question_answers_admin_update" on public.user_question_answers for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "user_question_answers_admin_delete" on public.user_question_answers;
create policy "user_question_answers_admin_delete" on public.user_question_answers for delete using (public.is_admin());
grant select on public.user_questions, public.user_question_answers to anon, authenticated;
grant delete on public.user_questions to authenticated;
grant update, delete on public.user_question_answers to authenticated;

-- 이 질문의 창작자인지: 진(관리자)은 언제나, 인물 질문이면 그 인물의 창작자
create or replace function private.is_question_owner(q public.user_questions)
returns boolean language plpgsql stable security definer set search_path = public
as $$
declare v_owner text;
begin
  if public.is_admin() then
    return true;
  end if;
  if q.character_slug is null then
    return false;
  end if;
  select c.creator_name into v_owner from public.characters c where c.slug = q.character_slug;
  return v_owner is not null and v_owner = public.my_creator_name();
end;
$$;

-- 질문 올리기
create or replace function public.submit_user_question(p_target text, p_body text, p_character_slug text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  insert into public.user_questions (target, character_slug, body, user_id, nickname)
  values (trim(p_target), nullif(trim(p_character_slug), ''), trim(p_body), m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

-- 답 달기: 창작자가 쓴 답은 바로 공식 답(승인됨)이 된다.
create or replace function public.submit_user_question_answer(p_question_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; q public.user_questions; v_owner boolean; new_id uuid;
begin
  m := private.require_member();
  select * into q from public.user_questions where id = p_question_id;
  if q.id is null then
    raise exception 'question_not_found' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  v_owner := private.is_question_owner(q);
  insert into public.user_question_answers (question_id, body, user_id, nickname, by_creator, status)
  values (q.id, trim(p_body), m.user_id, m.display_name, v_owner, case when v_owner then 'approved' else 'new' end)
  returning id into new_id;
  return new_id;
end;
$$;

-- 채택하기·채택 취소: 그 질문의 창작자(세계 질문은 진)만. 여러 개 채택할 수 있다.
-- 채택하면 승인됨, 취소하면 다시 새로 들어옴 (창작자가 직접 쓴 답과 이미 반영된 답은 상태를 건드리지 않는다)
create or replace function public.adopt_user_question_answer(p_answer_id uuid, p_adopt boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare a public.user_question_answers; q public.user_questions;
begin
  perform private.require_member();
  select * into a from public.user_question_answers where id = p_answer_id;
  if a.id is null then
    raise exception 'question_not_found' using errcode = 'P0001';
  end if;
  select * into q from public.user_questions where id = a.question_id;
  if not private.is_question_owner(q) then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  update public.user_question_answers
  set adopted_at = case when p_adopt then coalesce(adopted_at, now()) else null end,
      status = case
        when by_creator or status = 'accepted' then status
        when p_adopt then 'approved'
        else 'new'
      end
  where id = a.id;
end;
$$;

-- 내 질문 고치기: 올린 사람만, 언제든
create or replace function public.update_my_user_question(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.user_questions set body = trim(p_body) where id = p_id and user_id = auth.uid();
  if not found then
    raise exception 'not_your_question' using errcode = 'P0001';
  end if;
end;
$$;

-- 내 답 고치기: 쓴 사람만. 다른 사람이 채택한 답과 반영된 답은 공식 내용이 바뀌지 않게 잠근다.
create or replace function public.update_my_user_question_answer(p_id uuid, p_body text)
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
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.user_question_answers set body = trim(p_body) where id = p_id;
end;
$$;

-- 상태 바꾸기 (schema.sql의 같은 함수를 넓힌다. 두 파일을 같게 둔다)
--  진: 무엇이든
--  창작자: 자기 캐릭터에 대한 답변·제안만, approved / held / rejected / new 로만 (반영함은 진만)
--  자유 질문 답(user_question_answers): 진만 (창작자는 채택으로 고른다)
create or replace function public.set_status(p_kind text, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_slug text; v_owner text; v_me text;
begin
  if p_kind not in ('answers', 'proposals', 'user_question_answers') then
    raise exception 'bad_kind' using errcode = 'P0001';
  end if;
  if public.is_admin() then
    execute format('update public.%I set status = $1 where id = $2', p_kind) using p_status, p_id;
    return;
  end if;
  if p_kind = 'user_question_answers' then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  v_me := public.my_creator_name();
  if v_me is null then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if p_status not in ('new', 'approved', 'held', 'rejected') then
    raise exception 'admin_only_status' using errcode = 'P0001';
  end if;
  execute format('select character_slug from public.%I where id = $1', p_kind) into v_slug using p_id;
  select c.creator_name into v_owner from public.characters c where c.slug = v_slug;
  if v_owner is null or v_owner <> v_me then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  execute format('update public.%I set status = $1 where id = $2', p_kind) using p_status, p_id;
end;
$$;

revoke all on function private.is_question_owner(public.user_questions) from public;
revoke all on function public.submit_user_question(text, text, text) from public, anon;
revoke all on function public.submit_user_question_answer(uuid, text) from public, anon;
revoke all on function public.adopt_user_question_answer(uuid, boolean) from public, anon;
grant execute on function public.submit_user_question(text, text, text) to authenticated;
grant execute on function public.submit_user_question_answer(uuid, text) to authenticated;
grant execute on function public.adopt_user_question_answer(uuid, boolean) to authenticated;
grant execute on function public.set_status(text, uuid, text) to authenticated;
revoke execute on function public.set_status(text, uuid, text) from anon;
revoke all on function public.update_my_user_question(uuid, text) from public, anon;
revoke all on function public.update_my_user_question_answer(uuid, text) from public, anon;
grant execute on function public.update_my_user_question(uuid, text) to authenticated;
grant execute on function public.update_my_user_question_answer(uuid, text) to authenticated;
