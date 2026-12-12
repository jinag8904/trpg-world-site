# TRPG 통합세계 사이트

친구들과 함께한 TRPG 세계관을 구경하고, 빈칸에 답하고, 설정을 제안하는 사이트.

- 설정 원본: 진의 세계관 폴더. 경로는 `site.config.json`에 적는다. 이 파일은 Git에 올리지 않으니, 처음에는 `site.config.example.json`을 복사해 만들고 `worldDir`을 채운다.
- `src/data/world.json`은 스크립트가 만든다. 직접 고치지 않는다.

## 실행
- `npm run dev` : 설정 원본을 읽어 데이터를 만들고, 개발 서버를 켠다 (http://localhost:5173)
- `npm run data` : 데이터와 `supabase/characters.sql`만 다시 만든다
- `npm run build` : 데이터를 만들고 `dist/`에 배포용 파일을 만든다
- `npm run deploy` : 배포용 파일을 만들어 `gh-pages` 브랜치에 올린다. 1~2분 뒤 https://jinag8904.github.io/trpg-world-site/ 에 반영된다. 세계관 파일을 고친 뒤에는 이걸 다시 실행한다.
- `npm run inbox` : 관리자가 처리할 것을 한꺼번에 뽑는다. 처리 전 답변·자유 질문 답·수정 제안(새로 들어옴·승인됨·보류함)은 반영할 자리(세계관 파일 › 항목)별로, 관리자가 마지막으로 확인한 뒤 달린 댓글, 검증 전 캐릭터 편집까지 함께 나온다(`npm run inbox -- all`은 상태와 상관없이 전부). Claude에게 "관리할 거 정리해줘"라고 하면 이걸로 모아 반영한다.

## 창고(Supabase) 연결
1. Supabase에서 프로젝트를 만든다.
2. Authentication → Providers → Email에서 **Confirm email**을 끈다. (친구들이 가입하자마자 로그인할 수 있게)
3. SQL Editor에 `supabase/schema.sql` 내용을 붙여 넣고 Run 한다. 여러 번 실행해도 괜찮다.
4. 같은 파일 맨 아래 주석을 보고 차례대로 한다.
   - 초대 코드 정하기
   - `supabase/characters.sql` 실행하기 (`npm run data`가 만든다. 캐릭터가 바뀔 때마다 다시 실행)
   - 사이트에서 가입하고 창작자 이름 '진'으로 등록한 뒤, 관리자 등록 줄 실행하기
5. `.env.example`을 복사해 `.env.local`을 만들고, 프로젝트 주소(https://<프로젝트 ID>.supabase.co)와 Publishable key를 채운다.
6. `npm run dev`를 다시 켠다.

- `.env.local`은 Git에 올라가지 않는다.
- Secret key(sb_secret_)는 어디에도 넣지 않는다.

## 참여와 승인 흐름
- 친구들은 계정 페이지에서 이메일·비밀번호로 가입하고, 처음 한 번만 초대 코드를 넣고 자기 창작자 이름을 골라 등록한다.
- 사이트에 보이는 닉네임은 본인이 바꾸고, 창작자 이름은 진만 관리 화면에서 바꾼다.
- 상태: 새로 들어옴 → 승인됨 → 반영됨. 거절됨도 있다. 답변·제안 카드에는 승인·거절 버튼만 있고, 켜진 버튼을 다시 누르면 취소된다.
  - 인물에 대한 답·제안은 그 인물의 창작자가, 세계 전체에 대한 것은 진이 승인한다.
  - 반영됨은 관리자만 관리 화면에서 표시한다. Claude와 검증하고 세계관 파일에 적은 뒤 표시한다.

## 최근 바뀐 것 (홈)
- 최근 7일 동안의 캐릭터 편집, 사건 편집과 새 제안(거절된 것 빼고)을 홈에 보여 준다. 새로 저장하면 배포 없이 바로 나온다.
- 같은 날 같은 사람이 같은 인물을 고친 것은 한 줄로 묶는다. 묶인 편집이 모두 검증됐거나 제안이 반영됨이면 "반영됨", 아니면 "반영 전".
- 맨 위의 마지막 배포 시각은 배포할 때 만든 데이터 시각이다.
- 기간·처음 보이는 줄 수는 `src/data/settings.json`(`recentDays`, `recentInitialRows`).
- 사이트 새 기능 소식은 `src/data/siteNews.json`에 배포할 때 한 줄씩 적는다(`date`, `text`). 작은 수정은 적지 않는다.

## 금주의 질문
- `supabase/weekly_questions.sql`을 SQL Editor에서 실행해 둔다(2026-12-09 실행함).
- 진이 관리 화면 "금주의 질문" 탭에서 질문 목록을 쌓는다. "다음 주 질문으로 설정"한 질문(`is_next`, 하나만)이 있으면 매주 월요일 0시(한국 시간)에 그 질문이 나오고 설정이 풀린다(2026-12-10). 없으면 아직 안 나온 질문 중 하나가 무작위로 나오고, 다 나왔으면 가장 적게 나온 질문 중에서 다시 무작위로(바로 지난주 질문은 빼고).
- 이번 주 질문의 글을 목록에서 고치면 이번 주 질문도 같이 고쳐진다(트리거). 순서를 바꾸거나 지워도 이번 주 질문은 그대로.
- 로그인한 창작자가 자기 캐릭터마다 답 하나(200자, `weeklyAnswerMaxLength` / DB `private.settings`의 `weekly_answer_max_length`). 그 주 안에는 고치고 지울 수 있다.
- 이번 주 답만 누구나 보고, 지난 답은 관리자만 본다(나중에 "누구 답일까?" 퀴즈에 쓴다). 답은 프로필에 기록하지 않는다.

## 완성 표시

- 인물 목록 카드 오른쪽 위와 프로필 이름 위에 동그라미 ✓. 은색 = `completeBasicFields`(한 줄 소개·대사·인적사항 일곱 줄)를 다 채움, 금색 = 거기에 `completeAllFields`(소속·능력·배경 이야기·외면·내면, 연관 자료는 뺌)까지 다 채움. 두 목록은 `src/data/settings.json`.
- 자동 판정: 비어 있거나 [미정]이 남은 칸은 안 채운 것으로 친다. 사이트 편집 모드로 고친 값(검증 전)도 바로 반영한다(`src/lib/completeness.js`).
- 진이 승인한 인물에게만 붙는다. 진이 로그인하면 프로필 이름 위에 설정 줄(표시 없음·은색·금색)이 보인다. 자동 판정보다 높은 단계는 고를 수 없다. 승인은 창고 `character_badges`(`supabase/character_badges.sql`).
- 사이트에 보이는 단계 = 승인한 단계와 자동 판정 중 낮은 쪽. 승인한 뒤 칸이 비면 그동안 숨겨지고, 다시 채우면 다시 보인다.

## 퀴즈
- `supabase/quiz.sql`을 SQL Editor에서 실행해 둔다(2026-12-10 실행함). 점수 표 `quiz_results`, 함수 `quiz_answer_questions`·`check_quiz_answer`·`save_quiz_result`.
- 메뉴 "퀴즈"(`#/quiz`, 주제별 `#/quiz/:topic`). 주제: 금주의 질문 답(answer)·대사(quote)·인적사항(profile)·사상/신념(belief)·테마곡(theme_song)·종합(mixed). 로그인 없이 누구나 풀고 점수는 모두 쌓는다.
- 인적사항 출제 범위는 `settings.json`의 `quizProfileFields`(취미·버릇이 둘 다 있는 인물만 냄), 문제 수 `quizCounts`, 테마곡 듣는 초 `quizSongSeconds`.
- 금주의 질문 답 주제는 질문이 많이 모일 때까지 가려 둠(2026-12-10, `src/lib/quiz.js` TOPICS에서 주석 처리). 금주의 질문 답 문제는 지난 주 답만 쓴다. 누구 답인지는 창고가 가리고, 답을 낸 뒤에만 알려 준다(지난 답은 원래 진만 보므로).
- 정답: 전체 이름·약칭·원어 이름·다른 인물과 겹치지 않는 이름 낱말 하나, 띄어쓰기 무시. 설정의 `quizSurnameNames`(성+이름으로 나뉘는 인물, 진이 적음)에 있는 인물은 첫 글자를 뺀 이름(한동우 → 동우)도 이름 낱말로 치고, 문제 글에서도 가린다. 상위 %는 같은 주제끼리 맞힌 비율로 비교.
- 순위·댓글: `supabase/quiz_social.sql`(표 `quiz_rankings`·`quiz_comments`, 함수 `submit_quiz_ranking`). 결과 화면에서 닉네임을 적어 올린다(로그인 없이). 주제·문제 수(10·20·전부)마다 따로, 닉네임마다 최고 기록 하나, 맞힌 수 순·같으면 먼저 올린 사람. 댓글은 주제마다 시작 화면 아래, 쪽 번호로 나눔. 지우기는 진만(순위 줄·댓글 옆 [지우기]). 설정: `quizRankingTop`·`quizCommentsPerPage`·`quizCommentMaxLength`·`quizCommentCooldownSeconds`(같은 브라우저에서 다시 쓰기까지 초). 점수는 브라우저가 보내는 값이라 위조 가능 — 이상한 기록은 진이 지운다.

## 테마곡 플레이리스트
- 메뉴 "테마곡"(`#/playlist`, 2026-12-12). 묶음: 전체 · 세력별(인물 소속으로 자동, 세력 페이지 카드와 같은 `factionMembers`) · 무리별(세계관 폴더 `playlists.md`의 "## 무리 이름" 아래 인물 링크). 곡이 없는 묶음은 숨긴다.
- 곡 이름에 `settings.json`의 `playlistExcludeWords`(처음 값 cv·전투) 낱말이 들어간 곡은 뺀다(보이스·전투곡). 이름 없는 보이스·전투곡은 인물 파일에서 `[cv. 성우](주소)`처럼 이름을 붙이면 빠진다.
- 곡 이름이 없으면 배포 때 가져온 유튜브 영상 제목을 쓴다(`src/data/videoTitles.json`에 기억, 새 곡만 가져옴. 보내는 것은 영상 번호뿐).
- 곡이 끝나면 다음 곡. [순서대로]·[섞어 듣기]는 고른 묶음 안에서, 섞기는 한 바퀴에 곡마다 한 번. 마지막 곡 뒤는 [반복](처음엔 꺼짐, 브라우저가 기억 `playlistRepeat`). 오른쪽 아래 작은 창에 이전·다음 곡 버튼.

## 사건 편집 (진만)
- `supabase/event_edits.sql`을 SQL Editor에서 실행해 둔다(2026-12-09 실행함). 테이블 `event_edits`, 저장 `save_event_edit`(관리자만), 검증 `mark_event_edits_verified`.
- 사건 페이지에서 세션 사건을 열면 관리자에게 "✎ 편집"이 보인다. 여덟 칸(출처·요약·장소·관련 인물·사명·도입·전개·결말)을 서식 없이 고친다: 글 칸은 줄마다 한 줄, 관련 인물은 고르기·이름 더하기, 사명은 인물마다 한 칸, 전개는 시노비가미면 사이클 칸. 사명 칸은 시노비가미가 아닌 사건에서 '목적'으로 보인다(파일 칸 이름은 그대로 사명).
- 저장하면 바로 보이고 바뀐 칸에 점이 붙는다. 홈 "최근 바뀐 것"에도 나온다. `npm run inbox`에 검증 전 사건 편집이 나오고, timeline.md에 옮겨 적고 배포한 뒤 관리 화면 "캐릭터 편집" 탭 아래 "사건 편집 모두 검증함".
- 칸 이름은 `src/lib/eventEdits.js`의 `EVENT_FIELDS`와 SQL의 `private.event_field_keys()`를 같게 둔다.
