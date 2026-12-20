-- 사이트 안 알림 (2026-12-20)
-- 받는 사람마다 한 줄씩. 창고(트리거)가 알아서 넣고, 사이트는 자기 것만 읽고 '읽음'으로 바꾼다.
-- 내가 한 일은 나에게 알리지 않는다. 사이트 새 기능은 이 표에 넣지 않는다(siteNews.json과 user_prefs.news_seen_at으로 비교).
-- 다시 실행해도 된다.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,   -- 받는 사람
  kind text not null,                                                   -- 종류 (예: character_question, proposal_status)
  body text not null,                                                   -- 보여 줄 한 줄
  link text,                                                            -- 누르면 갈 곳 (예: /characters/헤비하라-신쥬?tab=blanks)
  created_at timestamptz not null default now(),
  read_at timestamptz                                                   -- 읽은 때. 비어 있으면 안 읽음
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
drop policy if exists "notifications_own_select" on public.notifications;
create policy "notifications_own_select" on public.notifications for select to authenticated using (user_id = auth.uid());

alter table public.user_prefs add column if not exists news_seen_at timestamptz;   -- 사이트 새 기능을 마지막으로 본 때
alter table public.user_prefs add column if not exists notify_off text[];        -- 끈 알림 종류 (12-20). 여기 든 종류는 만들지 않는다

-- 알림 하나 넣기. p_merge면 같은 사람·종류·주소의 안 읽은 알림이 있을 때 새로 넣지 않고 그 줄을 맨 위로 올린다.
create or replace function private.notify(p_user uuid, p_kind text, p_body text, p_link text, p_merge boolean default false)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_user is null or p_user = auth.uid() then
    return;
  end if;
  -- 받는 사람이 끈 종류면 만들지 않는다
  if exists (select 1 from public.user_prefs where user_id = p_user and p_kind = any(notify_off)) then
    return;
  end if;
  if p_merge then
    update public.notifications set body = left(p_body, 300), created_at = now()
    where user_id = p_user and kind = p_kind and link is not distinct from p_link and read_at is null;
    if found then
      return;
    end if;
  end if;
  insert into public.notifications (user_id, kind, body, link) values (p_user, p_kind, left(p_body, 300), p_link);
exception when others then
  -- 알림이 실패해도 원래 일(질문 올리기 등)은 그대로 되게 한다
  raise warning 'notify failed: %', sqlerrm;
end;
$$;

-- 관리자(진) 모두에게. p_except는 이미 다른 알림을 받은 사람(진의 캐릭터 일 때 두 번 받지 않게).
create or replace function private.notify_admins(p_kind text, p_body text, p_link text, p_except uuid default null, p_merge boolean default false)
returns void language plpgsql security definer set search_path = public
as $$
declare a record;
begin
  for a in select user_id from public.admins loop
    if a.user_id is distinct from p_except then
      perform private.notify(a.user_id, p_kind, p_body, p_link, p_merge);
    end if;
  end loop;
end;
$$;

-- 그 인물을 만든 사람(창작자 이름이 같은 회원)들에게. 알림을 받은 첫 사람을 돌려준다.
create or replace function private.notify_creator(p_slug text, p_kind text, p_body text, p_link text, p_merge boolean default false)
returns uuid language plpgsql security definer set search_path = public
as $$
declare m record; v_first uuid;
begin
  for m in
    select mb.user_id from public.members mb join public.characters c on c.creator_name = mb.creator_name where c.slug = p_slug
  loop
    perform private.notify(m.user_id, p_kind, p_body, p_link, p_merge);
    v_first := coalesce(v_first, m.user_id);
  end loop;
  return v_first;
end;
$$;

create or replace function private.char_name(p_slug text)
returns text language sql stable security definer set search_path = public
as $$ select coalesce((select name from public.characters where slug = p_slug), p_slug); $$;

create or replace function private.status_word(p_status text)
returns text language sql immutable
as $$ select case p_status when 'approved' then '승인' when 'rejected' then '거절' when 'accepted' then '반영' end; $$;

-- ① 자유 질문이 달림 → 그 인물 창작자 (세계 질문이면 진), 진에게도
create or replace function private.on_user_question()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_owner uuid; v_link text;
begin
  if new.character_slug is not null then
    v_link := '/characters/' || new.character_slug || '?tab=blanks';
    v_owner := private.notify_creator(new.character_slug, 'character_question',
      new.nickname || '님이 ' || private.char_name(new.character_slug) || '에게 자유 질문을 남겼습니다', v_link);
    perform private.notify_admins('admin_new', '새 자유 질문: ' || new.target, v_link, v_owner);
  else
    perform private.notify_admins('admin_new', '새 자유 질문: ' || new.target, '/questions?tab=free');
  end if;
  return new;
end;
$$;
drop trigger if exists notify_user_question on public.user_questions;
create trigger notify_user_question after insert on public.user_questions for each row execute function private.on_user_question();

-- ② 자유 질문에 답이 달림 → 질문한 사람, 진. 채택·승인·거절·반영 → 답한 사람
create or replace function private.on_user_question_answer()
returns trigger language plpgsql security definer set search_path = public
as $$
declare q public.user_questions; v_link text;
begin
  select * into q from public.user_questions where id = new.question_id;
  v_link := case when q.character_slug is not null then '/characters/' || q.character_slug || '?tab=blanks' else '/questions?tab=free' end;
  if tg_op = 'INSERT' then
    perform private.notify(q.user_id, 'question_answered', new.nickname || '님이 내 자유 질문에 답했습니다', v_link);
    if not new.by_creator then
      perform private.notify_admins('admin_new', '새 답변: ' || q.target, '/admin', q.user_id);
    end if;
    return new;
  end if;
  if old.adopted_at is null and new.adopted_at is not null then
    perform private.notify(new.user_id, 'answer_status', '내 답이 채택됐습니다: ' || q.target, v_link);
  end if;
  if new.status is distinct from old.status and private.status_word(new.status) is not null then
    perform private.notify(new.user_id, 'answer_status', '내 답이 ' || private.status_word(new.status) || '됐습니다: ' || q.target, v_link);
  end if;
  return new;
end;
$$;
drop trigger if exists notify_user_question_answer on public.user_question_answers;
create trigger notify_user_question_answer after insert or update on public.user_question_answers for each row execute function private.on_user_question_answer();

-- ③ 설정 채우기 답변 → 진. 승인·거절·반영 → 답한 사람
create or replace function private.on_answer()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_admins('admin_new', '새 답변: ' || left(new.question_text, 60), '/admin');
  elsif new.status is distinct from old.status and private.status_word(new.status) is not null then
    perform private.notify(new.user_id, 'answer_status', '내 답이 ' || private.status_word(new.status) || '됐습니다: ' || left(new.question_text, 60), '/questions');
  end if;
  return new;
end;
$$;
drop trigger if exists notify_answer on public.answers;
create trigger notify_answer after insert or update on public.answers for each row execute function private.on_answer();

-- ④ 제안 → 진. 승인·거절·반영 → 제안한 사람
create or replace function private.on_proposal()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_admins('admin_new', '새 제안: ' || new.title, '/proposals');
  elsif new.status is distinct from old.status and private.status_word(new.status) is not null then
    perform private.notify(new.user_id, 'proposal_status', '내 제안이 ' || private.status_word(new.status) || '됐습니다: ' || new.title, '/proposals');
  end if;
  return new;
end;
$$;
drop trigger if exists notify_proposal on public.proposals;
create trigger notify_proposal after insert or update on public.proposals for each row execute function private.on_proposal();

-- ⑤ 제안에 댓글 → 제안한 사람
create or replace function private.on_comment()
returns trigger language plpgsql security definer set search_path = public
as $$
declare p public.proposals;
begin
  select * into p from public.proposals where id = new.proposal_id;
  perform private.notify(p.user_id, 'proposal_comment', new.nickname || '님이 내 제안에 댓글을 달았습니다: ' || p.title, '/proposals', true);
  return new;
end;
$$;
drop trigger if exists notify_comment on public.comments;
create trigger notify_comment after insert on public.comments for each row execute function private.on_comment();

-- ⑥ 캐릭터 편집 → 진 (같은 인물은 한 줄로). 진이 검증 → 편집한 사람 (같은 인물은 한 번)
create or replace function private.on_character_edit()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_link text := '/characters/' || new.character_slug;
begin
  if tg_op = 'INSERT' then
    perform private.notify_admins('admin_new', new.nickname || '님이 ' || private.char_name(new.character_slug) || '을(를) 편집했습니다', '/admin', null, true);
  elsif old.verified_at is null and new.verified_at is not null then
    perform private.notify(new.user_id, 'edit_applied', private.char_name(new.character_slug) || ' 편집이 사이트 파일에 반영됐습니다', v_link, true);
  end if;
  return new;
end;
$$;
drop trigger if exists notify_character_edit on public.character_edits;
create trigger notify_character_edit after insert or update on public.character_edits for each row execute function private.on_character_edit();

-- ⑦ 금주의 질문 내 답에 하트 → 답한 사람 (안 읽었으면 한 줄로)
create or replace function private.on_weekly_like()
returns trigger language plpgsql security definer set search_path = public
as $$
declare a public.weekly_answers;
begin
  select * into a from public.weekly_answers where id = new.answer_id;
  perform private.notify(a.user_id, 'weekly_like', '금주의 질문 ' || private.char_name(a.character_slug) || '의 답에 하트가 달렸습니다', '/weekly', true);
  return new;
end;
$$;
drop trigger if exists notify_weekly_like on public.weekly_answer_likes;
create trigger notify_weekly_like after insert on public.weekly_answer_likes for each row execute function private.on_weekly_like();

-- ⑧ 새 인물 → 모두 (만든 사람 빼고). 진에게는 '새 인물'로 한 번만
create or replace function private.on_site_character()
returns trigger language plpgsql security definer set search_path = public
as $$
declare m record;
begin
  for m in select user_id from public.members loop
    perform private.notify(m.user_id, 'new_character', '새 인물: ' || new.name || ' (' || new.creator_name || ')', '/characters/' || new.slug);
  end loop;
  return new;
end;
$$;
drop trigger if exists notify_site_character on public.site_characters;
create trigger notify_site_character after insert on public.site_characters for each row execute function private.on_site_character();

-- ⑨ 새 금주의 질문 → 모두
create or replace function private.on_weekly_round()
returns trigger language plpgsql security definer set search_path = public
as $$
declare m record;
begin
  for m in select user_id from public.members loop
    perform private.notify(m.user_id, 'weekly_new', '새 금주의 질문: ' || left(new.question_body, 80), '/weekly');
  end loop;
  return new;
end;
$$;
drop trigger if exists notify_weekly_round on public.weekly_rounds;
create trigger notify_weekly_round after insert on public.weekly_rounds for each row execute function private.on_weekly_round();

-- 사이트: 내 알림 모두 읽음으로. 오래된 읽은 알림은 지운다.
create or replace function public.mark_notifications_read(p_keep_days integer default 30)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
  delete from public.notifications
  where user_id = auth.uid() and read_at is not null and created_at < now() - make_interval(days => greatest(coalesce(p_keep_days, 30), 1));
end;
$$;
grant execute on function public.mark_notifications_read(integer) to authenticated;
