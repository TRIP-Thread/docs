# 채팅·공유 REST 및 STOMP API 명세

> 담당 양유진 · P0  
> 근거 문서 · 요구사항 명세서 v1.1, 비즈니스 정책서, 논리적 ERD v1.3
> 공통 계약 · [여행방·초대](./trip-invitation.md) · [공동 일정](./plan.md) · [API 및 DTO 규격](../conventions/api-convention.md) · [예외 처리](../conventions/error-handling.md)

- **범위** · 채팅 내역, 방 진입 시 읽음 처리, 장소·게시물 공유, 공유 장소 모아보기, 실시간 텍스트 송수신.
- **기존 연동 계약** · `POST /api/v1/trips/{tripId}/messages/share`와 `/user/queue/errors`를 사용한다.
- **리뷰 대상** · 방 단위 STOMP 연결, 신규 REST·STOMP 주소, 메시지 응답 필드 및 정렬 규칙.

## 1. 공통 규약

| 항목           | 규약                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| REST 기본 경로 | `/api/v1`                                                                                 |
| 인증·권한      | `Authorization: Bearer {accessToken}`. 해당 방의 활성 멤버만 접근                         |
| 성공·실패      | 성공은 `ApiResponse<T>`, 실패는 `ErrorResponse`                                           |
| 채팅 메시지 시각 | ISO-8601 KST, 밀리초 포함. 예시 `2026-12-14T14:15:07.310+09:00`                           |
| 방 접근 실패   | 존재하지 않거나 삭제된 방은 `404 TRIP_NOT_FOUND`, 활성 방의 비멤버는 `403 TRIP_FORBIDDEN` |
| 목록           | 결과가 없으면 `[]`                                                                        |

### 참여 경계 적용 범위

| 조회 또는 전달                                             | 적용 범위                                                                                          |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 채팅 내역·커서 페이지·재접속 후 내역·최근 메시지·미확인 수 | 같은 방의 `messageId > joined_after_message_id`. 경계가 `null`이면 같은 방의 전체 메시지가 대상    |
| 실시간 신규 메시지                                         | 수신자가 발행 대상에 포함되는 시점에 활성 멤버이며 메시지가 그 멤버의 현재 참여 경계를 통과해야 함 |
| 공유 장소 모아보기                                         | 활성 멤버에게 같은 방의 전체 공유 장소를 제공. 현재 참여 전의 장소 참조도 포함                     |

채팅방 목록은 [GET /trips](./trip-invitation.md#11-get-trips)를 사용한다. 공유 카드의 일정 추가·제거는 [공동 일정 장소 변경 API](./plan.md#3-장소-추가이동제거순서)를 사용한다.

## 2. REST

| Method | Path                             | 성공 | 요구사항                                             |
| ------ | -------------------------------- | ---- | ---------------------------------------------------- |
| GET    | `/trips/{tripId}/messages`       | 200  | CHAT-02, CHAT-05, CHAT-08, CHAT-11, CHAT-14, CHAT-17 |
| POST   | `/trips/{tripId}/messages/read`  | 200  | CHAT-16                                              |
| POST   | `/trips/{tripId}/messages/share` | 201  | CHAT-06~08, PLACE-08, FEED-14~15                     |
| GET    | `/trips/{tripId}/shared-places`  | 200  | CHAT-09~14                                           |

### 2.1 GET /trips/{tripId}/messages

| 쿼리              | 규칙                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `beforeMessageId` | 선택, 양의 정수. 첫 조회에서 생략하고 이전 페이지를 조회할 때 직전 응답의 `nextCursor`를 전달 |
| `size`            | `1~50`, 기본값 `30`                                                                           |

- **범위** · 같은 방의 현재 참여 경계를 적용한다. 커서가 있으면 `messageId < beforeMessageId`인 메시지만 조회한다.
- **페이지 정렬** · 조건에 맞는 최신 `size`건을 고른 뒤, `items`는 `messageId` 오름차순으로 반환한다.
- **다음 페이지** · 같은 방·현재 참여 경계·커서 조건을 통과한 메시지 중 더 오래된 항목이 있을 때만 `hasNext: true`와 현재 페이지의 가장 오래된 ID를 `nextCursor`로 반환한다. 마지막 페이지와 빈 페이지는 `hasNext: false`, `nextCursor: null`이다.
- **재입장** · 이전 참여 구간의 화면 목록과 커서를 비우고 `beforeMessageId` 없이 다시 조회한다. 이전 커서를 전송해도 서버는 현재 참여 경계를 적용한다.

**`200 OK` 응답 · `CursorResponse<ChatMessage>`**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "messageId": 105,
        "tripId": 17,
        "sender": { "userId": 7, "nickname": "유진", "profileImageUrl": null },
        "type": "TEXT",
        "content": "DAY 2에 여기 어때요?",
        "post": null,
        "places": [],
        "createdAt": "2026-12-14T14:15:07.310+09:00"
      }
    ],
    "nextCursor": 105,
    "hasNext": true
  },
  "timestamp": "2026-12-14T14:16:00+09:00"
}
```

### 2.2 POST /trips/{tripId}/messages/read

- **요청** · 본문 생략. 채팅방 진입 시 호출한다.
- **처리** · 현재 참여 경계 이후의 최신 메시지 ID로 `last_read_message_id`를 갱신한다. 표시할 메시지가 없으면 `null`이다. 같은 참여 구간의 중복·동시 호출에서 읽음 위치는 뒤로 가지 않으며, 이전 참여 구간에서 시작된 갱신은 재입장 후 초기화된 읽음 위치에 반영하지 않는다.
- **미확인 메시지** · 방 목록에서는 참여 경계와 읽음 위치를 모두 초과한 다른 사용자의 메시지를 센다. 읽음 위치가 `null`이면 참여 경계만 적용한다.

**`200 OK`의 `data`**

```json
{ "tripId": 17, "lastReadMessageId": 105 }
```

### 2.3 POST /trips/{tripId}/messages/share

| `type`        | 필수 대상 | 저장하는 장소 참조             |
| ------------- | --------- | ------------------------------ |
| `PLACE_SHARE` | `placeId` | 해당 장소 1개                  |
| `POST_SHARE`  | `postId`  | 공유 시점의 사진 태그 고유 장소 ID 1~5개 |

각 요청에 유형에 맞는 양의 정수 ID 하나를 보낸다.

```json
{ "type": "PLACE_SHARE", "placeId": 12 }
```

```json
{ "type": "POST_SHARE", "postId": 301 }
```

- **저장** · 메시지와 장소 참조를 한 트랜잭션에서 저장한다. 장소 공유는 `PlaceService.getPlaceSummaries`, 게시물 공유는 `FeedService.getPostShareData`를 사용한다.
- **여행 코스가 있는 게시물** · `POST_SHARE` 카드와 공유 장소 모아보기는 사진 태그만 사용한다. 코스에만 있는 장소를 `chat_message_places`나 STOMP 메시지에 추가하지 않는다. 코스는 [게시물 상세](place-feed.md)에서 확인하며 원본 삭제·탈퇴 후에도 기존 사진 태그 장소는 유지한다.
- **`201 Created`** · 저장된 `ChatMessage`를 `data`로 반환한다. 커밋 후 같은 메시지를 STOMP로 발행한다.
- **`400 CHAT_SHARE_TARGET_INVALID`** · 지원하지 않는 유형, 대상 ID 누락·동시 전달·유형 불일치, 존재하지 않는 장소 또는 공유할 수 없는 게시물.

### 2.4 GET /trips/{tripId}/shared-places

| 항목      | 규칙                                                                                 |
| --------- | ------------------------------------------------------------------------------------ |
| 집계 범위 | 같은 방의 전체 `chat_message_places` 참조                                            |
| 중복 제거 | 같은 방에서 `placeId`마다 한 항목 |
| 공유 시각 | `lastSharedAt`은 해당 방·장소의 `MAX(chat_message_places.created_at)`. `yyyy-MM-dd'T'HH:mm:ss+09:00` 형식으로 반환 |
| 정렬      | `lastSharedAt` 내림차순, 동률이면 `placeId` 내림차순                                 |
| 페이징    | `page`는 0 이상, 기본 0. `size`는 1~50, 기본 20                                      |
| `200 OK`  | `PageResponse<SharedPlaceItem>`. 각 항목은 `ChatPlace`의 필드 및 `lastSharedAt` 포함 |

**응답 항목 예시**

```json
{
  "placeId": 12,
  "name": "협재해수욕장",
  "category": "ATTRACTION",
  "thumbnailUrl": "https://example.com/places/hyeopjae.jpg",
  "latitude": 33.3939,
  "longitude": 126.2397,
  "registration": { "status": "DAY", "dayNumber": 2 },
  "lastSharedAt": "2026-12-14T14:17:00+09:00"
}
```

## 3. 메시지 DTO

`ChatMessage`는 REST 내역, 공유 응답, STOMP 발행에 공통 사용한다.

| 공통 필드             | 의미                                                                            |
| --------------------- | ------------------------------------------------------------------------------- |
| `messageId`, `tripId` | 메시지 ID와 여행방 ID                                                           |
| `sender`              | `userId`, `nickname`, `profileImageUrl`. 탈퇴한 발신자의 이름은 `탈퇴한 사용자` |
| `type`, `createdAt`   | 메시지 유형과 생성 시각                                                         |

| `type`        | `content`               | `post`       | `places`                                |
| ------------- | ----------------------- | ------------ | --------------------------------------- |
| `TEXT`        | 전체 본문, 최대 1,000자 | `null`       | `[]`                                    |
| `PLACE_SHARE` | `null`                  | `null`       | `ChatPlace` 1개                         |
| `POST_SHARE`  | `null`                  | `SharedPost` | 공유 당시 고유 장소의 `ChatPlace` 1~5개 |

- **`ChatPlace`** · `placeId`, `name`, `category`, `thumbnailUrl`, `latitude`, `longitude`, `registration`. 장소의 `thumbnailUrl`은 URL 문자열로 항상 반환한다. `registration`은 [공동 일정 등록 상태 DTO](./plan.md#장소-등록-상태-dto)를 사용한다. 내역이나 공유 장소를 다시 조회하면 현재 상태를 반환한다.
- **`SharedPost`** · `postId`, `deleted`, `authorNickname`, `contentPreview`, `thumbnailUrl`. 채팅 내역을 다시 조회할 때 `FeedService.getPostShareData`로 원본의 현재 삭제 여부를 확인한다. 원본이 삭제됐으면 `deleted: true`와 저장된 `postId`를 반환하고, 작성자 이름·미리보기·썸네일은 `null`로 설정한다.
- **장소 참조** · `places`는 메시지에 저장된 `chat_message_places`를 기준으로 채운다. 피드 서비스가 삭제된 원본의 장소를 내려주지 않아도 채팅 카드와 모아보기의 장소는 유지한다.
- **이미 열린 카드** · 원본을 열 때 `404 FEED_POST_NOT_FOUND`를 받으면 게시물 영역만 이용 불가로 전환한다. 카드의 장소 영역은 유지한다.
- **긴 텍스트** · API는 전체 본문을 반환한다. 화면에서 200자 이상 또는 5줄 이상인 본문을 접고 더보기를 제공한다.

## 4. WebSocket 및 STOMP

### 연결·발행·구독

| 동작                 | 경로 또는 헤더                                      | 검증·처리                                                                       |
| -------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| WebSocket 핸드셰이크 | `/ws/chat`                                          | STOMP 전송 연결                                                                 |
| `CONNECT`            | `Authorization: Bearer {accessToken}`, `tripId: 17` | JWT와 해당 방의 활성 멤버십 확인. 한 연결을 한 방에 귀속                        |
| `SUBSCRIBE`          | `/topic/trips/{tripId}/messages`                    | 연결된 방과 구독할 방의 일치 여부, JWT와 현재 멤버십 재검증                     |
| `SEND`               | `/app/trips/{tripId}/messages`                      | 연결된 방과 발행할 방의 일치 여부, JWT와 현재 멤버십 재검증. 본문은 텍스트 요청 |
| `SUBSCRIBE`          | `/user/queue/errors`                                | 현재 연결의 JWT·활성 방 멤버십을 검증하고 요청한 세션의 업무 오류를 전달 |

**텍스트 `SEND` 예시**

```json
{ "content": "DAY 2에 여기 어때요?" }
```

- **발신자** · 인증 주체에서 결정한다. 클라이언트는 `/topic/**`로 직접 `SEND`할 수 없다.
- **발행** · 커밋 후 `ChatMessage`를 발행한다. 유효한 발신자 자신의 구독도 포함한다. 수신 세션별로 활성 멤버십과 참여 경계를 확인한다.
- **이탈·방 삭제** · 멤버 이탈이 확정되면 해당 사용자의 그 방 연결을 모두 종료한다. 방 삭제가 확정되면 그 방의 연결을 모두 종료한다. 구독 해제가 비동기로 진행되더라도 각 세션으로 전달하기 직전에 현재 멤버십과 참여 경계를 확인해 후속 전달을 차단한다. 재입장한 사용자는 새 연결에서 현재 참여 경계를 적용한다.
- **중복 표시** · 공유 REST 응답과 실시간 메시지를 모두 받은 경우 `messageId`를 기준으로 같은 메시지를 한 번만 표시한다.

### 오류 전달

클라이언트는 연결 후 방의 메시지 토픽과 개인 오류 큐를 구독한 다음 텍스트를 전송한다. 연결 실패는 STOMP `ERROR`로 처리한다.

| 상황                         | 처리                                                             |
| ---------------------------- | ---------------------------------------------------------------- |
| `CONNECT` 인증·인가 실패 | 공통 `ErrorResponse`를 담은 STOMP `ERROR` 프레임을 반환하고 연결 종료 |
| `SUBSCRIBE`·`SEND` 인증·인가 실패 | 해당 프레임을 거절하고 `ErrorResponse`를 담은 STOMP `ERROR`를 반환한 뒤 연결 종료 |
| 유효한 연결의 메시지 처리 중 업무 오류 | `/user/queue/errors`에 `ErrorResponse`를 보내고 연결 유지. 같은 사용자의 다른 방·기기 연결에는 전달하지 않음 |
| `content`가 없거나 공백뿐임  | `CHAT_MESSAGE_EMPTY`                                             |
| `content`가 1,000자를 초과함 | `CHAT_MESSAGE_TOO_LONG`                                          |

```json
{
  "success": false,
  "code": "CHAT_MESSAGE_EMPTY",
  "message": "메시지 내용을 입력해 주세요.",
  "timestamp": "2026-12-14T14:20:00+09:00"
}
```

## 5. 저장 규칙과 수용 기준

- **참여 경계** · 텍스트와 공유 메시지는 방의 `trips` 행을 잠근 뒤 활성 멤버십을 다시 확인하고 메시지 ID를 발급해 저장한다. 초대 수락도 같은 행을 잠근 뒤 최신 커밋 메시지 ID를 기록한다.
- **공유 장소 보존** · 장소 참조는 `chat_message_places`에 저장한다. 게시물 삭제나 작성자 탈퇴 후에도 저장된 참조로 카드와 모아보기를 구성한다.
- **재연결 범위** · 재접속 후 내역 조회에도 현재 참여 경계를 적용한다. 누락 구간 자동 보충과 재전송 전략은 `CHAT-15`의 P1이다.

| 시나리오     | 확인 기준                                                                                |
| ------------ | ---------------------------------------------------------------------------------------- |
| TC-06~08     | 직접 공유, 중복 제거, 원본 게시물 삭제 후 장소 참조 보존                                 |
| TC-09~13     | 카드의 일정 등록 상태 표시와 후보지·DAY 추가·제거 연동                                   |
| TC-24, TC-32 | 다른 방 접근 거절. 같은 사용자로 여러 탭을 연 상태에서 이탈해도 해당 방의 기존 구독 모두에 새 메시지를 전달하지 않음. 업무 오류는 요청한 세션에만 전달 |
| TC-35~36 | 첫 참여·재입장 직전의 메시지는 조회·수신·미확인 집계에서 제외. 이전 커서로 조회해도 경계를 넘을 수 없고, 이전에 공유된 장소는 모아보기에서 조회 가능 |
| TC-37        | 긴 텍스트의 전체 본문을 반환하고 화면에서 접기·더보기를 제공                             |
