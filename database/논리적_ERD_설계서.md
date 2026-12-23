# TRIP Thread 논리적 ERD 설계서 (v1.3)

> **Notion 원본 동기화**: [TRIP Thread 논리적 ERD 설계서 (v1.2)](https://app.notion.com/p/431780d7100c818dbccac84b16233488) (최종 동기화: 2026-12-14 KST · `docs#6` `pending_guard` 가상 생성 컬럼 반영)

관련 문서 · `plan` 레포 `02-specs/TRIP_Thread_제품_기획서.md` · `02-specs/TRIP_Thread_비즈니스_정책서.md` · `02-specs/TRIP_Thread_요구사항_명세서.md` · `03-flows-and-plan/TRIP_Thread_플로우_차트.pdf` · `03-flows-and-plan/TRIP_Thread_역할_분배.pdf`

> **v1.3 · 2026-12-23** · 피드 여행 코스 추가 · MySQL 8.x · Spring Boot + MyBatis + Spring AI
>
> 총 **7개 도메인 · 20개 테이블**로 구성되었으며, `docs` 레포의 `database/schema.dbml`을 설계 원본으로 사용한다. 아래 문서에는 전체 ERD 이미지와 함께 **각 테이블과 제약조건을 왜 이렇게 설계했는지(대안 비교·실제 예시·MySQL 주의점)**를 정리했다.

## 1. 전체 ERD 다이어그램 (v1.3)

![TRIP Thread 논리적 ERD v1.3](erd_v1.3.png)

> [벡터 다이어그램](erd_v1.3.svg) · [DBML 원본](schema.dbml) · [이전 버전](erd_v1.2.png)

- **색상 구분**: 같은 색상의 박스들이 하나의 도메인이다. (남색=회원/인증/공지, 갈색=장소/AI요약/저장, 주황=피드/이미지/코스/좋아요, 청록=여행방/멤버/초대, 보라=채팅/공유장소, 초록=공동일정, 자주=AI일정/호출로그)
- **키 표시** · PK 기본키, FK 외래키, UK 유일키 구성 컬럼. 복합 키의 조합과 필수 여부는 DBML에서 확인한다.
- **관계 표시** · 각 FK 옆에 참조 테이블을 표시한다. 주황색 연결선은 코스와 장소·게시물의 관계를 강조한다. 복합 FK는 DBML의 `Ref` 정의를 따른다.

## 2. 한눈에 보는 7개 도메인 · 20개 테이블

| 도메인 | 테이블 (20개) | 한 줄 역할 | 주 담당 |
| --- | --- | --- | --- |
| **01. 회원·인증·공지** | `users`, `refresh_tokens`, `email_verification_codes`, `notices` | 가입·프로필(선택)·JWT Refresh 즉시 무효화·SMTP 회원가입/비밀번호 재설정 공용 인증·논리 탈퇴·ADMIN 공지 | 형준(B) |
| **02. 장소·AI 요약·저장** | `places`, `place_ai_summaries`, `place_bookmarks` | TourAPI 정제 장소 마스터, AI 장소 요약(P0 선생성/P1 후기), 개인 장소 저장 | 형준(B) |
| **03. 여행 피드** | `posts`, `post_images`, `post_course_places`, `post_likes` | 사용자/AI 초기 피드(본문만 수정·논리 삭제), 이미지별 필수 장소 매핑, 선택 코스 보존, 좋아요 | 형준(B) |
| **04. 여행방·멤버·초대** | `trips`, `trip_members`, `trip_invitations` | 필수 1:1 여행방 루트(낙관적 락), 동등 권한 멤버·읽음 커서, 수락형 초대 | 유진(A) |
| **05. 실시간 채팅·공유** | `chat_messages`, `chat_message_places` | 여행방 전용 채팅(텍스트/장소/게시물), 게시물 삭제에도 보존되는 공유 장소 스냅샷 | 유진(A) |
| **06. 공동 여행 일정** | `trip_plan_places` | 후보지(`day_number IS NULL`)와 DAY 일정(`1..N`) 통합 관리 · 1위치 유일성 강제 | 유진(A) |
| **07. AI 일정·로그** | `ai_itineraries`, `ai_itinerary_places`, `ai_call_logs` | 읽기 전용 AI 일정안(`DRAFT`/`SAVED` 최대 3개), 정규화 장소 목록, 호출 상한·동시성 로그 | 공동(B생성·A적용) |

## 3. "왜 이렇게 설계했나요?" — 핵심 설계 이유 9가지

단순히 테이블을 나열하는 것이 아니라, **비즈니스 정책서의 불변식을 MySQL과 MyBatis에서 가장 안전하고 단순하게 구현하기 위해 내린 9가지 핵심 설계 결정**이다.

### 이유 1. 여행방·채팅방·공동 일정을 왜 `trips` 1개 테이블로 통합했나요?

- **비교한 대안**: `trips` + `chat_rooms` + `travel_plans` 3개 테이블로 분리 vs **`trips` 1개 루트 테이블로 통합 (채택)**
- **선택 이유**: 우리 서비스의 최종 정책은 **"모든 채팅은 여행방에 귀속되며, 여행방·채팅방·공동 일정은 필수 1:1이다(일반 DM 미제공)"**이다. 1:1로 항상 함께 태어나고 함께 논리 삭제되는 엔티티를 3개 테이블로 쪼개면 여행방을 만들 때마다 3번 `INSERT` 해야 하고, 화면을 열 때마다 1:1 `JOIN`이 불필요하게 늘어나며 `deleted_at`이나 `planning_version` 동기화 실수가 생기기 쉽다.
- **실제 효과**: `trips` 하나에 여행명·기간·`planning_version`(낙관적 락)·`deleted_at`(마지막 멤버 이탈 논리 삭제)을 두면 **필수 1:1 불변식이 DB 구조 자체로 강제**된다.

### 이유 2. 후보지와 DAY별 일정을 왜 `trip_plan_places` 1개 테이블로 합쳤나요?

- **비교한 대안**: 기존 v0.1처럼 `trip_candidates`(후보지) + `itinerary_items`(DAY 일정) 2개 테이블 분리 vs **`trip_plan_places` 1개 테이블 통합 (채택)**
- **선택 이유 (3가지 결정적 장점)**:
  1. **크로스 테이블 유일성 한계 해결**: 핵심 규칙인 **"하나의 여행방에서 동일 장소는 후보지와 모든 DAY를 통틀어 단 1개 위치에만 존재한다"**는 규칙은 테이블이 2개면 MySQL `UNIQUE` 제약으로 막을 수 없다. 두 사용자가 동시에 한 장소를 후보지와 DAY 1에 넣는 경쟁 상태(Race Condition)가 발생할 수 있다. 반면 1개 테이블로 합치고 `day_number IS NULL`이면 후보지, `1..N`이면 DAY N으로 표현하면 **`UNIQUE(trip_id, place_id)` 단 하나로 DB 레벨에서 100% 차단**된다.
  2. **상태 전이가 단일 SQL `UPDATE`로 끝남**: 후보지→DAY 이동, DAY→다른 DAY 이동, DAY 취소→후보지 복귀, 심지어 **여행 기간 단축 시 초과 DAY 장소를 후보지로 자동 이동**하는 로직까지 `UPDATE trip_plan_places SET day_number = NULL, visit_order = NULL WHERE trip_id = ? AND day_number > ?` 한 줄로 원자적 처리가 된다.
  3. **채팅 카드 상태 조회 단순화**: 채팅방에서 "이 장소가 미등록인지 / 후보지인지 / DAY 2인지" 확인할 때 테이블 1개만 조회하면 끝난다.
- **MySQL 실무 팁 (`visit_order`에 `UNIQUE`를 안 건 이유)**: `(trip_id, day_number, visit_order)`에 `UNIQUE`를 걸면 1번과 2번 장소의 순서를 맞바꿀 때 중간 상태에서 `Duplicate entry` 오류가 난다. 대신 일반 복합 인덱스를 두고 **`trips.planning_version` 낙관적 락 트랜잭션** 안에서 순서를 일괄 갱신하면 충돌 없이 안전하고 빠르다.

### 이유 3. 사진 태그에 `post_places` 매핑 테이블을 없애고 `post_images.place_id NOT NULL`만 둔 이유

- **비교한 대안**: `post_places` 테이블을 따로 유지 vs **`post_images.place_id NOT NULL` 단일 진실 원천(SSOT) (채택)**
- **선택 이유**: 최종 정책상 게시물은 이미지 1~5장이 필수이며, 공통·사진별 장소 모드 모두 **모든 이미지에 장소 1개를 반드시 연결**한다. 또한 게시물 수정은 **본문만 허용**되어 이미지와 장소 매핑은 생성 후 바뀌지 않는다. 이런 구조에서 `post_places`를 별도로 유지하면 똑같은 정보를 두 곳에 중복 저장하는 셈이 되어 동기화 버그 위험만 커진다.
- **실제 효과**: `post_images`에 `(place_id, post_id)` 인덱스를 걸면, 장소 상세의 관련 피드 조회(`SELECT DISTINCT post_id FROM post_images WHERE place_id = ?`)가 중복 없이 정확하고 빠르게 동작한다.

### 이유 4. 수락형 초대(`trip_invitations`)에 왜 `pending_guard` 컬럼이 있나요?

- **해결해야 하는 까다로운 규칙**: ① 거절(`REJECTED`)된 초대 이력은 보존한 채 같은 사람을 **다시 초대**할 수 있어야 한다. ② 그런데 동시에 같은 방·같은 사람에게 **`PENDING` 초대가 2개 생기면 안 된다**.
- **MySQL의 제약**: `UNIQUE(trip_id, invitee_user_id)`를 그냥 걸면 한 번 거절당한 사람을 재초대할 수 없다. 반대로 PostgreSQL과 달리 MySQL은 `WHERE status = 'PENDING'` 같은 부분 유니크 인덱스를 기본 지원하지 않는다.
- **해결 방법**. MySQL이 `status`에서 계산하는 가상 생성 컬럼 `pending_guard`를 두고 `UNIQUE(trip_id, invitee_user_id, pending_guard)`를 적용한다. `PENDING`이면 `1`을 계산해 중복을 차단한다. 수락 또는 거절하면 `NULL`을 계산하며, MySQL의 고유 인덱스는 `NULL`이 포함된 키의 중복을 허용한다.

| 시점 | 행 상태 (`status`) | `pending_guard` | 유니크 키 `(trip_id, invitee, pending_guard)` | 결과 |
| --- | --- | --- | --- | --- |
| 1. 첫 초대 발송 | `PENDING` | `1` | `(10, 5, 1)` | 등록 성공 |
| 2. 동시 중복 초대 시도 | `PENDING` | `1` | `(10, 5, 1)` 충돌! | **DB 레벨 자동 차단** |
| 3. 상대방 거절 | `REJECTED` | `NULL` | `(10, 5, NULL)` | 거절 이력 보존, 새 대기 초대 가능 |
| 4. 같은 상대 재초대 | `PENDING` | `1` | `(10, 5, 1)` | 새 행 등록 성공! |

### 이유 5. 멤버 재입장 시 과거 대화 차단 + 읽지 않은 메시지(`trip_members`)

- **참여 시점 이후 채팅 조회 (`CHAT-02`)**. `joined_after_message_id`는 이번 참여 직전 해당 방에 커밋된 마지막 메시지 ID다. 최초 생성 또는 메시지가 없는 방에서는 `NULL`이며, 재입장 시 현재 경계로 갱신한다. 활성 멤버의 채팅 내역은 같은 방에서 경계보다 ID가 큰 메시지만 조회한다. 경계가 `NULL`이면 같은 방의 메시지를 모두 조회할 수 있다. 같은 방의 메시지 저장과 초대 수락은 짧은 트랜잭션에서 같은 `trips` 행을 먼저 잠근다. 메시지 ID 발급과 저장은 잠금 이후에 수행하며, 수락은 잠금 이후 최신 커밋된 마지막 메시지 ID를 읽고 참여 정보를 함께 커밋한다.
- **읽지 않은 메시지 (`CHAT-16`)**. 채팅 내역, 페이지네이션, 재연결 및 읽지 않은 메시지 집계에 같은 참여 경계를 적용한다. 방 진입 시 갱신하는 `last_read_message_id`는 별도 읽음 위치이며, 과거 공유 장소 모아보기에는 참여 경계를 적용하지 않는다. 두 ID 모두 `(trip_id, 메시지 ID)` 복합 FK로 같은 방 메시지에 연결한다.

### 이유 6. 게시물이 삭제돼도 채팅방 공유 장소가 살아남는 이유 (`chat_message_places`)

- **문제 상황**: 유진이 협재·함덕 2곳이 태그된 게시물을 채팅방에 공유한 뒤, 작성자가 그 게시물을 삭제하거나 회원 탈퇴를 했다. 정책상 원본 게시물 영역은 `"이용 불가"`로 가려지지만, **공유 당시의 협재·함덕 장소 카드와 공유 장소 모아보기는 그대로 유지**되어야 한다.
- **설계 해법**: `PLACE_SHARE`(장소 1개)든 `POST_SHARE`(게시물의 고유 장소 1~5개)든 공유 시점에 고유 `place_id`들을 **`chat_message_places` 스냅샷 테이블**에 따로 저장한다. 덕분에 원본 `posts`가 논리 삭제돼도 장소 정보는 전혀 영향을 받지 않으며, `(trip_id, place_id, created_at)` 인덱스로 신규 합류 멤버의 **수락 이전 공유 장소 모아보기(`CHAT-09`, 최근 공유순 정렬)**까지 한 번에 빠르게 집계할 수 있다.

### 이유 7. AI 장소 요약 분리(`place_ai_summaries`)와 AI 일정 정규화(`ai_itineraries` + `ai_itinerary_places` + `ai_call_logs`)

- **AI 장소 요약 1:1 분리 (`place_ai_summaries`)**: `places`는 TourAPI 정제 원본(초기 1회 적재, 거의 불변)이고, AI 장소 요약은 P0 초기 선생성(`INITIAL`) → P1 사용자 후기 누적 시 재요약(`REVIEW_ENHANCED`)으로 갱신 주기가 다르다. `place_id`를 `PK=FK`로 하는 1:1 테이블로 분리해 AI 생성·장애가 장소 기본 정보 조회에 영향을 주지 않도록 격리했다.
- **JSON 대신 `ai_itinerary_places` 정규화**: 기존 v0.1은 AI 일정을 JSON 컬럼 하나로 저장했지만, 최종 정책에서는 ① 저장본 적용 시 **과거에 제거됐던 장소도 유효 `Place`면 재등록**해야 하고 ② 여행 기간이 줄어든 경우 **`day_number > 현재 일수`인 항목만 후보지로 자동 이동**해야 한다. `ai_itinerary_places`로 정규화하면 `places.id` FK로 환각(없는 장소)을 DB에서 원천 차단하고, 적용 로직을 MyBatis SQL로 명확하게 구현할 수 있다.
- **`DRAFT`/`SAVED` 상태와 `ai_call_logs`**: `ai_itineraries.status`로 생성 직후 미보관안(`DRAFT`)과 보관안(`SAVED`, 방별 최대 3개)을 구분해 "3개 저장 상태에서도 새 생성 가능 및 4번째 저장 차단 후 기존 삭제 시 `DRAFT` 재저장 유지" 규칙을 자연스럽게 표현했다. 또한 Redis 없는 MVP 환경에서 `ai_call_logs` 테이블 하나로 **여행방당 동시 생성 1건(`RUNNING`) 제한, 회원별 호출 상한(분당 5회·일 20회), AI 오류·처리시간 모니터링**을 모두 해결한다.

### 이유 8. 이메일 인증 테이블을 왜 `email_verification_codes`로 공통화했나요? (v1.1)

- **비교한 대안**: 회원가입용(`signup_verification_codes`)과 비밀번호 재설정용(`password_reset_codes`) 2개 테이블로 분리 vs **`email_verification_codes` 1개 테이블 + `purpose` Enum 공통화 (채택)**
- **선택 이유 (3가지 핵심 포인트)**:
  1. **미가입 시점 호환 (`user_id` FK 제거)**: 회원가입(`SIGNUP`) 이메일 인증은 `users` 레코드가 생성되기 전에 수행되므로 `user_id NOT NULL` FK를 유지할 수 없다. `users.email`이 `UNIQUE`이므로 `(email, purpose, created_at)` 인덱스로 두 목적을 동일한 쿼리 패턴으로 조회할 수 있다.
  2. **3단계 인증 수명주기 (`verified_at` + `used_at` 분리)**: ① 코드 발송(`verified_at = NULL`, `used_at = NULL`) → ② 코드 검증 API 성공(`verified_at` 기록) → ③ 최종 회원가입/비밀번호 재설정 API 완료(`used_at` 기록)를 분리해, 검증 없이 최종 API를 호출하거나 이미 사용한 코드를 재사용하는 우회를 차단한다.
  3. **코드 중복 최소화**: 두 흐름의 SMTP 발송·만료(`expires_at`)·해시 검증(`code_hash`) 로직이 동일해 MyBatis Mapper와 인증 서비스 중복을 크게 줄인다.

### 이유 9. 초기 최종본(v1.2) 확정 시 보완한 정합성·운영 규칙 5가지
- **AI 일정 삭제 `ON DELETE CASCADE`**: `ai_itinerary_places.ai_itinerary_id` FK에 `ON DELETE CASCADE`를 추가해, 저장 AI 일정 삭제(`AI-15`) 시 기본 `RESTRICT`로 인해 발생하던 FK 오류를 방지하고 부모·자식을 원자적으로 삭제한다. (미보관 `DRAFT`는 MVP에서 별도 자동 정리 배치를 두지 않음)
- **채팅 참여 경계**. `joined_at`과 `chat_messages.created_at`은 `datetime(3)`으로 시각을 기록한다. 같은 밀리초에 기록된 경우에도 조회 범위는 `joined_after_message_id`로 결정한다.
- **AI 동시 생성 1건·`SAVED` 최대 3개 경쟁 상태 제어**: 스키마 변경 없이 짧은 트랜잭션에서 `trips` 행을 `SELECT ... FOR UPDATE`로 잠근 뒤 `RUNNING` 존재 여부(`AI-21`)와 `SAVED` 개수(`AI-11`)를 검사·기록한다. LLM 호출은 트랜잭션 밖에서 실행하며, 서버 장애로 남은 `RUNNING`은 타임아웃(30초)+여유 시간 경과 시 만료로 간주한다.
- **`places.category` 코드 통일 정책**: 향후 유형 확장성을 고려해 MySQL `ENUM` 대신 `varchar(30)`을 유지하되, 저장값은 영문 대문자 코드(`ATTRACTION`, `CAFE`, `RESTAURANT` 등)로 통일해 백엔드 Java `enum PlaceCategory`로 관리한다.
- **유형별 필수값 명문화 및 탈퇴자 `PENDING` 초대 처리**: `chat_messages` 유형별 필수값(`TEXT`/`POST_SHARE`/`PLACE_SHARE`) 등 조건부 규칙은 DB `CHECK` 대신 서비스 계층에서 검증하고 `schema.dbml`·`decisions.md`에 명문화했다. 탈퇴자 관련 `PENDING` 초대는 상태 3종을 유지한 채, 대상자 탈퇴 시 보낸 목록에서 제외하고 초대자 탈퇴 시 활성 방에 한해 유효 처리(`"탈퇴한 사용자"` 표시)한다.

## 4. 도메인별 테이블·컬럼·관계 상세 설명

### 1. 회원 · 인증 · 공지 (users, refresh_tokens, email_verification_codes, notices)

- **`users`**: 서비스 전체 회원의 기준 테이블. `email`과 `nickname`에 각각 영구 `UNIQUE`를 걸어 중복 및 탈퇴 후 재가입·닉네임 재사용을 DB에서 차단하고, 프로필 이미지(`profile_image_url`, `jpg/jpeg/png/webp`·5MB)는 선택값(삭제 시 `NULL` 기본 이미지 복귀)으로 관리한다. `role`(`USER`/`ADMIN`)으로 공지사항 쓰기 권한을 구분하고, 탈퇴 시 현재 비밀번호 재입력 본인 확인 후 행을 지우지 않고 `deleted_at`에 시각을 기록(논리 삭제)해 과거 채팅 메시지(`"탈퇴한 사용자"`) 참조가 깨지지 않도록 보존한다.
- **`refresh_tokens`** (`users 1 : N refresh_tokens`): JWT Refresh Token 원문 대신 SHA-256 해시(`token_hash UNIQUE`)만 저장해 DB 유출 시 피해를 막는다. 로그아웃·회원 탈퇴 시 `revoked_at`을 기록해 토큰 재발급을 즉시 차단한다.
- **`email_verification_codes`**: SMTP 기반 회원가입(`SIGNUP`, 이메일 중복 선검사 후 발송) 및 비밀번호 재설정(`PASSWORD_RESET`) 공용 이메일 인증 테이블(6자리·유효시간 5분·재발송 쿨타임 60초). `SIGNUP`은 미가입 상태에서 진행되므로 `user_id` FK 없이 `(email, purpose, created_at)`으로 조회하며, `code_hash`·`expires_at`·`verified_at`·`used_at`으로 만료 및 1회 사용을 관리한다. 발급 건마다 `failed_attempts`를 0으로 초기화하고 오입력이 5회 누적되면 해당 코드의 추가 검증을 차단한다. 기존 DB 반영 방법은 [ERD-17](decisions.md#erd-17-이메일-인증-코드-발급-건별-검증-실패-횟수-2026-12-16)을 따른다.
- **`notices`** (`users 1 : N notices`): 공지사항 테이블. 전체 사용자가 최신순으로 조회하며, `author_id`가 `ADMIN`인지는 Spring Security·서비스 계층에서 검증한다.

### 2. 장소 · AI 장소 요약 · 개인 저장 (places, place_ai_summaries, place_bookmarks)

- **`places`**: TourAPI에서 특정 지역의 정제된 관광지를 저장하는 마스터 테이블. 필수 필드 6종(`external_id`, `name`, `address`, `latitude`/`longitude`, `category`, `thumbnail_url` + `region`)을 `NOT NULL`로 강제하고 `UNIQUE(external_provider, external_id)`로 재수집 중복을 방지한다. `category`는 확장 유연성을 위해 `varchar(30)`을 유지하되 영문 대문자 코드(`ATTRACTION`, `CAFE`, `RESTAURANT` 등)를 Java `enum PlaceCategory`로 통일 관리한다. 피드·채팅·일정·AI 전 영역이 이 테이블의 `id` 하나만 바라본다.
- **`place_ai_summaries`** (`places 1 : 0..1 place_ai_summaries`): `place_id`가 PK이자 FK인 1:1 식별 관계. P0에서는 초기 수집 시 선생성한 요약(`summary_type = INITIAL`)을 캐시하고, P1에서는 사용자 후기가 충분히 쌓였을 때 `REVIEW_ENHANCED`로 갱신하며 근거 게시물 수(`source_post_count`)를 기록한다.
- **`place_bookmarks`** (`users N : M places`): 개인 관심 장소 저장(P0). `(user_id, place_id)` 복합 PK로 중복 저장을 막으며 공동 일정 등록 상태와 완전히 분리된다.

### 3. 여행 피드 · 이미지 · 코스 · 좋아요 (posts, post_images, post_course_places, post_likes)

- **`posts`** (`users 0..1 : N posts`): 사용자 후기와 AI 초기 피드를 함께 저장한다. 초기 AI 피드는 `is_ai_generated = true`, `author_id = NULL`로 저장해 AI 배지를 표시한다. 수정은 `content`(최대 1,000자)만 허용하고, 삭제는 `deleted_at` 논리 삭제를 사용한다.
- **`post_images`** (`posts 1 : 1..5 post_images`, `places 1 : N post_images`): 첨부 이미지 1~5장. `UNIQUE(post_id, sort_order)`로 캐러셀 순서를 보장하고, 모든 이미지에 `place_id NOT NULL`을 강제한다. `(place_id, post_id)` 인덱스를 통해 별도 `post_places` 테이블 없이도 장소별 관련 피드 조회를 중복 없이 처리한다.
- **`post_course_places`** (`posts 1 : 0..N post_course_places`, `places 1 : 0..N post_course_places`) · 게시 시점의 DAY와 방문 순서를 보존한다. `PRIMARY KEY (post_id, day_number, visit_order)`로 위치를, `UNIQUE (post_id, place_id)`로 게시물 내 장소를 유일하게 유지한다. 방과 연결하지 않으므로 여행방 변경·삭제 후에도 공개한 코스는 유지된다. [ERD-18](decisions.md#erd-18-피드-여행-코스-보존-2026-12-23) 참고.
- **`post_likes`** (`users N : M posts`): 게시물 좋아요(P0). `(user_id, post_id)` 복합 PK로 회원별 중복 좋아요를 차단하고 `(post_id)` 인덱스로 좋아요 수 집계를 최적화한다.

### 4. 여행방 · 참여 멤버 · 초대 (trips, trip_members, trip_invitations)

- **`trips`** (`users 1 : N trips`): 여행방·전용 채팅방·공동 일정을 하나로 통합한 루트 테이블. `planning_version`으로 일정 전체 단위 낙관적 락을 관리하며, 마지막 멤버가 이탈하면 `deleted_at`에 시각을 기록해 논리 삭제한다.
- **`trip_members`** (`trips 1 : N trip_members`, `users 1 : N trip_members`). `UNIQUE(trip_id, user_id)`로 중복 참여를 차단한다. 활성 멤버는 `left_at IS NULL`이고, `joined_at`은 현재 참여 시각이다. `joined_after_message_id`는 참여 시 확정하는 조회 경계이고, `last_read_message_id`는 방 진입 시 갱신하는 읽음 위치다. 둘 다 같은 방의 메시지를 참조한다.
- **`trip_invitations`** (`trips 1 : N trip_invitations`, `users 1 : N trip_invitations`): 수락형 초대(`PENDING`/`ACCEPTED`/`REJECTED`). MySQL이 계산하는 가상 생성 컬럼 `pending_guard`(`PENDING=1`, 완료=`NULL`)와 `UNIQUE(trip_id, invitee_user_id, pending_guard)` 조합으로 거절 이력을 남기면서 재초대를 허용하고 동시 중복 `PENDING`을 DB에서 막는다. 탈퇴자 관련 `PENDING` 초대는 상태 변경 없이 조회·수락 단계에서 처리한다(대상자 탈퇴 시 보낸 목록 제외, 초대자 탈퇴 시 방이 활성이면 유효·`"탈퇴한 사용자"` 표시).

### 5. 실시간 채팅 · 공유 장소 스냅샷 (chat_messages, chat_message_places)

- **`chat_messages`** (`trips 1 : N chat_messages`, `users 1 : N chat_messages`, `posts 0..1 : N chat_messages`): `TEXT`, `PLACE_SHARE`, `POST_SHARE` 3종 메시지를 저장한다. 유형별 필수값(`TEXT`: `content` 필수·`post_id` NULL / `POST_SHARE`: `post_id` 필수·스냅샷 1~5행 / `PLACE_SHARE`: `post_id` NULL·스냅샷 1행)은 서비스 계층에서 검증한다. `created_at`은 `datetime(3)`으로 전송 시각을 기록하고, `(trip_id, created_at, id)` 인덱스로 타임라인 조회와 커서 페이지네이션을 최적화한다. `(trip_id, id) UNIQUE`는 하위 `chat_message_places`와 `trip_members`의 조회 경계·읽음 위치가 반드시 같은 여행방 메시지만 참조하도록 복합 FK를 지원한다.
- **`chat_message_places`** (`chat_messages 1 : 0..5 chat_message_places`, `places 1 : N chat_message_places`): 장소·게시물 공유 시점의 고유 `place_id` 스냅샷. `UNIQUE(message_id, place_id)`로 메시지 내 중복을 막고, `(trip_id, place_id, created_at)` 인덱스로 공유 장소 모아보기(수락 이전 공유 장소 포함·중복 제거)를 고속 조회한다.

### 6. 공동 여행 일정 (trip_plan_places)

- **`trip_plan_places`** (`trips 1 : N trip_plan_places`, `places 1 : N trip_plan_places`): 후보지(`day_number IS NULL`, `visit_order IS NULL`)와 날짜별 일정(`day_number >= 1`, `visit_order >= 1`)을 단일 테이블로 통합했다. `UNIQUE(trip_id, place_id)`로 여행방 전체에서 동일 장소가 한 곳에만 존재하도록 강제하며, `(trip_id, day_number, visit_order)` 인덱스로 DAY별 순서 조회와 후보지 조회를 모두 처리한다.

### 7. AI 여행 일정 · 호출 로그 (ai_itineraries, ai_itinerary_places, ai_call_logs)

- **`ai_itineraries`** (`trips 1 : N ai_itineraries`): 생성된 AI 추천 일정 원본(읽기 전용). `status`로 생성 직후 미보관안(`DRAFT`)과 여행방 보관안(`SAVED`, 최대 3개)을 구분한다. `SAVED` 전환 시 `trips` 행을 `SELECT ... FOR UPDATE`로 잠가 동시 저장 3개 초과를 차단하며, 미보관 `DRAFT`는 MVP에서 별도 자동 정리하지 않는다. `title`(최대 100자, AI 제안 기본값·수정 가능)과 `user_prompt`(최대 500자, 생성 결과·저장 상세 모두 재생성 지원)를 보관하며, `total_days`는 생성 시점의 여행 일수를 보관해 적용 시 기간 불일치 여부를 판단하고, `base_itinerary_id`(자기 참조 FK, `ON DELETE SET NULL`)는 재생성 직전 원본을 추적한다.
- **`ai_itinerary_places`** (`ai_itineraries 1 : N ai_itinerary_places`, `places 1 : N ai_itinerary_places`): AI 추천 일정의 날짜·순서별 장소 상세. `ai_itinerary_id` FK에 `ON DELETE CASCADE`를 적용해 저장 일정 삭제(`AI-15`) 시 자식 행을 함께 제거한다. `UNIQUE(ai_itinerary_id, place_id)`로 AI 결과 내 중복 배치를 차단하고 `places.id` FK로 유효 장소만 저장되도록 강제한다.
- **`ai_call_logs`** (`users 0..1 : N ai_call_logs`, `trips 0..1 : N ai_call_logs`): 외부 AI 호출 실행 로그. 짧은 트랜잭션에서 `trips` 행을 `SELECT ... FOR UPDATE`로 잠근 뒤 `(trip_id, call_type, status)` 인덱스로 여행방당 동시 생성 1건(`RUNNING`) 제한을 검증하고(장애로 남은 `RUNNING`은 타임아웃 30초+여유 경과 시 만료 간주), `(user_id, call_type, created_at)` 인덱스로 회원별 호출 상한(분당 5회·일 20회)을 Redis 없이 MySQL만으로 검증한다.

### 마지막 멤버 이탈과 초대 수락

서버가 초대 수락을 확정하기 전에 같은 방의 마지막 활성 멤버 이탈과 수락이 모두 처리 대기로 등록되면 이탈을 우선한다. 마지막 멤버 이탈을 먼저 처리해 방과 공동 일정을 논리 삭제하고 수락을 거절한다. 수락이 이미 확정됐다면 이탈 시점의 활성 멤버 수를 다시 확인한다.

서비스는 방별 요청을 선택할 때 대기 중인 이탈과 수락을 같은 기준으로 판정하고, 이탈 우선 규칙을 적용한다. 이탈과 수락은 같은 `trips` 행을 잠근 뒤 방 상태와 활성 멤버를 다시 확인하고, 이탈과 방 삭제 또는 수락과 멤버 등록을 각각 한 트랜잭션에서 처리한다. 행 잠금은 DB 변경을 직렬화하며 이탈 우선순위는 서비스에서 결정한다.

## 5. DB 제약조건 vs 서비스 계층 검증 경계

데이터 무결성을 어디까지 DB에 맡기고 어디부터 Spring 서비스 트랜잭션에서 검증할지 명확히 구분했다.

| 도메인 | DB에서 보장 (제약조건 및 생성 컬럼) | Spring 서비스 · 트랜잭션 계층에서 검증 |
| --- | --- | --- |
| **회원·인증·공지** | `users.email`/`nickname` 영구 UNIQUE, `refresh_tokens.token_hash` UNIQUE | 비밀번호 최소 8자·해시 검증, 탈퇴 시 현재 비밀번호 재입력 확인·탈퇴 계정 로그인 및 재사용 차단, 프로필 이미지(`jpg/jpeg/png/webp`·5MB·삭제 시 `NULL` 복귀), `ADMIN` 공지 쓰기 권한, SMTP 6자리 이메일 인증 코드 중복 선검사·목적(`SIGNUP`/`PASSWORD_RESET`)·5분 만료·60초 쿨타임·5회 오입력 차단·인증 완료(`verified_at`)·1회 사용(`used_at`) 검증, 탈퇴 시 여행방 이탈·게시물 논리 삭제·토큰 무효화 원자적 연동 |
| **장소·피드** | `places(external_provider, external_id)` UNIQUE, `post_images.place_id` NOT NULL, `post_images(post_id, sort_order)` UNIQUE, `post_likes`/`place_bookmarks` 복합 PK | TourAPI 필수 6필드 누락 필터링·`places.category` 영문 코드 통일(Java `enum PlaceCategory`: `ATTRACTION`/`CAFE`/`RESTAURANT` 등), 이미지 1~5장·형식(`jpg/jpeg/png/webp`)·5MB 검증, `is_ai_generated=false` 시 `author_id` 필수, 본문만 수정 허용(최대 1,000자), 삭제 글 조회 제외 |
| **피드 코스** | 게시물·DAY·순서 PK, 게시물·장소 UNIQUE, 게시물과 장소 FK | 활성 멤버십·버전, DAY 소속·원본 순서 검증, 장소 제외 후 연속 순번 부여 |
| **여행방·초대·채팅** | `trip_members(trip_id, user_id)` UNIQUE, `trip_invitations.pending_guard` 가상 생성 컬럼 및 `UNIQUE(trip_id, invitee_user_id, pending_guard)`, `chat_messages(trip_id, id)` UNIQUE 및 복합 FK, `joined_at`/`chat_messages.created_at` `datetime(3)` | `start_date <= end_date`·기간 변경 낙관적 락(409), 초대 권한 검증, 자기 자신·활성 멤버 초대 차단, 대상자 본인 응답·대기 상태 전이 검증·수락 멱등성, 마지막 이탈과 초대 수락이 동시에 대기하면 이탈 우선·방 삭제 후 수락 차단, 탈퇴자 관련 `PENDING` 초대 처리(대상 탈퇴 시 보낸 목록 제외·초대자 탈퇴 시 활성 방 유효/"탈퇴한 사용자" 표시), `chat_messages` 유형별 필수값(`TEXT`/`POST_SHARE`/`PLACE_SHARE`), `joined_after_message_id` 기반 채팅 조회 제한·방 진입 시 읽음 갱신·공유 장소 최근 공유순 정렬 |
| **공동 일정·AI** | `trip_plan_places(trip_id, place_id)` UNIQUE, `ai_itinerary_places(ai_itinerary_id, place_id)` UNIQUE, `ai_itinerary_places.ai_itinerary_id` `ON DELETE CASCADE`, `places.id` FK | `day_number`·`visit_order` 동시 NULL/양수 정합성 및 `1..total_days` 범위, `trips.planning_version` 낙관적 락(HTTP 409), `trips` 행 `SELECT ... FOR UPDATE` 기반 동시 생성 1건(30초+여유 경과 `RUNNING` 만료 간주) 및 `SAVED` 최대 3개 한도(`DRAFT` 재저장 유지·MVP 미정리), `user_prompt` 최대 500자·`title` 최대 100자, Spring AI 읽기 전용 Tool 권한 강제, 회원별 분당 5/일 20 호출 상한 |

## 6. 기존 ERD v0.1 (2차 기획 기준) 대비 변경 내역

| 구분 | 테이블 변경 | 변경 이유 |
| --- | --- | --- |
| **제거·통합** | `external_sources`, `collection_attempts`, `place_external_ids`, `post_places`, `trip_candidates`, `candidate_sources`, `candidate_comments`, `candidate_votes`, `itinerary_items`, `agent_runs`, `itinerary_drafts` | 외부 URL 크롤링·후보 댓글/투표·채팅 내 `@AI` 구조 폐기. TourAPI 단일 공급자, `post_images` SSOT, 후보+DAY 통합 `trip_plan_places`, 정규화 `ai_itineraries` 구조로 단순화 |
| **신설** | `refresh_tokens`, `email_verification_codes`, `notices`, `place_ai_summaries`, `place_bookmarks`, `post_likes`, `chat_message_places`, `trip_plan_places`, `ai_itineraries`, `ai_itinerary_places`, `ai_call_logs` | 최종 P0 확정 범위(JWT Refresh, SMTP 회원가입·비밀번호 재설정 공용 이메일 인증, 공지사항, AI 장소 요약 선생성, 좋아요, 개인 저장, 공유 장소 스냅샷, 통합 일정, 정규화 AI 일정, 호출 상한·동시성 로그) 완전 반영 |
| **P1 추가** | `post_course_places` | 사진 태그와 독립적으로 선택한 DAY와 방문 순서 보존 |
| **개편** | `members`→`users`, `places`, `posts`, `post_images`, `trips`, `trip_members`, `trip_invitations`, `chat_messages` | 닉네임 UNIQUE, `role`/`deleted_at`, 이미지별 `place_id NOT NULL`, 방장 없는 동등 권한, `left_at`·`last_read_message_id`, 수락형 초대 `pending_guard`, `PLACE_SHARE` 추가 |

## 7. DBML 설계 원본 (`dbdiagram.io` 붙여넣기용)

로컬 저장소의 단일 원본 파일인 [schema.dbml](schema.dbml)이 7개 도메인 · 20개 테이블 · 9개 Enum · 36개 관계(`Ref`)의 전체 정의(테이블별 `Note` 및 인덱스명 포함)를 담고 있다.

- **DBML 설계 원본**: [schema.dbml](schema.dbml) (v1.3 · 그대로 복사해 `dbdiagram.io`에 붙여넣으면 인터랙티브 ERD 확인 가능)
- **ERD 설계 결정 기록 (ADR)**: [decisions.md](decisions.md)
- **다이어그램 이미지** · [PNG](erd_v1.3.png) · [SVG](erd_v1.3.svg) · 이전 이력 [v1.0](erd_v1.0.png), [v1.1](erd_v1.1.png), [v1.2](erd_v1.2.png)
