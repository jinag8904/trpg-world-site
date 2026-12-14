-- 금주의 질문 답변 좋아요 (2026-12-14)
-- 로그인한 친구만, 답변 하나에 한 번. 다시 누르면 취소. 자기 답변에는 못 누른다.
-- 누가 눌렀는지는 보여 주지 않는다: 표는 아무도 직접 읽지 못하고, weekly_like_counts로 숫자와 '내가 눌렀는지'만 꺼낸다.
-- weekly_questions.sql 다음에 Supabase SQL Editor에서 실행한다. 여러 번 실행해도 된다.

create table if not exists public.weekly_answer_likes (
  answer_id uuid not null references public.weekly_answers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (answer_id, user_id)
);

alter table public.weekly_answer_likes enable row level security;
-- 정책을 두지 않으므로 표를 직접 읽거나 쓸 수 없다(아래 함수로만).
revoke all on public.weekly_answer_likes from anon, authenticated;

-- 그 주 답변마다 좋아요 수와, 로그인한 사람이면 내가 눌렀는지
create or replace function public.weekly_like_counts(p_week date)
returns table (answer_id uuid, likes integer, liked boolean)
language sql stable security definer set search_path = public
as $$
  select a.id,
         count(l.user_id)::integer,
         coalesce(bool_or(l.user_id = auth.uid()), false)
  from public.weekly_answers a
  left join public.weekly_answer_likes l on l.answer_id = a.id
  where a.week_start = p_week
    and (a.week_start = public.current_week_start() or public.is_admin())
  group by a.id;
$$;

-- 누르기·취소. 바뀐 숫자와 내가 눌렀는지를 돌려준다.
create or replace function public.toggle_weekly_like(p_answer_id uuid)
returns table (likes integer, liked boolean)
language plpgsql security definer set search_path = public
as $$
declare
  m public.members;
  v_answer public.weekly_answers;
  v_liked boolean;
begin
  m := private.require_member();
  select * into v_answer from public.weekly_answers where id = p_answer_id;
  if v_answer.id is null or v_answer.week_start <> public.current_week_start() then
    raise exception 'no_answer' using errcode = 'P0001';
  end if;
  if v_answer.user_id = m.user_id then
    raise exception 'own_answer' using errcode = 'P0001';
  end if;
  delete from public.weekly_answer_likes where answer_id = p_answer_id and user_id = m.user_id;
  if found then
    v_liked := false;
  else
    insert into public.weekly_answer_likes (answer_id, user_id) values (p_answer_id, m.user_id);
    v_liked := true;
  end if;
  return query
    select (select count(*)::integer from public.weekly_answer_likes where answer_id = p_answer_id), v_liked;
end;
$$;

revoke execute on function public.weekly_like_counts(date) from public;
grant execute on function public.weekly_like_counts(date) to anon, authenticated;
revoke execute on function public.toggle_weekly_like(uuid) from public, anon;
grant execute on function public.toggle_weekly_like(uuid) to authenticated;
