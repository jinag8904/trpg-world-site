-- 관리 화면 '새 의견'을 마지막으로 확인한 시각.
-- 브라우저마다 따로 저장되던 것을 창고에 두어, 어느 기기에서 '모두 확인'을 눌러도 같이 맞춰지게 한다.
-- 관리자는 members_admin_update 정책으로 자기 줄을 고칠 수 있다.
alter table public.members add column if not exists opinions_seen_at timestamptz;
