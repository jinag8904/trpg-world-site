-- 밸런스 게임 (2026-12-25 진이 정함). Supabase SQL Editor에서 실행한다. 여러 번 실행해도 괜찮다.
-- 로그인한 친구가 선택지 두 개(a, b)를 적어 질문을 올리면 바로 보인다. 고칠 수는 없고, 만든 사람과 진이 지운다(선택·댓글도 함께 지워진다).
create table if not exists public.balance_questions (
  id uuid primary key default gen_random_uuid(),
  option_a text not null check (char_length(option_a) between 1 and 60),
  option_b text not null check (char_length(option_b) between 1 and 60),
  slug_a text check (char_length(slug_a) <= 100),  -- 선택지에 붙인 인물. 없으면 비워 둔다
  slug_b text check (char_length(slug_b) <= 100),
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.balance_questions enable row level security;
drop policy if exists "balance_questions_read" on public.balance_questions;
create policy "balance_questions_read" on public.balance_questions for select using (true);
revoke all on public.balance_questions from anon, authenticated;
grant select on public.balance_questions to anon, authenticated;

create or replace function public.create_balance_question(p_option_a text, p_option_b text, p_slug_a text default null, p_slug_b text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; v_a text; v_b text; v_id uuid;
begin
  m := private.require_member();
  v_a := regexp_replace(trim(coalesce(p_option_a, '')), '\s+', ' ', 'g');
  v_b := regexp_replace(trim(coalesce(p_option_b, '')), '\s+', ' ', 'g');
  if char_length(v_a) not between 1 and 60 or char_length(v_b) not between 1 and 60 then
    raise exception 'bad_option' using errcode = 'P0001';
  end if;
  insert into public.balance_questions (option_a, option_b, slug_a, slug_b, user_id, nickname)
    values (v_a, v_b, nullif(p_slug_a, ''), nullif(p_slug_b, ''), m.user_id, m.display_name)
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_balance_question(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  delete from public.balance_questions where id = p_id and (user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'not_your_balance' using errcode = 'P0001';
  end if;
end;
$$;

-- ── 선택 ──
-- 로그인 없이 누구나 고르고, 다시 고르면 바뀐다. 한 사람당 마지막 선택만 센다.
-- 같은 사람인지는 브라우저 번호(voter)나 로그인 계정으로 본다. 표는 아무도 직접 읽지 못하고 아래 함수로만 다룬다.
create table if not exists public.balance_votes (
  question_id uuid not null references public.balance_questions (id) on delete cascade,
  voter uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  side text not null check (side in ('a', 'b')),
  updated_at timestamptz not null default now(),
  primary key (question_id, voter)
);
alter table public.balance_votes enable row level security;
revoke all on public.balance_votes from anon, authenticated;

create or replace function public.save_balance_vote(p_question uuid, p_voter uuid, p_side text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  -- 같은 계정이 다른 기기에서 고른 것은 지우고 이번 것만 남긴다
  delete from public.balance_votes where question_id = p_question and user_id = auth.uid() and voter <> p_voter;
  insert into public.balance_votes (question_id, voter, user_id, side)
    values (p_question, p_voter, auth.uid(), p_side)
    on conflict (question_id, voter) do update
      set side = excluded.side, user_id = coalesce(excluded.user_id, balance_votes.user_id), updated_at = now();
end;
$$;

-- 모든 질문의 고른 사람 수와 내 선택. a를 고른 수(count_a)는 내가 고른 질문만 알려 준다. 아무도 안 고른 질문은 나오지 않는다.
create or replace function public.balance_results(p_voter uuid)
returns table (question_id uuid, total integer, count_a integer, mine text)
language sql stable security definer set search_path = public
as $$
  with r as (
    select v.question_id, count(*)::integer as total, (count(*) filter (where v.side = 'a'))::integer as count_a,
           (array_agg(v.side order by v.updated_at desc) filter (where v.voter = p_voter or v.user_id = auth.uid()))[1] as mine
    from public.balance_votes v group by v.question_id
  )
  select r.question_id, r.total, case when r.mine is not null then r.count_a end, r.mine from r;
$$;

revoke all on function public.create_balance_question(text, text, text, text) from public, anon;
revoke all on function public.delete_balance_question(uuid) from public, anon;
revoke all on function public.save_balance_vote(uuid, uuid, text) from public;
revoke all on function public.balance_results(uuid) from public;
grant execute on function public.create_balance_question(text, text, text, text) to authenticated;
grant execute on function public.delete_balance_question(uuid) to authenticated;
grant execute on function public.save_balance_vote(uuid, uuid, text) to anon, authenticated;
grant execute on function public.balance_results(uuid) to anon, authenticated;

-- ── 댓글 ──
-- 월드컵 댓글과 같다: 로그인 없이 누구나 쓰고, 쓴 사람은 수정·지우기, 진은 모든 글 지우기. 쓸 때 고른 쪽(side)이 함께 남는다(안 골랐으면 비워 둔다).
create table if not exists public.balance_comments (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.balance_questions (id) on delete cascade,
  side text check (side in ('a', 'b')),
  nickname text not null check (char_length(btrim(nickname)) between 1 and 20),
  body text not null check (char_length(btrim(body)) between 1 and 200),
  voter uuid,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists balance_comments_question_created on public.balance_comments (question_id, created_at desc);
alter table public.balance_comments enable row level security;
drop policy if exists "balance_comments_read" on public.balance_comments;
create policy "balance_comments_read" on public.balance_comments for select to anon, authenticated using (true);
revoke all on public.balance_comments from anon, authenticated;
grant select (id, question_id, side, nickname, body, created_at, updated_at) on public.balance_comments to anon, authenticated;

create or replace function public.add_balance_comment(p_question uuid, p_voter uuid, p_nickname text, p_body text)
returns void language sql security definer set search_path = public
as $$
  insert into public.balance_comments (question_id, side, nickname, body, voter, user_id)
    values (p_question,
            (select side from public.balance_votes where question_id = p_question and (voter = p_voter or user_id = auth.uid()) order by updated_at desc limit 1),
            btrim(p_nickname), btrim(p_body), p_voter, auth.uid());
$$;

create or replace function public.my_balance_comments(p_question uuid, p_voter uuid)
returns setof uuid language sql stable security definer set search_path = public
as $$
  select id from public.balance_comments where question_id = p_question and (voter = p_voter or user_id = auth.uid());
$$;

create or replace function public.update_balance_comment(p_id uuid, p_voter uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  update public.balance_comments set body = btrim(p_body), updated_at = now()
    where id = p_id and (voter = p_voter or user_id = auth.uid());
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.delete_balance_comment(p_id uuid, p_voter uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  delete from public.balance_comments
    where id = p_id and (voter = p_voter or user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.add_balance_comment(uuid, uuid, text, text) from public;
revoke all on function public.my_balance_comments(uuid, uuid) from public;
revoke all on function public.update_balance_comment(uuid, uuid, text) from public;
revoke all on function public.delete_balance_comment(uuid, uuid) from public;
grant execute on function public.add_balance_comment(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.my_balance_comments(uuid, uuid) to anon, authenticated;
grant execute on function public.update_balance_comment(uuid, uuid, text) to anon, authenticated;
grant execute on function public.delete_balance_comment(uuid, uuid) to anon, authenticated;

-- ── 댓글 하트 ── 누구나 댓글 하나에 한 번, 다시 누르면 취소. 내 댓글에는 못 누른다.
create table if not exists public.balance_comment_likes (
  comment_id uuid not null references public.balance_comments (id) on delete cascade,
  voter uuid not null,
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, voter)
);
create unique index if not exists balance_comment_likes_user on public.balance_comment_likes (comment_id, user_id) where user_id is not null;
alter table public.balance_comment_likes enable row level security;
revoke all on public.balance_comment_likes from anon, authenticated;

create or replace function public.balance_comment_likes_of(p_question uuid, p_voter uuid)
returns table (comment_id uuid, likes integer, liked boolean)
language sql stable security definer set search_path = public
as $$
  select l.comment_id, count(*)::integer, coalesce(bool_or(l.voter = p_voter or l.user_id = auth.uid()), false)
  from public.balance_comment_likes l
  join public.balance_comments c on c.id = l.comment_id
  where c.question_id = p_question
  group by l.comment_id;
$$;

create or replace function public.toggle_balance_comment_like(p_id uuid, p_voter uuid)
returns table (likes integer, liked boolean)
language plpgsql security definer set search_path = public
as $$
declare
  v_voter uuid := coalesce(p_voter, auth.uid());
  c public.balance_comments;
  v_liked boolean := false;
begin
  if v_voter is null then
    raise exception 'no_voter' using errcode = 'P0001';
  end if;
  select * into c from public.balance_comments where id = p_id;
  if c.id is null then
    raise exception 'no_comment' using errcode = 'P0001';
  end if;
  if c.voter = p_voter or c.user_id = auth.uid() then
    raise exception 'own_comment' using errcode = 'P0001';
  end if;
  delete from public.balance_comment_likes l where l.comment_id = p_id and (l.voter = v_voter or l.user_id = auth.uid());
  if not found then
    insert into public.balance_comment_likes (comment_id, voter, user_id) values (p_id, v_voter, auth.uid())
      on conflict do nothing;
    v_liked := true;
  end if;
  return query select (select count(*)::integer from public.balance_comment_likes l where l.comment_id = p_id), v_liked;
end;
$$;

revoke all on function public.balance_comment_likes_of(uuid, uuid) from public;
revoke all on function public.toggle_balance_comment_like(uuid, uuid) from public;
grant execute on function public.balance_comment_likes_of(uuid, uuid) to anon, authenticated;
grant execute on function public.toggle_balance_comment_like(uuid, uuid) to anon, authenticated;
