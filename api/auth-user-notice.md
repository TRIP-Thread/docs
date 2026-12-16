# API 명세서 · 회원·인증 (`AUTH`) · 프로필 (`USER`) · 공지사항 (`NOTICE`)

> **담당**: 배형준 · **기준**: P0 MVP · **공통 규격**: [api-convention.md](../conventions/api-convention.md) · [error-handling.md](../conventions/error-handling.md)

---

## 1. AUTH 도메인 (회원·인증)

### 1.1 이메일 중복 확인
- **Method / Path**: `GET /api/v1/auth/check-email`
- **권한**: Public · **요구사항**: `AUTH-01`, `AUTH-07`
- **Query Parameter**: `email` (필수, 이메일 형식, 최대 255자)
- **비즈니스 규칙**: 탈퇴 계정(`deleted_at IS NOT NULL`)을 포함하여 `users.email` 전체를 검사합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "email": "traveler@example.com",
    "available": true
  },
  "timestamp": "2026-12-11T19:00:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`)

---

### 1.2 닉네임 중복 확인
- **Method / Path**: `GET /api/v1/auth/check-nickname`
- **권한**: Public · **요구사항**: `AUTH-01`, `USER-04`
- **Query Parameter**: `nickname` (필수, 공백 불가, 최대 50자)
- **비즈니스 규칙**: 탈퇴 회원의 닉네임도 영구 재사용 불가이므로 `users.nickname` 전체를 검사합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "nickname": "제주러버",
    "available": true
  },
  "timestamp": "2026-12-11T19:00:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`)

---

### 1.3 이메일 인증 코드 발송 (회원가입 / 비밀번호 재설정 공용)
- **Method / Path**: `POST /api/v1/auth/email-verifications`
- **권한**: Public · **요구사항**: `AUTH-05`, `AUTH-07`
- **Request Body**:
```json
{
  "email": "traveler@example.com",
  "purpose": "SIGNUP"
}
```
  - `email`: 필수, 이메일 형식, 최대 255자
  - `purpose`: 필수, `SIGNUP` | `PASSWORD_RESET`
- **비즈니스 규칙**:
  - `SIGNUP`: `users.email`(탈퇴 포함) 중복 선검사 → 중복 시 발송하지 않고 `409 AUTH_EMAIL_ALREADY_EXISTS`.
  - `PASSWORD_RESET`: 활성 가입 계정(`deleted_at IS NULL`)의 등록 이메일 주소로 발송합니다. 미가입이면 `404 USER_NOT_FOUND`, 탈퇴 계정이면 `401 AUTH_WITHDRAWN_USER`를 반환합니다.
  - 동일 `(email, purpose)`의 가장 최근 코드 저장 시각(`created_at`)부터 **60초 쿨타임**을 적용합니다. 미경과 시 `429 AUTH_EMAIL_COOLDOWN`과 남은 시간(`details.retryAfterSeconds`)을 반환합니다.
  - 새 발급 건에는 6자리 숫자 코드의 `code_hash`(SHA-256)와 `expires_at`(+5분)을 저장하며 검증 실패 횟수는 0으로 시작합니다. 커밋 후 **DB 트랜잭션 밖에서** 메일을 발송합니다. SMTP 서버와 STARTTLS 연결을 맺지 못하면 발송을 중단합니다.
  - SMTP 호출에 실패하면 `502 AUTH_EMAIL_SEND_FAILED`를 반환합니다. 저장된 발급 건은 쿨타임에 포함되며, 전송 결과가 불명확한 상황에서 메일을 실제로 받았다면 유효시간 내 해당 코드로 검증할 수 있습니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "email": "traveler@example.com",
    "purpose": "SIGNUP",
    "expiresInSeconds": 300,
    "cooldownSeconds": 60
  },
  "timestamp": "2026-12-11T19:00:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AUTH_EMAIL_ALREADY_EXISTS` (`409`), `USER_NOT_FOUND` (`404`), `AUTH_WITHDRAWN_USER` (`401`), `AUTH_EMAIL_COOLDOWN` (`429`), `AUTH_EMAIL_SEND_FAILED` (`502`)

---

### 1.4 이메일 인증 코드 검증
- **Method / Path**: `POST /api/v1/auth/email-verifications/verify`
- **권한**: Public · **요구사항**: `AUTH-05`, `AUTH-07`
- **Request Body**:
```json
{
  "email": "traveler@example.com",
  "purpose": "SIGNUP",
  "code": "482910"
}
```
  - `email`, `purpose`: §1.3과 동일
  - `code`: 필수, 숫자 6자리(`^[0-9]{6}$`)
- **비즈니스 규칙**:
  - 동일 `(email, purpose)`의 최신 발급 건 한 건을 조회합니다(`created_at DESC, id DESC`). 재발송하면 이전 발급 건은 검증 대상에서 제외됩니다.
  - 최신 발급 건이 이미 사용됐고(`used_at IS NOT NULL`) 입력 코드가 그 코드와 일치하면 `400 AUTH_EMAIL_CODE_ALREADY_USED`를 반환합니다. 발급 건이 없거나 최신 사용 완료 건과 입력 코드가 다르면 `400 AUTH_EMAIL_CODE_INVALID`를 반환합니다.
  - 요청 형식이 잘못되면 차단 여부와 관계없이 `400 COMMON_INVALID_INPUT`을 반환합니다. 형식 검사를 통과한 요청에서 최신 미사용 발급 건에 오입력이 이미 5회 누적됐다면 재발급 전까지 코드 일치 여부 및 만료 여부와 관계없이 `429 AUTH_EMAIL_CODE_ATTEMPTS_EXCEEDED`를 반환합니다.
  - 제한에 도달하기 전에 코드가 만료되면(`expires_at < NOW()`) `400 AUTH_EMAIL_CODE_EXPIRED`를 반환합니다. 입력 형식 오류, 발급 이력 없음, 사용 완료, 만료는 오입력 횟수에 포함하지 않습니다.
  - 유효한 미사용 최신 건의 해시와 일치하지 않으면 실패 횟수를 1회 누적합니다. **1~4회**는 `400 AUTH_EMAIL_CODE_INVALID`, **5회째**부터는 `429 AUTH_EMAIL_CODE_ATTEMPTS_EXCEEDED`를 반환합니다. 새 코드를 요청할 때 §1.3의 60초 제한을 적용합니다.
   - 최초 검증 성공 시 `verified_at = NOW()`를 기록하고, 해당 이메일·목적·발급 건에 연결된 서명된 `verificationToken`을 반환합니다. 클라이언트는 이를 메모리에 보관하고 해당 목적의 최종 요청 본문에 전달합니다.
   - 최종 사용 전 유효시간과 횟수 제한 안에서 같은 코드를 다시 검증하면 최초 `verified_at`과 누적 실패 횟수를 유지합니다. 이후 오입력으로 검증이 차단돼도 이미 기록된 인증 완료 시각은 유지됩니다. 새 코드를 발급하면 이전 발급 건의 증명은 사용할 수 없습니다.
   - `used_at`은 회원가입 또는 비밀번호 재설정 완료 시 기록합니다. 회원가입에는 인증 완료 후 별도 유효시간 제한이 없고, 비밀번호 재설정은 최초 검증 완료 후 5분이 경과하기 전에 완료해야 합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "email": "traveler@example.com",
    "purpose": "SIGNUP",
    "verified": true,
    "verificationToken": "eyJhbGciOiJIUzI1NiJ9..."
  },
  "timestamp": "2026-12-11T19:01:10+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AUTH_EMAIL_CODE_INVALID` (`400`), `AUTH_EMAIL_CODE_EXPIRED` (`400`), `AUTH_EMAIL_CODE_ALREADY_USED` (`400`), `AUTH_EMAIL_CODE_ATTEMPTS_EXCEEDED` (`429`)

---

### 1.5 회원가입
- **Method / Path**: `POST /api/v1/auth/signup`
- **권한**: Public · **요구사항**: `AUTH-01`, `AUTH-07`
- **Request Body**:
```json
{
  "email": "traveler@example.com",
  "password": "password1234",
  "passwordConfirm": "password1234",
  "nickname": "제주러버",
  "verificationToken": "eyJhbGciOiJIUzI1NiJ9..."
}
```
  - `email`: 필수, 인증 코드를 요청한 이메일 주소, 이메일 형식, 최대 255자
  - `password`: 필수, 최소 8자 및 UTF-8 기준 최대 72바이트 (허용 문자 조합 제한 없음)
  - `passwordConfirm`: 필수, `password`와 일치해야 함
  - `nickname`: 필수, 공백 불가, 최대 50자
  - `verificationToken`: 필수, §1.4에서 반환된 `SIGNUP` 증명
- **비즈니스 규칙 (단일 트랜잭션)**:
  - 증명의 서명·목적과 `(email, SIGNUP)` 최신 인증 레코드의 일치 여부 및 `verified_at IS NOT NULL AND used_at IS NULL`을 검증합니다. 증명이 유효하지 않거나 이미 사용된 경우 `400 AUTH_EMAIL_NOT_VERIFIED`를 반환합니다.
  - `users.email` 및 `users.nickname` 중복 검사(탈퇴 포함, DB `UNIQUE` 동시 충돌 시 `409` 변환).
  - 비밀번호는 `BCryptPasswordEncoder`로 해시 저장, 기본 `role = USER`, `profile_image_url = NULL`.
  - 가입 완료 시 해당 인증 코드에 `used_at = NOW()` 기록(재사용 차단).
- **성공 응답 (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "userId": 101,
    "email": "traveler@example.com",
    "nickname": "제주러버",
    "role": "USER"
  },
  "timestamp": "2026-12-11T19:02:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AUTH_PASSWORD_MISMATCH` (`400`), `AUTH_EMAIL_NOT_VERIFIED` (`400`), `AUTH_EMAIL_ALREADY_EXISTS` (`409`), `USER_NICKNAME_ALREADY_EXISTS` (`409`)

---

### 1.6 로그인
- **Method / Path**: `POST /api/v1/auth/login`
- **권한**: Public · **요구사항**: `AUTH-02`
- **Request Body**:
```json
{
  "email": "traveler@example.com",
  "password": "password1234"
}
```
- **비즈니스 규칙**:
  - 이메일 조회 실패, 비밀번호 불일치 또는 UTF-8 기준 72바이트 초과 비밀번호 → `401 AUTH_INVALID_CREDENTIALS`
  - 비밀번호가 일치해도 `deleted_at IS NOT NULL`(탈퇴 계정)이면 `401 AUTH_WITHDRAWN_USER`
  - Access Token(기본 30분)은 JSON Body로 반환합니다. Refresh Token(기본 14일)은 `HttpOnly` 쿠키 `refreshToken`으로 반환하며, 경로는 `/api/v1/auth`, 기본 `SameSite`는 `Lax`입니다. 쿠키의 `Secure`와 `SameSite`는 배포 설정을 따릅니다. DB `refresh_tokens`에는 SHA-256 해시만 저장합니다.
- **성공 응답 (`200 OK` + `Set-Cookie`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 1800,
    "user": {
      "userId": 101,
      "email": "traveler@example.com",
      "nickname": "제주러버",
      "profileImageUrl": null,
      "role": "USER"
    }
  },
  "timestamp": "2026-12-11T19:03:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AUTH_INVALID_CREDENTIALS` (`401`), `AUTH_WITHDRAWN_USER` (`401`)

---

### 1.7 토큰 재발급 (Refresh Rotation)
- **Method / Path**: `POST /api/v1/auth/reissue`
- **권한**: Public (`Cookie: refreshToken=...`) · **요구사항**: `AUTH-02`, `AUTH-04`
- **비즈니스 규칙**:
  - 쿠키의 `refreshToken` 서명·타입·만료를 검증하고, 토큰의 사용자 ID와 SHA-256 해시가 일치하는 활성 DB 레코드(`revoked_at IS NULL AND expires_at > NOW()`)를 확인합니다.
  - 회원이 탈퇴 상태(`deleted_at IS NOT NULL`)면 거절하고 토큰 무효화.
  - 기존 Refresh Token에 `revoked_at = NOW()` 기록 후 새 Access Token(Body) + 새 Refresh Token(`Set-Cookie`) 발급.
  - 재발급이 `401`로 거절되면 발급과 같은 경로 및 설정에 `Max-Age=0`을 적용해 `refreshToken` 쿠키를 삭제합니다.
  - 프런트에서 여러 요청이 동시에 토큰 재발급을 필요로 하면 재발급 요청을 한 건으로 묶고 결과를 공유합니다(single-flight).
- **성공 응답 (`200 OK` + `Set-Cookie`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 1800
  },
  "timestamp": "2026-12-11T19:33:00+09:00"
}
```
- **주요 에러**: `AUTH_REFRESH_TOKEN_INVALID` (`401`), `AUTH_WITHDRAWN_USER` (`401`)

---

### 1.8 로그아웃
- **Method / Path**: `POST /api/v1/auth/logout`
- **권한**: Auth (Access Token + 선택적 `Cookie: refreshToken`) · **요구사항**: `AUTH-03`
- **비즈니스 규칙**:
  - 쿠키에 `refreshToken`이 있으면 토큰 해시와 인증된 사용자 ID가 일치하는 토큰을 즉시 무효화합니다. 쿠키가 없거나 해당 토큰이 이미 무효화된 경우에도 성공 응답을 반환합니다.
  - 로그아웃 시 Access Token이 만료되었다면 프런트는 토큰을 먼저 재발급하고, 새 Access Token으로 로그아웃을 요청합니다. 재발급이 `401`로 거절되면 메모리의 Access Token을 삭제하고 로그인 화면으로 이동합니다.
  - 발급 때와 같은 쿠키 경로 및 설정으로 `Max-Age=0`을 내려 쿠키를 즉시 삭제합니다. 클라이언트는 보관한 Access Token도 삭제합니다. 이미 발급된 Access Token은 만료 시각까지 유효합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": null,
  "timestamp": "2026-12-11T19:40:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`)

---

### 1.9 비밀번호 재설정
- **Method / Path**: `POST /api/v1/auth/password-reset`
- **권한**: Public · **요구사항**: `AUTH-05`
- **Request Body**:
```json
{
  "email": "traveler@example.com",
  "newPassword": "newpassword1234",
  "newPasswordConfirm": "newpassword1234",
  "verificationToken": "eyJhbGciOiJIUzI1NiJ9..."
}
```
  - `email`: 필수, 이메일 형식, 최대 255자
  - `newPassword`: 필수, 최소 8자 및 UTF-8 기준 최대 72바이트 / `newPasswordConfirm`: 일치 필수
  - `verificationToken`: 필수, §1.4에서 반환된 `PASSWORD_RESET` 증명
- **비즈니스 규칙 (단일 트랜잭션)**:
  - 증명의 서명·목적과 `(email, PASSWORD_RESET)` 최신 인증 레코드의 일치 여부, 미사용 여부 및 최초 `verified_at` 기준 5분 이내인지 검증합니다. 증명이 유효하지 않거나 만료 또는 사용된 경우 `400 AUTH_EMAIL_NOT_VERIFIED`를 반환합니다.
  - 활성 계정(`deleted_at IS NULL`)의 `password_hash`를 갱신하고 인증 코드에 `used_at = NOW()`를 기록하며, 해당 계정의 모든 활성 Refresh Token을 무효화합니다. 이미 발급된 Access Token은 만료 시각까지 유효합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": null,
  "timestamp": "2026-12-11T19:45:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AUTH_PASSWORD_MISMATCH` (`400`), `AUTH_EMAIL_NOT_VERIFIED` (`400`), `USER_NOT_FOUND` (`404`), `AUTH_WITHDRAWN_USER` (`401`)

---

## 2. USER 도메인 (프로필·검색·탈퇴)

### 2.1 내 프로필 조회 (마이페이지 기본 정보)
- **Method / Path**: `GET /api/v1/users/me`
- **권한**: Auth · **요구사항**: `USER-03`
- **비즈니스 규칙**: 마이페이지의 참여 여행·초대 목록은 유진 담당 API(`/api/v1/trips`, `/api/v1/invitations/...`)를, 저장 장소는 `GET /api/v1/users/me/bookmarked-places`, 내 게시물은 `GET /api/v1/users/{myUserId}/posts`를 호출합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "userId": 101,
    "email": "traveler@example.com",
    "nickname": "제주러버",
    "profileImageUrl": "/uploads/profiles/2026/12/a1b2c3.webp",
    "role": "USER",
    "postCount": 5,
    "bookmarkedPlaceCount": 8,
    "createdAt": "2026-12-11T19:02:00+09:00"
  },
  "timestamp": "2026-12-11T19:50:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`)

---

### 2.2 사용자 닉네임 검색 *(유진 초대 기능 연동)*
- **Method / Path**: `GET /api/v1/users/search`
- **권한**: Auth · **요구사항**: `USER-01`, `INV-01`
- **Query Parameter**:
  - `nickname`: 필수, 공백 불가 (부분 일치 `LIKE CONCAT('%', #{nickname}, '%')`)
  - `excludeMe`: 선택, `boolean` (기본 `true` — 여행방 초대 검색 시 자기 자신 제외 편의)
  - `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**: 활성 회원(`deleted_at IS NULL`)만 검색하며 팔로우/친구 관계와 무관하게 전체 회원을 조회합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "userId": 102,
        "nickname": "제주가자",
        "profileImageUrl": null
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-11T19:50:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `COMMON_UNAUTHORIZED` (`401`)

---

### 2.3 작성자 프로필 조회
- **Method / Path**: `GET /api/v1/users/{userId}`
- **권한**: Auth · **요구사항**: `USER-02`
- **비즈니스 규칙**: 논리 삭제된(탈퇴한) 사용자는 `404 USER_NOT_FOUND` 반환. 이메일 등 개인정보는 타인 프로필에 노출하지 않습니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "userId": 102,
    "nickname": "제주가자",
    "profileImageUrl": "/uploads/profiles/2026/12/xyz.png",
    "postCount": 3
  },
  "timestamp": "2026-12-11T19:50:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `USER_NOT_FOUND` (`404`)

---

### 2.4 특정 작성자(또는 내) 게시물 목록 조회
- **Method / Path**: `GET /api/v1/users/{userId}/posts`
- **권한**: Auth · **요구사항**: `USER-02`, `USER-03`
- **Query Parameter**: `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**: 활성 사용자의 미삭제 게시물(`posts.deleted_at IS NULL`)만 최신순으로 반환합니다. 탈퇴 사용자면 `404 USER_NOT_FOUND`.
- **성공 응답 (`200 OK`)**: `PageResponse<PostSummaryResponse>` *(응답 항목 구조는 `GET /api/v1/posts`와 동일)*
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `USER_NOT_FOUND` (`404`)

---

### 2.5 본인 닉네임 수정
- **Method / Path**: `PATCH /api/v1/users/me/nickname`
- **권한**: Auth · **요구사항**: `USER-04`
- **Request Body**:
```json
{
  "nickname": "새제주러버"
}
```
  - `nickname`: 필수, 공백 불가, 최대 50자
- **비즈니스 규칙**: 본인 현재 닉네임과 동일하면 그대로 성공 처리, 다른 값이면 탈퇴 회원 포함 영구 중복 검사 후 변경(`409 USER_NICKNAME_ALREADY_EXISTS`).
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "userId": 101,
    "nickname": "새제주러버"
  },
  "timestamp": "2026-12-11T19:52:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `COMMON_UNAUTHORIZED` (`401`), `USER_NICKNAME_ALREADY_EXISTS` (`409`)

---

### 2.6 본인 프로필 사진 변경
- **Method / Path**: `PATCH /api/v1/users/me/profile-image`
- **권한**: Auth · **Content-Type**: `multipart/form-data` · **요구사항**: `USER-05`
- **Request Part**: `image` (파일 1개, 필수, `jpg/jpeg/png/webp`, ≤ 5MB)
- **비즈니스 규칙**: 파일 확장자·MIME·용량 서버 검증 후 UUID 파일명으로 로컬 저장, `users.profile_image_url` 갱신.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "userId": 101,
    "profileImageUrl": "/uploads/profiles/2026/12/f9e8d7c6.webp"
  },
  "timestamp": "2026-12-11T19:53:00+09:00"
}
```
- **주요 에러**: `FILE_EMPTY` (`400`), `FILE_INVALID_TYPE` (`400`), `FILE_SIZE_EXCEEDED` (`400`), `COMMON_UNAUTHORIZED` (`401`), `FILE_STORAGE_FAILED` (`500`)

---

### 2.7 본인 프로필 사진 삭제 (기본 이미지 복귀)
- **Method / Path**: `DELETE /api/v1/users/me/profile-image`
- **권한**: Auth · **요구사항**: `USER-05`
- **비즈니스 규칙**: `users.profile_image_url = NULL`로 갱신하여 기본 이미지로 복귀합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "userId": 101,
    "profileImageUrl": null
  },
  "timestamp": "2026-12-11T19:54:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`)

---

### 2.8 회원 탈퇴
- **Method / Path**: `POST /api/v1/users/me/withdraw`
- **권한**: Auth · **요구사항**: `AUTH-06`
- **Request Body**:
```json
{
  "currentPassword": "password1234"
}
```
- **비즈니스 규칙 (단일 트랜잭션)**:
  1. 현재 비밀번호 해시 검증 실패 시 `400 USER_INVALID_CURRENT_PASSWORD`.
  2. `users.deleted_at = NOW()` 논리 삭제 (이메일·닉네임 영구 보존해 재가입·재사용 차단).
  3. 해당 회원의 모든 활성 `refresh_tokens`에 `revoked_at = NOW()` 기록 + Refresh 쿠키 삭제(`Max-Age=0`).
  4. 작성 게시물(`posts`) 일괄 논리 삭제(`deleted_at = NOW()`). 단, 채팅 공유 카드의 `chat_message_places` 및 로컬 이미지 파일은 보존.
  5. 유진 담당 `TripService.leaveAllTripsOnWithdraw(userId)` 호출해 참여 중인 모든 여행방에서 자동 이탈(마지막 활성 멤버인 방은 방·공동 일정 논리 삭제 연동).
- **성공 응답 (`200 OK` + 쿠키 삭제 헤더)**:
```json
{
  "success": true,
  "data": null,
  "timestamp": "2026-12-11T19:55:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `USER_INVALID_CURRENT_PASSWORD` (`400`), `COMMON_UNAUTHORIZED` (`401`)

---

## 3. NOTICE 도메인 (공지사항)

### 3.1 공지사항 목록 조회
- **Method / Path**: `GET /api/v1/notices`
- **권한**: **Public** (비회원·일반 회원·관리자 모두 허용) · **요구사항**: `NOTICE-01`
- **Query Parameter**: `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **정렬**: `created_at DESC, id DESC` (최신순 고정)
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "noticeId": 3,
        "title": "TRIP Thread 오픈 안내",
        "authorNickname": "관리자",
        "createdAt": "2026-12-11T09:00:00+09:00",
        "updatedAt": "2026-12-11T09:00:00+09:00"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 3,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-11T19:56:00+09:00"
}
```

---

### 3.2 공지사항 상세 조회
- **Method / Path**: `GET /api/v1/notices/{noticeId}`
- **권한**: **Public** · **요구사항**: `NOTICE-01`
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "noticeId": 3,
    "title": "TRIP Thread 오픈 안내",
    "content": "안녕하세요. TRIP Thread 서비스가 오픈되었습니다.",
    "authorId": 1,
    "authorNickname": "관리자",
    "createdAt": "2026-12-11T09:00:00+09:00",
    "updatedAt": "2026-12-11T09:00:00+09:00"
  },
  "timestamp": "2026-12-11T19:56:00+09:00"
}
```
- **주요 에러**: `NOTICE_NOT_FOUND` (`404`)

---

### 3.3 공지사항 작성
- **Method / Path**: `POST /api/v1/notices`
- **권한**: **`ADMIN` 전용** (`USER` → `403`, 비회원 → `401`) · **요구사항**: `NOTICE-02`
- **Request Body**:
```json
{
  "title": "점검 안내",
  "content": "12월 15일 새벽 2시 점검 예정입니다."
}
```
  - `title`: 필수, 공백 불가, 최대 200자 / `content`: 필수, 공백 불가
- **성공 응답 (`201 Created`)**: `NoticeDetailResponse` (3.2와 동일)
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `COMMON_UNAUTHORIZED` (`401`), `COMMON_FORBIDDEN` (`403`)

---

### 3.4 공지사항 수정
- **Method / Path**: `PATCH /api/v1/notices/{noticeId}`
- **권한**: **`ADMIN` 전용** · **요구사항**: `NOTICE-02`
- **Request Body**:
```json
{
  "title": "점검 시간 변경 안내",
  "content": "점검 시간이 새벽 3시로 변경되었습니다."
}
```
- **성공 응답 (`200 OK`)**: `NoticeDetailResponse`
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `COMMON_UNAUTHORIZED` (`401`), `COMMON_FORBIDDEN` (`403`), `NOTICE_NOT_FOUND` (`404`)

---

### 3.5 공지사항 삭제
- **Method / Path**: `DELETE /api/v1/notices/{noticeId}`
- **권한**: **`ADMIN` 전용** · **요구사항**: `NOTICE-02`
- **성공 응답 (`200 OK`)**: `ApiResponse.ok()` (`data: null`)
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `COMMON_FORBIDDEN` (`403`), `NOTICE_NOT_FOUND` (`404`)
