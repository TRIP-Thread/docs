# TRIP Thread · API 및 DTO 규격 (API Convention)

> **기준일**: 2026-12-11 · **상태**: 확정 *(유진 님과 공유 후 교차 도메인 세부 필드만 최종 동기화)*  
> **연관 문서**: [프로젝트 폴더 및 패키지 구조](./project-structure.md) · [Backend 코딩 컨벤션](./backend-convention.md) · [공통 응답 및 예외 처리 규격](./error-handling.md) · [논리적 ERD 설계서](../database/논리적_ERD_설계서.md)

---

## 1. REST API URL 및 HTTP 메서드 규약

### 1.1 URL 설계 규칙

| 항목 | 규칙 | 좋은 예 | 피해야 할 예 |
| --- | --- | --- | --- |
| 버전 프리픽스 | 모든 API는 `/api/v1`으로 시작 | `/api/v1/places` | `/places`, `/api/places` |
| 리소스명 | 영문 소문자 **복수명사** + `kebab-case` | `/api/v1/ai-itineraries` | `/api/v1/aiItineraries`, `/api/v1/place` |
| 경로 변수 | `{도메인Id}` (`camelCase`) | `/api/v1/trips/{tripId}` | `/api/v1/trips/{id}`, `/api/v1/trips/{trip_id}` |
| 계층 표현 | 상위 리소스 하위 소속만 2~3단계까지 중첩 | `/api/v1/trips/{tripId}/plan/places` | `/api/v1/users/{u}/trips/{t}/days/{d}/places/{p}` |
| 동사 사용 | CRUD 리소스 경로에 동사 금지 | `DELETE /api/v1/posts/{postId}` | `POST /api/v1/posts/{postId}/delete` |
| 예외 액션 경로 | 상태 전이·비-CRUD 행위만 `POST` 하위 동사 허용 | `POST /api/v1/invitations/{invitationId}/accept`<br>`POST /api/v1/trips/{tripId}/ai-itineraries/generate` | `PATCH /api/v1/invitations/{invitationId}?action=accept` |
| 본인 리소스 | 로그인 사용자 본인 경로는 `/me` 사용 | `GET /api/v1/users/me`<br>`PATCH /api/v1/users/me/nickname` | `GET /api/v1/users/{userId}` *(본인 전용 설정)* |

### 1.2 HTTP 메서드 및 상태 코드 정책

| HTTP 메서드 | 용도 | 성공 상태 코드 |
| --- | --- | --- |
| `GET` | 리소스 조회 (목록·단건·검색·중복 확인) | `200 OK` |
| `POST` | 신규 리소스 생성 | `201 Created` |
| `POST` | 상태 전이·인증·액션(로그인, 로그아웃, 인증 코드 검증, 초대 수락/거절, AI 적용 등) | `200 OK` *(새 리소스 생성 동반 시 `201 Created`)* |
| `PATCH` | 부분 수정 (닉네임, 게시물 본문, 여행 기간, 일정 이동·순서, AI 제목 등) | `200 OK` |
| `PUT` | 리소스 전체 교체 (필요한 경우에만 제한적 사용) | `200 OK` |
| `DELETE` | 리소스 삭제, 논리 삭제, 여행방 나가기, 좋아요·북마크 해제 등 | **`200 OK`** (`data: null`) *(좋아요·북마크 해제·프로필 이미지 삭제 등 UI 상태 동기화가 필요한 경우 개별 API 명세에 따라 변경된 상태 DTO 반환)* |

> **삭제 응답을 `204 No Content` 대신 `200 OK` (`data: null`)로 통일한 이유**  
> 프론트엔드 Axios 인터셉터와 API 모듈에서 모든 성공 응답을 동일한 `ApiResponse` JSON 구조(`{ success: true, data, timestamp }`)로 일관되게 파싱할 수 있어 빈 바디 분기 처리 실수를 줄입니다.

---

## 2. 공통 성공 응답 포맷 (`ApiResponse<T>`)

모든 성공 응답은 `global/response/ApiResponse.java`로 감싸 반환합니다. 실패 응답(`ErrorResponse`)은 [error-handling.md](./error-handling.md)를 따릅니다.

```java
public record ApiResponse<T>(
        boolean success,
        T data,
        OffsetDateTime timestamp
) {
    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(true, data, OffsetDateTime.now(ZoneId.of("Asia/Seoul")));
    }

    public static ApiResponse<Void> ok() {
        return new ApiResponse<>(true, null, OffsetDateTime.now(ZoneId.of("Asia/Seoul")));
    }
}
```

### 응답 JSON 예시

```json
// 1) 단건 조회 / 생성 (200 OK 또는 201 Created)
{
  "success": true,
  "data": {
    "placeId": 12,
    "name": "협재해수욕장",
    "category": "ATTRACTION"
  },
  "timestamp": "2026-12-11T17:30:00+09:00"
}
```

```json
// 2) 반환 데이터 없는 삭제·로그아웃·여행방 나가기 (200 OK)
{
  "success": true,
  "data": null,
  "timestamp": "2026-12-11T17:30:00+09:00"
}
```

---

## 3. 목록 조회 페이징 규격

TRIP Thread는 화면 특성에 따라 **오프셋 페이징**과 **커서 페이징** 2종을 구분해 사용합니다.

### 3.1 오프셋 페이징 (`PageResponse<T>`) — 일반 목록

- **적용 대상**: 공지사항 목록, 장소 검색, 피드 목록, 장소 관련 피드, 작성자 게시물 목록, 내 저장 장소 목록
- **Query Parameter**:
  - `page`: **0부터 시작** (`0-based`, 기본값 `0`, 음수 입력 시 `400`)
  - `size`: 페이지당 항목 수 (기본값 `20`, 서버 최대 상한 `50`)
- **MyBatis SQL 계산**: `LIMIT #{size} OFFSET #{offset}` (`offset = page * size`)

```java
public record PageResponse<T>(
        List<T> items,
        int page,
        int size,
        long totalElements,
        int totalPages,
        boolean hasNext
) {
}
```

```json
{
  "success": true,
  "data": {
    "items": [
      { "noticeId": 15, "title": "서비스 오픈 안내", "createdAt": "2026-12-11T10:00:00+09:00" }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 42,
    "totalPages": 3,
    "hasNext": true
  },
  "timestamp": "2026-12-11T17:30:00+09:00"
}
```

### 3.2 커서 페이징 (`CursorResponse<T>`) — 실시간 채팅 내역

- **적용 대상**: 여행방 실시간 채팅 메시지 내역(`chat_messages`) — 실시간 삽입 중 오프셋 밀림(중복·누락) 방지
- **Query Parameter**:
  - `beforeMessageId`: 이전 페이지의 가장 오래된 `messageId` (최초 조회 시 생략)
  - `size`: 기본값 `30`, 최대 `50`
  - **참여 경계 강제**: 서버는 항상 `trip_members.joined_after_message_id` 초과 메시지만 조회합니다.

```java
public record CursorResponse<T>(
        List<T> items,
        Long nextCursor,
        boolean hasNext
) {
}
```

---

## 4. 인증, JWT 및 쿠키·CORS 계약

### 4.1 토큰 전달 및 저장 정책

| 토큰 | 발급 방식 | 클라이언트 전송 방식 | 서버 저장 | 권장 만료 |
| --- | --- | --- | --- | --- |
| **Access Token** | 로그인·재발급 응답 JSON Body (`accessToken`) | HTTP 헤더 `Authorization: Bearer {accessToken}` | Stateless (DB 미저장) | **30분** |
| **Refresh Token** | 서버 `Set-Cookie` (**`HttpOnly` 쿠키**) | `/api/v1/auth/reissue`, `/api/v1/auth/logout` 호출 시 브라우저 자동 전송 | `refresh_tokens` 테이블에 **SHA-256 해시** 저장 | **14일** |

**`Set-Cookie` 속성 기준**
- `Name`: `refreshToken`
- `HttpOnly`: `true` *(JavaScript 접근 차단 — XSS 방어)*
- `Path`: `/api/v1/auth` *(인증 경로 외 불필요한 쿠키 전송 최소화)*
- `SameSite`: `Lax` *(로컬 HTTP/일반 도메인 호환; 프론트·백엔드 도메인이 완전히 다른 크로스 사이트 HTTPS 배포 시 `None` + `Secure=true` 프로파일 전환)*
- `Secure`: 로컬(`local`) `false` / 운영 HTTPS(`prod`) `true` *(설정값 프로파일 분리)*

### 4.2 토큰 회전(Rotation) 및 즉시 무효화

- **재발급 (`POST /api/v1/auth/reissue`)**: 쿠키의 `refreshToken` 해시를 DB에서 조회해 유효(`revoked_at IS NULL` & 미만료) & 활성 회원(`users.deleted_at IS NULL`)인지 검증한 뒤, 기존 Refresh Token에 `revoked_at`을 기록하고 새 Access + 새 Refresh Token을 발급합니다.
- **로그아웃 (`POST /api/v1/auth/logout`)**: 현재 Refresh Token의 `revoked_at`을 기록하고 `Set-Cookie: refreshToken=; Max-Age=0; Path=/api/v1/auth; HttpOnly`로 쿠키를 즉시 만료시킵니다.
- **회원 탈퇴 (`POST /api/v1/users/me/withdraw`)**: 현재 비밀번호 재입력 본인 확인 후 해당 회원의 모든 활성 Refresh Token을 일괄 `revoked_at` 처리하고 쿠키를 만료시킵니다.

### 4.3 WebSocket / STOMP 인증 (채팅 연동)

- 클라이언트는 STOMP `CONNECT` 프레임 헤더에 `Authorization: Bearer {accessToken}`을 전달합니다.
- 서버 `ChannelInterceptor`는 `CONNECT` / `SUBSCRIBE` / `SEND` 단계에서 JWT 유효성 및 해당 `tripId`의 활성 멤버십(`trip_members.left_at IS NULL`)을 검증하고, 클라이언트가 보낸 `senderId`를 신뢰하지 않습니다.

### 4.4 CORS 및 비회원 허용 경로

- **CORS**: `HttpOnly` 쿠키 전송을 위해 백엔드에서 `allowCredentials(true)` + 명시적 Origin 목록(`http://localhost:5173` 등, `*` 금지)을 설정하고, 프론트 Axios는 `withCredentials: true`를 적용합니다.
- **비회원 허용(Public) 경로** ([비즈니스 정책서 §2.1](../../plan/02-specs/TRIP_Thread_비즈니스_정책서.md)):
  - `POST /api/v1/auth/email-verifications/**` (회원가입·비밀번호 재설정 인증 코드 발송·검증)
  - `GET /api/v1/auth/check-email`, `GET /api/v1/auth/check-nickname`
  - `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/reissue`, `POST /api/v1/auth/password-reset`
  - `GET /api/v1/notices`, `GET /api/v1/notices/{noticeId}`
  - 그 외 모든 `/api/v1/**` API는 인증 필수(비인증 시 `401 Unauthorized`).

---

## 5. DTO, 데이터 타입 및 파일 업로드 규격

### 5.1 JSON 필드 규칙

- **키 네이밍**: `camelCase` (`placeId`, `createdAt`, `isAiGenerated`, `planningVersion`)
- **ID 필드명**: 모호한 `id` 대신 **`{도메인}Id`** 명시 (`userId`, `placeId`, `postId`, `tripId`, `noticeId`, `invitationId`, `messageId`, `aiItineraryId`)
- **`boolean` 필드명**: Jackson 직렬화 일관성을 위해 `is*` 또는 `has*` 규칙 통일 (Java `record`에서는 필드명이 그대로 JSON 키로 직렬화되므로 `boolean liked`, `boolean bookmarked`, `boolean aiGenerated` 또는 `boolean isLiked` 중 하나를 일관 적용 — **권장: `record` 필드명은 `is` 생략 없는 명확한 형용사/명사 `bookmarked`, `liked`, `aiGenerated`, `hasNext`** → Jackson의 getter 규칙과 충돌 없음!)
- **날짜 및 시각 포맷**:
  - 날짜 (`LocalDate`): ISO-8601 `"YYYY-MM-DD"` (예: `"2026-12-20"`)
  - 시각 (`OffsetDateTime`, `Asia/Seoul`): ISO-8601 `"yyyy-MM-dd'T'HH:mm:ss+09:00"` (채팅 `createdAt`은 ms 정밀도 `"yyyy-MM-dd'T'HH:mm:ss.SSS+09:00"`)
- **Enum 직렬화**: 영문 대문자 코드 문자열 사용 (`ATTRACTION`, `CAFE`, `RESTAURANT`, `SINGLE`, `MULTI`, `PENDING`, `ACCEPTED`, `REJECTED`, `TEXT`, `PLACE_SHARE`, `POST_SHARE`, `DRAFT`, `SAVED`)
- **`null` vs 빈 배열**: 목록 필드는 `null` 대신 반드시 빈 배열 `[]`을 반환합니다.

### 5.2 이미지 파일 업로드 (`multipart/form-data` 단일 요청)

| API | Content-Type | 파트 구성 | 검증 규칙 |
| --- | --- | --- | --- |
| 게시물 작성<br>`POST /api/v1/posts` | `multipart/form-data` | `request` (`application/json` — `content`, `placeMode`, `placeIds`)<br>`images` (파일 1~5개, 전송 순서 = `sortOrder` 1~5) | 1~5장 필수, 장당 ≤ 5MB, `jpg/jpeg/png/webp`, 모든 이미지에 유효 `placeId` 매핑 |
| 프로필 사진 변경<br>`PATCH /api/v1/users/me/profile-image` | `multipart/form-data` | `image` (파일 1개) | ≤ 5MB, `jpg/jpeg/png/webp` |
| 프로필 사진 삭제<br>`DELETE /api/v1/users/me/profile-image` | - | 없음 | `profile_image_url = NULL` (기본 이미지 복귀) |

- **저장 및 정적 URL 규격**: 서버 로컬 경로 `uploads/{posts|profiles}/{yyyy}/{MM}/{uuid}.{ext}`에 저장하고, 응답에는 상대 경로 또는 서비스 정적 URL(`/uploads/...`)을 반환합니다.
- **트랜잭션 실패 시 정리**: 파일 저장 후 DB INSERT 실패 시 생성된 임시 파일을 삭제(보상 정리)합니다. 게시물 논리 삭제 시 MVP에서는 기존 이미지 파일을 보존합니다.

---

## 6. 2인 도메인 간 공유 계약 (형준 ↔ 유진 경계)

두 개발자가 서로의 내부 테이블을 건드리지 않고 병렬 개발할 수 있도록 **서비스 인터페이스·공유 DTO 계약**을 아래 기준으로 고정합니다.

### 6.1 형준 → 유진 제공 계약

| 영역 | 제공 클래스 / API | 핵심 필드 / 시그니처 |
| --- | --- | --- |
| 인증 주체 | `global.security.AuthPrincipal` | `record AuthPrincipal(Long userId, String email, UserRole role)` |
| 사용자 검색 | `GET /api/v1/users/search?nickname={q}` | 활성 회원(`deleted_at IS NULL`) 목록 `{ userId, nickname, profileImageUrl }` |
| 장소 요약 | `PlaceService.getPlaceSummaries(List<Long> placeIds)` | `record PlaceSummary(Long placeId, String name, PlaceCategory category, String thumbnailUrl, BigDecimal latitude, BigDecimal longitude)` |
| 게시물 공유 정보 | `FeedService.getPostShareData(Long postId)` | `record PostShareData(Long postId, boolean deleted, String authorNickname, String contentPreview, String thumbnailUrl, List<PlaceSummary> places)` |
| AI 추천안 조회 | `AiItineraryService.getItinerarySnapshot(Long tripId, Long aiItineraryId)` | `record AiItinerarySnapshot(Long aiItineraryId, Long tripId, String title, int totalDays, List<AiItineraryPlaceItem> places)` |

### 6.2 유진 → 형준 제공 계약

| 영역 | 제공 클래스 / API | 핵심 역할 / 시그니처 |
| --- | --- | --- |
| 여행방 멤버십 검증 | `TripService.requireActiveMember(Long tripId, Long userId)` | 활성 방·활성 멤버가 아니면 `TRIP_NOT_FOUND` / `TRIP_FORBIDDEN` 예외 |
| 회원 탈퇴 방 이탈 | `TripService.leaveAllTripsOnWithdraw(Long userId)` | 탈퇴 트랜잭션 내 모든 참여 방 이탈 + 마지막 멤버 방 논리 삭제 |
| 공동 일정 읽기 스냅샷 | `PlanService.getPlanSnapshot(Long tripId, Long userId)` | Spring AI 읽기 전용 입력 (`tripId`, `planningVersion`, `startDate`, `endDate`, `totalDays`, `candidates`, `dayPlaces`) |
| 채팅 공유 API | `POST /api/v1/trips/{tripId}/messages/share` | 피드·장소 상세 화면의 공유 버튼 연동 (`type: PLACE_SHARE \| POST_SHARE`, `placeId` / `postId`) |
| 일정 장소 추가 API | `POST /api/v1/trips/{tripId}/plan/places` | 장소 상세 화면의 "내 여행에 담기" 버튼 연동 (`placeId`, `dayNumber`, `expectedVersion`) |
| AI 일정 적용 API | `POST /api/v1/trips/{tripId}/plan/apply-ai` | AI 추천/저장 화면의 "공동 일정에 적용" 버튼 연동 (`aiItineraryId`, `expectedVersion`) |
