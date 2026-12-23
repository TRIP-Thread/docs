# TRIP Thread · REST API 명세서 (P0)

> **기준일**: 2026-12-11 · **버전**: v1.0 (P0 MVP 기준선)  
> **기반 SSOT**: [요구사항 명세서 v1.1](../../plan/02-specs/TRIP_Thread_요구사항_명세서.md) · [비즈니스 정책서](../../plan/02-specs/TRIP_Thread_비즈니스_정책서.md) · [논리적 ERD 설계서 v1.2](../database/논리적_ERD_설계서.md) · [API 및 DTO 규격](../conventions/api-convention.md) · [예외 처리 및 에러 코드](../conventions/error-handling.md)

---

## 1. 공통 규칙 요약

- **Base URL**: `/api/v1`
- **성공 응답**: `ApiResponse<T>` (`{ success: true, data, timestamp }`) — 삭제·로그아웃·해제 포함 `200 OK` (`data: null`), 신규 리소스 생성은 `201 Created`
- **실패 응답**: `ErrorResponse` (`{ success: false, code, message, errors?, details?, timestamp }`)
- **인증 헤더**: `Authorization: Bearer {accessToken}` _(Refresh Token은 `HttpOnly` 쿠키 `refreshToken` 사용)_
- **시간 포맷** · 날짜는 `YYYY-MM-DD`, 시각은 ISO-8601 KST(`+09:00`). 채팅 메시지의 `createdAt`은 밀리초 단위, 공유 장소의 `lastSharedAt`은 초 단위.
- **오프셋 페이징**: `page=0`(0-based), `size=20`(최대 50) → `PageResponse<T>`

---

## 2. 문서 구성 (`docs/api/`)

| 문서                                         | 포함 도메인                                                                              | 엔드포인트 수 |  담당  |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- | :-----------: | :----: |
| [auth-user-notice.md](./auth-user-notice.md) | `AUTH` (회원·인증) · `USER` (프로필·검색·탈퇴) · `NOTICE` (공지사항)                     |      22       | 배형준 |
| [place-feed.md](./place-feed.md)             | `PLACE` (장소 탐색·상세·요약·저장) · `FEED` (피드·좋아요) · `BOOT` (초기 구축 운영 규격) |  13 (+운영)   | 배형준 |
| [ai-itinerary.md](./ai-itinerary.md)         | `AI` (추천 일정 생성·재생성·저장·조회·삭제) + 유진 `apply-ai` 연동 계약                  |       6       | 배형준 |
| [trip-invitation.md](./trip-invitation.md)   | `TRIP` (여행방·기간, 요구사항 `ROOM`) · `INV` (수락형 초대)                              |      10       | 양유진 |
| [chat-stomp.md](./chat-stomp.md)             | `CHAT` (채팅 내역·읽음·공유·공유 장소 모아보기 및 WebSocket/STOMP)                       |   4 (REST)    | 양유진 |
| [plan.md](./plan.md)                         | `PLAN` (공동 일정 조회·장소 관리·방문 순서·낙관적 락) · `AI` (추천 일정 적용)            |       6       | 양유진 |

---

## 3. 배형준 담당 P0 엔드포인트 전체 인덱스 (총 41개)

### 3.1 AUTH (9개) — [상세 보기](./auth-user-notice.md#1-auth-도메인-회원인증)

|  #  | Method | Path                                      | 요약                                |     권한     | 요구사항             |
| :-: | :----: | ----------------------------------------- | ----------------------------------- | :----------: | -------------------- |
|  1  | `GET`  | `/api/v1/auth/check-email`                | 이메일 중복 확인 (탈퇴 계정 포함)   |    Public    | `AUTH-01`, `07`      |
|  2  | `GET`  | `/api/v1/auth/check-nickname`             | 닉네임 중복 확인 (탈퇴 계정 포함)   |    Public    | `AUTH-01`, `USER-04` |
|  3  | `POST` | `/api/v1/auth/email-verifications`        | SMTP 6자리 이메일 인증 코드 발송    |    Public    | `AUTH-05`, `07`      |
|  4  | `POST` | `/api/v1/auth/email-verifications/verify` | 6자리 이메일 인증 코드 검증         |    Public    | `AUTH-05`, `07`      |
|  5  | `POST` | `/api/v1/auth/signup`                     | 회원가입                            |    Public    | `AUTH-01`, `07`      |
|  6  | `POST` | `/api/v1/auth/login`                      | 로그인 (Access Body + Refresh 쿠키) |    Public    | `AUTH-02`            |
|  7  | `POST` | `/api/v1/auth/reissue`                    | 토큰 재발급 (Refresh Rotation)      | Public(쿠키) | `AUTH-02`, `04`      |
|  8  | `POST` | `/api/v1/auth/logout`                     | 로그아웃 (Refresh 즉시 무효화)      |     Auth     | `AUTH-03`            |
|  9  | `POST` | `/api/v1/auth/password-reset`             | 비밀번호 재설정                     |    Public    | `AUTH-05`            |

### 3.2 USER (8개) — [상세 보기](./auth-user-notice.md#2-user-도메인-프로필검색탈퇴)

|  #  |  Method  | Path                             | 요약                                          | 권한 | 요구사항            |
| :-: | :------: | -------------------------------- | --------------------------------------------- | :--: | ------------------- |
| 10  |  `GET`   | `/api/v1/users/me`               | 내 프로필 조회 (마이페이지)                   | Auth | `USER-03`           |
| 11  |  `GET`   | `/api/v1/users/search`           | 닉네임 기반 활성 회원 검색 _(유진 초대 연동)_ | Auth | `USER-01`, `INV-01` |
| 12  |  `GET`   | `/api/v1/users/{userId}`         | 작성자 프로필 조회                            | Auth | `USER-02`           |
| 13  |  `GET`   | `/api/v1/users/{userId}/posts`   | 작성자(또는 내) 게시물 목록 조회              | Auth | `USER-02`, `03`     |
| 14  | `PATCH`  | `/api/v1/users/me/nickname`      | 본인 닉네임 수정                              | Auth | `USER-04`           |
| 15  | `PATCH`  | `/api/v1/users/me/profile-image` | 본인 프로필 사진 변경 (`multipart`)           | Auth | `USER-05`           |
| 16  | `DELETE` | `/api/v1/users/me/profile-image` | 본인 프로필 사진 삭제 (기본 이미지 복귀)      | Auth | `USER-05`           |
| 17  |  `POST`  | `/api/v1/users/me/withdraw`      | 회원 탈퇴 (현재 비밀번호 확인 + 논리 삭제)    | Auth | `AUTH-06`           |

### 3.3 NOTICE (5개) — [상세 보기](./auth-user-notice.md#3-notice-도메인-공지사항)

|  #  |  Method  | Path                         | 요약                        |  권한   | 요구사항    |
| :-: | :------: | ---------------------------- | --------------------------- | :-----: | ----------- |
| 18  |  `GET`   | `/api/v1/notices`            | 공지사항 목록 조회 (최신순) | Public  | `NOTICE-01` |
| 19  |  `GET`   | `/api/v1/notices/{noticeId}` | 공지사항 상세 조회          | Public  | `NOTICE-01` |
| 20  |  `POST`  | `/api/v1/notices`            | 공지사항 작성               | `ADMIN` | `NOTICE-02` |
| 21  | `PATCH`  | `/api/v1/notices/{noticeId}` | 공지사항 수정               | `ADMIN` | `NOTICE-02` |
| 22  | `DELETE` | `/api/v1/notices/{noticeId}` | 공지사항 삭제               | `ADMIN` | `NOTICE-02` |

### 3.4 PLACE (6개) — [상세 보기](./place-feed.md#1-place-도메인-장소-탐색상세요약저장)

|  #  |  Method  | Path                                 | 요약                                          | 권한 | 요구사항              |
| :-: | :------: | ------------------------------------ | --------------------------------------------- | :--: | --------------------- |
| 23  |  `GET`   | `/api/v1/places`                     | 장소 목록·검색·카테고리 4종 필터              | Auth | `PLACE-04`            |
| 24  |  `GET`   | `/api/v1/places/{placeId}`           | 장소 상세 (+좌표·AI 요약 캐시·저장 여부)      | Auth | `PLACE-05`, `06`      |
| 25  |  `GET`   | `/api/v1/places/{placeId}/posts`     | 장소 관련 피드 목록 (게시물 중복 제거)        | Auth | `PLACE-07`            |
| 26  |  `POST`  | `/api/v1/places/{placeId}/bookmark`  | 개인 장소 저장                                | Auth | `PLACE-10`            |
| 27  | `DELETE` | `/api/v1/places/{placeId}/bookmark`  | 개인 장소 저장 해제                           | Auth | `PLACE-10`            |
| 28  |  `GET`   | `/api/v1/users/me/bookmarked-places` | 마이페이지 내 저장 장소 목록 (일정 배지 없음) | Auth | `PLACE-10`, `USER-03` |

### 3.5 FEED (7개) — [상세 보기](./place-feed.md#2-feed-도메인-여행-피드좋아요)

|  #  |  Method  | Path                          | 요약                                               |    권한    | 요구사항                   |
| :-: | :------: | ----------------------------- | -------------------------------------------------- | :--------: | -------------------------- |
| 29  |  `GET`   | `/api/v1/posts`               | 홈 피드 목록 (일반 + AI 초기 피드 최신순)          |    Auth    | `FEED-01`, `10`, `18`      |
| 30  |  `GET`   | `/api/v1/posts/{postId}`      | 게시물 단건 상세 조회                              |    Auth    | `FEED-20`, `10`, `18`      |
| 31  |  `POST`  | `/api/v1/posts`               | 게시물 작성 (`multipart` 이미지 1~5장 + 장소 필수) |    Auth    | `FEED-03`~`09`, `16`, `17` |
| 32  | `PATCH`  | `/api/v1/posts/{postId}`      | 게시물 본문만 수정 (이미지·장소 변경 불가)         | Auth(본인) | `FEED-19`                  |
| 33  | `DELETE` | `/api/v1/posts/{postId}`      | 게시물 논리 삭제 (공유 장소 스냅샷 보존)           | Auth(본인) | `FEED-13`, `14`, `17`      |
| 34  |  `POST`  | `/api/v1/posts/{postId}/like` | 게시물 좋아요 등록                                 |    Auth    | `FEED-12`                  |
| 35  | `DELETE` | `/api/v1/posts/{postId}/like` | 게시물 좋아요 취소                                 |    Auth    | `FEED-12`                  |

### 3.6 AI (6개) — [상세 보기](./ai-itinerary.md#1-ai-도메인-ai-추천-일정-생성재생성저장삭제)

|  #  |  Method  | Path                                                               | 요약                                             |    권한    | 요구사항                  |
| :-: | :------: | ------------------------------------------------------------------ | ------------------------------------------------ | :--------: | ------------------------- |
| 36  |  `POST`  | `/api/v1/trips/{tripId}/ai-itineraries/generate`                   | AI 추천 일정 신규 생성 (`DRAFT`)                 | Auth(멤버) | `AI-01`~`07`, `20`, `21`  |
| 37  |  `POST`  | `/api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}/regenerate` | 추가 요청(`userPrompt`) 기반 재생성 (새 `DRAFT`) | Auth(멤버) | `AI-08`, `09`, `20`, `21` |
| 38  |  `POST`  | `/api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}/save`       | `DRAFT` → `SAVED` 보관 전환 (방별 최대 3개)      | Auth(멤버) | `AI-10`, `11`             |
| 39  |  `GET`   | `/api/v1/trips/{tripId}/ai-itineraries`                            | 여행방 저장(`SAVED`) AI 일정 목록 조회           | Auth(멤버) | `AI-13`                   |
| 40  |  `GET`   | `/api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}`            | AI 추천 일정 단건 상세 조회 (읽기 전용)          | Auth(멤버) | `AI-07`, `08`, `14`       |
| 41  | `DELETE` | `/api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}`            | 저장된 AI 일정 삭제                              | Auth(멤버) | `AI-15`                   |

---

## 4. 양유진 담당 P0 엔드포인트 인덱스 (총 20개)

### 4.1 여행방 (5개) — [상세 보기](./trip-invitation.md#1-여행방)

|  #  |  Method  | Path                                | 요약                                          |      권한       | 요구사항                                               |
| :-: | :------: | ----------------------------------- | --------------------------------------------- | :-------------: | ------------------------------------------------------ |
| 42  |  `GET`   | `/api/v1/trips`                     | 내 여행방 목록 및 최근 메시지·미확인 수 조회  |      Auth       | `ROOM-01`, `ROOM-04`, `CHAT-01`, `CHAT-16`, `PLACE-09` |
| 43  |  `POST`  | `/api/v1/trips`                     | 여행방 생성 및 생성자 멤버 등록               |      Auth       | `ROOM-02`~`ROOM-04`                                    |
| 44  |  `GET`   | `/api/v1/trips/{tripId}`            | 여행방 상세·활성 멤버·대기 초대 조회          | Auth(활성 멤버) | `ROOM-05`~`ROOM-07`                                    |
| 45  | `PATCH`  | `/api/v1/trips/{tripId}/period`     | 여행 기간 변경 및 초과 DAY 장소의 후보지 이동 | Auth(활성 멤버) | `ROOM-06`, `ROOM-10`, `PLAN-02`, `PLAN-15`~`PLAN-17`   |
| 46  | `DELETE` | `/api/v1/trips/{tripId}/members/me` | 여행방 나가기 및 마지막 멤버 이탈 처리        | Auth(활성 멤버) | `ROOM-08`, `ROOM-09`, `CHAT-04`                        |

### 4.2 초대 (5개) — [상세 보기](./trip-invitation.md#2-초대)

|  #  | Method | Path                                        | 요약                                    |       권한        | 요구사항                      |
| :-: | :----: | ------------------------------------------- | --------------------------------------- | :---------------: | ----------------------------- |
| 47  | `POST` | `/api/v1/trips/{tripId}/invitations`        | 초대 발송 및 거절 후 재초대             |  Auth(활성 멤버)  | `INV-01`~`INV-03`, `INV-09`   |
| 48  | `GET`  | `/api/v1/invitations/received`              | 내 받은 대기 초대 목록 조회             |  Auth(받은 본인)  | `INV-04`                      |
| 49  | `GET`  | `/api/v1/invitations/sent`                  | 내 보낸 초대 목록 및 상태 조회          |  Auth(보낸 본인)  | `INV-07`, `INV-09`            |
| 50  | `POST` | `/api/v1/invitations/{invitationId}/accept` | 초대 수락·멤버 등록·채팅 조회 경계 기록 | Auth(초대 대상자) | `INV-05`, `INV-08`, `ROOM-09` |
| 51  | `POST` | `/api/v1/invitations/{invitationId}/reject` | 초대 거절                               | Auth(초대 대상자) | `INV-06`, `INV-08`            |

### 4.3 공동 일정·AI 적용 (6개) — [상세 보기](./plan.md)

|  #  | Method  | Path                                                  | 요약                                                          |      권한       | 요구사항                                   |
| :-: | :-----: | ----------------------------------------------------- | ------------------------------------------------------------- | :-------------: | ------------------------------------------ |
| 52  |  `GET`  | `/api/v1/trips/{tripId}/plan`                         | 공동 일정 조회 (여행 기간·후보지·DAY별 장소·버전)             | Auth(활성 멤버) | `PLAN-01`~`PLAN-02`                        |
| 53  | `POST`  | `/api/v1/trips/{tripId}/plan/places`                  | 후보지 또는 지정 DAY에 장소 추가                              | Auth(활성 멤버) | `PLAN-03`~`PLAN-05`, `CHAT-12`, `PLACE-09` |
| 54  | `PATCH` | `/api/v1/trips/{tripId}/plan/places/{placeId}`        | 후보지와 DAY 간 또는 DAY 간 장소 이동                         | Auth(활성 멤버) | `PLAN-06`~`PLAN-08`                        |
| 55  | `POST`  | `/api/v1/trips/{tripId}/plan/places/{placeId}/remove` | 후보지 장소는 등록 해제, DAY 장소는 후보지로 복귀             | Auth(활성 멤버) | `PLAN-08`~`PLAN-09`, `CHAT-13`             |
| 56  | `PATCH` | `/api/v1/trips/{tripId}/plan/days/{dayNumber}/order`  | 지정 DAY의 방문 순서 변경                                     | Auth(활성 멤버) | `PLAN-10`                                  |
| 57  | `POST`  | `/api/v1/trips/{tripId}/plan/apply-ai`                | AI 추천 일정으로 DAY 배치 교체 및 초과 DAY 장소의 후보지 이동 | Auth(활성 멤버) | `AI-16`~`AI-19`                            |

공동 일정 변경 API에는 `expectedVersion`이 필요하며, 버전이 다르면 `409 PLAN_VERSION_CONFLICT`를 반환한다 (`PLAN-15`~`PLAN-17`).

### 4.4 채팅·공유 (REST 4개) — [상세 보기](./chat-stomp.md#2-rest)

|  #  | Method | Path                                    | 요약                                                           |      권한       | 요구사항                                                         |
| :-: | :----: | --------------------------------------- | -------------------------------------------------------------- | :-------------: | ---------------------------------------------------------------- |
| 58  | `GET`  | `/api/v1/trips/{tripId}/messages`       | 현재 참여 경계 이후 채팅 내역 조회 (커서 페이징)               | Auth(활성 멤버) | `CHAT-02`, `CHAT-05`, `CHAT-08`, `CHAT-11`, `CHAT-14`, `CHAT-17` |
| 59  | `POST` | `/api/v1/trips/{tripId}/messages/read`  | 채팅방 진입 시 최신 조회 가능 메시지까지 읽음 처리             | Auth(활성 멤버) | `CHAT-16`                                                        |
| 60  | `POST` | `/api/v1/trips/{tripId}/messages/share` | 장소·게시물을 공유하고 공유 시점의 장소 참조 저장              | Auth(활성 멤버) | `CHAT-06`~`CHAT-08`, `PLACE-08`, `FEED-14`~`FEED-15`             |
| 61  | `GET`  | `/api/v1/trips/{tripId}/shared-places`  | 수락 전 공유 장소까지 포함해 장소별 중복 제거·최근 공유순 조회 | Auth(활성 멤버) | `CHAT-09`~`CHAT-14`                                              |

채팅방 목록은 [여행방 목록 API](./trip-invitation.md#11-get-trips)를 재사용한다. 실시간 텍스트 전송과 메시지 구독은 [WebSocket 및 STOMP 규격](./chat-stomp.md#4-websocket-및-stomp)을 따른다.

## 5. P1 공동 일정 확장

활성 멤버는 [DAY 자동차 경로 조회](./plan.md#day-자동차-경로-조회--plan-19)에서 `GET /api/v1/trips/{tripId}/plan/days/{dayNumber}/route?expectedVersion=7`로 해당 일정 버전의 구간별 도로 좌표와 예상 이동 정보를 받는다.
