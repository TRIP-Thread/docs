# 공동 일정·AI 적용 API 명세

> 담당 양유진 · P0  
> 기반 문서 · 요구사항 명세서 v1.1, 비즈니스 정책서, 논리적 ERD v1.3
> 연관 명세 · [여행방·초대](./trip-invitation.md) · [AI 추천 일정](./ai-itinerary.md) · [API 및 DTO 규격](../conventions/api-convention.md) · [예외 처리](../conventions/error-handling.md)

- **범위** · 공동 일정 조회, 장소 추가·이동·제거, DAY 내 방문 순서 변경, AI 추천안 적용, DAY 자동차 경로 조회(P1).
- **기존 연동 계약** · 장소 추가와 AI 적용은 팀원 문서의 경로와 요청 필드를 사용한다.
- **리뷰 대상** · 조회·이동·제거·순서 변경의 경로, 응답 DTO, 같은 위치로 이동할 때의 응답.

## 1. 공통 규약

| 항목        | 규칙                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| 기본 경로   | `/api/v1`                                                                                                          |
| 권한        | `Authorization: Bearer {accessToken}`. 해당 여행방의 활성 멤버만 조회·변경 가능                                    |
| 응답        | 성공 `ApiResponse<T>`, 실패 `ErrorResponse`                                                                        |
| 일정 버전   | 조회 결과의 `planningVersion`을 변경 요청의 `expectedVersion`으로 전송. `expectedVersion`은 필수이며 0 이상의 정수 |
| 장소 유일성 | 후보지와 모든 DAY를 통틀어 한 방 안에서 `placeId`는 한 번만 등록                                                   |
| 후보지      | `dayNumber`와 `visitOrder`가 모두 `null`                                                                           |
| DAY 장소    | `dayNumber`는 `1..totalDays`. `visitOrder`는 DAY별로 1부터 연속 부여                                               |

### 일정 변경과 충돌

- **동일 버전 사용** · 장소 변경, 순서 변경, [여행 기간 변경](./trip-invitation.md#14-patch-tripstripidperiod), AI 적용은 같은 방의 `planningVersion`을 공유한다.
- **성공** · 한 트랜잭션에서 버전을 원자적으로 비교하고, 일치할 때 장소·순서 변경과 버전 증가를 함께 반영한다. 성공한 요청마다 버전을 **1** 올리고 응답에 새 `planningVersion`을 반환한다.
- **검증 순서** · 인증·멤버십과 요청 형식을 확인한 뒤 버전을 검증한다. DAY 범위, 현재 등록 위치 등 일정 상태에 따른 검증은 일치한 버전의 상태로 수행한다. 기간이 먼저 단축되어 대상 DAY가 사라진 요청도 `409 PLAN_VERSION_CONFLICT`를 받는다.
- **동시 변경** · 같은 방에서 같은 버전으로 두 쓰기 요청이 들어오면 둘 다 반영될 수 없다. 그중 하나가 성공하면 다른 요청은 `409 PLAN_VERSION_CONFLICT`로 실패하고 `details.currentVersion`을 받는다.
- **실패** · 오류가 나면 기간·배치·순서·버전을 이전 상태로 유지한다. 클라이언트는 최신 공동 일정을 조회하고, 사용자가 다시 변경을 선택할 때 최신 버전을 사용한다.

```json
{
  "success": false,
  "code": "PLAN_VERSION_CONFLICT",
  "message": "다른 멤버가 일정을 먼저 수정했습니다. 최신 일정을 다시 불러와 주세요.",
  "details": { "currentVersion": 5 },
  "timestamp": "2026-12-14T14:30:00+09:00"
}
```

| 공통 오류                   | 조건                                                         |
| --------------------------- | ------------------------------------------------------------ |
| `401 COMMON_UNAUTHORIZED`   | 인증 정보 없음. 잘못됐거나 만료된 토큰은 공통 인증 코드 적용 |
| `403 TRIP_FORBIDDEN`        | 활성 여행방의 현재 멤버가 아님                               |
| `404 TRIP_NOT_FOUND`        | 존재하지 않거나 논리 삭제된 여행방                           |
| `400 COMMON_BAD_REQUEST`    | 요청 형식 또는 타입 오류                                     |
| `400 COMMON_INVALID_INPUT`  | 요청 필드 제약 위반                                          |
| `409 PLAN_VERSION_CONFLICT` | `expectedVersion`과 현재 버전 불일치                         |

### 엔드포인트 목록

| Method | Path                                           | 성공 | 요구사항                      |
| ------ | ---------------------------------------------- | ---- | ----------------------------- |
| GET    | `/trips/{tripId}/plan`                         | 200  | PLAN-01~02                    |
| GET    | `/trips/{tripId}/plan/days/{dayNumber}/route`  | 200  | PLAN-19                       |
| POST   | `/trips/{tripId}/plan/places`                  | 201  | PLAN-03~05, CHAT-12, PLACE-09 |
| PATCH  | `/trips/{tripId}/plan/places/{placeId}`        | 200  | PLAN-06~08                    |
| POST   | `/trips/{tripId}/plan/places/{placeId}/remove` | 200  | PLAN-08~09, CHAT-13           |
| PATCH  | `/trips/{tripId}/plan/days/{dayNumber}/order`  | 200  | PLAN-10                       |
| POST   | `/trips/{tripId}/plan/apply-ai`                | 200  | AI-16~19                      |

모든 변경에 `PLAN-15~17`의 버전·충돌 규칙이 적용된다.

## 2. 공동 일정 조회

### GET /trips/{tripId}/plan

**`200 OK`의 `data`**

| 필드                             | 의미                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `tripId`, `startDate`, `endDate` | 방 ID와 여행 기간. 날짜는 `YYYY-MM-DD`                                                       |
| `totalDays`                      | 종료일 − 시작일 + 1                                                                          |
| `planningVersion`                | 조회한 일정의 버전. 변경 요청 시 사용                                                        |
| `candidates`                     | 후보지의 `PlanPlace` 목록. 등록 행 ID 오름차순                                               |
| `days`                           | `dayNumber`, `date`, `places`를 포함한 DAY 목록. DAY 번호 오름차순. 빈 DAY의 `places`는 `[]` |

- **`PlanPlace`** · `placeId`, `name`, `category`, `thumbnailUrl`, `latitude`, `longitude`, `dayNumber`, `visitOrder`. 장소의 `thumbnailUrl`은 URL 문자열로 항상 반환한다.
- **조회 일관성** · `planningVersion`, 여행 기간, 후보지와 DAY 배치를 같은 일정 상태에서 읽어 반환한다.
- **방문 순서** · DAY 내부의 `places`는 `visitOrder` 오름차순이다.
- **날짜 계산** · 각 DAY의 `date`는 `startDate` + (`dayNumber` − 1)일이다. 여행 기간 변경으로 날짜가 밀려도 유지되는 장소의 DAY 번호는 그대로다.

```json
{
  "tripId": 17,
  "startDate": "2026-12-18",
  "endDate": "2026-12-19",
  "totalDays": 2,
  "planningVersion": 4,
  "candidates": [
    {
      "placeId": 9,
      "name": "협재해수욕장",
      "category": "ATTRACTION",
      "thumbnailUrl": "https://example.com/places/hyeopjae.jpg",
      "latitude": 33.3939,
      "longitude": 126.2397,
      "dayNumber": null,
      "visitOrder": null
    }
  ],
  "days": [
    { "dayNumber": 1, "date": "2026-12-18", "places": [] },
    { "dayNumber": 2, "date": "2026-12-19", "places": [] }
  ]
}
```

### DAY 자동차 경로 조회 · PLAN-19

`GET /api/v1/trips/{tripId}/plan/days/{dayNumber}/route?expectedVersion=7`

활성 멤버가 공동 일정을 열면 클라이언트가 경로를 표시할 수 있는 각 DAY에 대해 이 API를 호출한다. 전체 지도와 개별 DAY, 일정 목록이 같은 결과를 사용한다. `dayNumber`는 1부터 시작하며 필수 쿼리 `expectedVersion`에는 화면에 표시한 일정의 `planningVersion`(0 이상)을 보낸다. 서버가 해당 DAY의 방문 순서대로 장소를 읽는다. 후보지는 제외하며 순서와 일정 버전은 변경하지 않는다.

**200 응답의 `data` 예시** · 설명을 위해 좌표를 줄인 예시다.

```json
{
  "planningVersion": 7,
  "dayNumber": 1,
  "distanceMeters": 2100,
  "durationSeconds": 420,
  "legs": [
    {
      "fromPlaceId": 12,
      "toPlaceId": 34,
      "distanceMeters": 2100,
      "durationSeconds": 420,
      "path": [
        { "latitude": 33.49, "longitude": 126.51 },
        { "latitude": 33.495, "longitude": 126.52 },
        { "latitude": 33.501, "longitude": 126.524 }
      ]
    }
  ]
}
```

- 장소 N개에 대해 `legs`는 방문 순서대로 인접한 장소 쌍 N−1개다. 각 `path`는 출발지에서 도착지 방향으로 정렬한 도로 좌표 2개 이상이다.
- `distanceMeters`는 거리(m), `durationSeconds`는 조회 시점의 예상 운전 시간(초)이다. DAY 합계는 각 구간의 원래 값을 더하며 장소 체류 시간은 제외한다.
- 서버는 [카카오모빌리티 다중 경유지 길찾기](https://developers.kakaomobility.com/guide/navi-api/waypoints)에 출발지·경유지·도착지 좌표를 보낸다. 같은 서버에서 동시에 처리 중인 동일한 방·DAY·버전 요청은 외부 호출을 공유한다. 조회 결과는 DB에 저장하지 않는다.
- 외부 요청 전과 경로 반환 전에 활성 멤버십과 버전을 확인한다. 기존 공동 일정의 401·403·404 규칙을 따른다.

| 상태와 코드 | 처리 조건 |
| --- | --- |
| `400 COMMON_INVALID_INPUT` | 필수 버전 누락, 음수 버전 또는 숫자 형식 오류 |
| `400 PLAN_INVALID_DAY_NUMBER` | 현재 여행 기간을 벗어난 DAY |
| `400 PLAN_ROUTE_UNSUPPORTED` | 장소가 2~32개 범위를 벗어나거나 유효한 좌표가 없는 장소가 포함됨 |
| `409 PLAN_VERSION_CONFLICT` | 조회 전 또는 도중 버전 불일치. `details.currentVersion`과 기존 충돌 안내 사용 |
| `503 PLAN_ROUTE_UNAVAILABLE` | 서버 키 미설정, 외부 호출 실패·시간 초과, 경로 없음, 구간 누락 또는 잘못된 도로 좌표 |

TC-54에서는 전체와 개별 DAY 전환 시 중복 호출이 없는지, 일정 변경 후 이전 응답이 표시되지 않는지 확인한다. 일부 DAY의 조회가 실패하면 해당 DAY만 점선으로 표시하고 구간 추정값과 불완전한 전체 합계는 숨긴다.

### 장소 등록 상태 DTO

여행방 선택 목록의 `selectedPlaceRegistration`과 채팅 카드·공유 장소 목록에 공통으로 쓴다.

| `status`       | `dayNumber`    | 의미                    |
| -------------- | -------------- | ----------------------- |
| `UNREGISTERED` | `null`         | 해당 방의 일정에 미등록 |
| `CANDIDATE`    | `null`         | 후보지                  |
| `DAY`          | `1..totalDays` | 해당 DAY에 등록됨       |

## 3. 장소 추가·이동·제거·순서

### 3.1 POST /trips/{tripId}/plan/places

| 요청 필드         | 필수 | 검증                                                            |
| ----------------- | :--: | --------------------------------------------------------------- |
| `placeId`         |  O   | 등록하려는 장소의 양의 정수 ID                                  |
| `dayNumber`       |  O   | `null`이면 후보지, 정수 `1..totalDays`면 해당 DAY 마지막에 추가 |
| `expectedVersion` |  O   | 여행방 목록이나 일정 조회에서 읽은 `planningVersion`            |

- **외부 장소 상세에서 진입** · 여행방을 고르고 후보지나 DAY를 선택한다. [여행방 목록](./trip-invitation.md#11-get-trips)에 `placeId`를 보내 방별 등록 상태를 조회할 수 있다. 참여 여행방이 없으면 새 여행방 생성 화면으로 연결한다.
- **채팅에서 진입** · 현재 방의 후보지 또는 DAY를 선택한다.

**요청 예시 · 후보지 추가**

```json
{ "placeId": 12, "dayNumber": null, "expectedVersion": 4 }
```

**`201 Created`의 `data`**

```json
{
  "placeId": 12,
  "status": "CANDIDATE",
  "dayNumber": null,
  "visitOrder": null,
  "planningVersion": 5
}
```

### 3.2 PATCH /trips/{tripId}/plan/places/{placeId}

- **요청** · `dayNumber`, `expectedVersion` 모두 필수. `dayNumber: null`은 후보지를 뜻한다.
- **DAY로 이동** · 대상 DAY 마지막에 놓는다. 원래 위치가 DAY면 남은 장소의 `visitOrder`를 다시 매긴다.
- **후보지로 이동** · `dayNumber`와 `visitOrder`를 `null`로 바꾸고 원래 DAY의 순서를 정리한다.
- **같은 위치로 이동** · `400 COMMON_INVALID_INPUT`을 반환한다.
- **`200 OK`** · 추가와 같은 형식의 `data`를 반환한다.

```json
{ "dayNumber": 2, "expectedVersion": 5 }
```

### 3.3 POST /trips/{tripId}/plan/places/{placeId}/remove

**요청** · 본문에 `expectedVersion`을 보낸다.

| 제거 전 | 응답 `status` | 일정 반영 | 공유 카드의 다음 동작 |
| --- | --- | --- | --- |
| 후보지 | `UNREGISTERED` | 공동 일정에서 장소 등록 제거 | 일정 추가 |
| DAY | `CANDIDATE` | 후보지로 복귀시키고 원래 DAY의 순서를 다시 매김 | 후보지로 표시하고 제거 가능 |

- **`200 OK`** · 추가와 같은 형식의 `data`를 반환한다. 두 경우 모두 `dayNumber`와 `visitOrder`는 `null`이다.
- **보존 대상** · 원본 장소·피드·공유 메시지.

```json
{ "expectedVersion": 6 }
```

### 3.4 PATCH /trips/{tripId}/plan/days/{dayNumber}/order

| 요청 값                | 규칙                                                     |
| ---------------------- | -------------------------------------------------------- |
| 경로 `dayNumber`       | 정수 `1..totalDays`                                      |
| 본문 `placeIds`        | 해당 DAY에 현재 등록된 장소 ID 전체를 원하는 순서로 나열 |
| 본문 `expectedVersion` | 조회 응답의 `planningVersion`                            |

- **검증** · 중복·누락·다른 DAY의 ID가 있으면 `400 COMMON_INVALID_INPUT`을 반환한다.
- **반영** · 배열 순서대로 1부터 `visitOrder`를 부여한다.

**요청 예시**

```json
{ "placeIds": [18, 12, 24], "expectedVersion": 7 }
```

**`200 OK`의 `data`**

```json
{ "dayNumber": 2, "placeIds": [18, 12, 24], "planningVersion": 8 }
```

### 장소 변경 오류

| 오류                            | 조건                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `404 PLACE_NOT_FOUND`           | 추가하려는 원본 장소가 없음                                                        |
| `404 PLAN_PLACE_NOT_FOUND`      | 이동·제거하려는 장소가 해당 방 일정에 없음                                         |
| `400 PLAN_INVALID_DAY_NUMBER`   | DAY 번호가 현재 기간의 범위를 벗어남                                               |
| `409 PLAN_PLACE_ALREADY_EXISTS` | 후보지 또는 DAY에 이미 등록된 장소를 추가함. DB 중복 제약 충돌에도 같은 코드 적용  |
| `400 COMMON_INVALID_INPUT`      | 현재 위치와 같은 곳으로 이동하거나, 순서 배열에 중복·누락·다른 DAY의 장소가 포함됨 |

## 4. AI 추천안 적용

### POST /trips/{tripId}/plan/apply-ai

| 항목      | 규칙                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| 호출 시점 | 적용 확인 모달에서 사용자가 승인한 뒤 호출. 취소하면 현재 일정·버전 유지                                     |
| 적용 대상 | 현재 여행방 소속의 생성 직후 `DRAFT` 또는 저장된 `SAVED`                                                     |
| 요청      | `aiItineraryId`와 `expectedVersion` 모두 필수                                                                |
| `200 OK`  | `data`는 [공동 일정 조회 응답](#2-공동-일정-조회)과 같은 형태. 적용된 전체 배치 및 새 `planningVersion` 포함 |

- **사전 안내** · [AI 일정 상세 조회](./ai-itinerary.md#15-ai-추천-일정-단건-상세-조회-읽기-전용)의 `totalDays`를 확인 화면이 사용하는 공동 일정 조회 응답의 `totalDays`와 비교한다. 추천안이 더 길면 초과 DAY 장소가 후보지로 이동한다고 안내한다. 추천안이 더 짧으면 남는 DAY가 비워진다고 안내한다.
- **버전 선택** · AI 상세의 `periodMismatch`와 `currentTripDays`는 조회 시점의 안내 값이다. 적용 요청에는 모달의 기간 판단에 사용한 공동 일정 응답의 `planningVersion`을 그대로 보낸다. 충돌하면 최신 공동 일정과 추천 상세를 다시 조회하고 변경된 안내를 바탕으로 승인을 다시 받는다.

```json
{ "aiItineraryId": 301, "expectedVersion": 8 }
```

**적용 결과**

| 상황                                        | 처리                                                          |
| ------------------------------------------- | ------------------------------------------------------------- |
| 추천 장소의 DAY가 현재 기간 안에 있음       | 해당 DAY에 추천 순서대로 배치                                 |
| 추천 장소의 DAY가 현재 기간을 초과함        | 후보지에 배치                                                 |
| 기존 일정 장소가 새 DAY 배치에 없음         | 후보지에 유지하거나 복귀                                      |
| 제거했던 장소가 추천안에 다시 포함됨        | 유효한 장소라면 재등록. 현재 기간 안의 DAY 또는 후보지로 배치 |
| 현재 기간이 추천안보다 길어 남는 DAY가 있음 | 남는 DAY는 비움                                               |
| 기존 일정과 추천안에 같은 장소가 있음 | 추천안의 DAY가 현재 기간 안에 있으면 그 DAY에 배치하고, 범위를 초과하면 후보지에 둔다. 두 경우 모두 한 번만 등록 |

- **원자성** · 버전 검증, 추천안에 따른 최종 배치 반영, 버전 1 증가를 하나의 트랜잭션으로 처리한다.
- **원본 보존** · AI 추천 원본과 `DRAFT`·`SAVED` 상태를 유지한다. 적용된 공동 일정은 일반 일정처럼 수정할 수 있다.

| 오류                         | 조건                                                                     |
| ---------------------------- | ------------------------------------------------------------------------ |
| `404 AI_ITINERARY_NOT_FOUND` | 추천안이 없거나 다른 여행방 소속                                         |
| `404 PLACE_NOT_FOUND`        | 추천안에 들어 있는 장소를 적용 시점에 확인할 수 없음. 전체 적용 실패     |
| `409 PLAN_VERSION_CONFLICT`  | 확인 화면을 준비한 뒤 일정이나 여행 기간의 버전이 달라짐. 전체 적용 실패 |

## 5. 서버 내부 연동과 수용 기준

**피드 코스 첨부(P1 · FEED-21~24)** · 작성 화면은 기존 GET을 사용한다. 등록 시에는 PLAN이 제공하는 내부 메서드 `PlanService.getPlanForPostCourse(Long tripId, Long userId, Long expectedVersion)`를 사용한다. 별도 REST 경로는 추가하지 않는다.

1. FEED가 게시물 저장 트랜잭션에서 작성자 계정을 잠근 후 호출한다. PLAN은 `TripService.requireActiveMemberForUpdate`로 방을 잠그고 활성 멤버십을 확인한다. 기존 403·404 규칙을 적용한다.
2. 잠근 방의 버전과 비교하여 다르면 `409 PLAN_VERSION_CONFLICT`와 `details.currentVersion`을 반환한다. 최신 상태를 읽도록 이 트랜잭션은 `READ_COMMITTED`에서 수행한다. 일정과 버전은 변경하지 않는다.
3. PLAN은 후보지를 제외한 `List<DayPlaces>`를 반환한다. 각 항목은 `dayNumber`와 방문 순서대로 정렬한 `placeIds`이며 빈 DAY는 제외한다. FEED는 요청이 이 목록에서 DAY와 장소를 제외한 결과인지 검사한 뒤 [게시물과 함께 저장](place-feed.md)한다. 저장을 마칠 때까지 방 잠금을 유지하며 트랜잭션 안에서는 파일 저장이나 외부 API 호출을 하지 않는다.

| 서비스 계약                                                                | 사용 목적                                                                                                                    |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `TripService.requireActiveMember(Long tripId, Long userId)`                | 활성 방·활성 멤버 검증                                                                                                       |
| `PlanService.getPlan(Long tripId, Long userId)` | 공동 일정과 AI 입력 조회. `planningVersion`, 여행 기간, `candidates`, `days` 제공 |
| `AiItineraryService.getItinerarySnapshot(Long tripId, Long aiItineraryId)` | 적용할 추천안의 방 소속, 기간과 DAY별 장소·순서를 조회                                                                       |
| `PlaceService.getPlaceSummaries(List<Long> placeIds)`                      | 일정과 공유 화면의 장소 요약 응답 구성                                                                                       |

| 시나리오 | 확인 기준                                                                                 |
| -------- | ----------------------------------------------------------------------------------------- |
| TC-12~13 | DAY에서 제거하면 후보지로 이동. 후보지에서 제거하면 미등록. 채팅의 공유 정보는 유지       |
| TC-15~16 | 방문 순서가 재조회 후에도 유지된다. 기간 단축이 먼저 반영되어 대상 DAY가 사라져도 이전 버전의 장소 추가는 `409 PLAN_VERSION_CONFLICT`와 최신 버전을 반환한다. |
| TC-21~23 | 공동 일정과 AI 원본이 서로 독립적임. 적용 취소 시 버전과 배치 유지                        |
| TC-38    | 과거 제거한 유효 장소를 저장 AI 적용으로 다시 등록                                        |
| TC-44    | 기간 단축 시 남은 DAY의 배치를 유지하고 초과 DAY는 후보지로 이동. 버전 1 증가             |
| TC-45 | 3일 추천안을 2일 방에 적용하면 DAY 1~2는 추천 순서로 배치하고 DAY 3 장소는 후보지로 옮긴다. 기존 일정에 있던 동일 장소도 한 번만 등록된다. |

후보지 다중 선택·일괄 이동과 일정 변경 STOMP 브로드캐스트는 P1이다.
