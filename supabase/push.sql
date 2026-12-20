-- 휴대폰 알림 (2026-12-20)
-- 친구가 기기마다 '폰 알림 받기'를 켜면 그 기기 주소를 push_subscriptions에 둔다.
-- private.notify가 알림을 만들 때, 받는 사람이 폰에서 그 종류를 끄지 않았고 켠 기기가 있으면
-- Supabase 서버 기능 send-push(supabase/functions/send-push)를 불러 폰에 보낸다.
-- 보내기용 열쇠(VAPID)는 서버 기능이 처음 돌 때 스스로 만들어 private.push_config에 둔다. 컴퓨터·파일에는 두지 않는다.
-- 사이트·폰은 따로 켜고 끈다: user_prefs.notify_off(사이트에서 끈 종류), user_prefs.push_off(폰에서 끈 종류).
-- 다시 실행해도 된다. notifications.sql 다음에 실행한다.

create extension if not exists pg_net;

-- 폰 알림을 켠 기기. 같은 기기(endpoint)는 한 줄만, 마지막으로 켠 사람 것이다.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,     -- 기기 주소 (브라우저가 준다)
  p256dh text not null,              -- 기기 열쇠 (브라우저가 준다)
  auth text not null,
  user_agent text,                   -- 어떤 기기인지 (보기용)
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
grant select on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;   -- 서버 기능이 기기 목록을 읽고, 없어진 기기를 지운다
drop policy if exists "push_subscriptions_own_select" on public.push_subscriptions;
create policy "push_subscriptions_own_select" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());

alter table public.user_prefs add column if not exists push_off text[];   -- 폰에서 끈 알림 종류

-- 보내기 설정 한 줄: 보내기 열쇠, 서버 기능 주소, 서버 기능을 부를 때 쓰는 암호
create table if not exists private.push_config (
  id int primary key default 1 check (id = 1),
  vapid_public text,
  vapid_private text,
  function_url text not null,
  call_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.push_config (id, function_url)
values (1, 'https://gwsqwftwvufneissqcxa.supabase.co/functions/v1/send-push')
on conflict (id) do nothing;
alter table private.push_config enable row level security;   -- 사이트에서는 못 읽는다(아래 함수로만)

-- 이 기기 켜기·끄기 (로그인한 친구)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;
  -- 같은 기기를 다른 사람이 쓰던 줄이 있으면 지우고 내 것으로
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300));
end;
$$;
create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- 서버 기능만 쓰는 것: 설정 읽기, 처음 한 번 열쇠 넣기
create or replace function public.push_get_config()
returns table (vapid_public text, vapid_private text, call_secret text)
language sql security definer set search_path = public
as $$
  select vapid_public, vapid_private, call_secret from private.push_config where id = 1;
$$;
create or replace function public.push_set_keys(p_public text, p_private text)
returns table (vapid_public text, vapid_private text, call_secret text)
language plpgsql security definer set search_path = public
as $$
begin
  -- 이미 있으면 바꾸지 않는다(두 번 불려도 같은 열쇠)
  update private.push_config c set vapid_public = p_public, vapid_private = p_private where c.id = 1 and c.vapid_public is null;
  return query select c.vapid_public, c.vapid_private, c.call_secret from private.push_config c where c.id = 1;
end;
$$;
revoke all on function public.push_get_config() from public, anon, authenticated;
revoke all on function public.push_set_keys(text, text) from public, anon, authenticated;
grant execute on function public.push_get_config() to service_role;
grant execute on function public.push_set_keys(text, text) to service_role;

-- 폰에만 보내기: 받는 사람이 폰에서 그 종류를 끄지 않았고 켠 기기가 있으면 서버 기능 send-push를 부른다.
create or replace function private.push_only(p_user uuid, p_kind text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_cfg record;
begin
  if exists (select 1 from public.user_prefs where user_id = p_user and p_kind = any(push_off)) then
    return;
  end if;
  if not exists (select 1 from public.push_subscriptions where user_id = p_user) then
    return;
  end if;
  select function_url, call_secret into v_cfg from private.push_config where id = 1;
  if v_cfg.function_url is null then
    return;
  end if;
  perform net.http_post(
    url := v_cfg.function_url,
    body := jsonb_build_object('user_id', p_user, 'kind', p_kind, 'body', left(p_body, 300), 'link', p_link),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_cfg.call_secret)
  );
exception when others then
  raise warning 'push failed: %', sqlerrm;
end;
$$;

-- 알림 하나 넣기 (notifications.sql의 것을 바꾼다): 사이트에서 끄지 않았으면 표에 넣고, 폰에도 보낸다(push_only).
-- 합쳐진 알림(안 읽은 같은 알림이 있음)은 폰에 다시 보내지 않는다.
create or replace function private.notify(p_user uuid, p_kind text, p_body text, p_link text, p_merge boolean default false)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_user is null or p_user = auth.uid() then
    return;
  end if;
  if not exists (select 1 from public.user_prefs where user_id = p_user and p_kind = any(notify_off)) then
    if p_merge then
      update public.notifications set body = left(p_body, 300), created_at = now()
      where user_id = p_user and kind = p_kind and link is not distinct from p_link and read_at is null;
      if found then
        return;
      end if;
    end if;
    insert into public.notifications (user_id, kind, body, link) values (p_user, p_kind, left(p_body, 300), p_link);
  end if;
  perform private.push_only(p_user, p_kind, p_body, p_link);
exception when others then
  -- 알림이 실패해도 원래 일(질문 올리기 등)은 그대로 되게 한다
  raise warning 'notify failed: %', sqlerrm;
end;
$$;

-- 사이트 새 기능 폰 알림 (12-20). 소식은 사이트 파일(src/data/siteNews.json)에 있어서,
-- 배포를 마치면 Claude가 대시보드 SQL Editor에서 새 소식마다 select private.push_site_news('날짜', '글'); 을 실행한다.
-- 사이트 알림 목록에는 파일에서 나오므로 notifications 표에는 넣지 않는다. 같은 소식은 두 번 보내지 않는다.
create table if not exists public.site_news_pushes (
  news_date date not null,
  news_text text not null,
  pushed_at timestamptz not null default now(),
  primary key (news_date, news_text)
);
alter table public.site_news_pushes enable row level security;   -- 사이트에서는 읽지 않는다

create or replace function private.push_site_news(p_date date, p_text text)
returns int language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_count int := 0;
begin
  insert into public.site_news_pushes (news_date, news_text) values (p_date, p_text) on conflict do nothing;
  if not found then
    return 0;
  end if;
  for v_user in select distinct user_id from public.push_subscriptions loop
    perform private.push_only(v_user, 'site_news', '사이트 새 기능: ' || p_text, '/');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
