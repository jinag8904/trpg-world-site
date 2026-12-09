-- TRPG 통합세계 사이트의 창고(Supabase) 설계. (2판: 로그인한 창작자 방식)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- 여러 번 실행해도 망가지지 않게 짰다. 1판을 이미 실행했어도 그대로 다시 실행하면 된다.
--
-- 흐름: 새로 들어옴(new) → 창작자 승인(approved) → 반영함(accepted, 진만)
--       보류함(held), 반영 안 함(rejected)은 창작자나 진이 표시할 수 있다.
-- 반영함은 진이 Claude와 검증한 뒤, 세계관 파일에 적고 나서 표시한다.

-- ─────────────────────────────────────────────
-- 1. 창작자 명단과 캐릭터 목록
-- ─────────────────────────────────────────────
create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  creator_name text not null check (char_length(creator_name) between 1 and 30),   -- 세계관 파일의 창작자 이름 (진만 바꿀 수 있음)
  display_name text not null check (char_length(display_name) between 1 and 30),   -- 사이트에 보이는 닉네임 (본인이 바꿀 수 있음)
  created_at timestamptz not null default now()
);

create table if not exists public.characters (
  slug text primary key,          -- 세계관 파일 이름 (예: 헤비하라-신쥬)
  name text not null,
  creator_name text not null
);

-- ─────────────────────────────────────────────
-- 2. 답, 제안, 댓글
-- ─────────────────────────────────────────────
create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  question_key text not null,
  question_text text not null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  body text not null check (char_length(body) between 1 and 2000),
  status text not null default 'new',
  admin_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  target text not null check (char_length(target) between 1 and 100),
  nickname text not null check (char_length(nickname) between 1 and 30),
  title text not null check (char_length(title) between 1 and 100),
  body text not null check (char_length(body) between 1 and 4000),
  status text not null default 'new',
  admin_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 30),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- 2판에서 더한 칸: 누가 썼는지, 어느 캐릭터에 대한 것인지
alter table public.answers add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.answers add column if not exists character_slug text;
alter table public.proposals add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.proposals add column if not exists character_slug text;
alter table public.comments add column if not exists user_id uuid references auth.users (id) on delete set null;

-- 처리 상태에 approved(창작자 승인)를 더한다.
alter table public.answers drop constraint if exists answers_status_check;
alter table public.answers add constraint answers_status_check check (status in ('new', 'approved', 'accepted', 'held', 'rejected'));
alter table public.proposals drop constraint if exists proposals_status_check;
alter table public.proposals add constraint proposals_status_check check (status in ('new', 'approved', 'accepted', 'held', 'rejected'));

create index if not exists comments_proposal_idx on public.comments (proposal_id, created_at);

-- ─────────────────────────────────────────────
-- 3. 초대 코드(가입할 때 한 번만)와 관리자
-- ─────────────────────────────────────────────
create schema if not exists private;

create table if not exists private.settings (
  key text primary key,
  value text not null
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()); $$;

create or replace function public.my_creator_name()
returns text language sql stable security definer set search_path = public
as $$ select creator_name from public.members where user_id = auth.uid(); $$;

-- ─────────────────────────────────────────────
-- 4. 보안 규칙(RLS)
--    읽기: 누구나 (친구들이 서로의 답·제안·토론을 본다)
--    쓰기: 아래 함수로만. 직접 고치기·지우기는 진만
-- ─────────────────────────────────────────────
alter table public.answers enable row level security;
alter table public.proposals enable row level security;
alter table public.comments enable row level security;
alter table public.admins enable row level security;
alter table public.members enable row level security;
alter table public.characters enable row level security;

drop policy if exists "answers_read" on public.answers;
create policy "answers_read" on public.answers for select using (true);
drop policy if exists "answers_admin_update" on public.answers;
create policy "answers_admin_update" on public.answers for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "answers_admin_delete" on public.answers;
create policy "answers_admin_delete" on public.answers for delete using (public.is_admin());

drop policy if exists "proposals_read" on public.proposals;
create policy "proposals_read" on public.proposals for select using (true);
drop policy if exists "proposals_admin_update" on public.proposals;
create policy "proposals_admin_update" on public.proposals for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "proposals_admin_delete" on public.proposals;
create policy "proposals_admin_delete" on public.proposals for delete using (public.is_admin());

drop policy if exists "comments_read" on public.comments;
create policy "comments_read" on public.comments for select using (true);
drop policy if exists "comments_admin_delete" on public.comments;
create policy "comments_admin_delete" on public.comments for delete using (public.is_admin());

drop policy if exists "admins_self_read" on public.admins;
create policy "admins_self_read" on public.admins for select using (user_id = auth.uid());

drop policy if exists "members_read" on public.members;
create policy "members_read" on public.members for select using (true);
drop policy if exists "members_admin_update" on public.members;
create policy "members_admin_update" on public.members for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "members_admin_delete" on public.members;
create policy "members_admin_delete" on public.members for delete using (public.is_admin());

drop policy if exists "characters_read" on public.characters;
create policy "characters_read" on public.characters for select using (true);

-- 표 권한: 읽기는 누구나, 고치기·지우기는 로그인한 사람만 (실제로 되는지는 위 규칙이 정한다)
grant usage on schema public to anon, authenticated;
grant select on public.answers, public.proposals, public.comments, public.members, public.characters to anon, authenticated;
grant select on public.admins to authenticated;
grant update, delete on public.answers, public.proposals, public.members to authenticated;
grant delete on public.comments to authenticated;

-- ─────────────────────────────────────────────
-- 5. 함수: 가입, 닉네임 바꾸기, 글 내기, 상태 바꾸기
-- ─────────────────────────────────────────────
-- 1판의 초대 코드 방식 함수는 지운다.
drop function if exists public.submit_answer(text, text, text, text, text);
drop function if exists public.submit_proposal(text, text, text, text, text);
drop function if exists public.submit_comment(text, uuid, text, text);
drop function if exists private.check_invite(text);

create or replace function private.require_member()
returns public.members language plpgsql stable security definer set search_path = public
as $$
declare m public.members;
begin
  select * into m from public.members where user_id = auth.uid();
  if m.user_id is null then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  return m;
end;
$$;

-- 처음 한 번: 초대 코드를 확인하고 창작자로 등록한다.
create or replace function public.join_as_creator(p_code text, p_creator_name text, p_display_name text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.settings where key = 'invite_code' and value = trim(coalesce(p_code, ''))) then
    raise exception 'invalid_invite_code' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.characters where creator_name = trim(p_creator_name)) then
    raise exception 'unknown_creator' using errcode = 'P0001';
  end if;
  insert into public.members (user_id, creator_name, display_name)
  values (auth.uid(), trim(p_creator_name), trim(p_display_name))
  on conflict (user_id) do nothing;
end;
$$;

-- 보이는 닉네임은 본인이 바꾼다. (창작자 이름은 진만 바꾼다)
create or replace function public.update_display_name(p_display_name text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  update public.members set display_name = trim(p_display_name) where user_id = auth.uid();
end;
$$;

create or replace function public.submit_answer(p_question_key text, p_question_text text, p_body text, p_character_slug text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  insert into public.answers (question_key, question_text, nickname, body, user_id, character_slug)
  values (trim(p_question_key), trim(p_question_text), m.display_name, trim(p_body), m.user_id, nullif(trim(p_character_slug), ''))
  returning id into new_id;
  return new_id;
end;
$$;

-- submit_proposal은 아래 "항목 댓글" 부분에서 만든다.

create or replace function public.submit_comment(p_proposal_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  insert into public.comments (proposal_id, nickname, body, user_id)
  values (p_proposal_id, m.display_name, trim(p_body), m.user_id)
  returning id into new_id;
  return new_id;
end;
$$;

-- 상태 바꾸기
--  진: 무엇이든
--  창작자: 자기 캐릭터에 대한 글만, approved / held / rejected / new 로만 (반영함은 진만)
--  자유 질문 답(user_question_answers): 진만. 표는 user_questions.sql에서 만든다 (두 파일의 이 함수를 같게 둔다)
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

-- 내 답 고치기·지우기: 본인 답만, 아직 '새로 들어옴'일 때만 (승인된 뒤에는 바꿀 수 없다)
create or replace function public.update_my_answer(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $
declare a public.answers;
begin
  perform private.require_member();
  select * into a from public.answers where id = p_id;
  if a.id is null or a.user_id is distinct from auth.uid() then
    raise exception 'not_your_answer' using errcode = 'P0001';
  end if;
  if a.status <> 'new' then
    raise exception 'answer_locked' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.answers set body = trim(p_body) where id = p_id;
end;
$;

create or replace function public.delete_my_answer(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $
declare a public.answers;
begin
  perform private.require_member();
  select * into a from public.answers where id = p_id;
  if a.id is null or a.user_id is distinct from auth.uid() then
    raise exception 'not_your_answer' using errcode = 'P0001';
  end if;
  if a.status <> 'new' then
    raise exception 'answer_locked' using errcode = 'P0001';
  end if;
  delete from public.answers where id = p_id;
end;
$;

revoke all on function public.update_my_answer(uuid, text) from public, anon;
revoke all on function public.delete_my_answer(uuid) from public, anon;
grant execute on function public.update_my_answer(uuid, text) to authenticated;
grant execute on function public.delete_my_answer(uuid) to authenticated;

revoke all on function private.require_member() from public;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.my_creator_name() to authenticated;
grant execute on function public.join_as_creator(text, text, text) to authenticated;
grant execute on function public.update_display_name(text) to authenticated;
grant execute on function public.submit_answer(text, text, text, text) to authenticated;
grant execute on function public.submit_comment(uuid, text) to authenticated;
grant execute on function public.set_status(text, uuid, text) to authenticated;
revoke execute on function public.join_as_creator(text, text, text) from anon;
revoke execute on function public.submit_answer(text, text, text, text) from anon;
revoke execute on function public.submit_comment(uuid, text) from anon;
revoke execute on function public.set_status(text, uuid, text) from anon;

-- 뷰 페이지의 항목(## 제목)마다 다는 댓글, 그리고 항목에 대한 수정 제안
create table if not exists public.section_comments (
  id uuid primary key default gen_random_uuid(),
  page_file text not null,
  section_title text not null,
  quote text check (quote is null or char_length(quote) <= 500),
  body text not null check (char_length(body) between 1 and 2000),
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists section_comments_page_idx on public.section_comments (page_file, section_title, created_at);

alter table public.proposals add column if not exists page_file text;
alter table public.proposals add column if not exists section_title text;
alter table public.proposals add column if not exists quote text;

alter table public.section_comments enable row level security;
drop policy if exists "section_comments_read" on public.section_comments;
create policy "section_comments_read" on public.section_comments for select using (true);
drop policy if exists "section_comments_admin_delete" on public.section_comments;
create policy "section_comments_admin_delete" on public.section_comments for delete using (public.is_admin());
grant select on public.section_comments to anon, authenticated;
grant delete on public.section_comments to authenticated;

create or replace function public.submit_section_comment(p_page_file text, p_section_title text, p_body text, p_quote text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  insert into public.section_comments (page_file, section_title, quote, body, user_id, nickname)
  values (trim(p_page_file), trim(p_section_title), nullif(trim(p_quote), ''), trim(p_body), m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.update_my_section_comment(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'empty_body' using errcode = 'P0001';
  end if;
  update public.section_comments set body = trim(p_body), updated_at = now() where id = p_id and user_id = auth.uid();
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.delete_my_section_comment(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_member();
  delete from public.section_comments where id = p_id and user_id = auth.uid();
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

-- 수정 제안도 어느 항목에 대한 것인지 기억한다. (예전 4개짜리 함수는 지우고 새로 만든다)
drop function if exists public.submit_proposal(text, text, text, text);
create or replace function public.submit_proposal(p_target text, p_title text, p_body text, p_character_slug text default null,
  p_page_file text default null, p_section_title text default null, p_quote text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  insert into public.proposals (target, nickname, title, body, user_id, character_slug, page_file, section_title, quote)
  values (trim(p_target), m.display_name, trim(p_title), trim(p_body), m.user_id, nullif(trim(p_character_slug), ''),
    nullif(trim(p_page_file), ''), nullif(trim(p_section_title), ''), nullif(trim(p_quote), ''))
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.submit_section_comment(text, text, text, text) from public, anon;
revoke all on function public.update_my_section_comment(uuid, text) from public, anon;
revoke all on function public.delete_my_section_comment(uuid) from public, anon;
revoke all on function public.submit_proposal(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_section_comment(text, text, text, text) to authenticated;
grant execute on function public.update_my_section_comment(uuid, text) to authenticated;
grant execute on function public.delete_my_section_comment(uuid) to authenticated;
grant execute on function public.submit_proposal(text, text, text, text, text, text, text) to authenticated;


-- ─────────────────────────────────────────────
-- 6. 진이 직접 실행할 것 (주석을 풀고 값만 바꿔서)
-- ─────────────────────────────────────────────
-- (1) 초대 코드 정하기 (바꿀 때도 같은 줄을 다시 실행):
-- insert into private.settings (key, value) values ('invite_code', '여기에-초대-코드')
--   on conflict (key) do update set value = excluded.value;
--
-- (2) 캐릭터 목록 넣기: supabase/characters.sql 내용을 실행한다. (캐릭터가 바뀔 때마다)
--
-- (3) 진을 관리자로 등록하기: 사이트에서 가입하고 창작자 이름 '진'으로 등록한 다음,
-- insert into public.admins (user_id) select user_id from public.members where creator_name = '진'
--   on conflict do nothing;
