# TRIP Thread 최종발표 심사위원 예상 Q&A (15선)

> **작성 기준**: 프로젝트 로컬 문서·구현 코드·리포트만 근거로 사용했으며, **구현 완료 / 예정(P1·향후 과제) / 미측정**을 엄격히 구분했습니다.  
> **구성 원칙**: 각 문항은 발표 현장에서 바로 말할 수 있는 **첫 답변(2~3문장)**과, 심화 질문 시 보충하는 **꼬리질문 대비 메모(1~2문장)**로 분리했습니다.  
> **의도된 미확정 항목**: Slide 05·11의 AI 여행일정 개선 지표, Slide 09의 5분 시연 영상, Slide 13의 개인 회고 최종 문구는 추후 반영 예정입니다.

---

## 1. 기획·차별점과 실증 한계

### Q01. 인스타·카톡·지도 조합이나 트리플·Wanderlog와 결정적으로 무엇이 다른가요?
- **관련 슬라이드**: Slide 02, 04
- **바로 답하기**:
  기존에는 사진 탐색, 동행 대화, 지도 검색, 일정 정리가 앱마다 끊겨 한 사람이 다시 검색해 옮겨 적어야 했습니다. TRIP Thread는 모든 게시물 사진(1~5장)에 실제 `place_id`를 필수로 연결하고, 여행방·전용 채팅방·공동 일정을 1:1로 통합했습니다. 여기에 공유 장소 중복 제거·스냅샷 보존, 낙관적 락(HTTP 409), 등록 장소 한정 승인형 AI 일정을 한 흐름으로 묶은 점이 차별점입니다.
- **꼬리질문 대비 메모**:
  원본 게시물이 논리 삭제되거나 작성자가 탈퇴해도 `chat_message_places` 스냅샷으로 공유 장소 모아보기와 일정 등록 흐름이 유지됩니다.
- **근거**:
  - `plan/02-specs/TRIP_Thread_제품_기획서.md` (§2.2 5-Why, §4.1 비교 매트릭스, §4.2 4가지 핵심 차별점)
  - `plan/02-specs/TRIP_Thread_비즈니스_정책서.md` (§1 도메인 불변식)

### Q02. 여행 준비 마찰과 시간을 줄인다는 효과를 실제 사용자로 측정해 보셨나요?
- **관련 슬라이드**: Slide 02, 04, 05, 12
- **바로 답하기**:
  실제 사용자 대상 정량 실험은 **아직 미측정 상태**입니다. PRD에 2~3쌍 동행 대상 비교 과제 검증 계획을 세웠지만, 2주 개발 기간에는 P0 구현·자동화 테스트·AWS 실배포에 집중했습니다. AI 여행일정 고도화 전후 지표 역시 병렬 평가가 끝나지 않아 추정 수치를 넣지 않았으며, 현재 검증된 범위는 기능·단위 테스트와 실배포 동작입니다.
- **꼬리질문 대비 메모**:
  Slide 04 경쟁 비교도 기획 당시 팀이 주요 사용 흐름을 기준으로 정리한 결과임을 슬라이드 하단에 명시했습니다.
- **근거**:
  - `plan/02-specs/TRIP_Thread_제품_기획서.md` (§7.1 다관점 현실 점검 — 사용자 문제·효용 "검증 전 가설")
  - `docs/presentation/01_outline_and_script.md` (§3 추후 삽입 관리표)

---

## 2. 2인 역할·명세 기반 개발(SDD) 및 테스트 근거

### Q03. 2명이 2주 만에 61개 API와 22개 화면을 개발하면서 충돌과 AI 코드 품질은 어떻게 통제했나요?
- **관련 슬라이드**: Slide 03, 15
- **바로 답하기**:
  코딩 전 첫 사흘간 SSOT 4문서(PRD·정책서·요구사항·ERD v1.2)와 REST 61개·STOMP·에러 코드 계약을 먼저 동결했습니다. 양유진이 여행방·초대·채팅·공동 일정·AI 적용·UI 설계(API 20개)를, 배형준이 인증·프로필·공지·TourAPI·장소/피드·초기 AI·Spring AI 생성(API 41개)을 맡아 타 도메인 매퍼 직접 접근을 금지했습니다. AI 활용도 계층형 `AGENTS.md` 규약 아래 CodeRabbit 1차 리뷰, GitHub Actions CI, 팀원 2차 교차 리뷰로 통제했습니다.
- **꼬리질문 대비 메모**:
  CodeRabbit은 `chill` 프로필에 경로별 보안·트랜잭션·`${}` SQL 금지·낙관적 락 점검 지침을 넣어 1차 보조 리뷰로만 활용했습니다.
- **근거**:
  - `AGENTS.md` (§1~§4 공통 작업 원칙)
  - `docs/api/README.md` (§2~§4 담당별 41개 + 20개 = 61개 API 인덱스)
  - `docs/conventions/coderabbit-ci-test.md` (§1~§3 CodeRabbit 경로별 규칙, §4 CI)

### Q04. 백엔드 자동화 테스트 수치(879건)와 프론트 28개 테스트 파일의 실제 검증 근거는 무엇인가요?
- **관련 슬라이드**: Slide 03, 05, 15
- **바로 답하기**:
  승인본과 Slide 05의 `879건(단위·슬라이스 741건 + DB 통합 138건)`은 발표 설계 승인 시점의 테스트 구성 수입니다. 현재 로컬 `main-server/target/surefire-reports/TEST-*.xml` 81개 파일을 합산하면 총 **882건 중 단위·슬라이스 61개 클래스 744건이 통과(`errors=0, failures=0`)**했고, **`MySqlIntegrationTest` 20개 클래스 138건은 격리 DB 환경변수 부재로 전량 건너뜀(`skipped=138`)** 상태입니다. 프론트엔드는 28개 테스트 파일이 있으며, GitHub Actions PR CI에서는 백엔드 `./mvnw -B test`와 프론트엔드 Oxlint·ESLint·Prettier·빌드를 자동 검증합니다.
- **꼬리질문 대비 메모**:
  GitHub Actions 러너에는 외부 MySQL이 없어 CI에서는 단위·슬라이스 테스트가 독립 실행되며, MySQL 통합 테스트 20개 클래스는 별도 격리 스키마 환경변수를 줄 때만 실행되도록 분리돼 있습니다.
- **근거**:
  - `main-server/target/surefire-reports/` (`TEST-*.xml` 81개: `tests=882`, `skipped=138`, `errors=0`, `failures=0`)
  - `main-client/src/**/*.test.js` (28개 테스트 파일)
  - `docs/conventions/coderabbit-ci-test.md` (§4 CI 워크플로우, §5 테스트 범위 및 `TC-01~53` 연계)

---

## 3. 서귀포 460곳 데이터 정제 및 초기 AI 콘텐츠

### Q05. 왜 서귀포시 460곳만 적재했고, TourAPI 515건 중 55건은 어떤 기준으로 제외했나요?
- **관련 슬라이드**: Slide 05, 06, 12
- **바로 답하기**:
  2주 MVP에서 얕은 전국 데이터보다 실제 동선 추천과 시연 품질을 검증할 단일 권역이 적합해 서귀포시(`lDongRegnCd=50`, `lDongSignguCd=130`)로 범위를 한정했습니다. `TourApiPlaceNormalizer`에서 외부 ID·장소명·주소·카테고리·제주 좌표 범위(`33.05~33.65`, `126.10~127.00`)·대표 이미지(`firstimage`)를 검증해 대표 이미지 누락 55건을 제외하고 관광지 238·음식점 150·카페 72 총 460곳을 적재했습니다.
- **꼬리질문 대비 메모**:
  수집기(`TourApiPlaceSeeder`)는 `@Profile("bootstrap")` 전용이며 `sample → collect → retry → replay` 4모드와 로컬 JSON 스냅샷으로 재실행 시에도 내부 `place_id`와 기존 소개문을 보존합니다.
- **근거**:
  - `plan/03-flows-and-plan/TRIP_Thread_서귀포시_초기_데이터_구축_계획.md` (카테고리 매핑표 515→460, 정제 기준, 4모드)
  - `main-server/src/main/java/com/tripthread/domain/bootstrap/TourApiPlaceNormalizer.java` (`normalize`)
  - `main-server/src/main/java/com/tripthread/domain/bootstrap/TourApiPlaceSeeder.java` (`@Profile("bootstrap")`)

### Q06. AI 초기 피드 20건과 장소 요약 30건이 허위 후기처럼 보이거나 런타임 비용을 유발하지 않나요?
- **관련 슬라이드**: Slide 05, 14
- **바로 답하기**:
  두 콘텐츠 모두 `bootstrap` 프로필에서 사전에 생성해 DB(`posts`, `place_ai_summaries`)에 저장하므로, 사용자가 조회할 때 런타임 LLM 호출은 발생하지 않습니다. AI 초기 피드에는 `AI 생성` 배지와 안내 문구를 노출하고, `AiContentGenerationServiceImpl`과 `SeedContentPolicy`의 정규식·규칙 검증으로 체험담 위장, 가격·소요시간 추정, 행정구역 충돌을 걸러냅니다. 요약이 없거나 생성에 실패해도 기본 장소 상세 조회는 정상 동작합니다.
- **꼬리질문 대비 메모**:
  현재 P0는 TourAPI 정제 사실 기반 초기 1회 생성이며, 사용자 공개 후기를 반영한 AI 장소 재요약은 P1 예정 항목입니다.
- **근거**:
  - `main-server/src/main/java/com/tripthread/domain/bootstrap/InitialAiFeedSeeder.java`, `InitialPlaceSummarySeeder.java`
  - `main-server/src/main/java/com/tripthread/domain/ai/service/AiContentGenerationServiceImpl.java` (`REVIEW`, `FEED_EXPERIENCE`, `validateContent`)
  - `main-server/src/main/java/com/tripthread/domain/ai/service/SeedContentPolicy.java` (`facts`, `validateSummary`, `validate`)

---

## 4. 낙관적 락(HTTP 409)과 행 잠금 차이 및 충돌 복구

### Q07. `trips` 행을 `FOR UPDATE`로 잠그는데 왜 낙관적 락(HTTP 409)을 함께 쓰나요? 행 잠금만으로 부족한가요?
- **관련 슬라이드**: Slide 10
- **바로 답하기**:
  행 잠금과 낙관적 락은 막는 구간이 다릅니다. `trips` 행 잠금(`requireActiveMemberForUpdate`)은 서버에 거의 동시에 들어온 두 트랜잭션을 직렬화할 뿐이며, 행 잠금만 쓰면 A가 `v5`로 저장하고 잠금을 푼 뒤 B가 구버전 화면(`v4`) 기준으로 A의 변경을 조용히 덮어써 버립니다. 그래서 행 잠금 직후 클라이언트의 `expectedVersion`을 DB의 `planning_version`과 대조해 불일치 시 쓰기 전에 `409 PLAN_VERSION_CONFLICT`를 반환하도록 결합했습니다.
- **꼬리질문 대비 메모**:
  장소 추가·이동·제거·순서 변경·여행 기간 변경·AI 일정 적용이 모두 `trips.planning_version` 단일 버전을 공유하므로 서로 다른 종류의 동시 수정도 충돌을 감지합니다.
- **근거**:
  - `main-server/src/main/java/com/tripthread/domain/plan/service/PlanServiceImpl.java` (`addPlace`, `movePlace`, `removePlace`, `reorderDay`, `applyAiItinerary`)
  - `main-server/src/main/java/com/tripthread/domain/trip/service/TripServiceImpl.java` (`requireActiveMemberForUpdate`, `incrementPlanningVersion`, `updateTripPeriod`)

### Q08. 409 충돌이 나면 사용자는 어떻게 복구하나요? 공동 일정도 WebSocket으로 실시간 동기화하지 않은 이유는 무엇인가요?
- **관련 슬라이드**: Slide 09, 10, 12
- **바로 답하기**:
  프론트엔드 `planController.js`가 `409 PLAN_VERSION_CONFLICT`를 받으면 `hasConflict=true`로 추가 편집을 막고 충돌 안내 모달을 띄웁니다. 사용자가 `다시 불러오기`를 누르면 서버의 최신 일정을 재조회해 안전하게 동기화한 뒤 이어서 수정할 수 있습니다. 공동 일정의 WebSocket 실시간 변경 브로드캐스트는 2인·2주 일정상 채팅 실시간성과 데이터 무결성 보장을 P0로 우선 완성하기 위해 P1 과제로 분리했습니다.
- **꼬리질문 대비 메모**:
  네트워크 오류나 5xx 응답 시에도 자동 재시도로 덮어쓰지 않고 `loadError`와 재조회 안내로 일관된 상태를 확인하게 했습니다.
- **근거**:
  - `main-client/src/composables/planController.js` (`change`, `hasConflict`, `reload`)
  - `plan/02-specs/TRIP_Thread_비즈니스_정책서.md` (§6.1 동시성 제어 — 실시간 브로드캐스트 P1)

---

## 5. 데이터 제약과 채팅 경계·보안

### Q09. `trip_plan_places` 통합, `pending_guard`, `chat_message_places` 스냅샷을 DB 제약으로 둔 이유는 무엇인가요?
- **관련 슬라이드**: Slide 07, 10
- **바로 답하기**:
  애플리케이션 선조회 후 저장 방식은 동시 요청 경합에 취약해 핵심 불변식을 MySQL 제약으로 직접 강제했습니다. 후보지와 DAY를 `trip_plan_places` 한 테이블로 합쳐 `UNIQUE(trip_id, place_id)`로 동일 장소 중복을 차단했고, MySQL에 부분 유니크 인덱스가 없어 가상 생성 컬럼 `pending_guard`와 복합 `UNIQUE(trip_id, invitee_user_id, pending_guard)`로 거절 후 재초대와 동시 중복 초대 차단을 함께 보장했습니다. 또한 `chat_message_places` 복합 FK 스냅샷으로 원글 삭제 후에도 공유 장소를 보존합니다.
- **꼬리질문 대비 메모**:
  `trip_plan_places`에서 DAY 제거와 여행 기간 단축 시 초과 DAY 장소는 삭제하지 않고 `day_number=NULL` 후보지로 단일 트랜잭션에서 복귀시킵니다.
- **근거**:
  - `main-server/src/main/resources/db/schema.sql` (`trip_invitations`, `chat_message_places`, `trip_plan_places`)
  - `docs/database/decisions.md` (`ERD-02`, `ERD-04`, `ERD-06`)

### Q10. 수락 전 채팅 차단, 마지막 멤버 이탈 경합, WebSocket/STOMP 권한 이탈은 어떻게 처리하나요?
- **관련 슬라이드**: Slide 07, 10
- **바로 답하기**:
  밀리초 시각도 겹칠 수 있어 초대 수락 시 `trips FOR UPDATE` 안에서 직전 커밋된 마지막 메시지 ID를 `joined_after_message_id`에 기록하고, 채팅 조회와 미확인 집계는 그 이후 메시지만 허용합니다(공유 장소 모아보기는 과거 공유분도 허용). 마지막 활성 멤버 이탈과 수락이 동시에 대기하면 `TripDepartureCoordinator`가 이탈을 우선 처리해 방을 논리 삭제하고 수락을 거절합니다. STOMP 연결·구독·발행(`ChatInboundInterceptor`)과 메시지 전달 직전(`ChatOutboundInterceptor`)에도 JWT와 활성 멤버십·참여 경계를 재검증합니다.
- **꼬리질문 대비 메모**:
  `TripDepartureCoordinator`는 현재 단일 JVM 인메모리 `ConcurrentHashMap` 기반이므로 다중 인스턴스 확장 시에는 별도 조율 방식 검토가 필요합니다.
- **근거**:
  - `docs/database/decisions.md` (`ERD-15`, `ERD-16`)
  - `main-server/src/main/java/com/tripthread/domain/trip/service/TripDepartureCoordinator.java`
  - `main-server/src/main/java/com/tripthread/domain/chat/websocket/ChatInboundInterceptor.java`, `ChatOutboundInterceptor.java`

---

## 6. Spring AI 읽기 전용 도구 · 검증 한계 · 400 오류 · 승인/비용 · 장애 대응

### Q11. Spring AI 읽기 전용 Tool Calling으로 환각을 어디까지 막고, 현재 검증의 한계는 무엇인가요?
- **관련 슬라이드**: Slide 11, 14
- **바로 답하기**:
  `ReadTool.call`은 빈 JSON 객체(`{}`) 외의 입력을 거절해 모델이 임의의 `tripId`나 `placeId`를 주입하지 못하게 하고, 서버가 `registeredPlan` → `placeDetails` 순서로 매 호출 멤버십과 일정 일치를 재검증합니다. 응답 JSON도 `ItineraryOutput.parse`가 미등록·중복 `placeId`, 좌표 범위, `1..totalDays`, 연속 `visitOrder`를 검사해 위반 시 저장을 거부하지만, 등록 장소 전체 포함을 필수로 요구하지는 않으며 빠진 장소는 후보지에 남깁니다. 반면 각 장소의 추천 이유(`reason`) 문장의 사실성이나 실제 도로 이동 시간·영업시간·휴무일은 현재 검증하지 못하는 한계가 있습니다.
- **꼬리질문 대비 메모**:
  `ItineraryModelClient`는 `userPrompt`와 장소명에 `SENSITIVE` 정규식 마스킹(`[삭제]`)을 적용하며, 누락된 등록 장소는 `AiItineraryManagementServiceImpl.detail`이 `omittedPlaces`로 내려 안내합니다.
- **근거**:
  - `main-server/src/main/java/com/tripthread/domain/ai/service/ItineraryModelClient.java` (`generate`, `ReadTool.call`, `SENSITIVE`)
  - `main-server/src/main/java/com/tripthread/domain/ai/service/ItineraryOutput.java` (`parse`)
  - `main-server/src/main/java/com/tripthread/domain/ai/service/AiItineraryManagementServiceImpl.java` (`detail`)

### Q12. `gpt-6-luna` 적용 시 HTTP 400 오류가 왜 발생했고, 다른 모델로 바뀌면 어떻게 동작하나요?
- **관련 슬라이드**: Slide 11
- **바로 답하기**:
  SSAFY GMS의 `gpt-6-luna` 같은 GPT-5.1+/GPT-6 계열 추론 모델에 `tool_choice="required"`와 reasoning 활성 상태가 함께 전달되면 API가 HTTP 400을 반환했습니다. `ItineraryModelClient.resolveReasoningEffort(model, toolCall)`에서 `gpt-6*` 및 `gpt-5.[1-9]*` 모델을 판별해 도구 호출 턴(`toolCall=true`)에만 `reasoningEffort("none")`을 강제 지정하여 해결했습니다. 그 외 모델로 교체되면 강제 변경 없이 설정 파일의 `reasoningEffort` 값을 그대로 전달합니다.
- **꼬리질문 대비 메모**:
  최종 JSON 응답 생성 턴(`toolCall=false`)에는 설정된 `reasoningEffort`가 있으면 사용하고, 미설정이면 `none`을 적용합니다.
- **근거**:
  - `main-server/src/main/java/com/tripthread/domain/ai/service/ItineraryModelClient.java` (`resolveReasoningEffort`, `supportsNoneReasoningEffort`)

### Q13. AI 호출 비용·남용과 장애가 채팅이나 공동 일정에 번지지 않도록 어떻게 격리하고 승인하나요?
- **관련 슬라이드**: Slide 11, 14
- **바로 답하기**:
  `AiGenerationTransactions.start`가 짧은 트랜잭션에서 `trips FOR UPDATE`로 방당 동시 `RUNNING` 1건(`409`)과 회원별 분당 5회·일 20회(`429`)를 확인해 커밋한 뒤, 외부 모델 호출은 `@Transactional(propagation = Propagation.NEVER)`로 DB 트랜잭션 밖에서 30초 데드라인 안에 실행합니다. 실패·타임아웃 시 `502`/`504`를 반환하고 별도 `REQUIRES_NEW`로 로그만 기록하므로 채팅과 수동 일정 편집은 정상 유지됩니다. 생성된 `DRAFT`와 보관된 **`SAVED`(여행방별 최대 3개 상한은 `SAVED`에만 적용)**는 읽기 전용이며, 확인 모달 승인 후 낙관적 락 `apply-ai`를 통과해야만 공동 일정이 바뀝니다.
- **꼬리질문 대비 메모**:
  `ItineraryChat.SingleUseBody`로 OkHttp 408 자동 재전송을 막았고, 미종료 고아 `RUNNING` 로그는 40초(`TIMEOUT 30s + 10s`) 후 다음 요청에서 자동 만료됩니다. 저장본이 3개여도 새 `DRAFT` 생성은 허용됩니다.
- **근거**:
  - `main-server/src/main/java/com/tripthread/domain/ai/service/AiGenerationTransactions.java`, `AiItineraryGenerationServiceImpl.java`, `AiItineraryManagementServiceImpl.java` (`MAX_SAVE_LIMIT = 3`), `GenerationRun.java`, `ItineraryChat.java`
  - `docs/api/ai-itinerary.md` (§0 AI 도메인 핵심 불변식)

---

## 7. AWS 운영 한계 및 향후 개선

### Q14. 현재 AWS EC2 한 대에 Nginx·Spring Boot·MySQL을 모두 올린 구조의 운영 한계는 무엇인가요?
- **관련 슬라이드**: Slide 06, 12
- **바로 답하기**:
  단일 `t3.small`(Swap 2GiB) 인스턴스 기반이라 네 가지 운영 한계가 있습니다. 백엔드 JAR 교체 중 API가 잠시 중단될 수 있고(실패 시 `.previous` 자동 복구는 구현), 커스텀 도메인·TLS 미적용으로 HTTP/WS 평문 통신 상태입니다. 또한 업로드 이미지(`/var/lib/tripthread/uploads`), MySQL, 인메모리 STOMP 브로커와 `TripDepartureCoordinator`가 단일 노드에 묶여 수평 확장이 어렵고, CD도 EC2 60초 폴링 타이머가 서버 안에서 직접 빌드하는 시연용 구조입니다.
- **꼬리질문 대비 메모**:
  인스턴스 중지 후 재시작 시 공개 IP가 바뀌면 Nginx `server_name`, CORS 허용 오리진, 카카오 JavaScript SDK 도메인 재설정이 필요합니다.
- **근거**:
  - `EC2-DEPLOY.md` (자동 배포 점검, 연결 정보, 1절 접속과 수동 복구, 3절 전송과 교체)
  - `main-server/src/main/java/com/tripthread/domain/trip/service/TripDepartureCoordinator.java`

### Q15. 실제 운영 서비스로 확장한다면 어떤 순서로 개선할 계획인가요?
- **관련 슬라이드**: Slide 06, 12
- **바로 답하기**:
  Slide 12의 세 단계 순서로 확장할 계획입니다. 먼저 **01 지역 데이터 확대**로 기존 TourAPI 정제 파이프라인(`sample→collect→retry→replay`)을 제주 전역과 전국 17개 시도로 넓히고 P1 사용자 후기 반영 AI 재요약을 추가합니다. 다음 **02 배포 환경 개선**으로 커스텀 도메인 기반 HTTPS/WSS를 적용하고 이미지와 DB를 각각 S3와 RDS로 분리하며, 마지막 **03 협업과 이동 경로 개선**으로 공동 일정 실시간 변경 알림(P1), 실제 도로 교통·소요시간 API 연동, 저장 AI 일정 비교(P1)와 소규모 사용자 검증을 추진하겠습니다.
- **꼬리질문 대비 메모**:
  향후 다중 서버 수평 확장까지 진행한다면, 현재 단일 인스턴스 전제인 인메모리 STOMP 브로커와 경합 조율기를 외부 브로커나 분산 저장소로 분리하는 대안을 별도로 검토해야 합니다(미확정).
- **근거**:
  - `plan/02-specs/TRIP_Thread_제품_기획서.md` (§6.1 P1·Won't Have, §7.1 검증 계획)
  - `docs/presentation/01_outline_and_script.md` (Slide 12 기대 효과 & 3단계 로드맵)
  - `EC2-DEPLOY.md` (현재 단일 EC2 기준선)
