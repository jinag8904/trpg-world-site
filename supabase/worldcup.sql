-- 이상형 월드컵 순위
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다. 여러 번 실행해도 망가지지 않는다.
-- schema.sql, site_characters.sql을 먼저 실행해 둔 창고에서 돌린다.
--
-- 로그인 없이 누구나 한다. 사람은 브라우저가 만든 무작위 번호(voter)로 구분하고, 끝까지 한 판마다 우승을 하나씩 센다(2026-12-25 진이 정함. 그 전에는 주제마다 마지막 하나만).
-- 표는 아무도 직접 읽고 쓰지 못한다(번호가 새지 않게). 저장과 순위는 아래 두 함수로만 한다.

create table if not exists public.worldcup_votes (
  topic text not null check (topic ~ '^[a-z_]{1,30}$'),  -- src/data/worldcupTopics.json의 id
  voter uuid not null,
  character_slug text not null,
  updated_at timestamptz not null default now(),
  primary key (topic, voter)
);
alter table public.worldcup_votes enable row level security;
revoke all on public.worldcup_votes from anon, authenticated;

-- 판 번호(game). 같은 판에서 뒤로가기로 1위를 바꾸면 그 판의 기록만 바뀐다.
alter table public.worldcup_votes add column if not exists game uuid not null default gen_random_uuid();
alter table public.worldcup_votes drop constraint if exists worldcup_votes_pkey;
alter table public.worldcup_votes add constraint worldcup_votes_pkey primary key (topic, voter, game);

-- p_game이 없으면(옛 화면) 새 판으로 센다
drop function if exists public.save_worldcup_vote(text, uuid, text);
create or replace function public.save_worldcup_vote(p_topic text, p_voter uuid, p_slug text, p_game uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  -- 친구들이 만든 주제(id가 uuid)는 지운 뒤에 기록이 남지 않게 있는지 본다
  if p_topic ~ '^[0-9a-f]{8}-' and not exists (select 1 from public.worldcup_topics where id::text = p_topic) then
    raise exception 'no_topic';
  end if;
  if not exists (select 1 from public.characters where slug = p_slug)
     and not exists (select 1 from public.site_characters where slug = p_slug) then
    raise exception '없는 인물입니다: %', p_slug;
  end if;
  insert into public.worldcup_votes (topic, voter, character_slug, game)
    values (p_topic, p_voter, p_slug, coalesce(p_game, gen_random_uuid()))
    on conflict (topic, voter, game) do update set character_slug = excluded.character_slug, updated_at = now();
end;
$$;

-- 주제 하나의 순위: 우승이 많은 순, 같으면 같은 등수
create or replace function public.worldcup_ranking(p_topic text, p_limit integer)
returns table (place integer, character_slug text, wins integer)
language sql stable security definer set search_path = public
as $$
  select (rank() over (order by count(*) desc))::integer, v.character_slug, count(*)::integer
  from public.worldcup_votes v
  where v.topic = p_topic
  group by v.character_slug
  order by count(*) desc, max(v.updated_at) asc
  limit least(greatest(p_limit, 1), 500);
$$;

revoke all on function public.save_worldcup_vote(text, uuid, text, uuid) from public;
revoke all on function public.worldcup_ranking(text, integer) from public;
grant execute on function public.save_worldcup_vote(text, uuid, text, uuid) to anon, authenticated;
grant execute on function public.worldcup_ranking(text, integer) to anon, authenticated;

-- ── 승률 (2026-12-23) ──
-- 고를 때마다 대결을 저장하고, 뒤로가기를 하면 그 대결을 뺀다. 같은 사람(voter)의 같은 두 인물 대결은 마지막 선택만 남는다. 부전승은 대결이 아니라 저장하지 않는다.
create table if not exists public.worldcup_matches (
  topic text not null check (topic ~ '^[a-z_]{1,30}$'),
  voter uuid not null,
  slug_a text not null,
  slug_b text not null,
  winner text not null,
  updated_at timestamptz not null default now(),
  primary key (topic, voter, slug_a, slug_b),
  check (slug_a < slug_b),
  check (winner in (slug_a, slug_b))
);
alter table public.worldcup_matches enable row level security;
revoke all on public.worldcup_matches from anon, authenticated;

-- p_matches: [[이긴 인물, 진 인물], …]. 없는 인물이 낀 대결은 건너뛴다.
create or replace function public.save_worldcup_matches(p_topic text, p_voter uuid, p_matches jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  -- 친구들이 만든 주제(id가 uuid)는 지운 뒤에 기록이 남지 않게 있는지 본다
  if p_topic ~ '^[0-9a-f]{8}-' and not exists (select 1 from public.worldcup_topics where id::text = p_topic) then
    raise exception 'no_topic';
  end if;
  if jsonb_typeof(p_matches) is distinct from 'array' or jsonb_array_length(p_matches) > 500 then
    raise exception '대결 목록이 잘못되었습니다';
  end if;
  insert into public.worldcup_matches (topic, voter, slug_a, slug_b, winner)
    select distinct on (least(m.w, m.l), greatest(m.w, m.l))
      p_topic, p_voter, least(m.w, m.l), greatest(m.w, m.l), m.w
    from (select e.value ->> 0 as w, e.value ->> 1 as l, e.n
          from jsonb_array_elements(p_matches) with ordinality as e(value, n)) m
    where m.w <> m.l
      and (exists (select 1 from public.characters where slug = m.w) or exists (select 1 from public.site_characters where slug = m.w))
      and (exists (select 1 from public.characters where slug = m.l) or exists (select 1 from public.site_characters where slug = m.l))
    order by least(m.w, m.l), greatest(m.w, m.l), m.n desc
    on conflict (topic, voter, slug_a, slug_b) do update set winner = excluded.winner, updated_at = now();
end;
$$;

-- 뒤로가기: 그 사람의 두 인물(p_slugs) 대결 하나를 뺀다
create or replace function public.delete_worldcup_match(p_topic text, p_voter uuid, p_slugs text[])
returns void language sql security definer set search_path = public
as $$
  delete from public.worldcup_matches
  where topic = p_topic and voter = p_voter
    and slug_a = least(p_slugs[1], p_slugs[2]) and slug_b = greatest(p_slugs[1], p_slugs[2]);
$$;
revoke all on function public.delete_worldcup_match(text, uuid, text[]) from public;
grant execute on function public.delete_worldcup_match(text, uuid, text[]) to anon, authenticated;

-- 주제 하나의 승률 순위: p_min번 이상 붙은 인물만. 승률이 같으면 같은 등수이고, 더 많이 붙은 인물이 위에 온다.
create or replace function public.worldcup_win_rates(p_topic text, p_min integer, p_limit integer)
returns table (place integer, character_slug text, wins integer, matches integer)
language sql stable security definer set search_path = public
as $$
  with played as (
    select s.slug, (m.winner = s.slug) as won
    from public.worldcup_matches m
    cross join lateral (values (m.slug_a), (m.slug_b)) as s(slug)
    where m.topic = p_topic
  ), rates as (
    select slug, count(*) filter (where won) as w, count(*) as n
    from played group by slug having count(*) >= greatest(p_min, 1)
  )
  select (rank() over (order by w::numeric / n desc))::integer, slug, w::integer, n::integer
  from rates
  order by w::numeric / n desc, n desc, slug
  limit least(greatest(p_limit, 1), 500);
$$;

revoke all on function public.save_worldcup_matches(text, uuid, jsonb) from public;
revoke all on function public.worldcup_win_rates(text, integer, integer) from public;
grant execute on function public.save_worldcup_matches(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.worldcup_win_rates(text, integer, integer) to anon, authenticated;

-- ── 친구들이 만드는 주제 (2026-12-23) ──
-- 로그인한 창작자가 만들고 바로 보인다. 고칠 수는 없고, 만든 사람과 진이 지운다(그 주제의 기록도 함께 지운다).
create table if not exists public.worldcup_topics (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 40),
  group_ids text[] not null default '{}' check (cardinality(group_ids) <= 50),    -- 소속(무리) id들. 비어 있으면 전체 (src/lib/characterGroups.js)
  school_ids text[] not null default '{}' check (cardinality(school_ids) <= 50),  -- 닌자 유파 id들. 닌자에게만 적용한다
  gender text check (gender in ('남', '여')),
  character_slugs text[] not null default '{}' check (cardinality(character_slugs) <= 500),  -- 직접 고른 인물. 있으면 위 조건은 보지 않는다
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.worldcup_topics enable row level security;
drop policy if exists "worldcup_topics_read" on public.worldcup_topics;
create policy "worldcup_topics_read" on public.worldcup_topics for select using (true);
revoke all on public.worldcup_topics from anon, authenticated;
grant select on public.worldcup_topics to anon, authenticated;

-- 만든 주제의 id(uuid)도 기록할 수 있게 주제 칸 규칙을 넓힌다
alter table public.worldcup_votes drop constraint if exists worldcup_votes_topic_check;
alter table public.worldcup_votes add constraint worldcup_votes_topic_check check (topic ~ '^[a-z0-9_-]{1,40}$');
alter table public.worldcup_matches drop constraint if exists worldcup_matches_topic_check;
alter table public.worldcup_matches add constraint worldcup_matches_topic_check check (topic ~ '^[a-z0-9_-]{1,40}$');

create or replace function public.create_worldcup_topic(p_label text, p_group_ids text[], p_school_ids text[], p_gender text, p_character_slugs text[] default '{}')
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; v_label text; v_id uuid;
begin
  m := private.require_member();
  v_label := regexp_replace(trim(coalesce(p_label, '')), '\s+', ' ', 'g');
  if char_length(v_label) < 1 or char_length(v_label) > 40 then
    raise exception 'bad_topic' using errcode = 'P0001';
  end if;
  insert into public.worldcup_topics (label, group_ids, school_ids, gender, character_slugs, user_id, nickname)
  values (v_label, coalesce(p_group_ids, '{}'), coalesce(p_school_ids, '{}'), nullif(p_gender, ''), coalesce(p_character_slugs, '{}'), m.user_id, m.display_name)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_worldcup_topic(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.worldcup_topics where id = p_id and (user_id = auth.uid() or public.is_admin())) then
    raise exception 'not_your_topic' using errcode = 'P0001';
  end if;
  delete from public.worldcup_votes where topic = p_id::text;
  delete from public.worldcup_matches where topic = p_id::text;
  delete from public.worldcup_comments where topic = p_id::text;
  delete from public.worldcup_topics where id = p_id;
end;
$$;

revoke all on function public.create_worldcup_topic(text, text[], text[], text, text[]) from public, anon;
revoke all on function public.delete_worldcup_topic(uuid) from public, anon;
grant execute on function public.create_worldcup_topic(text, text[], text[], text, text[]) to authenticated;
grant execute on function public.delete_worldcup_topic(uuid) to authenticated;

-- ── 댓글 (2026-12-24) ──
-- 로그인 없이 누구나 닉네임과 글을 남긴다. 이 주제를 끝까지 한 적이 있으면 그때의 1위가 함께 남는다(없으면 비워 둔다).
-- 내 글인지는 브라우저 번호(voter)나 로그인 계정으로 본다. 쓴 사람은 수정·지우기, 진은 모든 글 지우기. 모두 함수로만 하고, voter·user_id 칸은 밖에서 읽지 못한다.
create table if not exists public.worldcup_comments (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic ~ '^[a-z0-9_-]{1,40}$'),
  character_slug text,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 20),
  body text not null check (char_length(btrim(body)) between 1 and 200),
  voter uuid,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists worldcup_comments_topic_created on public.worldcup_comments (topic, created_at desc);
alter table public.worldcup_comments enable row level security;
drop policy if exists "worldcup_comments_read" on public.worldcup_comments;
create policy "worldcup_comments_read" on public.worldcup_comments for select to anon, authenticated using (true);
revoke all on public.worldcup_comments from anon, authenticated;
grant select (id, topic, character_slug, nickname, body, created_at, updated_at) on public.worldcup_comments to anon, authenticated;

create or replace function public.add_worldcup_comment(p_topic text, p_voter uuid, p_nickname text, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_topic ~ '^[0-9a-f]{8}-' and not exists (select 1 from public.worldcup_topics where id::text = p_topic) then
    raise exception 'no_topic';
  end if;
  insert into public.worldcup_comments (topic, character_slug, nickname, body, voter, user_id)
    values (p_topic, (select character_slug from public.worldcup_votes where topic = p_topic and voter = p_voter order by updated_at desc limit 1),
            btrim(p_nickname), btrim(p_body), p_voter, auth.uid());
end;
$$;

-- 이 브라우저(voter)가 마지막으로 뽑은 1위. 전에 한 판으로도 1위를 붙여 댓글을 남길 수 있게 보여 준다.
create or replace function public.my_worldcup_vote(p_topic text, p_voter uuid)
returns text language sql stable security definer set search_path = public
as $$
  select character_slug from public.worldcup_votes where topic = p_topic and voter = p_voter order by updated_at desc limit 1;
$$;

-- 이 주제에서 내가 쓴 댓글의 id
create or replace function public.my_worldcup_comments(p_topic text, p_voter uuid)
returns setof uuid language sql stable security definer set search_path = public
as $$
  select id from public.worldcup_comments where topic = p_topic and (voter = p_voter or user_id = auth.uid());
$$;

create or replace function public.update_worldcup_comment(p_id uuid, p_voter uuid, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  update public.worldcup_comments set body = btrim(p_body), updated_at = now()
    where id = p_id and (voter = p_voter or user_id = auth.uid());
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.delete_worldcup_comment(p_id uuid, p_voter uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  delete from public.worldcup_comments
    where id = p_id and (voter = p_voter or user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'not_your_comment' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.add_worldcup_comment(text, uuid, text, text) from public;
revoke all on function public.my_worldcup_vote(text, uuid) from public;
revoke all on function public.my_worldcup_comments(text, uuid) from public;
revoke all on function public.update_worldcup_comment(uuid, uuid, text) from public;
revoke all on function public.delete_worldcup_comment(uuid, uuid) from public;
grant execute on function public.add_worldcup_comment(text, uuid, text, text) to anon, authenticated;
grant execute on function public.my_worldcup_vote(text, uuid) to anon, authenticated;
grant execute on function public.my_worldcup_comments(text, uuid) to anon, authenticated;
grant execute on function public.update_worldcup_comment(uuid, uuid, text) to anon, authenticated;
grant execute on function public.delete_worldcup_comment(uuid, uuid) to anon, authenticated;

-- ── 댓글 하트 (2026-12-24) ──
-- 로그인 없이 누구나, 댓글 하나에 한 번. 다시 누르면 취소. 내 댓글에는 못 누른다.
-- 같은 사람인지는 브라우저 번호(voter)나 로그인 계정으로 본다. 누가 눌렀는지는 보여 주지 않는다(표는 아무도 직접 읽지 못하고, 아래 함수로만).
create table if not exists public.worldcup_comment_likes (
  comment_id uuid not null references public.worldcup_comments (id) on delete cascade,
  voter uuid not null,
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, voter)
);
create unique index if not exists worldcup_comment_likes_user on public.worldcup_comment_likes (comment_id, user_id) where user_id is not null;
alter table public.worldcup_comment_likes enable row level security;
revoke all on public.worldcup_comment_likes from anon, authenticated;

-- 주제 하나의 댓글마다 하트 수와 내가 눌렀는지. 하트가 없는 댓글은 나오지 않는다.
create or replace function public.worldcup_comment_likes_of(p_topic text, p_voter uuid)
returns table (comment_id uuid, likes integer, liked boolean)
language sql stable security definer set search_path = public
as $$
  select l.comment_id, count(*)::integer, coalesce(bool_or(l.voter = p_voter or l.user_id = auth.uid()), false)
  from public.worldcup_comment_likes l
  join public.worldcup_comments c on c.id = l.comment_id
  where c.topic = p_topic
  group by l.comment_id;
$$;

-- 누르기·취소. 바뀐 숫자와 내가 눌렀는지를 돌려준다.
create or replace function public.toggle_worldcup_comment_like(p_id uuid, p_voter uuid)
returns table (likes integer, liked boolean)
language plpgsql security definer set search_path = public
as $$
declare
  v_voter uuid := coalesce(p_voter, auth.uid());
  c public.worldcup_comments;
  v_liked boolean := false;
begin
  if v_voter is null then
    raise exception 'no_voter' using errcode = 'P0001';
  end if;
  select * into c from public.worldcup_comments where id = p_id;
  if c.id is null then
    raise exception 'no_comment' using errcode = 'P0001';
  end if;
  if c.voter = p_voter or c.user_id = auth.uid() then
    raise exception 'own_comment' using errcode = 'P0001';
  end if;
  delete from public.worldcup_comment_likes l where l.comment_id = p_id and (l.voter = v_voter or l.user_id = auth.uid());
  if not found then
    insert into public.worldcup_comment_likes (comment_id, voter, user_id) values (p_id, v_voter, auth.uid())
      on conflict do nothing;
    v_liked := true;
  end if;
  return query select (select count(*)::integer from public.worldcup_comment_likes l where l.comment_id = p_id), v_liked;
end;
$$;

revoke all on function public.worldcup_comment_likes_of(text, uuid) from public;
revoke all on function public.toggle_worldcup_comment_like(uuid, uuid) from public;
grant execute on function public.worldcup_comment_likes_of(text, uuid) to anon, authenticated;
grant execute on function public.toggle_worldcup_comment_like(uuid, uuid) to anon, authenticated;
