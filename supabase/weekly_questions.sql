-- 금주의 질문: 캐릭터에 이입해서 답하는 질문. 매주 월요일 0시(한국 시간)에 다음 질문으로 바뀐다.
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 진이 관리 화면에서 질문 목록을 쌓아 둔다(weekly_questions)
--       → 새 주에 누가 처음 페이지를 열면 그 주 질문이 정해진다(weekly_rounds).
--         진이 '다음 주 질문으로 설정'한 질문(is_next)이 있으면 그 질문이 나가고, 나간 뒤에는 표시가 풀린다.
--         없으면 아직 안 나온 질문 중 하나를 무작위로 고른다. 다 한 번씩 나왔으면 가장 적게 나온 질문 중에서 다시 무작위로 고른다. 바로 지난주 질문은 다른 질문이 있으면 고르지 않는다.
--       → 로그인한 창작자가 자기 캐릭터마다 답 하나(weekly_answers). 그 주 안에는 고치고 지울 수 있다.
-- 답은 이번 주 것만 누구나 본다. 지난 답은 진만 본다(나중에 "누구 답일까?" 퀴즈에서 쓴다). 답은 프로필에 기록하지 않는다.

-- 답 글자 수 한도 (사이트 src/data/settings.json의 weeklyAnswerMaxLength와 맞춘다)
insert into private.settings (key, value) values ('weekly_answer_max_length', '200')
on conflict (key) do nothing;

create table if not exists public.weekly_questions (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 300),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 다음 주에 낼 질문 (진이 고름). 참인 질문은 하나만 있을 수 있다.
alter table public.weekly_questions add column if not exists is_next boolean not null default false;
create unique index if not exists weekly_questions_one_next on public.weekly_questions (is_next) where is_next;

create table if not exists public.weekly_rounds (
  week_start date primary key,                        -- 그 주 월요일 날짜(한국 시간)
  question_id uuid references public.weekly_questions (id) on delete set null,
  question_body text not null,                        -- 그 주에 나간 질문 글 (목록에서 고치거나 지워도 남는다)
  created_at timestamptz not null default now()
);

create table if not exists public.weekly_answers (
  id uuid primary key default gen_random_uuid(),
  week_start date not null references public.weekly_rounds (week_start) on delete cascade,
  character_slug text not null,                       -- 어느 캐릭터의 답인지 (퀴즈에서 맞힐 답)
  body text not null check (char_length(body) between 1 and 2000),
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (week_start, character_slug)
);

-- 이번 주 월요일 날짜(한국 시간)
create or replace function public.current_week_start()
returns date language sql stable
as $$ select date_trunc('week', now() at time zone 'Asia/Seoul')::date; $$;

alter table public.weekly_questions enable row level security;
alter table public.weekly_rounds enable row level security;
alter table public.weekly_answers enable row level security;

-- 질문 목록: 진만 보고 고친다 (앞으로 나올 질문은 미리 보이지 않게)
drop policy if exists "weekly_questions_admin" on public.weekly_questions;
create policy "weekly_questions_admin" on public.weekly_questions for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.weekly_questions to authenticated;

-- 주별 질문: 누구나 본다
drop policy if exists "weekly_rounds_read" on public.weekly_rounds;
create policy "weekly_rounds_read" on public.weekly_rounds for select using (true);
grant select on public.weekly_rounds to anon, authenticated;

-- 답: 이번 주 것은 누구나, 지난 것은 진만
drop policy if exists "weekly_answers_read" on public.weekly_answers;
create policy "weekly_answers_read" on public.weekly_answers for select
  using (week_start = public.current_week_start() or public.is_admin());
grant select on public.weekly_answers to anon, authenticated;
grant execute on function public.current_week_start() to anon, authenticated;

-- 이번 주 질문을 꺼낸다. 이번 주 줄이 없으면 다음 주 질문으로 설정한 질문(is_next)을, 그것이 없으면 가장 적게 나온 질문(처음엔 안 나온 질문) 중 무작위로 하나를 골라 만든다.
-- 바로 지난주 질문은 다른 질문이 있으면 고르지 않는다. 질문 목록이 비어 있으면 아무것도 돌려주지 않는다.
create or replace function public.current_weekly_question()
returns setof public.weekly_rounds language plpgsql security definer set search_path = public
as $$
declare
  v_week date := public.current_week_start();
  v_last_id uuid;
  v_next public.weekly_questions;
begin
  if not exists (select 1 from public.weekly_rounds where week_start = v_week) then
    select r.question_id into v_last_id
    from public.weekly_rounds r
    where r.week_start < v_week
    order by r.week_start desc limit 1;

    select q.* into v_next
    from public.weekly_questions q
    left join public.weekly_rounds r on r.question_id = q.id
    group by q.id
    order by q.is_next desc, (q.id is not distinct from v_last_id), count(r.week_start), random()
    limit 1;

    if v_next.id is not null then
      insert into public.weekly_rounds (week_start, question_id, question_body)
      values (v_week, v_next.id, v_next.body)
      on conflict (week_start) do nothing;
      update public.weekly_questions set is_next = false where is_next;
    end if;
  end if;
  return query select * from public.weekly_rounds where week_start = v_week;
end;
$$;

-- 답 쓰기·고치기: 로그인한 창작자가 자기 캐릭터로만, 이번 주 질문에만
create or replace function public.save_weekly_answer(p_character_slug text, p_body text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  m public.members;
  v_owner text;
  v_week date := public.current_week_start();
  v_max integer;
  v_body text := trim(coalesce(p_body, ''));
  new_id uuid;
begin
  m := private.require_member();
  select c.creator_name into v_owner from public.characters c where c.slug = trim(p_character_slug);
  if v_owner is null or v_owner <> m.creator_name then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.weekly_rounds where week_start = v_week) then
    raise exception 'no_question' using errcode = 'P0001';
  end if;
  select coalesce(nullif(value, '')::integer, 200) into v_max from private.settings where key = 'weekly_answer_max_length';
  v_max := coalesce(v_max, 200);
  if char_length(v_body) = 0 or char_length(v_body) > v_max then
    raise exception 'bad_body' using errcode = 'P0001';
  end if;
  insert into public.weekly_answers (week_start, character_slug, body, user_id, nickname)
  values (v_week, trim(p_character_slug), v_body, m.user_id, m.display_name)
  on conflict (week_start, character_slug)
  do update set body = excluded.body, user_id = excluded.user_id, nickname = excluded.nickname, updated_at = now()
  returning id into new_id;
  return new_id;
end;
$$;

-- 답 지우기: 자기 캐릭터의 이번 주 답만
create or replace function public.delete_weekly_answer(p_character_slug text)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.members; v_owner text;
begin
  m := private.require_member();
  select c.creator_name into v_owner from public.characters c where c.slug = trim(p_character_slug);
  if v_owner is null or v_owner <> m.creator_name then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  delete from public.weekly_answers
  where week_start = public.current_week_start() and character_slug = trim(p_character_slug);
end;
$$;

-- 목록에서 질문 글을 고치면, 그 질문이 이번 주 질문일 때 이번 주 질문 글도 같이 고친다(지난 주 것은 그대로).
create or replace function private.sync_current_weekly_round()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.body is distinct from old.body then
    update public.weekly_rounds set question_body = new.body
    where question_id = new.id and week_start = public.current_week_start();
  end if;
  return new;
end;
$$;
revoke all on function private.sync_current_weekly_round() from public;
drop trigger if exists weekly_questions_sync_round on public.weekly_questions;
create trigger weekly_questions_sync_round after update of body on public.weekly_questions
  for each row execute function private.sync_current_weekly_round();

revoke all on function public.current_weekly_question() from public;
revoke all on function public.save_weekly_answer(text, text) from public, anon;
revoke all on function public.delete_weekly_answer(text) from public, anon;
grant execute on function public.current_weekly_question() to anon, authenticated;
grant execute on function public.save_weekly_answer(text, text) to authenticated;
grant execute on function public.delete_weekly_answer(text) to authenticated;
