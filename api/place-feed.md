# API 명세서 · 장소 (`PLACE`) · 여행 피드 (`FEED`) · 초기 콘텐츠 (`BOOT`)

> **담당**: 배형준 · **기준**: P0 MVP 및 P1 여행 코스 · **공통 규격**: [api-convention.md](../conventions/api-convention.md) · [error-handling.md](../conventions/error-handling.md)

---

## 1. PLACE 도메인 (장소 탐색·상세·요약·저장)

> **카테고리 코드 (`PlaceCategory`)**: `ATTRACTION`(관광지), `CAFE`(카페), `RESTAURANT`(음식점). 화면의 `전체` 탭은 `category` 쿼리 파라미터를 생략하여 조회합니다.

### 1.1 장소 목록 및 검색
- **Method / Path**: `GET /api/v1/places`
- **권한**: Auth · **요구사항**: `PLACE-04`
- **Query Parameter**:
  - `keyword`: 선택 — 장소명(`name`) 또는 지역(`region`)·주소(`address`) 부분 검색
  - `category`: 선택 — `ATTRACTION` | `CAFE` | `RESTAURANT` (생략 시 전체)
  - `region`: 선택 — 지역 필터
  - `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**: 검색어 미입력 시 기본 정렬(`id ASC` 또는 `created_at DESC`)로 목록 반환, 결과 없으면 빈 배열 `items: []`.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "placeId": 12,
        "name": "협재해수욕장",
        "region": "제주특별자치도 제주시",
        "category": "ATTRACTION",
        "address": "제주특별자치도 제주시 한림읍 한림로 329-10",
        "latitude": 33.3942850,
        "longitude": 126.2397240,
        "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
        "bookmarked": true
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-11T19:00:00+09:00"
}
```
- **주요 에러**: `PLACE_CATEGORY_INVALID` (`400`), `COMMON_UNAUTHORIZED` (`401`)

---

### 1.2 장소 상세 조회 (카카오맵 좌표 + AI 장소 요약 캐시)
- **Method / Path**: `GET /api/v1/places/{placeId}`
- **권한**: Auth · **요구사항**: `PLACE-05`, `PLACE-06`, `PLACE-11`
- **비즈니스 규칙**:
  - `places`와 `place_ai_summaries`를 `LEFT JOIN`하여 DB 캐시 요약을 즉시 반환합니다(실시간 LLM 호출 없음).
  - `aiSummary`가 존재하지 않아도(`null`) 장소 기본 정보와 좌표는 정상 반환합니다(장애 격리).
  - 장소 상세의 `공유` 버튼은 유진 담당 `POST /api/v1/trips/{tripId}/messages/share`를, `공동 일정 담기` 버튼은 `POST /api/v1/trips/{tripId}/plan/places`를 호출합니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "placeId": 12,
    "name": "협재해수욕장",
    "region": "제주특별자치도 제주시",
    "category": "ATTRACTION",
    "address": "제주특별자치도 제주시 한림읍 한림로 329-10",
    "latitude": 33.3942850,
    "longitude": 126.2397240,
    "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
    "description": "에메랄드빛 바다와 비양도가 한눈에 보이는 제주 서부 대표 해변입니다.",
    "bookmarked": true,
    "aiSummary": {
      "summaryText": "수심이 얕고 맑아 가족·연인 여행객에게 인기가 높으며, 일몰 시간대 비양도 풍경이 특히 아름답습니다.",
      "summaryType": "INITIAL",
      "generatedAt": "2026-12-11T12:00:00+09:00"
    }
  },
  "timestamp": "2026-12-11T19:00:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `PLACE_NOT_FOUND` (`404`)

---

### 1.3 장소 관련 피드 목록 조회
- **Method / Path**: `GET /api/v1/places/{placeId}/posts`
- **권한**: Auth · **요구사항**: `PLACE-07`
- **Query Parameter**: `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**:
  - `post_images.place_id = #{placeId}`와 `posts.deleted_at IS NULL` 조건으로 조회하며, 한 게시물의 여러 이미지에 동일 장소가 연결되어 있어도 **게시물은 중복 없이 1건만** 반환합니다(`EXISTS` 또는 `DISTINCT`).
  - 코스에만 포함된 장소는 관련 피드 대상이 아닙니다. 카테고리 필터도 사진 태그를 기준으로 합니다.
  - 최신순(`posts.created_at DESC, posts.id DESC`) 정렬, AI 초기 피드 포함.
- **성공 응답 (`200 OK`)**: `PageResponse<PostSummaryResponse>` *(2.1 홈 피드 응답 항목과 동일)*
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `PLACE_NOT_FOUND` (`404`)

---

### 1.4 개인 장소 저장
- **Method / Path**: `POST /api/v1/places/{placeId}/bookmark`
- **권한**: Auth · **요구사항**: `PLACE-10`
- **비즈니스 규칙**: `place_bookmarks(user_id, place_id)` 등록. 이미 저장된 경우에도 에러 없이 멱등하게 `200 OK` 반환(복합 PK 기반 `ON DUPLICATE KEY UPDATE` 등으로 최초 저장 시각 유지·타 제약 위반은 그대로 전파). 공동 일정 등록 상태와 완전히 독립됩니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "placeId": 12,
    "bookmarked": true
  },
  "timestamp": "2026-12-11T19:05:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `PLACE_NOT_FOUND` (`404`)

---

### 1.5 개인 장소 저장 해제
- **Method / Path**: `DELETE /api/v1/places/{placeId}/bookmark`
- **권한**: Auth · **요구사항**: `PLACE-10`
- **비즈니스 규칙**: `place_bookmarks`에서 삭제(미저장 상태여도 멱등하게 성공).
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "placeId": 12,
    "bookmarked": false
  },
  "timestamp": "2026-12-11T19:06:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `PLACE_NOT_FOUND` (`404`)

---

### 1.6 마이페이지 내 저장 장소 목록 조회
- **Method / Path**: `GET /api/v1/users/me/bookmarked-places`
- **권한**: Auth · **요구사항**: `PLACE-10`, `USER-03`
- **Query Parameter**: `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**: 최근 저장순(`place_bookmarks.created_at DESC`) 정렬. **개인 저장은 공동 일정과 완전히 분리되므로 여행방 일정 등록 상태(`DAY N`/`후보지`/`미등록`) 필드를 포함하지 않습니다.**
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "placeId": 12,
        "name": "협재해수욕장",
        "region": "제주특별자치도 제주시",
        "category": "ATTRACTION",
        "address": "제주특별자치도 제주시 한림읍 한림로 329-10",
        "thumbnailUrl": "https://tong.visitkorea.or.kr/cms/resource/...",
        "bookmarkedAt": "2026-12-11T19:05:00+09:00"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-11T19:07:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`)

---

## 2. FEED 도메인 (여행 피드·좋아요)

> **P1 여행 코스** · FEED-21~27, TC-55~60에 대응합니다. 기존 엔드포인트를 확장하며 [ERD-18](../database/decisions.md#erd-18-피드-여행-코스-보존-2026-12-23)의 게시 시점 저장 방식을 따릅니다.

### 2.1 홈 피드 목록 조회
- **Method / Path**: `GET /api/v1/posts`
- **권한**: Auth · **요구사항**: `FEED-01`, `FEED-10`, `FEED-18`, `FEED-25` *(P1 `FEED-02`: 추후 `category` 쿼리 파라미터 확장 예정)*
- **Query Parameter**: `page` (기본 `0`), `size` (기본 `20`, 최대 `50`)
- **비즈니스 규칙**:
  - 일반 회원 게시물과 초기 AI 생성 게시물(`is_ai_generated = true`, `author = null`)을 최신순(`created_at DESC, id DESC`)으로 통합 조회합니다.
  - 논리 삭제된 게시물(`posts.deleted_at IS NOT NULL`)은 제외합니다.
  - 각 게시물의 `images`는 `sortOrder` 오름차순(1~5)으로 정렬되며 이미지마다 연결된 `place` 요약 정보를 포함합니다.
  - `PostSummaryResponse.courseSummary`는 첨부한 DAY 수(`dayCount`)와 장소 수(`placeCount`)만 제공합니다. DAY 1과 3을 선택하면 2일입니다. 코스가 없는 기존 글·AI 글은 `null`이며 홈에서 버튼을 숨깁니다. 값이 있으면 **코스 보기 · 2일 3곳**과 같이 표시하고 누르면 해당 상세의 코스 영역으로 이동합니다.
  - 페이지에 포함된 게시물별로 코스 행을 일괄 집계합니다(`COUNT(DISTINCT day_number)`, `COUNT(*)`). 이미지·좋아요와 직접 다중 조인해 건수나 페이지 경계가 달라지지 않도록 합니다. 같은 요약 DTO를 쓰는 관련 피드·작성자 목록에도 동일한 필드가 적용됩니다.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "postId": 55,
        "aiGenerated": false,
        "author": {
          "userId": 101,
          "nickname": "제주러버",
          "profileImageUrl": "/uploads/profiles/2026/12/a1b2c3.webp"
        },
        "content": "협재에서 바다 보고 바로 근처 카페 다녀왔어요!",
        "placeMode": "MULTI",
        "images": [
          {
            "postImageId": 201,
            "imageUrl": "/uploads/posts/2026/12/img1.webp",
            "sortOrder": 1,
            "place": {
              "placeId": 12,
              "name": "협재해수욕장",
              "category": "ATTRACTION"
            }
          },
          {
            "postImageId": 202,
            "imageUrl": "/uploads/posts/2026/12/img2.webp",
            "sortOrder": 2,
            "place": {
              "placeId": 25,
              "name": "한림 바다뷰 카페",
              "category": "CAFE"
            }
          }
        ],
        "courseSummary": { "dayCount": 2, "placeCount": 3 },
        "likeCount": 14,
        "liked": true,
        "mine": true,
        "createdAt": "2026-12-11T18:30:00+09:00",
        "updatedAt": "2026-12-11T18:30:00+09:00"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-11T19:10:00+09:00"
}
```
> **AI 생성 피드 표현 (`FEED-18`)**: `aiGenerated: true`, `author: null`, `mine: false`. 프론트는 `aiGenerated === true`일 때 명확한 `AI 생성` 배지와 안내 문구를 표시하며 좋아요·공유·상세 기능은 동일하게 제공합니다.

---

### 2.2 게시물 단건 상세 조회
- **Method / Path**: `GET /api/v1/posts/{postId}`
- **권한**: Auth · **요구사항**: `FEED-20`, `FEED-10`, `FEED-18`, `FEED-26`~`27`
- **비즈니스 규칙**: 논리 삭제된 게시물(`deleted_at IS NOT NULL`) 조회 시 `404 FEED_POST_NOT_FOUND`.
- **성공 응답 (`200 OK`)**: `PostDetailResponse`. 목록 항목의 `courseSummary` 대신 `course`를 반환하고 각 이미지의 `place`에는 `address`, `thumbnailUrl`을 추가할 수 있습니다. 작성·본문 수정 성공 시에도 같은 상세 DTO를 반환합니다.

**상세 응답 중 코스 부분** · 미첨부·기존 글·초기 AI 글은 `"course": null`입니다.

```json
{
  "course": {
    "days": [
      {
        "dayNumber": 1,
        "places": [
          { "placeId": 12, "name": "협재해수욕장", "category": "ATTRACTION", "visitOrder": 1 },
          { "placeId": 25, "name": "한림 바다뷰 카페", "category": "CAFE", "visitOrder": 2 }
        ]
      },
      {
        "dayNumber": 3,
        "places": [
          { "placeId": 48, "name": "성산일출봉", "category": "ATTRACTION", "visitOrder": 1 }
        ]
      }
    ]
  }
}
```

- 게시물 조회 권한이 있는 회원은 원본 방 참여 여부와 무관하게 게시 당시의 DAY·장소 ID·순서를 봅니다. 현재 장소명·카테고리는 `places`에서 조회합니다. 방 ID·이름, 여행 날짜, 동행 정보, 일정 버전은 코스 응답에 포함하지 않습니다.
- DAY 번호와 방문 순서 오름차순입니다. 본문 아래 첫 DAY를 펼치고 나머지는 접습니다. 장소를 누르면 `placeId`로 장소 상세에 진입합니다. 지도·자동차 경로 조회는 없습니다.
- 원본 일정 변경·방 이탈·방 삭제 후에도 코스를 유지합니다. 게시물 삭제·작성자 탈퇴 시에는 상세 전체가 조회되지 않습니다.
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `FEED_POST_NOT_FOUND` (`404`)

---

### 2.3 게시물 작성 (`multipart/form-data`)
- **Method / Path**: `POST /api/v1/posts`
- **권한**: Auth · **Content-Type**: `multipart/form-data` · **요구사항**: `FEED-03`~`09`, `FEED-16`, `FEED-17`, `FEED-21`~`24`
- **Request Parts**:
  1. `images`: 파일 리스트 (`1~5개`, 장당 ≤ 5MB, `jpg/jpeg/png/webp`, 전달 순서가 곧 `sortOrder = 1..N`)
  2. `request` (`application/json`):
```json
{
  "content": "협재에서 바다 보고 바로 근처 카페 다녀왔어요!",
  "placeMode": "MULTI",
  "placeIds": [12, 25],
  "course": {
    "tripId": 15,
    "expectedVersion": 7,
    "days": [
      { "dayNumber": 1, "placeIds": [12, 25] },
      { "dayNumber": 3, "placeIds": [48] }
    ]
  }
}
```
- **서버 검증 규칙 (필수)**:
  - `content`: 필수, 공백 불가, 최대 1,000자.
  - `images`: 1~5장 범위 벗어나면 `400 FEED_IMAGE_COUNT_INVALID`; 파일 형식·용량 위반 시 `400 FILE_INVALID_TYPE` / `FILE_SIZE_EXCEEDED`.
  - `placeMode == SINGLE`: `placeIds` 크기가 `1`이어야 하며(또는 모든 이미지에 동일 ID), 모든 `post_images` 행에 동일한 `place_id`를 저장합니다.
  - `placeMode == MULTI`: `placeIds.size() == images.size()`여야 하며, 모든 요소가 `null`이 아니어야 합니다(`400 FEED_PLACE_MAPPING_REQUIRED`).
  - 전달된 모든 `placeId`가 실제 `places` 테이블에 존재하는지 검증(`404 PLACE_NOT_FOUND`).
  - 로컬 파일 저장 후 DB INSERT 실패 시 방금 저장한 파일 보상 삭제.

#### 선택 입력 `course` (P1)

`course`를 생략하거나 `null`로 보내면 일반 게시물입니다. 사진·장소 태그 검증은 그대로 적용됩니다. [참여 여행방 목록](trip-invitation.md)에서 한 방을 고르고 [공동 일정](plan.md)에서 배치된 DAY를 하나 이상 선택합니다. 전체 선택도 비어 있지 않은 DAY를 명시적으로 보냅니다.

| 필드 | 계약 |
| --- | --- |
| `tripId` | 양의 정수. 작성자가 현재 참여하는 한 여행방의 ID |
| `expectedVersion` | 미리보기에서 확인한 `planningVersion`. 0 이상의 정수 |
| `days` | 비어 있지 않은 배열. `dayNumber`는 1부터 여행 일수 이내의 정수로, 중복 없이 오름차순 |
| `days[].placeIds` | DAY별로 하나 이상인 양의 정수 ID 배열. 해당 DAY의 원래 방문 순서에서 일부를 뺀 결과만 허용하며 전체 코스에서 중복 불가. 사진 태그와 일치할 필요가 없고 사진 장수 제한을 적용하지 않음 |

장소를 모두 제외한 DAY는 전송하지 않습니다. 모든 DAY가 비면 첨부를 해제합니다. 화면에서 공개할 장소와 순서를 확인한 후 등록합니다.

1. 인증 및 요청 형식 확인 후 게시물 저장 트랜잭션에서 [공동 일정 검증 계약](plan.md#5-서버-내부-연동과-수용-기준)에 따라 방과 활성 멤버십, 버전을 확인합니다. 버전이 맞을 때만 DAY 소속·순서를 검증합니다.
2. 후보지, 임의 추가, DAY 간 이동, 재정렬을 거부합니다. 예를 들어 원본 `[12, 19, 25]`에서 `[12, 25]`는 허용하고 `[25, 12]`는 거부합니다. 원본 DAY 번호를 유지하고 각 DAY의 방문 순서를 1부터 다시 매깁니다.
3. `posts`, `post_images`, `post_course_places`를 함께 저장합니다. 실패 시 전체를 롤백하고 이번 요청에서 저장한 이미지 파일을 정리합니다. 원본 공동 일정과 버전은 바꾸지 않습니다.

| 코스 첨부 오류 | 처리 |
| --- | --- |
| `400 FEED_COURSE_INVALID` | 필수 하위 필드 누락·타입/범위 오류·빈 배열·중복·소속 불일치·순서 변경. 선택 내용을 확인하도록 안내 |
| `403 TRIP_FORBIDDEN` / `404 TRIP_NOT_FOUND` | 비참여·이탈 또는 없는 방·삭제된 방. 다른 방을 선택하거나 첨부 해제 |
| `409 PLAN_VERSION_CONFLICT` | `details.currentVersion` 제공. 사진과 본문을 유지하고 최신 일정 재선택 또는 첨부 해제 후 등록. 자동 재시도 금지 |

- **성공 응답 (`201 Created`)**: `PostDetailResponse`
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `FEED_IMAGE_COUNT_INVALID` (`400`), `FEED_PLACE_MAPPING_REQUIRED` (`400`), `FILE_INVALID_TYPE` (`400`), `FILE_SIZE_EXCEEDED` (`400`), `PLACE_NOT_FOUND` (`404`), `FILE_STORAGE_FAILED` (`500`)

---

### 2.4 게시물 본문 수정
- **Method / Path**: `PATCH /api/v1/posts/{postId}`
- **권한**: Auth (작성자 본인만) · **요구사항**: `FEED-19`
- **Request Body**:
```json
{
  "content": "수정된 본문 내용입니다. (최대 1,000자)"
}
```
- **비즈니스 규칙**:
  - AI 생성 피드(`author_id IS NULL`) 또는 타인 게시물 수정 시도 → `403 FEED_FORBIDDEN`.
  - 공유 카드 정합성 유지를 위해 **본문(`content`)만 수정 허용**하며 이미지·장소 태그·코스는 추가·교체·삭제할 수 없습니다. 수정 요청 DTO는 `content`만 읽습니다. `course`를 함께 보내면 해당 필드를 무시하고 기존 코스를 그대로 반환합니다.
- **성공 응답 (`200 OK`)**: `PostDetailResponse`
- **주요 에러**: `COMMON_INVALID_INPUT` (`400`), `COMMON_UNAUTHORIZED` (`401`), `FEED_FORBIDDEN` (`403`), `FEED_POST_NOT_FOUND` (`404`)

---

### 2.5 게시물 논리 삭제
- **Method / Path**: `DELETE /api/v1/posts/{postId}`
- **권한**: Auth (작성자 본인만) · **요구사항**: `FEED-13`, `FEED-14`, `FEED-17`
- **비즈니스 규칙**:
  - 작성자 본인 검증 후 `posts.deleted_at = NOW()` 기록.
  - 코스는 게시물과 함께 조회 대상에서 제외합니다. 채팅에 보존하는 장소에는 코스에만 있는 장소가 포함되지 않습니다.
  - 이미 채팅방에 공유된 `chat_messages`와 `chat_message_places` 스냅샷 및 로컬 이미지 파일(MVP)은 보존합니다.
- **성공 응답 (`200 OK`)**: `ApiResponse.ok()` (`data: null`)
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `FEED_FORBIDDEN` (`403`), `FEED_POST_NOT_FOUND` (`404`)

---

### 2.6 게시물 좋아요 등록
- **Method / Path**: `POST /api/v1/posts/{postId}/like`
- **권한**: Auth · **요구사항**: `FEED-12`
- **비즈니스 규칙**: 미삭제 게시물 확인 후 `post_likes(user_id, post_id)` 등록(중복 요청 멱등 처리) 및 최신 `likeCount` 반환.
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "postId": 55,
    "liked": true,
    "likeCount": 15
  },
  "timestamp": "2026-12-11T19:12:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `FEED_POST_NOT_FOUND` (`404`)

---

### 2.7 게시물 좋아요 취소
- **Method / Path**: `DELETE /api/v1/posts/{postId}/like`
- **권한**: Auth · **요구사항**: `FEED-12`
- **성공 응답 (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "postId": 55,
    "liked": false,
    "likeCount": 14
  },
  "timestamp": "2026-12-11T19:13:00+09:00"
}
```
- **주요 에러**: `COMMON_UNAUTHORIZED` (`401`), `FEED_POST_NOT_FOUND` (`404`)

---

## 3. BOOT 운영 규격 (초기 데이터 1회 구축 · `PLACE-01~03`, `BOOT-01~04, 08`)

초기 데이터 구축은 서비스 사용자가 호출하는 공개 REST API가 아니라 **초기 데이터 구축 담당자**가 서비스 오픈 전 1회 실행하는 운영 작업입니다. (`domain/bootstrap/`, `@Profile("bootstrap")` 격리)

| 단계 | 실행 대상 | 입력 / 처리 규칙 | DB 적재 대상 |
| :-: | --- | --- | --- |
| 1 | `TourApiPlaceSeeder` | 특정 지역(시연 대상 지역 확정 후 프로퍼티 주입) TourAPI 조회 → 필수 6필드(`contentId`, 장소명, 주소, 좌표, 카테고리, 대표 이미지) 누락 제외 → `PlaceCategory` 영문 코드 매핑 → `(external_provider, external_id)` UPSERT | `places` |
| 2 | `InitialPlaceSummarySeeder` | `place_ai_summaries`가 없는 정제 장소에 대해 Spring AI로 요약 선생성 (`summary_type = INITIAL`, 트랜잭션 밖 외부 호출 + `ai_call_logs` 기록) | `place_ai_summaries`, `ai_call_logs` |
| 3 | `InitialAiFeedSeeder` | 정제 장소 기반 초기 AI 추천/소개 게시물 생성 (`is_ai_generated = true`, `author_id = NULL`, 실제 `places.id` 및 `places.thumbnail_url` 연결, 사용자 후기 위장 금지) | `posts`, `post_images`, `ai_call_logs` |
