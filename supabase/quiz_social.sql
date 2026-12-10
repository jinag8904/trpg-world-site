-- 퀴즈 순위와 댓글
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, quiz.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 순위: 결과 화면에서 닉네임을 적어 올린다(로그인 없이 누구나). 주제(topic)·문제 수(size)마다 따로 줄을 세우고,
--       닉네임마다 최고 기록 하나만 둔다. 더 좋은 기록(맞힌 수가 많음)일 때만 바꾼다.
--       줄 세우기: 맞힌 수가 많은 순, 같으면 먼저 올린 사람이 위.
-- 댓글: 주제마다 닉네임과 글(200자까지)을 남긴다. 쓴 사람은 고치거나 지울 수 없고, 진(관리자)만 지운다.
-- 점수는 브라우저가 보내는 값이라 위조할 수 있다. 친구들끼리 쓰는 사이트라 막지 않고, 이상한 기록은 진이 지운다.

create table if not exists public.quiz_rankings (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('answer', 'quote', 'profile', 'belief', 'theme_song', 'mixed')),
  size text not null check (size ~ '^([0-9]+|all)$'), -- 고른 문제 수: '10', '20', 'all'(전부)
  nickname text not null check (char_length(nickname) between 1 and 20),
  correct integer not null check (correct >= 0),
  total integer not null check (total between 1 and 1000),
  created_at timestamptz not null default now(),
  check (correct <= total),
  unique (topic, size, nickname)
);

create table if not exists public.quiz_comments (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('answer', 'quote', 'profile', 'belief', 'theme_song', 'mixed')),
  nickname text not null check (char_length(btrim(nickname)) between 1 and 20),
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists quiz_comments_topic_created on public.quiz_comments (topic, created_at desc);

alter table public.quiz_rankings enable row level security;
alter table public.quiz_comments enable row level security;

-- 순위: 누구나 읽는다. 올리기는 함수(submit_quiz_ranking)로만. 지우기는 진만.
drop policy if exists "quiz_rankings_read" on public.quiz_rankings;
create policy "quiz_rankings_read" on public.quiz_rankings for select to anon, authenticated using (true);
drop policy if exists "quiz_rankings_admin_delete" on public.quiz_rankings;
create policy "quiz_rankings_admin_delete" on public.quiz_rankings for delete to authenticated using (public.is_admin());
revoke all on public.quiz_rankings from anon, authenticated;
grant select on public.quiz_rankings to anon, authenticated;
grant delete on public.quiz_rankings to authenticated;

-- 댓글: 누구나 읽고 쓴다. 지우기는 진만.
drop policy if exists "quiz_comments_read" on public.quiz_comments;
create policy "quiz_comments_read" on public.quiz_comments for select to anon, authenticated using (true);
drop policy if exists "quiz_comments_insert" on public.quiz_comments;
create policy "quiz_comments_insert" on public.quiz_comments for insert to anon, authenticated with check (true);
drop policy if exists "quiz_comments_admin_delete" on public.quiz_comments;
create policy "quiz_comments_admin_delete" on public.quiz_comments for delete to authenticated using (public.is_admin());
revoke all on public.quiz_comments from anon, authenticated;
grant select, insert on public.quiz_comments to anon, authenticated;
grant delete on public.quiz_comments to authenticated;

-- 기록을 올린다. 같은 닉네임의 기록이 이미 같거나 더 좋으면 바꾸지 않는다.
-- 돌려주는 값: rank = 그 닉네임의 지금 순위, improved = 이번 기록으로 바뀌었는지
create or replace function public.submit_quiz_ranking(p_topic text, p_size text, p_nickname text, p_correct integer, p_total integer)
returns table (rank integer, improved boolean)
language plpgsql security definer set search_path = public
as $$
declare
  v_nick text := btrim(p_nickname);
  v_old public.quiz_rankings;
  v_improved boolean := false;
  v_mine public.quiz_rankings;
begin
  select * into v_old from public.quiz_rankings where topic = p_topic and size = p_size and nickname = v_nick;
  if v_old.id is null then
    insert into public.quiz_rankings (topic, size, nickname, correct, total)
      values (p_topic, p_size, v_nick, p_correct, p_total);
    v_improved := true;
  elsif p_correct > v_old.correct then
    update public.quiz_rankings set correct = p_correct, total = p_total, created_at = now() where id = v_old.id;
    v_improved := true;
  end if;

  select * into v_mine from public.quiz_rankings where topic = p_topic and size = p_size and nickname = v_nick;
  return query
    select (1 + count(*))::integer, v_improved
    from public.quiz_rankings r
    where r.topic = p_topic and r.size = p_size
      and (r.correct > v_mine.correct or (r.correct = v_mine.correct and r.created_at < v_mine.created_at));
end;
$$;

revoke all on function public.submit_quiz_ranking(text, text, text, integer, integer) from public;
grant execute on function public.submit_quiz_ranking(text, text, text, integer, integer) to anon, authenticated;
