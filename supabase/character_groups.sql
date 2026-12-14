-- 인물 목록의 무리(탭)·닌자 하위 유파 만들기·이름/설명 고치기·지우기 (2026-12-14, 하위 유파·설명 2026-12-15)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 인물 페이지 탭 줄 오른쪽 [무리 관리] 창 → 창고에 한 줄 → 탭·버튼이 바로 생김
--       인물은 프로필 편집 모드의 '목록 분류' 칸(character_edits의 칸)에서 무리·유파·하위 유파를 고른다.
--       → "관리할 거 정리해줘" 때 Claude가 characters/_index.md 공개 소속 등을 맞추고 배포
--       → 관리 화면에서 [무리 확인함으로 표시]
-- 새 무리·하위 유파는 로그인한 친구 누구나 만든다. 이름·설명 고치기와 지우기는 만든 사람과 진.
-- 처음부터 있던 무리(닌자·이능력자·도사·그 밖·배경 인물)는 진만 이름·설명을 고치고, 지울 수 없다.
-- 여섯 유파는 진만 설명을 고친다(이름은 그대로, 지울 수 없다).
-- 무리는 처음 이름(key)으로 찾는다. 이름을 바꿔도 key는 그대로다.
-- '목록 분류' 칸을 편집 칸 목록에 더하는 것은 character_edits.sql의 editable_character_keys에 있다(함께 다시 실행).

create table if not exists public.character_groups (
  key text primary key check (char_length(key) between 1 and 20),     -- 처음 이름
  label text not null check (char_length(label) between 1 and 20),   -- 화면에 보이는 이름
  builtin boolean not null default false,                             -- 처음부터 있던 무리·여섯 유파의 이름·설명 줄
  user_id uuid references auth.users (id) on delete set null,         -- 만든 사람 (처음부터 있던 것은 마지막으로 고친 사람)
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,                                             -- 지운 때
  filed_at timestamptz                                                -- 정리 때 확인한 때. 만들기·고치기·지우기 때 다시 비운다
);
alter table public.character_groups add column if not exists description text not null default '';   -- 한 줄 설명 (100자까지)
alter table public.character_groups add column if not exists parent text;                             -- 하위 유파면 위 유파 이름(예: 하스바), 무리면 비움
alter table public.character_groups drop constraint if exists character_groups_description_len;
alter table public.character_groups add constraint character_groups_description_len check (char_length(description) <= 100);

alter table public.character_groups enable row level security;
drop policy if exists "character_groups_read" on public.character_groups;
create policy "character_groups_read" on public.character_groups for select using (true);
grant select on public.character_groups to anon, authenticated;

-- 처음부터 있던 무리와 여섯 유파의 처음 이름 (src/lib/characterGroups.js와 같게 둔다)
create or replace function private.builtin_character_groups()
returns text[] language sql immutable
as $$ select array['닌자', '이능력자', '도사', '그 밖', '배경 인물']; $$;
create or replace function private.builtin_character_schools()
returns text[] language sql immutable
as $$ select array['히라사카', '하스바', '오토기', '쿠라마', '하구레모노', '오니의 혈통']; $$;

-- 이름 다듬기·검사: 빈칸을 하나로 줄이고, 1~20자, 목록 분류 값에 쓰는 글자(· | [ ] ( ) #)는 막는다.
create or replace function private.clean_group_name(p_name text)
returns text language plpgsql immutable
as $$
declare v text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) = 0 or char_length(v) > 20 then
    raise exception 'bad_group_name' using errcode = 'P0001';
  end if;
  if v ~ '[·|\[\]()#]' then
    raise exception 'bad_group_name_char' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- 설명 다듬기: 한 줄로, 100자까지
create or replace function private.clean_group_description(p_text text)
returns text language plpgsql immutable
as $$
declare v text := trim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) > 100 then
    raise exception 'bad_group_description' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- 이 이름을 다른 무리·유파·하위 유파가 쓰고 있는지 (처음 이름·보이는 이름 모두, p_except는 빼고)
create or replace function private.group_name_taken(p_name text, p_except text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from unnest(private.builtin_character_groups() || private.builtin_character_schools()) b(k)
    where b.k is distinct from p_except
      and (b.k = p_name or coalesce((select g.label from public.character_groups g where g.key = b.k), b.k) = p_name)
  ) or exists (
    select 1 from public.character_groups g
    where g.removed_at is null and not g.builtin and g.key is distinct from p_except
      and (g.key = p_name or g.label = p_name)
  );
$$;

-- 예전 모양의 함수를 지운다 (인자가 바뀌었다)
drop function if exists public.create_character_group(text);
drop function if exists public.rename_character_group(text, text);

-- 새 무리(p_parent 비움) 또는 하위 유파(p_parent = 여섯 유파 중 하나). 로그인한 친구.
create or replace function public.create_character_group(p_name text, p_parent text default null)
returns text language plpgsql security definer set search_path = public
as $$
declare m public.members; v text := private.clean_group_name(p_name); v_parent text := nullif(trim(coalesce(p_parent, '')), ''); old public.character_groups;
begin
  m := private.require_member();
  if v_parent is not null and not (v_parent = any (private.builtin_character_schools())) then
    raise exception 'no_group' using errcode = 'P0001';
  end if;
  if private.group_name_taken(v, null) then
    raise exception 'group_name_taken' using errcode = 'P0001';
  end if;
  select * into old from public.character_groups where key = v;
  if old.key is not null then
    -- 지운 것과 처음 이름이 같으면 그 줄을 다시 쓴다
    update public.character_groups
    set label = v, description = '', parent = v_parent, builtin = false, user_id = m.user_id, nickname = m.display_name,
      created_at = now(), updated_at = now(), removed_at = null, filed_at = null
    where key = v;
  else
    insert into public.character_groups (key, label, parent, user_id, nickname) values (v, v, v_parent, m.user_id, m.display_name);
  end if;
  return v;
end;
$$;

-- 이름·설명 고치기 (만든 사람과 진. 처음부터 있던 무리는 진만, 여섯 유파는 진만 설명만)
create or replace function public.rename_character_group(p_key text, p_name text, p_description text default '')
returns text language plpgsql security definer set search_path = public
as $$
declare m public.members; v text; d text := private.clean_group_description(p_description); g public.character_groups;
begin
  m := private.require_member();
  if p_key = any (private.builtin_character_groups() || private.builtin_character_schools()) then
    if not public.is_admin() then
      raise exception 'not_your_group' using errcode = 'P0001';
    end if;
    if p_key = any (private.builtin_character_schools()) then
      v := p_key; -- 유파 이름은 그대로
    else
      v := private.clean_group_name(p_name);
      if private.group_name_taken(v, p_key) then
        raise exception 'group_name_taken' using errcode = 'P0001';
      end if;
    end if;
    insert into public.character_groups (key, label, description, builtin, user_id, nickname)
    values (p_key, v, d, true, m.user_id, m.display_name)
    on conflict (key) do update set label = excluded.label, description = excluded.description, user_id = excluded.user_id,
      nickname = excluded.nickname, updated_at = now(), filed_at = null;
    return v;
  end if;
  v := private.clean_group_name(p_name);
  select * into g from public.character_groups where key = p_key and removed_at is null and not builtin;
  if g.key is null then
    raise exception 'no_group' using errcode = 'P0001';
  end if;
  if g.user_id is distinct from m.user_id and not public.is_admin() then
    raise exception 'not_your_group' using errcode = 'P0001';
  end if;
  if private.group_name_taken(v, p_key) then
    raise exception 'group_name_taken' using errcode = 'P0001';
  end if;
  update public.character_groups set label = v, description = d, updated_at = now(), filed_at = null where key = p_key;
  return v;
end;
$$;

-- 지우기 (만든 사람과 진. 처음부터 있던 무리·여섯 유파는 못 지움). 그 무리를 고른 인물은 사이트가 표를 보고 원래 자리에 둔다.
create or replace function public.remove_character_group(p_key text)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.members; g public.character_groups;
begin
  m := private.require_member();
  select * into g from public.character_groups where key = p_key and removed_at is null and not builtin;
  if g.key is null then
    raise exception 'no_group' using errcode = 'P0001';
  end if;
  if g.user_id is distinct from m.user_id and not public.is_admin() then
    raise exception 'not_your_group' using errcode = 'P0001';
  end if;
  update public.character_groups set removed_at = now(), updated_at = now(), filed_at = null where key = p_key;
end;
$$;

-- 진만: 정리 때 확인한 줄을 표시한다. p_before: 관리 화면에서 목록을 불러온 때
create or replace function public.mark_character_groups_filed(p_before timestamptz)
returns integer language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  update public.character_groups set filed_at = now() where filed_at is null and updated_at <= p_before;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function private.builtin_character_groups() from public;
revoke all on function private.builtin_character_schools() from public;
revoke all on function private.clean_group_name(text) from public;
revoke all on function private.clean_group_description(text) from public;
revoke all on function private.group_name_taken(text, text) from public;
revoke all on function public.create_character_group(text, text) from public, anon;
revoke all on function public.rename_character_group(text, text, text) from public, anon;
revoke all on function public.remove_character_group(text) from public, anon;
revoke all on function public.mark_character_groups_filed(timestamptz) from public, anon;
grant execute on function public.create_character_group(text, text) to authenticated;
grant execute on function public.rename_character_group(text, text, text) to authenticated;
grant execute on function public.remove_character_group(text) to authenticated;
grant execute on function public.mark_character_groups_filed(timestamptz) to authenticated;
