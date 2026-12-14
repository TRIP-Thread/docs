# 여행방·초대 API 명세

> 담당 양유진 · P0  
> 근거 문서 · 요구사항 명세서 v1.1, 비즈니스 정책서, 논리적 ERD v1.2, 팀 API·에러 컨벤션  
> 공통 계약 · [API 및 DTO 규격](../conventions/api-convention.md) · [예외 처리 및 에러 코드](../conventions/error-handling.md) · [논리적 ERD](../database/논리적_ERD_설계서.md)

- **범위:** 여행방 REST 5개와 초대 REST 5개. 채팅 내역과 공동 일정 상세는 후속 명세에서 다룬다.
- **리뷰 대상:** 신규 경로, 화면용 응답 필드, 목록 정렬, 여러 명 선택 시 단건 발송 방식.

## 공통 규약

| 항목      | 규약                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------- |
| 기본 경로 | `/api/v1`                                                                                            |
| 인증      | `Authorization: Bearer {accessToken}`. 요청자는 `AuthPrincipal`에서 결정                             |
| 성공 응답 | `ApiResponse<T>`. 생성은 `201`, 조회·변경·상태 전이는 `200`. 반환할 값이 없으면 `200`과 `data: null` |
| 실패 응답 | `ErrorResponse`. 인증 실패는 `COMMON_UNAUTHORIZED`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`       |
| 입력 오류 | 형식·타입 오류는 `400 COMMON_BAD_REQUEST`, 입력 제약 위반은 `400 COMMON_INVALID_INPUT`               |
| 날짜·시각 | 날짜 `YYYY-MM-DD`, 시각 ISO-8601 KST(`+09:00`)                                                       |
| 빈 목록   | `[]`                                                                                                 |

**방 접근 오류**

- `404 TRIP_NOT_FOUND` · 없는 방 또는 논리 삭제된 방
- `403 TRIP_FORBIDDEN` · 활성 방의 비멤버
- 초대 수락·거절은 2.3의 대상자 권한과 방 상태를 따로 확인한다.

**공통 성공 응답 예시 · 반환 데이터 없음**

```json
{
  "success": true,
  "data": null,
  "timestamp": "2026-12-14T14:00:00+09:00"
}
```

## 1. 여행방

| Method | Path                         | 권한      | 성공 | 요구사항                                     |
| ------ | ---------------------------- | --------- | ---- | -------------------------------------------- |
| GET    | `/trips`                     | 인증      | 200  | ROOM-01, ROOM-04, CHAT-01, CHAT-16, PLACE-09 |
| POST   | `/trips`                     | 인증      | 201  | ROOM-02~04                                   |
| GET    | `/trips/{tripId}`            | 활성 멤버 | 200  | ROOM-05~07                                   |
| PATCH  | `/trips/{tripId}/period`     | 활성 멤버 | 200  | ROOM-06, ROOM-10, PLAN-02, PLAN-15~17        |
| DELETE | `/trips/{tripId}/members/me` | 활성 멤버 | 200  | ROOM-08~09, CHAT-04                          |

### 1.1 GET /trips

- **조회 범위** · 로그인한 사용자가 활성 멤버인 방. 내 여행 목록과 채팅 목록이 함께 사용한다.

**쿼리 파라미터**

| Query     | 규칙                                                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| `placeId` | 선택, 양의 정수. 장소 상세에서 방을 고를 때 전달한다. 같은 방의 공동 일정 내 위치를 `selectedPlaceRegistration`에 반환한다. |
| `page`    | 선택, 0 이상의 정수. 기본 `0`이다.                                                                                          |
| `size`    | 선택, `1`~`50`의 정수. 기본 `20`이다.                                                                                       |

**`200 OK` 응답**

`data`는 `PageResponse<TripListItem>`이며 `items`, `page`, `size`, `totalElements`, `totalPages`, `hasNext`를 포함한다. 초대 목록도 같은 페이징 규칙을 사용한다.

| 항목 필드                                 | 의미                                                   |
| ----------------------------------------- | ------------------------------------------------------ |
| `tripId`, `title`, `startDate`, `endDate` | 방 ID, 여행명, 시작일과 종료일                         |
| `memberCount`                             | 활성 참여 인원                                         |
| `planningVersion`                         | 현재 공동 일정 버전                                    |
| `lastMessage`                             | 현재 참여 중 조회할 수 있는 최근 메시지. 없으면 `null` |
| `unreadCount`                             | 읽음 위치 이후에 다른 사용자가 보낸 메시지 수          |
| `selectedPlaceRegistration`               | `placeId`를 전달한 경우에만 포함하는 장소 등록 상태    |

**최근 메시지와 읽지 않은 메시지**

- 같은 방에서 `joined_after_message_id`를 초과한 메시지만 집계한다. 참여 경계가 `null`이면 이 조건을 생략한다.
- `lastMessage`는 `messageId`, `type`, `preview`, `createdAt`을 포함한다. `createdAt`은 밀리초가 포함된 KST 시각이다.
- `unreadCount`는 위 참여 경계를 통과하고 `last_read_message_id`를 초과한 다른 사용자의 메시지 수다. 읽음 위치가 `null`이면 참여 경계만 적용한다.

**정렬과 장소 선택**

- **정렬** · 조회 가능한 최근 메시지 시각 내림차순. 해당 메시지가 없는 방은 생성 시각을 쓰고, 동률이면 `tripId` 내림차순이다.
- **장소 상태** · `selectedPlaceRegistration`은 `status`와 `dayNumber`를 포함한다. `status`는 `UNREGISTERED`, `CANDIDATE`, `DAY` 중 하나다. `DAY`의 `dayNumber`는 양의 정수다.
- **예외** · 장소가 없으면 `404 PLACE_NOT_FOUND`, 참여 중인 방이 없으면 빈 목록을 반환한다.

**응답 예시 · 장소 필터를 전달한 경우**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "tripId": 17,
        "title": "제주 여행",
        "startDate": "2026-12-18",
        "endDate": "2026-12-20",
        "memberCount": 2,
        "planningVersion": 4,
        "lastMessage": null,
        "unreadCount": 0,
        "selectedPlaceRegistration": { "status": "DAY", "dayNumber": 1 }
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1,
    "hasNext": false
  },
  "timestamp": "2026-12-14T14:00:00+09:00"
}
```

### 1.2 POST /trips

**요청 본문**

| 필드        | 필수 | 검증                                                          |
| ----------- | :--: | ------------------------------------------------------------- |
| `title`     |  O   | 앞뒤 공백 제거 후 1~100자                                     |
| `startDate` |  O   | `YYYY-MM-DD`                                                  |
| `endDate`   |  O   | `YYYY-MM-DD`. 시작일보다 이르면 `400 TRIP_INVALID_DATE_RANGE` |

여행 일수는 양 끝 날짜를 포함한다. 시작일과 종료일이 같으면 1일이다.

```json
{ "title": "제주 여행", "startDate": "2026-12-18", "endDate": "2026-12-20" }
```

**`201 Created` 응답**

- 방 생성과 생성자 멤버 등록은 한 트랜잭션에서 처리한다.
- 초기 상태는 메시지·등록 장소가 비어 있고 `planningVersion`은 `0`이다.
- 아래는 응답의 `data` 예시다.

```json
{
  "tripId": 17,
  "title": "제주 여행",
  "startDate": "2026-12-18",
  "endDate": "2026-12-20",
  "totalDays": 3,
  "memberCount": 1,
  "planningVersion": 0
}
```

### 1.3 GET /trips/{tripId}

**`200 OK` 응답**

방 생성 응답의 필드에 아래 두 목록을 추가한다.

| 필드                 | 포함 대상        | 항목 필드                                                     |
| -------------------- | ---------------- | ------------------------------------------------------------- |
| `members`            | 활성 참여자      | `userId`, `nickname`, `profileImageUrl`, `joinedAt`           |
| `pendingInvitations` | 유효한 대기 초대 | `invitationId`, `invitee`, `inviter`, `status`, `requestedAt` |

- `invitee`와 `inviter`는 `userId`, `nickname`, `profileImageUrl`을 가진 사용자 요약이다.
- `pendingInvitations`의 상태는 `PENDING`이다. 대상자가 탈퇴한 건은 목록에서 제외한다.
- 발송자가 탈퇴해도 활성 방의 대기 초대는 유효하다. 발송자 `nickname`은 `탈퇴한 사용자`로 표시한다.
- 채팅 내역은 채팅 API에서 조회한다.

### 1.4 PATCH /trips/{tripId}/period

**요청 본문**

| 필드              | 필수 | 검증                                              |
| ----------------- | :--: | ------------------------------------------------- |
| `startDate`       |  O   | `YYYY-MM-DD`                                      |
| `endDate`         |  O   | `YYYY-MM-DD`, 시작일 이상                         |
| `expectedVersion` |  O   | 조회 응답에서 읽은 `planningVersion`. 0 이상 정수 |

```json
{ "startDate": "2026-12-18", "endDate": "2026-12-19", "expectedVersion": 4 }
```

**`200 OK` 응답 및 반영 범위**

- `data`에는 `tripId`, `startDate`, `endDate`, `totalDays`, 변경 후 `planningVersion`이 포함된다.
- 기존 DAY 번호를 유지하고, 새 기간을 벗어난 DAY의 장소는 후보지로 옮긴다.
- 기간·장소·버전을 한 트랜잭션에서 변경한다. 성공하면 공동 일정 전체의 `planningVersion`을 1 증가시키고, 실패하면 세 값 모두 이전 상태를 유지한다.

| 실패                          | 조건 및 처리                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `400 TRIP_INVALID_DATE_RANGE` | 종료일이 시작일보다 앞섬                                                               |
| `409 PLAN_VERSION_CONFLICT`   | 버전 불일치. `details.currentVersion`을 반환하며 클라이언트는 최신 방·일정을 다시 조회 |

### 1.5 DELETE /trips/{tripId}/members/me

- **성공 응답** · `200 OK`, `data: null`.
- **이탈한 멤버** · 내 여행·채팅 목록에서 방을 제거하고, 진행 중인 채팅 연결의 해당 방 접근을 해제한다.

| 이탈 후 상태              | 처리                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 활성 멤버가 남음          | 방과 일정 유지                                                                                                 |
| 마지막 활성 멤버가 이탈함 | 방·연결 일정 논리 삭제. `trip_invitations.status`는 유지하고, 방 삭제 상태에 따라 대기 초대의 수락·거절을 차단 |

## 2. 초대

| Method | Path                                 | 권한            | 성공 | 요구사항                |
| ------ | ------------------------------------ | --------------- | ---- | ----------------------- |
| POST   | `/trips/{tripId}/invitations`        | 활성 멤버       | 201  | INV-01~03, INV-09       |
| GET    | `/invitations/received`              | 인증, 받은 본인 | 200  | INV-04                  |
| GET    | `/invitations/sent`                  | 인증, 보낸 본인 | 200  | INV-07, INV-09          |
| POST   | `/invitations/{invitationId}/accept` | 대상자          | 200  | INV-05, INV-08, ROOM-09 |
| POST   | `/invitations/{invitationId}/reject` | 대상자          | 200  | INV-06, INV-08          |

### 2.1 POST /trips/{tripId}/invitations

**요청 및 응답**

- **대상 검색** · `GET /api/v1/users/search?nickname={q}`.
- **요청 본문** · `{"inviteeUserId":42}`. 여러 명을 선택했다면 한 명씩 호출하고 결과를 개별 처리한다.
- **일부 성공** · 성공한 초대는 유지한다. 화면에는 실패한 대상과 사유를 개별 표시하고, 재시도할 때는 실패한 대상만 요청한다.
- **`201 Created`** · `data`는 새 `InvitationItem`이다. 상태는 `PENDING`이고, 멤버 등록은 초대 수락 시 처리한다.
- **거절 후 재초대** · 같은 API를 호출해 새 초대를 만들고 기존 거절 이력을 유지한다.

| 실패                       | 조건                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `400 INV_SELF_NOT_ALLOWED` | 자기 자신에게 발송                                                                           |
| `404 USER_NOT_FOUND`       | 대상이 존재하지 않거나 탈퇴한 상태                                                           |
| `409 INV_ALREADY_MEMBER`   | 대상이 현재 해당 방의 활성 멤버                                                              |
| `409 INV_ALREADY_PENDING`  | 해당 방·대상에 이미 대기 중인 초대가 있음. `pending_guard` 유니크 제약 충돌도 이 오류로 처리 |

### 2.2 GET /invitations/received 및 GET /invitations/sent

| 목록       | 조회 범위                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| `received` | 내가 대상인 활성 방의 유효한 `PENDING` 초대                                                           |
| `sent`     | 내가 발송한 활성 방의 `PENDING`, `ACCEPTED`, `REJECTED` 초대. 탈퇴한 대상자에게 보낸 대기 초대는 제외 |

- **응답** · `PageResponse<InvitationItem>`. `page`와 `size`는 여행방 목록과 같다.
- **정렬** · 요청 시각 내림차순. 동률이면 `invitationId` 내림차순.
- **탈퇴한 발송자** · 방이 활성 상태면 대기 초대는 유효하다. 발송자 이름은 `탈퇴한 사용자`로 표시한다.
- **재초대 버튼** · `REJECTED`에서 표시하고, 발송 시점에 초대 가능 조건을 다시 검사한다.

**응답 항목 예시 · `InvitationItem`**

```json
{
  "invitationId": 91,
  "tripId": 17,
  "tripTitle": "제주 여행",
  "startDate": "2026-12-18",
  "endDate": "2026-12-20",
  "inviter": { "userId": 7, "nickname": "유진", "profileImageUrl": null },
  "invitee": { "userId": 42, "nickname": "민지", "profileImageUrl": null },
  "status": "PENDING",
  "requestedAt": "2026-12-14T14:10:00+09:00",
  "respondedAt": null
}
```

### 2.3 POST /invitations/{invitationId}/accept 및 /reject

**요청 및 응답**

- **요청** · 본문 생략.
- **`200 OK` 공통 필드** · `invitationId`, `tripId`, `status`, `respondedAt`.

| 동작 | 응답 상태  | 멤버십 처리                              |
| ---- | ---------- | ---------------------------------------- |
| 수락 | `ACCEPTED` | 대상자의 멤버십 활성화 및 참여 경계 기록 |
| 거절 | `REJECTED` | 기존 멤버십 유지                         |

**수락 처리 순서**

1. 수락과 메시지 저장은 같은 `trips` 행을 먼저 잠근다. 메시지 저장은 잠금을 얻은 뒤 ID를 발급한다.
2. 수락 처리에서 방의 최신 상태와 대기 초대를 확인한다. 수락 전 해당 방에 커밋된 마지막 메시지 ID를 참여 경계로 사용한다. 메시지가 없으면 경계는 `null`이다.
3. 멤버십 활성화, 참여 시각, `joined_after_message_id`, 초대 상태를 한 트랜잭션에서 저장한다. 재입장 시 새 참여 경계를 기록하고 이전 읽음 위치를 초기화한다.

**마지막 멤버 이탈과 수락이 겹치는 경우**

| 상황                                             | 처리                                             |
| ------------------------------------------------ | ------------------------------------------------ |
| 수락 확정 전에 두 요청이 모두 처리 대기로 등록됨 | 마지막 멤버 이탈을 먼저 처리한다. 방 삭제 후 수락 요청은 `409 INV_TRIP_DELETED`를 반환한다. |
| 수락이 이미 확정된 뒤 이탈 요청이 들어옴         | 새 멤버를 포함한 활성 인원으로 방 유지 여부 판단 |

서비스가 같은 방의 대기 요청을 확인해 이탈 우선순위를 적용한다. 이탈과 수락 모두 같은 `trips` 행을 잠근 뒤 방 상태와 활성 멤버를 다시 확인한다. 행 잠금은 변경을 직렬화하며, 대기 요청의 선택 순서는 서비스가 결정한다.

| 실패                        | 조건                                               |
| --------------------------- | -------------------------------------------------- |
| `404 INV_NOT_FOUND`         | 초대 없음                                          |
| `403 INV_FORBIDDEN`         | 요청자가 해당 초대의 대상자가 아님                 |
| `409 INV_TRIP_DELETED`      | 대기 초대가 속한 방이 삭제되어 수락·거절할 수 없음 |
| `409 INV_ALREADY_RESPONDED` | 초대가 이미 수락 또는 거절됨                       |

## 3. 서버 내부 연동 및 수용 기준

- `TripService.requireActiveMember(Long tripId, Long userId)`는 활성 방과 멤버십을 검증한다. 채팅·일정·AI 도메인이 공통 사용한다.
- `TripService.leaveAllTripsOnWithdraw(Long userId)`는 회원 탈퇴 트랜잭션에서 활성 참여 방을 모두 이탈시키며 방별 마지막 멤버 처리를 적용한다.

### 수용 기준

| 시나리오     | 확인 항목                                 |
| ------------ | ----------------------------------------- |
| TC-01, TC-02 | 수락 전후 접근 권한과 거절 시 멤버 미등록 |
| TC-31        | 거절 이력 보존과 새 초대 발송             |
| TC-32~33     | 이탈 후 내 여행·채팅 목록에서 제거        |
| TC-34        | 동시 대기 시 이탈 우선 및 수락 `409 INV_TRIP_DELETED`. 수락 확정 후 이탈 시 활성 멤버가 남으면 방 유지 |
| TC-35        | 수락 이전 채팅의 조회·노출 제한           |
| TC-44        | 기간 단축 시 초과 DAY 장소의 후보지 이동 및 공동 일정 버전 1 증가 |
| TC-16 연계   | 같은 버전으로 기간 변경과 장소 추가가 겹치면 하나만 반영되고, 나머지 요청은 `409 PLAN_VERSION_CONFLICT`와 `details.currentVersion`을 반환 |
