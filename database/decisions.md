# TRIP Thread ERD 설계 결정 기록 (decisions.md)

> **기준 버전** · Logical ERD v1.3 ([schema.dbml](schema.dbml))
> **작성일** · 2026-12-09 (최종 갱신 2026-12-23 · ERD-18 피드 여행 코스)
> **기준 문서**: 노션 [TRIP Thread 제품 기획서 (PRD)](https://app.notion.com/p/431780d7100c81d1b5c0cb2ae76c03a7), [TRIP Thread 비즈니스 정책서](https://app.notion.com/p/431780d7100c814c8e7be04140b4f70f), [TRIP Thread 요구사항 명세서 v1.1](https://app.notion.com/p/328780d7100c8331beb50175263ef4a1)  
> **대상 DBMS / 스택**: MySQL 8.x · Spring Boot · MyBatis · Spring AI

---

## 1. v0.1(2차 기획 기준) 대비 주요 변경 요약

| 구분 | 기존 v0.1 (18개 테이블) | 신규 v1.0 (19개 테이블) | 변경 이유 |
| --- | --- | --- | --- |
| **제거 (8개)** | `external_sources`, `collection_attempts`, `place_external_ids`, `post_places`, `trip_candidates`, `candidate_sources`, `candidate_comments`, `candidate_votes`, `itinerary_items`, `agent_runs`, `itinerary_drafts` *(총 11개 제거/통합)* | - | 2차 기획의 웹 크롤링·후보 댓글/투표·채팅 `@AI` 구조 폐기 및 TourAPI 단일 공급자·통합 일정·정규화 AI 일정으로 재설계 |
| **신설 (12개)** | - | `refresh_tokens`, `email_verification_codes`, `notices`, `place_ai_summaries`, `place_bookmarks`, `post_likes`, `chat_message_places`, `trip_plan_places`, `ai_itineraries`, `ai_itinerary_places`, `ai_call_logs` *(+ `members`→`users` 개명)* | 최종 P0 확정 범위(JWT Refresh, SMTP 회원가입·비밀번호 재설정 공용 이메일 인증, 공지사항, AI 장소 요약 선생성, 좋아요, 개인 장소 저장, 공유 장소 스냅샷, 후보+DAY 통합 일정, 정규화 AI 일정, AI 호출 상한·동시성 로그) 반영 |
| **개편 (7개)** | `members`, `places`, `posts`, `post_images`, `trips`, `trip_members`, `trip_invitations`, `chat_messages` | `users`, `places`, `posts`, `post_images`, `trips`, `trip_members`, `trip_invitations`, `chat_messages` | 닉네임 UNIQUE, `role`/`deleted_at`, 이미지별 `place_id NOT NULL`, 방장 없는 공동 권한, `left_at`·`last_read_message_id`, 수락형 초대 `pending_guard`, `PLACE_SHARE` 추가 |

---

## 2. 핵심 아키텍처 및 MySQL 설계 결정 (ADR)

### ERD-01. 여행방·채팅방·공동 일정 1:1 통합 (`trips` 단일 루트)
- **결정**: `trips`, `chat_rooms`, `travel_plans`를 3개 테이블로 나누지 않고 `trips` 1개 루트 테이블로 통합한다.
- **근거**: 최종 기준선에서 여행방·전용 채팅방·공동 일정은 **필수 1:1**이며 일반 채팅·개인 DM을 제공하지 않는다. 1:1 테이블을 불필요하게 쪼개면 생성 시 3중 INSERT, 조회 시 상시 JOIN, `deleted_at`·`planning_version` 동기화 부담만 늘어난다.
- **트레이드오프**: 향후 여행과 무관한 일반 DM을 도입할 경우 `chat_rooms` 분리가 필요하지만, MVP 2주 반 범위에서는 과도한 추상화를 피하는 것이 명백히 유리하다.

### ERD-02. 후보지와 날짜별 일정의 단일 테이블 통합 (`trip_plan_places`)
- **결정**: 기존 `trip_candidates` + `itinerary_items` 2개 테이블을 `trip_plan_places` 1개로 통합하고, `day_number IS NULL`이면 후보지, `day_number >= 1`이면 DAY N으로 표현한다.
- **근거**:
  1. **크로스 테이블 유일성 한계 해결**: 불변식 *"후보지와 모든 DAY를 통틀어 동일 장소는 단 1개 위치에만 존재한다(`PLAN-05`)"*를 2개 테이블로는 MySQL DB 제약으로 강제할 수 없다. 단일 테이블의 `UNIQUE(trip_id, place_id)`로 완벽하게 강제된다.
  2. **단일 SQL 상태 전이**: `후보지→DAY`, `DAY→다른 DAY`, `DAY 취소→후보지 복귀`, `기간 단축 시 초과 DAY 후보지 자동 이동`이 모두 단일 `UPDATE`로 원자적 처리된다.
  3. **채팅 카드 상태 조회 단순화**: `trip_plan_places` 1개 테이블 조회만으로 `미등록 / 후보지 / DAY N` 판별 완료.
- **순서 변경 MySQL 주의점**: `(trip_id, day_number, visit_order)`에 `UNIQUE`를 걸면 `1↔2` 순서 스왑 시 MySQL `Duplicate entry` 충돌이 발생하므로 일반 복합 인덱스를 두고 `trips.planning_version` 낙관적 락 트랜잭션 내에서 연속 순서를 갱신한다.

### ERD-03. `post_places` 제거 및 `post_images.place_id NOT NULL` 단일 진실 원천
- **결정**: 별도 `post_places` 매핑 테이블을 두지 않고 `post_images.place_id NOT NULL`과 복합 인덱스 `(place_id, post_id)`를 사용한다.
- **근거**: 공통·사진별 장소 모드 모두 **모든 이미지에 장소 1개 필수**이며, 게시물 수정은 **본문만 허용**되어 이미지-장소 매핑이 생성 후 불변이다. `post_places`를 중복 유지하면 동기화 오류 위험만 생기므로 사진 태그·관련 피드·채팅 공유 장소에 한해 `post_images`가 유일한 원천(SSOT)이 되는 편이 안전하다.

### ERD-04. 수락형 초대 중복 방지 (`trip_invitations.pending_guard`)
- **결정**: `status`(`PENDING`/`ACCEPTED`/`REJECTED`)에서 계산하는 nullable `TINYINT` 가상 생성 컬럼 `pending_guard`를 두고 `UNIQUE(trip_id, invitee_user_id, pending_guard)`를 적용한다. 초대 생성과 상태 전이 쿼리의 쓰기 대상에서 `pending_guard`를 제외한다.
- **근거**: 거절 이력을 보존한 채 재초대를 허용해야 하므로 단순 `UNIQUE(trip_id, invitee_user_id)`는 사용할 수 없고, MySQL은 부분 유니크 인덱스(`WHERE status = 'PENDING'`)를 지원하지 않는다. MySQL은 `PENDING`이면 `1`, `ACCEPTED` 또는 `REJECTED`면 `NULL`을 계산한다. 복합 고유 키는 대기 초대의 중복을 막고, `NULL`이 포함된 완료 이력은 여러 건을 허용한다. 가상 생성 컬럼으로 상태와 가드 값의 일치를 모든 쓰기 경로에서 보장한다.

### ERD-05. 멤버 재입장 시 과거 대화 차단 + 읽지 않은 메시지 커서 (`trip_members`)
- **결정**. `(trip_id, user_id)` `UNIQUE`를 유지하고 이탈 시 `left_at`을 기록한다. 재입장 시 기존 행의 `joined_at`과 `joined_after_message_id`를 갱신하고 `left_at`과 `last_read_message_id`를 `NULL`로 초기화한다.
- **근거**:
  1. 활성 멤버 중복 방지(`NFR-04`)를 MySQL 기본 `UNIQUE`로 100% 보장한다.
  2. 현재 참여 이전 대화는 메시지 ID 경계로 차단한다. 경계 저장과 잠금 순서는 ERD-16을 따른다.
  3. 읽지 않은 메시지(`CHAT-16`, P0)는 메시지별 읽음 테이블 대신 `last_read_message_id` 1개 컬럼과 복합 FK `(trip_id, last_read_message_id) -> chat_messages.(trip_id, id)`로 경량 설계해 쓰기 부하와 테이블 수를 줄인다.

### ERD-06. 공유 장소 스냅샷 테이블 (`chat_message_places`)
- **결정**: `PLACE_SHARE`와 `POST_SHARE` 모두 공유 시점의 고유 장소 ID를 `chat_message_places`에 기록하고, 복합 FK `(trip_id, message_id) -> chat_messages.(trip_id, id)`로 여행방 정합성을 강제한다.
- **근거**: 원본 게시물 논리 삭제나 작성자 탈퇴 이후에도 채팅 카드의 장소 정보와 공유 장소 모아보기(수락 이전 공유 장소 포함)가 독립적으로 유지되어야 한다(`FEED-14`, `CHAT-08~10`).

### ERD-07. AI 장소 요약 1:1 분리 (`place_ai_summaries`) 및 AI 일정 정규화 (`ai_itineraries` + `ai_itinerary_places`)
- **결정**:
  - `place_ai_summaries`는 `places`와 1:1 식별 관계(`place_id PK=FK`)로 분리해 초기 선생성 캐시(P0)와 후기 반영 재요약(P1)의 생명주기를 TourAPI 원본과 격리한다.
  - `ai_itineraries`는 `DRAFT`/`SAVED` 상태로 생성 직후 적용·재생성·최대 3개 보관 제한을 모두 지원하며, 장소 목록을 JSON 대신 `ai_itinerary_places`로 정규화해 `places.id` FK 무결성·제거 장소 재등록·기간 불일치 초과 DAY 분기를 SQL로 안전하게 처리한다.
  - Redis 없는 MVP 환경을 고려해 `ai_call_logs`로 동시 생성 1건(`RUNNING`) 제한, 회원별 호출 상한(분당 5회·일 20회), AI 장애·처리시간 로깅(`AI-21`, `NFR-11`)을 일원화한다.

### ERD-08. 이메일 인증 테이블 공통화 (`password_reset_codes` → `email_verification_codes`, 2026-12-10)
- **결정**: 기존 `password_reset_codes`를 `email_verification_codes`로 일반화하고 `purpose`(`SIGNUP` / `PASSWORD_RESET`)와 `verified_at` 컬럼을 추가하며, `user_id` FK를 제거하고 `(email, purpose, created_at)` 인덱스로 조회한다.
- **근거**:
  1. **미가입 시점 호환**: 회원가입(`SIGNUP`) 이메일 인증은 `users` 레코드 생성 전에 수행되므로 `user_id NOT NULL` FK를 유지할 수 없다. `users.email`이 `UNIQUE`이므로 `email + purpose`만으로 두 목적을 동일한 조회 패턴으로 처리할 수 있다.
  2. **3단계 인증 수명주기 분리**: 코드 발송(`verified_at = NULL, used_at = NULL`) → 코드 검증 API 통과(`verified_at` 기록) → 최종 회원가입/비밀번호 재설정 API 완료(`used_at` 기록)를 분리해, 검증 없이 최종 API를 호출하거나 이미 사용한 인증을 재사용하는 우회 공격을 차단한다.
  3. **기존 스키마 일관성**: 사용 여부는 `deleted_at`/`revoked_at`/`left_at`과 동일한 nullable timestamp 패턴(`used_at`)으로 통일해 사용 여부 판별과 감사 시각 기록을 동시에 충족한다.
- **대안 비교**: `signup_verification_codes`와 `password_reset_codes`를 2개 테이블로 분리하는 대안도 있으나, 컬럼·검증 로직·만료 처리가 사실상 동일하므로 `purpose` Enum으로 공통화하는 편이 MyBatis Mapper와 서비스 코드 중복을 줄인다.

### ERD-09. 요구사항 확정 정책 반영 (`ai_itineraries.user_prompt` 500자 조정 및 영구 UNIQUE·읽음 시점 확정, 2026-12-10)
- **결정**:
  1. `ai_itineraries.user_prompt` 컬럼 길이를 `varchar(1000)`에서 **`varchar(500)`**으로 조정한다(`AI-09` 추가 수정 요청 최대 500자 확정).
  2. `users.email`과 `users.nickname`의 일반 `UNIQUE` 제약을 그대로 유지하여 **탈퇴(`deleted_at`) 후 동일 이메일 재가입 및 탈퇴 닉네임 재사용을 DB 레벨에서 영구 차단**한다(`AUTH-06`, `USER-04`).
  3. `trip_members.last_read_message_id`는 **채팅방 진입 시점**에 최신 메시지 ID로 갱신하며(`CHAT-16`), `chat_message_places` 집계(공유 장소 모아보기)는 **최근 공유순(`MAX(created_at) DESC`)**으로 정렬한다(`CHAT-09`).
  4. `ai_itineraries.status = 'DRAFT'`는 4번째 저장 시도 차단 후 사용자가 기존 `SAVED` 안을 삭제했을 때 방금 생성한 `DRAFT`를 유실 없이 `SAVED`로 전환할 수 있도록 유지한다(`AI-11`).
- **근거**: 2026-12-10 요구사항 명세서·UI·유스케이스 정합성 검토에서 확정된 경계 조건을 스키마 길이와 DB 제약 해석에 1:1로 일치시켰다.

### ERD-10. `ai_itinerary_places` 삭제 정책(`ON DELETE CASCADE`) 및 `DRAFT` 보관 정책 (2026-12-11)
- **결정**: `ai_itinerary_places.ai_itinerary_id -> ai_itineraries.id` FK에 `ON DELETE CASCADE`를 지정한다. 미보관 `DRAFT` 레코드는 MVP 단계에서 별도 자동 정리 배치를 두지 않는다.
- **근거**: `ai_itineraries`와 `ai_itinerary_places`는 하나의 읽기 전용 추천안 원본으로 생명주기를 함께한다. 기본값 `RESTRICT` 상태에서는 저장 일정 삭제(`AI-15`) 시 자식 행으로 인해 FK 오류가 발생하므로, `ON DELETE CASCADE`로 단일 `DELETE`에서 안전하게 일괄 삭제한다.

### ERD-11. 채팅 참여 경계 밀리초 정밀도(`datetime(3)`) 적용 (2026-12-11)
- **결정**: `trip_members.joined_at`과 `chat_messages.created_at` 컬럼 타입을 `datetime`에서 `datetime(3)`으로 변경한다.
- **근거**. 밀리초 정밀도는 참여·전송 시각을 더 자세히 기록한다. 같은 밀리초의 조회 경계는 ERD-16에서 정한 메시지 ID로 결정한다.

### ERD-12. AI 동시 생성 1건·`SAVED` 최대 3개 경쟁 상태 제어 (`SELECT ... FOR UPDATE`, 2026-12-11)
- **결정**: 스키마 변경 없이 짧은 DB 트랜잭션에서 해당 여행방의 `trips` 행을 `SELECT ... FOR UPDATE`로 잠근 뒤, `ai_call_logs`의 `RUNNING` 존재 여부(`AI-21`) 및 `ai_itineraries`의 `SAVED` 개수(`AI-11`)를 검사·기록·커밋한다. 외부 LLM 호출은 반드시 트랜잭션 밖에서 수행하며, 서버 장애로 종료되지 못한 `RUNNING` 행은 `created_at` 기준 타임아웃(30초)+여유 시간 경과 시 만료로 간주한다.
- **대안 비교**: 초대 테이블의 `pending_guard`처럼 `running_guard` 유니크 컬럼을 추가하는 대안도 있으나, 서버 장애 시 가드 정리 배치가 필요하고 `SAVED` 3개 한도는 여전히 별도 직렬화가 필요하다. 여행방 루트 행 잠금(`FOR UPDATE`)으로 두 경쟁 상태를 동일 패턴으로 일원화한다.

### ERD-13. `places.category` 코드 통일 정책 (`varchar(30)` + Java `enum`, 2026-12-11)
- **결정**: `places.category` 컬럼을 `varchar(100)`에서 `varchar(30)`으로 조정하되 MySQL `ENUM` 대신 `varchar`를 유지하고, 저장값은 영문 대문자 코드(`ATTRACTION`, `CAFE`, `RESTAURANT` 등)로 통일해 백엔드 Java `enum PlaceCategory`로 관리한다. 화면 `"전체"` 필터는 조건 미적용으로 처리하며, TourAPI의 기타 유형(문화시설·쇼핑 등) 수집 포함 여부는 초기 데이터 구축 시점에 확장 코드 추가만으로 유연하게 대응한다.
- **근거**: 카테고리 확장 시 DB `ALTER TABLE` 부담 없이 유연성을 유지하면서도, 애플리케이션 컴파일 단계에서 표기 불일치·오타를 차단해 추후 필요 시 MySQL `ENUM`으로 전환하더라도 데이터 정리 비용을 최소화한다.

### ERD-14. 유형별 필수값 서비스 검증 명문화 및 탈퇴자 관련 `PENDING` 초대 처리 (2026-12-11)
- **결정**:
  1. 조건부 필수값 규칙은 DB `CHECK` 제약을 두지 않고 서비스 계층에서 일괄 검증하되, 구현자 간 불일치를 막기 위해 `schema.dbml` Note와 아래 경계표에 명문화한다.
     - `chat_messages`: `TEXT` → `content` 필수(공백 불가)·`post_id` `NULL` / `POST_SHARE` → `post_id` 필수·`chat_message_places` 1~5행 / `PLACE_SHARE` → `post_id` `NULL`·`chat_message_places` 정확히 1행
     - `trips`: `start_date <= end_date`
     - `trip_plan_places`: `(day_number IS NULL AND visit_order IS NULL)` 또는 `(day_number >= 1 AND visit_order >= 1)`
   - 초대의 `status`와 `pending_guard` 간 일치는 ERD-04의 가상 생성 컬럼으로 DB에서 보장한다.
  2. 탈퇴자 관련 `PENDING` 초대는 기존 초대 상태 3종(`PENDING`/`ACCEPTED`/`REJECTED`)을 변경하지 않고 조회·수락 단계에서 처리한다. 초대 대상이 탈퇴한 경우 보낸 초대 목록에서 제외(탈퇴 계정 로그인 불가로 수락 불가)하고, 초대자가 탈퇴한 경우 여행방이 활성 상태라면 초대는 유효하며 초대자는 `"탈퇴한 사용자"`로 표시한다.

---

### ERD-15. 마지막 멤버 이탈과 초대 수락의 처리 순서 (2026-12-11)

- **결정**. 서버가 초대 수락을 확정하기 전에 같은 방의 마지막 활성 멤버 이탈과 수락이 모두 처리 대기로 등록되면 이탈을 우선한다. 마지막 멤버 이탈을 먼저 처리해 방과 공동 일정을 논리 삭제하고 수락을 거절한다. 수락이 이미 확정됐다면 이탈 시점의 활성 멤버 수를 다시 확인한다.
- **구현 계약**. 서비스는 방별 요청을 선택할 때 대기 중인 이탈과 수락을 같은 기준으로 판정하고, 이탈 우선 규칙을 적용한다. 이탈과 수락은 같은 `trips` 행을 잠근 뒤 방 상태와 활성 멤버를 다시 확인하고, 이탈과 방 삭제 또는 수락과 멤버 등록을 각각 한 트랜잭션에서 처리한다. 행 잠금은 DB 변경을 직렬화하며 이탈 우선순위는 서비스에서 결정한다.

### ERD-16. 참여 시점의 마지막 메시지 ID를 채팅 조회 경계로 사용 (2026-12-11)

- **결정**. `joined_after_message_id`는 이번 참여 직전 해당 방에 커밋된 마지막 메시지 ID다. 최초 생성 또는 메시지가 없는 방에서는 `NULL`이며, 재입장 시 현재 경계로 갱신한다. 활성 멤버의 채팅 내역은 같은 방에서 경계보다 ID가 큰 메시지만 조회한다. 경계가 `NULL`이면 같은 방의 메시지를 모두 조회할 수 있다.
- **구현 계약**. 같은 방의 메시지 저장과 초대 수락은 짧은 트랜잭션에서 같은 `trips` 행을 먼저 잠근다. 메시지 ID 발급과 저장은 잠금 이후에 수행하며, 수락은 잠금 이후 최신 커밋된 마지막 메시지 ID를 읽고 참여 정보를 함께 커밋한다. 채팅 내역, 페이지네이션, 재연결 및 읽지 않은 메시지 집계에 같은 참여 경계를 적용한다. 방 진입 시 갱신하는 `last_read_message_id`는 별도 읽음 위치이며, 과거 공유 장소 모아보기에는 참여 경계를 적용하지 않는다.
- **DB 제약**. `(trip_id, joined_after_message_id)` 복합 FK로 같은 방의 메시지만 참조한다.
- **대안**. 마이크로초 단위 시각도 동일 값이 나올 수 있다. 방별 순번은 순번 발급 로직과 컬럼이 필요해 기존 메시지 ID를 활용한다.

### ERD-17. 이메일 인증 코드 발급 건별 검증 실패 횟수 (2026-12-16)

- **저장 단위**. `email_verification_codes.failed_attempts`에 발급 건별 오입력 횟수를 저장한다. 새 행은 0부터 시작하며 이전 발급 건의 횟수는 보존한다. 서버 재시작과 다중 인스턴스에서도 같은 제한을 적용한다.
- **동시성**. 동일한 이메일·목적의 최신 행을 `created_at DESC, id DESC` 순으로 잠금 조회한다. 유효한 미사용 코드의 해시가 불일치하면 실패 횟수를 1 증가시킨다. 5번째 오입력부터 해당 발급 건의 검증을 차단한다. 검증 트랜잭션을 커밋한 뒤 서비스에서 오류 응답을 만들므로 오입력 횟수가 롤백되지 않는다.
- **기존 DB 반영**. 신규 DB에는 서버의 `schema.sql`을 적용한다. 기존 DB는 애플리케이션 갱신 전에 아래 조회로 컬럼 유무를 확인하고, 컬럼이 없을 때만 `ALTER TABLE`을 한 번 실행한다. 기존 행은 실패 횟수 0으로 시작한다.

```sql
SHOW COLUMNS FROM email_verification_codes LIKE 'failed_attempts';
```

```sql
ALTER TABLE email_verification_codes
    ADD COLUMN failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER purpose;
```

---

### ERD-18. 피드 여행 코스 보존 (2026-12-23)

- **선택 이유** · 사진은 최대 5장이고 업로드 순서와 방문 순서가 다를 수 있다. 여행방을 실시간 참조하면 동행의 일정 수정이나 방 삭제가 이미 공개한 개인 글에 영향을 준다. FEED가 `post_course_places`에 게시 시점의 순서를 별도로 저장한다. 게시물당 코스는 최대 하나이므로 별도 상위 테이블은 두지 않는다.
- **저장 범위** · 게시물 ID, 원본 DAY 번호, 제외 후 1부터 매긴 방문 순서, 장소 ID만 보존한다. 예를 들어 DAY 2의 A→B→C에서 B를 제외하면 (2, 1, A), (2, 2, C)가 남는다. 장소명·카테고리는 조회 시 `places`의 현재 값을 사용한다. 원본 여행방과 FK를 맺지 않는다.
- **조회와 보존** · 코스 행이 없으면 미첨부다. 삭제·탈퇴 시 게시물의 가시성 조건으로 코스 조회도 차단한다. 본문 수정은 코스에 영향을 주지 않는다. ERD-03·06의 사진 태그 및 채팅 공유 기준은 유지한다.
- **기존 DB 반영** · 후속 서버 PR에서 실행용 `schema.sql`에 아래 정의를 동기화한다. 기존 DB에서는 배포 전 테이블 유무와 정의를 확인하고 없을 때만 생성한다. 기존 글은 코스 없이 유지하므로 데이터 이관이 필요 없다. 테이블을 먼저 추가하고 서버, 클라이언트 순으로 반영한다.

```sql
CREATE TABLE IF NOT EXISTS post_course_places (
    post_id     BIGINT NOT NULL,
    day_number  INT NOT NULL,
    visit_order INT NOT NULL,
    place_id    BIGINT NOT NULL,
    PRIMARY KEY (post_id, day_number, visit_order),
    UNIQUE KEY uk_post_course_places_post_place (post_id, place_id),
    CONSTRAINT fk_post_course_places_post FOREIGN KEY (post_id) REFERENCES posts (id),
    CONSTRAINT fk_post_course_places_place FOREIGN KEY (place_id) REFERENCES places (id)
) ENGINE=InnoDB;
```

## 3. DB 제약조건 vs 서비스 계층 검증 경계

| 구분 | DB에서 보장 (제약조건 및 생성 컬럼) | 서비스 계층(트랜잭션)에서 검증 |
| --- | --- | --- |
| **회원·인증·공지** | `users.email`/`nickname` 영구 UNIQUE, `refresh_tokens.token_hash` UNIQUE | 비밀번호 최소 8자·해시 검증, 탈퇴 시 현재 비밀번호 재입력 확인·탈퇴 계정 로그인 및 재사용 차단, 프로필 사진(`jpg/jpeg/png/webp`·5MB·삭제 시 `NULL` 복귀), `ADMIN` 공지 쓰기 권한, SMTP 6자리 이메일 인증 코드 중복 선검사·목적(`SIGNUP`/`PASSWORD_RESET`)·5분 만료·60초 쿨타임·5회 오입력 차단·인증 완료(`verified_at`)·1회 사용(`used_at`) 검증, 탈퇴 시 4개 도메인 연쇄 논리 처리 |
| **장소·피드** | `places(external_provider, external_id)` UNIQUE, `post_images.place_id` NOT NULL, `post_images(post_id, sort_order)` UNIQUE, `post_likes`/`place_bookmarks` 복합 PK | TourAPI 6개 필수 필드 정제·`places.category` 영문 코드 통일(Java `enum PlaceCategory`: `ATTRACTION`/`CAFE`/`RESTAURANT` 등), 이미지 1~5장·형식·5MB 검증, `is_ai_generated=false`일 때 `author_id` 필수, 게시물 본문만 수정 허용, 논리 삭제 필터링 |
| **피드 여행 코스** | 게시물·DAY·순서 PK, 게시물·장소 UNIQUE, 게시물과 장소 FK | 활성 멤버십·버전 확인, 단일 방 DAY 소속·양수·원본 순서 검증, 제외 후 연속 순번 부여, 게시 후 불변 |
| **여행방·초대·채팅** | `trip_members(trip_id, user_id)` UNIQUE, `trip_invitations.pending_guard` 가상 생성 컬럼 및 `UNIQUE(trip_id, invitee_user_id, pending_guard)`, `chat_messages(trip_id, id)` UNIQUE 및 복합 FK, `joined_at`/`chat_messages.created_at` `datetime(3)` | `start_date <= end_date`·기간 변경 낙관적 락(409), 초대 권한 검증, 자기 자신·활성 멤버 초대 차단, 대상자 본인 응답·대기 상태 전이 검증·수락 멱등성, 동시에 대기 중인 마지막 이탈 우선·방 삭제 후 수락 차단, 탈퇴자 관련 `PENDING` 초대 조회/표시 처리(대상 탈퇴 시 보낸 목록 제외·초대자 탈퇴 시 활성 방 유효/"탈퇴한 사용자" 표시), `chat_messages` 유형별 필수값(`TEXT`: `content` 필수·`post_id` NULL / `POST_SHARE`: `post_id` 필수·스냅샷 1~5행 / `PLACE_SHARE`: `post_id` NULL·스냅샷 1행), `joined_after_message_id` 기준 채팅 조회·방 진입 시 읽음 갱신·공유 장소 최근 공유순 조회 |
| **공동 일정·AI** | `trip_plan_places(trip_id, place_id)` UNIQUE, `ai_itinerary_places(ai_itinerary_id, place_id)` UNIQUE, `ai_itinerary_places.ai_itinerary_id` `ON DELETE CASCADE`, `places.id` FK | `day_number`와 `visit_order`의 동시 NULL/양수 정합성 및 `1..total_days` 범위, `trips.planning_version` 낙관적 락(HTTP 409), `trips` 행 `SELECT ... FOR UPDATE` 기반 동시 생성 1건(타임아웃 30초+여유 경과 `RUNNING` 만료 간주) 및 `SAVED` 최대 3개 한도(`DRAFT` 재저장 유지·MVP 미정리), `user_prompt` 최대 500자·`title` 최대 100자, Spring AI 읽기 전용 Tool 권한 검증, 회원별 분당 5/일 20 호출 상한 |
