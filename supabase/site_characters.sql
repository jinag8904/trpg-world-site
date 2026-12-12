-- 사이트에서 인물 만들기·지우기·되살리기, 편집 칸 '이름'
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 로그인한 창작자가 [+ 캐릭터 생성]으로 이름만 적어 만든다 → 사이트 목록에 바로 보임
--       → 정리 때 Claude가 인물 파일을 만들고 배포 → 진이 관리 화면에서 '파일에 옮김'으로 표시
-- 지우기: 만든 사람(그 인물의 창작자)이나 진이 지운다 → 사이트에서 바로 숨김 → 정리 전까지 되살릴 수 있음
--       → 정리 때 진이 확인하면 Claude가 인물 파일을 지우고 '파일에 옮김'으로 표시
-- 새 인물은 창고 명단(characters)에도 같이 넣는다. 그래야 편집·그림·답 같은 권한 확인이 그대로 된다.
-- (characters.sql은 파일에 없는 인물을 지우지만, 파일로 옮기기 전의 새 인물은 남긴다)

create table if not exists public.site_characters (
  slug text primary key,                              -- 주소용 이름 (이름의 띄어쓰기를 -로). 나중에 인물 파일 이름이 된다
  name text not null check (char_length(name) between 1 and 40),
  creator_name text not null,                         -- 만든 사람의 창작자 이름
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  filed_at timestamptz                                -- 인물 파일을 만든 때. 비어 있으면 아직 사이트에만 있음
);

create table if not exists public.character_removals (
  character_slug text primary key,                    -- 지운 인물 (되살리면 이 줄을 지운다)
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  removed_at timestamptz not null default now(),
  filed_at timestamptz                                -- 인물 파일을 지운 때. 그 뒤로는 되살릴 수 없음
);

alter table public.site_characters enable row level security;
alter table public.character_removals enable row level security;
drop policy if exists "site_characters_read" on public.site_characters;
create policy "site_characters_read" on public.site_characters for select using (true);
drop policy if exists "character_removals_read" on public.character_removals;
create policy "character_removals_read" on public.character_removals for select using (true);
grant select on public.site_characters, public.character_removals to anon, authenticated;

-- 새 인물 만들기: 이름만 받는다. 창작자는 로그인한 사람.
-- 주소용 이름에 쓸 수 없는 글자(/ \ ? # % 따옴표 괄호 등)는 막고, 같은 이름·주소가 있으면 막는다.
create or replace function public.create_site_character(p_name text)
returns text language plpgsql security definer set search_path = public
as $$
declare m public.members; v_name text; v_slug text;
begin
  m := private.require_member();
  v_name := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    raise exception 'bad_name' using errcode = 'P0001';
  end if;
  if v_name ~ '[/\\?#%:*"<>|\[\]()`'']' then
    raise exception 'bad_name_char' using errcode = 'P0001';
  end if;
  v_slug := replace(v_name, ' ', '-');
  if exists (select 1 from public.characters where slug = v_slug or name = v_name)
     or exists (select 1 from public.site_characters where slug = v_slug or name = v_name) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;
  insert into public.site_characters (slug, name, creator_name, user_id, nickname)
  values (v_slug, v_name, m.creator_name, m.user_id, m.display_name);
  insert into public.characters (slug, name, creator_name) values (v_slug, v_name, m.creator_name);
  return v_slug;
end;
$$;

-- 지우기: 그 인물의 창작자나 진만
create or replace function public.remove_character(p_slug text)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.members;
begin
  m := private.require_character_editor(trim(p_slug));
  insert into public.character_removals (character_slug, user_id, nickname)
  values (trim(p_slug), m.user_id, m.display_name)
  on conflict (character_slug) do nothing;
end;
$$;

-- 되살리기: 그 인물의 창작자나 진만, 파일에서 지우기 전까지만
create or replace function public.restore_character(p_slug text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform private.require_character_editor(trim(p_slug));
  if exists (select 1 from public.character_removals where character_slug = trim(p_slug) and filed_at is not null) then
    raise exception 'already_filed' using errcode = 'P0001';
  end if;
  delete from public.character_removals where character_slug = trim(p_slug);
end;
$$;

-- 진만: 정리를 마친 새 인물·지운 인물을 '파일에 옮김'으로 표시한다.
-- p_before: 관리 화면에서 목록을 불러온 때. 그 뒤에 새로 들어온 것은 건드리지 않는다.
create or replace function public.mark_site_characters_filed(p_before timestamptz)
returns integer language plpgsql security definer set search_path = public
as $$
declare n integer; k integer;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  update public.site_characters set filed_at = now() where filed_at is null and created_at <= p_before;
  get diagnostics n = row_count;
  update public.character_removals set filed_at = now() where filed_at is null and removed_at <= p_before;
  get diagnostics k = row_count;
  return n + k;
end;
$$;

-- 편집 칸에 '이름'을 더한다 (character_edits.sql, character_art.sql의 같은 함수와 같게 둔다)
create or replace function private.editable_character_keys()
returns text[] language sql immutable
as $$ select array['이름', '한 줄 소개', '대사', '약칭', '원어 이름', '테마색', '테마곡', '일러스트',
  '직업/소속', '종족', '성별(여/남)', '나이', '취미', '버릇', '사상/신념',
  '배경 이야기', '능력', '연관 자료', '외면', '내면', '소속', '관계']; $$;

revoke all on function public.create_site_character(text) from public, anon;
revoke all on function public.remove_character(text) from public, anon;
revoke all on function public.restore_character(text) from public, anon;
revoke all on function public.mark_site_characters_filed(timestamptz) from public, anon;
grant execute on function public.create_site_character(text) to authenticated;
grant execute on function public.remove_character(text) to authenticated;
grant execute on function public.restore_character(text) to authenticated;
grant execute on function public.mark_site_characters_filed(timestamptz) to authenticated;
