# API 명세서 · AI 추천 일정 (`AI`)

> **담당**: 배형준 (생성·재생성·저장·조회·삭제) / 양유진 (공동 일정 적용 `apply-ai`)  
> **기준**: P0 MVP · **공통 규격**: [api-convention.md](../conventions/api-convention.md) · [error-handling.md](../conventions/error-handling.md)

---

## 0. AI 도메인 핵심 불변식 요약

- **권한**: 모든 엔드포인트는 로그인 인증 + 해당 여행방 활성 참여 멤버 검증(`TripService.requireActiveMember(tripId, userId)`) 필수.
- **입력 제한 (`AI-02`, `AI-20`)**: 해당 여행방의 공동 일정 등록 장소(후보지 + DAY), 여행 기간, 사용자 추가 요청(`userPrompt`)만 **Spring AI 읽기 전용 Tool 연쇄 호출**로 조회합니다. 일반 채팅 원문·미등록 장소·개인정보는 절대 전달하지 않으며, LLM의 DB 쓰기 Tool 접근을 차단합니다.
- **트랜잭션 & 동시성 (`AI-21`, 정책서 §6.3)**:
  1. 짧은 트랜잭션에서 `trips` 행을 `SELECT ... FOR UPDATE`로 잠가 **방당 동시 생성 1건(`RUNNING`)** 및 **회원별 호출 상한(분당 5회·일 20회)**을 검사하고 `ai_call_logs(RUNNING)`을 커밋합니다. (30초+여유 시간 경과한 고아 `RUNNING`은 만료 간주)
  2. **트랜잭션 밖에서** Spring AI LLM 호출을 수행합니다(타임아웃 30초).
  3. 출력 검증(등록 장소 ID 집합 포함, 좌표 유효, `1..totalDays` 범위, 중복 없음) 통과 시 짧은 트랜잭션으로 `ai_itineraries(DRAFT)` + `ai_itinerary_places` 저장 및 `ai_call_logs(SUCCEEDED)` 갱신. 실패/타임아웃 시 `FAILED`/`TIMEOUT` 기록 후 `502`/`504` 반환.
- **원본 불변 (`AI-08`, `AI-19`)**: 생성(`DRAFT`) 및 저장(`SAVED`)된 AI 일정 원본은 모두 **읽기 전용**이며, 공동 일정 변경은 사용자가 확인 모달에서 승인하여 유진 담당 `apply-ai` API를 호출할 때만 수행됩니다.

---

## 1. AI 도메인 (AI 추천 일정 생성·재생성·저장·삭제)

### 1.1 AI 추천 일정 신규 생성 (`DRAFT`)
- **Method / Path**: `POST /api/v1/trips/{tripId}/ai-itineraries/generate`
- **권한**: Auth (해당 여행방 참여 멤버) · **요구사항**: `AI-01`~`07`, `AI-20`, `AI-21`
- **Request Body** *(선택적 추가 요청 포함 가능)*:
```json
{
  "userPrompt": "동선이 무리 없게 서부 위주로 여유 있게 짜줘"
}
```
  - `userPrompt`: 선택(`null` 또는 빈 문자열 허용), 최대 500자
- **비즈니스 규칙**:
  - 여행방의 후보지 + DAY 등록 장소가 0개면 `400 AI_NO_REGISTERED_PLACES`.
  - 방당 `RUNNING` 진행 중이면 `409 AI_CONCURRENT_GENERATION`, 회원별 호출 상한 초과 시 `429 AI_RATE_LIMIT_EXCEEDED`.
  - 저장된 일정이 이미 3개여도 **새 `DRAFT` 생성은 허용**합니다(`AI-11`).
  - LLM 결과에서 일부 등록 장소가 누락되었더라도 유효성 검증을 통과하면 허용하며, 누락된 장소는 `omittedPlaces` 배열로 내려 프론트에서 "후보지에 유지됨" 안내를 표시할 수 있게 합니다(`AI-05`).
  - 빈 DAY가 존재하면 `days` 배열에 해당 `dayNumber`를 `places: []`로 포함합니다(`AI-08` 읽기 전용 `일정 없음(자유 일정)` 표시 지원).
- **성공 응답 (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "aiItineraryId": 301,
    "tripId": 10,
    "baseItineraryId": null,
    "status": "DRAFT",
    "title": "제주 서부 2박 3일 여유 코스",
    "totalDays": 3,
    "currentTripDays": 3,
    "periodMismatch": false,
    "userPrompt": "동선이 무리 없게 서부 위주로 여유 있게 짜줘",
    "summaryReason": "제주시 서부(한림·애월) 권역 중심으로 이동 거리를 줄이고 오후 해변 일몰 동선에 맞췄습니다.",
    "placeCount": 4,
    "days": [
      {
        "dayNumber": 1,
        "places": [
          {
            "placeId": 12,
            "name": "협재해수욕장",
            "category": "ATTRACTION",
            "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
            "latitude": 33.3942850,
            "longitude": 126.2397240,
            "visitOrder": 1,
            "reason": "오전 시간대 에메랄드빛 해변 산책에 적합합니다."
          },
          {
            "placeId": 25,
            "name": "한림 바다뷰 카페",
            "category": "CAFE",
            "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
            "latitude": 33.3961000,
            "longitude": 126.2420000,
            "visitOrder": 2,
            "reason": "협재해수욕장에서 차량 5분 거리로 휴식하기 좋습니다."
          }
        ]
      },
      {
        "dayNumber": 2,
        "places": [
          {
            "placeId": 31,
            "name": "애월 해안도로",
            "category": "ATTRACTION",
            "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
            "latitude": 33.4623000,
            "longitude": 126.3105000,
            "visitOrder": 1,
            "reason": "드라이브 및 점심 동선으로 연결했습니다."
          }
        ]
      },
      {
        "dayNumber": 3,
        "places": []
      }
    ],
    "omittedPlaces": [
      {
        "placeId": 40,
        "name": "성산일출봉",
        "category": "ATTRACTION"
      }
    ],
    "savedAt": null,
    "createdAt": "2026-12-11T19:20:00+09:00"
  },
  "timestamp": "2026-12-11T19:20:00+09:00"
}
```
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AI_NO_REGISTERED_PLACES` (`400`), `COMMON_UNAUTHORIZED` (`401`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`), `AI_CONCURRENT_GENERATION` (`409`), `AI_RATE_LIMIT_EXCEEDED` (`429`), `AI_GENERATION_FAILED` (`502`), `AI_GENERATION_TIMEOUT` (`504`)

---

### 1.2 추가 요청 기반 AI 일정 재생성 (새 `DRAFT` 생성)
- **Method / Path**: `POST /api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}/regenerate`
- **권한**: Auth (해당 여행방 참여 멤버) · **요구사항**: `AI-08`, `AI-09`, `AI-20`, `AI-21`
- **Request Body**:
```json
{
  "userPrompt": "DAY 1의 카페를 해변보다 먼저 방문하게 순서를 바꾸고, DAY 2에 성산일출봉도 넣어줘"
}
```
  - `userPrompt`: 필수, 공백 불가, 최대 500자
- **비즈니스 규칙**:
  - 기준 `{aiItineraryId}`는 방금 생성한 `DRAFT`(`UI-17`)와 이미 저장된 `SAVED`(`UI-18`) 모두 허용합니다. 단, 반드시 동일한 `tripId` 소속이어야 합니다(`404 AI_ITINERARY_NOT_FOUND`).
  - 기준 원본 레코드는 **절대 수정하지 않고**, `base_itinerary_id = {aiItineraryId}`를 기록한 **새로운 `DRAFT` 레코드**를 생성합니다.
  - 현재 공동 일정 등록 장소·여행 기간·기준 일정 요약·`userPrompt`를 입력으로 사용하며, 동시 1건·호출 상한·30초 타임아웃·출력 검증 규칙은 1.1과 동일합니다.
- **성공 응답 (`201 Created`)**: `AiItineraryDetailResponse` (1.1과 동일, `baseItineraryId`에 기준 ID 포함)
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `AI_NO_REGISTERED_PLACES` (`400`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`), `AI_ITINERARY_NOT_FOUND` (`404`), `AI_CONCURRENT_GENERATION` (`409`), `AI_RATE_LIMIT_EXCEEDED` (`429`), `AI_GENERATION_FAILED` (`502`), `AI_GENERATION_TIMEOUT` (`504`)

---

### 1.3 AI 일정 저장 (`DRAFT` → `SAVED`, 방별 최대 3개)
- **Method / Path**: `POST /api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}/save`
- **권한**: Auth (해당 여행방 참여 멤버) · **요구사항**: `AI-10`, `AI-11`
- **Request Body**:
```json
{
  "title": "제주 서부 여유 코스 v2"
}
```
  - `title`: 선택(생략·공백이면 AI 제안 기본 제목 유지), 입력 시 최대 100자
- **비즈니스 규칙 (단일 트랜잭션)**:
  - `trips` 행을 `SELECT ... FOR UPDATE`로 잠가 동시 저장 경쟁 상태를 차단합니다.
  - 해당 `tripId` 소속 `ai_itineraries` 확인. 이미 `SAVED` 상태라면 멱등하게 성공(또는 제목만 갱신) 처리합니다.
  - 현재 방의 `status = 'SAVED'` 개수가 **3개 이상**이면 **`409 AI_SAVED_LIMIT_EXCEEDED`** (`details: { savedCount: 3, maxSaveLimit: 3 }`) 반환. 이때 방금 생성한 `DRAFT` 레코드는 **삭제하지 않고 그대로 유지**하므로, 사용자가 기존 저장본 1개를 삭제한 뒤 동일 `{aiItineraryId}`로 다시 저장 API를 호출할 수 있습니다(`AI-11`).
  - 3개 미만이면 `status = 'SAVED'`, `title`, `saved_by_user_id = principal.userId()`, `saved_at = NOW()`로 갱신합니다.
- **성공 응답 (`200 OK`)**: `AiItineraryDetailResponse` (`status: "SAVED"`, `savedAt` 채워짐)
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`), `AI_ITINERARY_NOT_FOUND` (`404`), `AI_SAVED_LIMIT_EXCEEDED` (`409`)

---

### 1.4 여행방 저장(`SAVED`) AI 일정 목록 조회
- **Method / Path**: `GET /api/v1/trips/{tripId}/ai-itineraries`
- **권한**: Auth (해당 여행방 참여 멤버) · **요구사항**: `AI-13`
- **비즈니스 규칙**: 해당 `tripId`의 `status = 'SAVED'` 레코드만 최근 저장순(`saved_at DESC, id DESC`)으로 최대 3건 반환합니다. 다른 여행방의 AI 일정은 절대 노출하지 않습니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "tripId": 10,
    "savedCount": 2,
    "maxSaveLimit": 3,
    "currentTripDays": 3,
    "items": [
      {
        "aiItineraryId": 301,
        "title": "제주 서부 여유 코스 v2",
        "totalDays": 3,
        "periodMismatch": false,
        "placeCount": 4,
        "summaryReason": "제주시 서부 권역 중심으로 이동 거리를 줄였습니다.",
        "savedByNickname": "제주러버",
        "savedAt": "2026-12-11T19:22:00+09:00",
        "createdAt": "2026-12-11T19:20:00+09:00"
      }
    ]
  },
  "timestamp": "2026-12-11T19:25:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`)

---

### 1.5 AI 추천 일정 단건 상세 조회 (읽기 전용)
- **Method / Path**: `GET /api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}`
- **권한**: Auth (해당 여행방 참여 멤버) · **요구사항**: `AI-07`, `AI-08`, `AI-14`
- **비즈니스 규칙**:
  - `DRAFT` 및 `SAVED` 모두 읽기 전용으로 조회 가능합니다.
  - 현재 여행방 기간(`currentTripDays`)과 저장 당시 일수(`totalDays`)를 비교해 `periodMismatch`(예: 3일 저장본을 2일 여행방에서 볼 때 `true`)와 초과 DAY 여부 힌트를 함께 내려주어, 프론트엔드 적용 확인 모달(`UI-19`)의 사전 안내를 지원합니다.
- **성공 응답 (`200 OK`)**: `AiItineraryDetailResponse` (1.1과 동일)
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`), `AI_ITINERARY_NOT_FOUND` (`404`)

---

### 1.6 저장된 AI 일정 삭제
- **Method / Path**: `DELETE /api/v1/trips/{tripId}/ai-itineraries/{aiItineraryId}`
- **권한**: Auth (해당 여행방 참여 멤버 누구나 — 방장 구분 없음) · **요구사항**: `AI-15`, `ROOM-06`
- **비즈니스 규칙**:
  - 해당 `tripId` 소속 `ai_itineraries` 행을 삭제합니다(`ai_itinerary_places`는 FK `ON DELETE CASCADE`로 자동 삭제, 이 일정을 참조하던 재생성본의 `base_itinerary_id`는 `ON DELETE SET NULL`).
  - 이미 적용된 공동 일정(`trip_plan_places`) 및 다른 저장 AI 일정에는 전혀 영향을 주지 않습니다.
- **성공 응답 (`200 OK`)**: `ApiResponse.success()` (`data: null`)
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `TRIP_FORBIDDEN` (`403`), `TRIP_NOT_FOUND` (`404`), `AI_ITINERARY_NOT_FOUND` (`404`)

---

## 2. 유진 담당 `apply-ai` 연동 계약 (`AI-16~19`)

AI 추천 결과 화면(`UI-17`) 및 저장 상세 화면(`UI-18`)의 **"공동 일정에 적용"** 버튼은 사용자가 확인 모달(`UI-19`)에서 승인할 때 **유진 담당 `plan` 도메인 API**를 호출합니다. (`ai` 도메인은 `trip_plan_places` 테이블을 직접 수정하지 않습니다.)

- **호출 API (양유진 소유)**: `POST /api/v1/trips/{tripId}/plan/apply-ai`
- **Request Body 계약**:
```json
{
  "aiItineraryId": 301,
  "expectedVersion": 4
}
```
- **기대 동작 (정책서 §3.3, `AI-17`, `AI-18`)**:
  - `AiItineraryService.getItinerarySnapshot(tripId, aiItineraryId)`로 읽기 전용 스냅샷 조회
  - 단일 트랜잭션 + `trips.planning_version` 낙관적 락 검증(충돌 시 `409 PLAN_VERSION_CONFLICT`)
  - 기존 DAY 배치를 AI 일정으로 교체, 미배치 기존 장소는 후보지 유지, 과거 제거됐던 유효 `Place`는 재등록, `day_number > currentTripDays` 초과 DAY 장소는 후보지로 자동 배치
  - 저장된 AI 원본(`ai_itineraries`)은 절대 수정하지 않음
