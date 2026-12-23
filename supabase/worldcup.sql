-- 이상형 월드컵 순위
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다. 여러 번 실행해도 망가지지 않는다.
-- schema.sql, site_characters.sql을 먼저 실행해 둔 창고에서 돌린다.
--
-- 로그인 없이 누구나 한다. 사람은 브라우저가 만든 무작위 번호(voter)로 구분하고, 주제마다 마지막 우승 인물 하나만 센다.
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

create or replace function public.save_worldcup_vote(p_topic text, p_voter uuid, p_slug text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.characters where slug = p_slug)
     and not exists (select 1 from public.site_characters where slug = p_slug) then
    raise exception '없는 인물입니다: %', p_slug;
  end if;
  insert into public.worldcup_votes (topic, voter, character_slug)
    values (p_topic, p_voter, p_slug)
    on conflict (topic, voter) do update set character_slug = excluded.character_slug, updated_at = now();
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
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.save_worldcup_vote(text, uuid, text) from public;
revoke all on function public.worldcup_ranking(text, integer) from public;
grant execute on function public.save_worldcup_vote(text, uuid, text) to anon, authenticated;
grant execute on function public.worldcup_ranking(text, integer) to anon, authenticated;
