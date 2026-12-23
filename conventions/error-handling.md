# TRIP Thread · 예외 처리 및 에러 코드 규격

> **기준일**: 2026-12-11 · **상태**: 확정  
> **연관 문서**: [API 및 DTO 규격](./api-convention.md) · [Backend 코딩 컨벤션](./backend-convention.md) · [비즈니스 정책서](../../plan/02-specs/TRIP_Thread_비즈니스_정책서.md) *(plan 레포)*

---

## 1. 공통 실패 응답 포맷 (`ErrorResponse`)

모든 `4xx` / `5xx` 오류는 `global/error/ErrorResponse.java`의 **평탄한 JSON 구조**로 반환합니다. 프론트엔드는 `error.response.data.code`와 `error.response.data.message`를 통해 오류 분기와 안내 문구를 일관되게 처리합니다.

```java
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ErrorResponse(
        boolean success,
        String code,
        String message,
        List<FieldErrorDetail> errors,
        Map<String, Object> details,
        OffsetDateTime timestamp
) {
    public record FieldErrorDetail(String field, String reason) {
    }
}
```

### 실패 응답 JSON 예시 3가지

```json
// 1) 일반 비즈니스 오류 (예: 404 Not Found)
{
  "success": false,
  "code": "PLACE_NOT_FOUND",
  "message": "요청하신 장소를 찾을 수 없습니다.",
  "timestamp": "2026-12-11T17:35:00+09:00"
}
```

```json
// 2) @Valid 입력 검증 오류 (400 Bad Request) — errors 배열 포함
{
  "success": false,
  "code": "COMMON_INVALID_INPUT",
  "message": "입력값이 올바르지 않습니다.",
  "errors": [
    { "field": "email", "reason": "올바른 이메일 형식이 아닙니다." },
    { "field": "password", "reason": "비밀번호는 최소 8자 이상이어야 합니다." }
  ],
  "timestamp": "2026-12-11T17:35:00+09:00"
}
```

```json
// 3) 공동 일정 낙관적 락 충돌 (409 Conflict) — details 부가정보 포함
{
  "success": false,
  "code": "PLAN_VERSION_CONFLICT",
  "message": "다른 멤버가 일정을 먼저 수정했습니다. 최신 일정을 다시 불러와 주세요.",
  "details": {
    "currentVersion": 5
  },
  "timestamp": "2026-12-11T17:35:00+09:00"
}
```

---

## 2. 백엔드 예외 처리 아키텍처 (`global/error/`)

```text
요청 진입
  ├─ [Spring Security Filter] JWT 오류·미인증·권한 부족
  │     └─ CustomAuthenticationEntryPoint(401) / CustomAccessDeniedHandler(403)
  │           → ErrorResponse JSON 직접 직렬화 반환
  │
  └─ [Controller → Service → Mapper]
        ├─ @Valid 실패 → MethodArgumentNotValidException
        ├─ 도메인 규칙 위반 → throw new BusinessException(ErrorCode.XXX [, details])
        └─ 예상치 못한 시스템 예외 → Exception
              └─ GlobalExceptionHandler (@RestControllerAdvice)
                    → ErrorResponse JSON 반환 + 적절한 레벨 로깅
```

### 2.1 핵심 클래스 설계

1. **`ErrorCode` (`enum`)**: HTTP 상태 코드(`HttpStatus`), 에러 코드 문자열(`name()`), 기본 사용자 메시지(`String`)를 한곳에서 관리합니다.
2. **`BusinessException` (`RuntimeException`)**: 모든 도메인 예외의 단일 기반 예외입니다.
   - `new BusinessException(ErrorCode.PLACE_NOT_FOUND)`
   - `new BusinessException(ErrorCode.PLAN_VERSION_CONFLICT, Map.of("currentVersion", latestVersion))`
   - `new BusinessException(ErrorCode.AUTH_EMAIL_COOLDOWN, Map.of("retryAfterSeconds", remainSeconds))`
3. **`GlobalExceptionHandler` (`@RestControllerAdvice`)**:

| 예외 타입 | HTTP 상태 | 에러 코드 | 로깅 레벨 |
| --- | :---: | --- | :---: |
| `BusinessException` | `errorCode.getStatus()` | `errorCode.name()` | `warn` *(5xx 코드면 `error`)* |
| `MethodArgumentNotValidException` / `BindException` | `400` | `COMMON_INVALID_INPUT` | `warn` |
| `ConstraintViolationException` | `400` | `COMMON_INVALID_INPUT` | `warn` |
| `HttpMessageNotReadableException` / `MethodArgumentTypeMismatchException` / `MissingServletRequestParameterException` / `MissingServletRequestPartException` | `400` | `COMMON_BAD_REQUEST` | `warn` |
| `MaxUploadSizeExceededException` | `400` | `FILE_SIZE_EXCEEDED` | `warn` |
| `AccessDeniedException` | `403` | `COMMON_FORBIDDEN` | `warn` |
| `HttpRequestMethodNotSupportedException` | `405` | `COMMON_METHOD_NOT_ALLOWED` | `warn` |
| `Exception` *(미처리 최후 방어선)* | `500` | `COMMON_INTERNAL_ERROR` | `error` *(스택 트레이스 포함)* |

> **보안 원칙**: `500` 내부 오류 발생 시 SQL 문구, 스택 트레이스, 클래스명 등 내부 구현 정보는 절대 클라이언트 응답 `message`에 노출하지 않고 `"서버 내부 오류가 발생했습니다."`로 고정 반환합니다.

### 2.2 Spring Security 필터 예외 일관성

- `JwtAuthenticationFilter` 단계의 인증 실패는 Controller에 도달하기 전이라 `@RestControllerAdvice`가 잡지 못합니다.
- 따라서 `global/security/`에 `CustomAuthenticationEntryPoint`(`401`)와 `CustomAccessDeniedHandler`(`403`)를 등록해 REST API와 **100% 동일한 `ErrorResponse` JSON**을 내려줍니다.

### 2.3 WebSocket / STOMP 오류 전달 (채팅 연동)

- STOMP 메시지 전송 중 발생한 `BusinessException`은 `@MessageExceptionHandler`로 잡아 해당 사용자의 개인 오류 큐(`/user/queue/errors`)에 동일한 `ErrorResponse` JSON으로 전달합니다.

---

## 3. 에러 코드 네이밍 규칙 및 도메인별 표준표

- **네이밍 규칙**: `{도메인접두사}_{구체적원인}` (`UPPER_SNAKE_CASE`)
- **규칙**: 2인이 각자 도메인 접두사 영역에만 코드를 추가해 병합 충돌을 방지하고, 코드명만으로 원인을 즉시 식별합니다.

### 3.1 공통 · 파일 (`COMMON_*`, `FILE_*`)

| 코드 | HTTP | 기본 메시지 |
| --- | :---: | --- |
| `COMMON_INVALID_INPUT` | `400` | 입력값이 올바르지 않습니다. |
| `COMMON_BAD_REQUEST` | `400` | 잘못된 요청 형식입니다. |
| `COMMON_UNAUTHORIZED` | `401` | 인증이 필요합니다. 로그인 후 이용해 주세요. |
| `COMMON_FORBIDDEN` | `403` | 해당 요청에 대한 접근 권한이 없습니다. |
| `COMMON_NOT_FOUND` | `404` | 요청하신 리소스를 찾을 수 없습니다. |
| `COMMON_METHOD_NOT_ALLOWED` | `405` | 지원하지 않는 HTTP 메서드입니다. |
| `COMMON_INTERNAL_ERROR` | `500` | 서버 내부 오류가 발생했습니다. |
| `FILE_EMPTY` | `400` | 업로드할 파일이 비어 있습니다. |
| `FILE_INVALID_TYPE` | `400` | 허용되지 않는 이미지 형식입니다. (jpg, jpeg, png, webp만 가능) |
| `FILE_SIZE_EXCEEDED` | `400` | 파일 크기는 최대 5MB까지 업로드할 수 있습니다. |
| `FILE_STORAGE_FAILED` | `500` | 파일 저장 처리 중 오류가 발생했습니다. |

### 3.2 회원 · 인증 · 공지 (`AUTH_*`, `USER_*`, `NOTICE_*` — 형준)

| 코드 | HTTP | 기본 메시지 | 비고 |
| --- | :---: | --- | --- |
| `AUTH_EMAIL_ALREADY_EXISTS` | `409` | 이미 사용 중인 이메일입니다. | 탈퇴 계정 포함 영구 차단 |
| `AUTH_EMAIL_COOLDOWN` | `429` | 인증 코드는 60초 후에 다시 요청할 수 있습니다. | `details.retryAfterSeconds` |
| `AUTH_EMAIL_SEND_FAILED` | `502` | 인증 이메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요. | SMTP 장애 격리 |
| `AUTH_EMAIL_CODE_INVALID` | `400` | 인증 코드가 일치하지 않습니다. | 목적 불일치 포함 |
| `AUTH_EMAIL_CODE_ATTEMPTS_EXCEEDED` | `429` | 인증 코드를 5회 잘못 입력했습니다. 새 코드를 요청해 주세요. | 발급 건별 5번째 오입력부터 검증 차단. 재발송 시에는 기존 60초 쿨타임 적용 |
| `AUTH_EMAIL_CODE_EXPIRED` | `400` | 인증 코드 유효시간(5분)이 만료되었습니다. | |
| `AUTH_EMAIL_CODE_ALREADY_USED` | `400` | 이미 사용된 인증 코드입니다. | 1회 사용 보장 |
| `AUTH_EMAIL_NOT_VERIFIED` | `400` | 이메일 인증을 먼저 완료해 주세요. | 가입·비번재설정 선행 조건 |
| `AUTH_PASSWORD_MISMATCH` | `400` | 비밀번호와 비밀번호 확인이 일치하지 않습니다. | |
| `AUTH_INVALID_CREDENTIALS` | `401` | 이메일 또는 비밀번호가 올바르지 않습니다. | |
| `AUTH_WITHDRAWN_USER` | `401` | 탈퇴한 계정으로 로그인할 수 없습니다. | |
| `AUTH_TOKEN_EXPIRED` | `401` | 액세스 토큰이 만료되었습니다. | FE 자동 Refresh 트리거 |
| `AUTH_TOKEN_INVALID` | `401` | 유효하지 않은 인증 토큰입니다. | |
| `AUTH_REFRESH_TOKEN_INVALID` | `401` | 리프레시 토큰이 유효하지 않거나 만료되었습니다. 다시 로그인해 주세요. | |
| `USER_NOT_FOUND` | `404` | 사용자를 찾을 수 없습니다. | |
| `USER_NICKNAME_ALREADY_EXISTS` | `409` | 이미 사용 중인 닉네임입니다. | 탈퇴 닉네임 포함 영구 차단 |
| `USER_INVALID_CURRENT_PASSWORD` | `400` | 현재 비밀번호가 일치하지 않습니다. | 탈퇴 본인 확인 |
| `NOTICE_NOT_FOUND` | `404` | 공지사항을 찾을 수 없습니다. | |

### 3.3 장소 · 피드 (`PLACE_*`, `FEED_*` — 형준)

| 코드 | HTTP | 기본 메시지 | 비고 |
| --- | :---: | --- | --- |
| `PLACE_NOT_FOUND` | `404` | 장소를 찾을 수 없습니다. | |
| `PLACE_CATEGORY_INVALID` | `400` | 올바르지 않은 장소 카테고리입니다. | |
| `PLACE_EXTERNAL_API_ERROR` | `502` | 외부 관광 정보 조회 중 오류가 발생했습니다. | TourAPI 장애 격리 |
| `FEED_POST_NOT_FOUND` | `404` | 게시물을 찾을 수 없습니다. | 논리 삭제 글 포함 |
| `FEED_FORBIDDEN` | `403` | 본인이 작성한 게시물만 수정·삭제할 수 있습니다. | |
| `FEED_IMAGE_COUNT_INVALID` | `400` | 게시물 이미지는 최소 1장, 최대 5장까지 등록할 수 있습니다. | |
| `FEED_PLACE_MAPPING_REQUIRED` | `400` | 모든 이미지에 유효한 장소를 연결해야 합니다. | |
| `FEED_COURSE_INVALID` | `400` | 첨부할 여행 코스의 날짜와 장소 순서를 확인해 주세요. | 빈 목록·중복·DAY 소속 불일치·순서 변경 등 |

### 3.4 여행방 · 초대 · 채팅 · 공동 일정 (`TRIP_*`, `INV_*`, `CHAT_*`, `PLAN_*` — 유진)

| 코드 | HTTP | 기본 메시지 | 비고 |
| --- | :---: | --- | --- |
| `TRIP_NOT_FOUND` | `404` | 여행방을 찾을 수 없습니다. | 논리 삭제 방 포함 |
| `TRIP_FORBIDDEN` | `403` | 해당 여행방의 참여 멤버만 접근할 수 있습니다. | |
| `TRIP_INVALID_DATE_RANGE` | `400` | 여행 종료일은 시작일보다 빠를 수 없습니다. | `startDate <= endDate` |
| `INV_NOT_FOUND` | `404` | 초대 정보를 찾을 수 없습니다. | |
| `INV_FORBIDDEN` | `403` | 초대 대상 본인만 응답할 수 있습니다. | |
| `INV_SELF_NOT_ALLOWED` | `400` | 자기 자신은 초대할 수 없습니다. | |
| `INV_ALREADY_MEMBER` | `409` | 이미 여행방에 참여 중인 사용자입니다. | |
| `INV_ALREADY_PENDING` | `409` | 이미 초대가 대기 중인 사용자입니다. | `pending_guard` 충돌 |
| `INV_ALREADY_RESPONDED` | `409` | 이미 처리된 초대입니다. | |
| `INV_TRIP_DELETED` | `409` | 삭제된 여행방의 초대는 수락할 수 없습니다. | 마지막 멤버 이탈 우선 |
| `CHAT_MESSAGE_EMPTY` | `400` | 메시지 내용을 입력해 주세요. | 공백만 입력 차단 |
| `CHAT_MESSAGE_TOO_LONG` | `400` | 메시지는 최대 1,000자까지 입력할 수 있습니다. | |
| `CHAT_SHARE_TARGET_INVALID` | `400` | 공유할 장소 또는 게시물 정보가 올바르지 않습니다. | |
| `PLAN_PLACE_ALREADY_EXISTS` | `409` | 이미 해당 여행방 공동 일정에 등록된 장소입니다. | 후보지+DAY 전체 유일성 |
| `PLAN_PLACE_NOT_FOUND` | `404` | 공동 일정에 등록되지 않은 장소입니다. | |
| `PLAN_INVALID_DAY_NUMBER` | `400` | 여행 기간 범위를 벗어난 DAY 번호입니다. | `1..totalDays` |
| `PLAN_VERSION_CONFLICT` | `409` | 다른 멤버가 일정을 먼저 수정했습니다. 최신 일정을 다시 불러와 주세요. | `details.currentVersion` |

### 3.5 AI 추천 일정 (`AI_*` — 형준 생성·저장 / 유진 적용 연동)

| 코드 | HTTP | 기본 메시지 | 비고 |
| --- | :---: | --- | --- |
| `AI_NO_REGISTERED_PLACES` | `400` | 공동 일정에 등록된 장소가 없어 AI 일정을 생성할 수 없습니다. | |
| `AI_CONCURRENT_GENERATION` | `409` | 현재 이 여행방에서 AI 일정 생성이 진행 중입니다. 잠시 후 다시 시도해 주세요. | 방당 동시 1건(`RUNNING`) |
| `AI_RATE_LIMIT_EXCEEDED` | `429` | AI 일정 생성 호출 한도를 초과했습니다. 잠시 후 다시 시도해 주세요. | 분당 5회·일 20회 |
| `AI_SAVED_LIMIT_EXCEEDED` | `409` | 저장된 AI 일정은 여행방당 최대 3개까지 보관할 수 있습니다. | 기존 삭제 후 재저장 안내 |
| `AI_ITINERARY_NOT_FOUND` | `404` | AI 추천 일정을 찾을 수 없습니다. | |
| `AI_GENERATION_TIMEOUT` | `504` | AI 일정 생성 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요. | 타임아웃 30초 |
| `AI_GENERATION_FAILED` | `502` | AI 추천 일정 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요. | 출력 검증 실패 포함 |

---

## 4. 장애 격리 및 동시성 예외 처리 원칙

1. **외부 API 장애 격리**: `AUTH_EMAIL_SEND_FAILED`, `PLACE_EXTERNAL_API_ERROR`, `AI_GENERATION_FAILED`, `AI_GENERATION_TIMEOUT` 발생 시 DB 트랜잭션을 길게 잡지 않고 호출 로그(`ai_call_logs`)에 실패/타임아웃을 기록한 뒤 명확한 `502`/`504` 응답을 반환합니다. 장소 기본 조회·채팅·수동 일정 편집에는 영향을 주지 않습니다.
2. **DB 유니크 제약 예외 방어**: 동시 요청으로 인해 서비스 선검사를 통과하고 DB `DuplicateKeyException`이 발생한 경우(예: 동시 중복 초대 `uk_invitations_pending_guard`, 동시 장소 등록 `uk_trip_plan_places_trip_place`, 동시 닉네임 중복), 서비스 계층에서 잡아 해당하는 도메인 `409 BusinessException`으로 변환해 반환합니다.
