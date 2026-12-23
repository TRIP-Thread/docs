# TRIP Thread · 프로젝트 폴더 및 패키지 구조

> **기준일**: 2026-12-14 · **상태**: 확정 (BE/FE 초기 환경 적용 완료)\
> **기반 기술**: Backend(`Java 21`, `Spring Boot 4.2.0`, `Maven(mvnw)`, `MyBatis 4.1.0`, `MySQL 8.x`, `Spring Security`, `Spring AI 2.0.2`) · Frontend(`Vue 3`, `Vite`, `JavaScript`, `Vue Router`, `Pinia`, `Axios`)  
> **연관 문서**: [Backend 코딩 컨벤션](./backend-convention.md) · [Frontend 코딩 컨벤션](./frontend-convention.md) · [논리적 ERD 설계서](../database/논리적_ERD_설계서.md)

---

## 1. 멀티 저장소 구성 (GitHub Organization: `TRIP-Thread`)

| 저장소 | 역할 | SSAFY GitLab 미러링 대상 |
| --- | --- | --- |
| `main-server` | Spring Boot 백엔드 API · WebSocket/STOMP · Spring AI | `Backend` |
| `main-client` | Vue 3 프론트엔드 웹 애플리케이션 | `Frontend` |
| `plan` | 기획서, 비즈니스 정책서, 요구사항 명세서, 유스케이스, WBS, 프로토타입 | `plan` |
| `docs` | 논리적 ERD(`schema.dbml`), 개발 컨벤션, API 명세, 발표 자료 (SSOT) | `docs` |
| `.github` | 조직 공통 Issue/PR 템플릿 및 협업 가이드(`CONTRIBUTION.md`) | - |

---

## 2. Backend (`main-server`) 폴더 및 패키지 구조

### 2.1 기본 정보

- **아키텍처 스타일**: **도메인 중심 (Package-by-Feature)** — 2인 개발 시 담당 도메인별 폴더를 물리적으로 분리해 Git 충돌을 최소화합니다.
- **루트 패키지 (`groupId`)**: `com.tripthread`
- **전역 인프라 패키지**: `com.tripthread.global`
- **비즈니스 도메인 패키지**: `com.tripthread.domain.*`
- **빌드 도구**: Maven + **Maven Wrapper (`mvnw`, `mvnw.cmd`)** — STS `Existing Maven Projects` 임포트와 터미널·CI(`./mvnw test`) 환경의 Maven 버전을 동일하게 유지합니다.

### 2.2 전체 디렉터리 트리

#### Backend (`main-server`) — Maven · Java 21 · Spring Boot 4.2.0 · MyBatis 4.1.0

```text
main-server/
├── .github/workflows/
│   ├── sync-gitlab.yml                 # SSAFY GitLab 자동 미러링
│   └── ci.yml                          # PR 빌드·테스트 CI (3단계 확정)
├── .coderabbit.yaml                    # BE AI 코드 리뷰 기준 (3단계 확정)
├── .mvn/wrapper/                       # Maven Wrapper 설정
├── mvnw                                # macOS/Linux/CI 실행 스크립트
├── mvnw.cmd                            # Windows 실행 스크립트
├── pom.xml
├── src/
│   ├── main/
│   │   ├── java/com/tripthread/
│   │   │   ├── TripThreadApplication.java
│   │   │   ├── global/                 # 앱 전역 인프라 (특정 도메인 비즈니스 로직 금지)
│   │   │   │   ├── config/             # SecurityConfig, MyBatisConfig, WebSocketConfig, SpringAiConfig, SwaggerConfig, WebMvcConfig(CORS)
│   │   │   │   ├── security/           # JwtTokenProvider, JwtAuthenticationFilter, AuthPrincipal, SecurityErrorHandlers
│   │   │   │   ├── response/           # ApiResponse, PageResponse (2단계 확정)
│   │   │   │   ├── error/              # ErrorCode, BusinessException, GlobalExceptionHandler (2단계 확정)
│   │   │   │   ├── storage/            # FileStorageService, LocalFileStorageService (이미지 업로드·보안 검증)
│   │   │   │   └── util/               # 해시, 인증 코드 생성 등 순수 공통 유틸 (최소한만 유지)
│   │   │   └── domain/
│   │   │       ├── auth/               # [형준] 회원가입·로그인·토큰·이메일인증·비번재설정·탈퇴
│   │   │       ├── user/               # [형준] 사용자 검색·프로필·마이페이지·닉네임/프로필 사진 수정
│   │   │       ├── notice/             # [형준] 공지사항 조회·ADMIN CRUD
│   │   │       ├── place/              # [형준] TourAPI 장소 마스터·검색·상세·AI 요약 조회·개인 저장
│   │   │       ├── feed/               # [형준] 피드 목록·상세·작성·본문 수정·논리 삭제·좋아요
│   │   │       ├── ai/                 # [형준] Spring AI Tool Calling 일정 생성·재생성·저장·삭제·호출 로그
│   │   │       ├── bootstrap/          # [형준] 초기 1회 데이터 구축 (@Profile("bootstrap") 전용)
│   │   │       ├── trip/               # [유진] 여행방 생성·목록·상세·기간 변경·나가기·논리 삭제·멤버십
│   │   │       ├── invitation/         # [유진] 수락형 여행방 초대 발송·조회·수락·거절·재초대
│   │   │       ├── chat/               # [유진] WebSocket/STOMP 실시간 채팅·공유·공유 장소 모아보기
│   │   │       └── plan/               # [유진] 공동 일정 후보지·DAY 관리·낙관적 락·AI 일정 적용
│   │   └── resources/
│   │       ├── application.yml         # 공통 설정 (민감값은 ${ENV_VAR} 참조)
│   │       ├── application-local.yml   # 로컬 전용 (.gitignore 대상)
│   │       ├── application-local.yml.example  # 로컬 설정 예시 템플릿 (커밋 대상)
│   │       ├── application-test.yml    # 테스트 프로파일 설정
│   │       ├── db/
│   │       │   └── schema.sql          # MySQL 8.x DDL 기준 스크립트
│   │       └── mapper/                 # MyBatis XML (도메인별 1:1 폴더 분리)
│   │           ├── auth/
│   │           ├── user/
│   │           ├── notice/
│   │           ├── place/
│   │           ├── feed/
│   │           ├── ai/
│   │           ├── trip/
│   │           ├── invitation/
│   │           ├── chat/
│   │           └── plan/
│   └── test/
│       └── java/com/tripthread/        # src/main/java 패키지 구조 1:1 미러링
└── uploads/                            # 로컬 업로드 이미지 저장 경로 (.gitignore 대상)
```

### 2.3 도메인 내부 표준 패키지 구조

각 비즈니스 도메인(`domain/{도메인}/`)은 아래 하위 패키지 구조를 표준으로 따릅니다. 해당 도메인에 필요 없는 폴더(예: `client/`)는 생략합니다.

```text
domain/{도메인}/
├── controller/    # REST 컨트롤러 또는 STOMP 메시지 컨트롤러 (*Controller.java)
├── service/       # 서비스 인터페이스 (*Service.java) + 구현체 (*ServiceImpl.java)
├── mapper/        # MyBatis 매퍼 인터페이스 (*Mapper.java)
├── domain/        # DB 테이블 1:1 매핑 모델 클래스 (User.java, Post.java, Trip.java 등)
├── dto/
│   ├── request/   # 요청 DTO (Java record, *Request.java)
│   └── response/  # 응답 DTO (Java record, *Response.java)
├── enums/         # 해당 도메인 전용 Enum (UserRole, PlaceCategory, InvitationStatus 등)
└── client/        # (선택) 외부 연동 어댑터·Spring AI Tool (TourApiClient, MailClient, TripAiTools 등)
```

> **참고 · `bootstrap` 도메인 격리 원칙**  
> TourAPI 초기 장소 수집, AI 장소 요약 선생성, 초기 AI 피드 생성은 운영 시 1회 실행하는 구축 작업입니다. 반드시 `@Profile("bootstrap")` 또는 명시적 프로퍼티 플래그로 격리하여 일반 서버 기동 시 외부 API가 자동 호출되지 않도록 보호합니다.

### 2.4 ERD 테이블 ↔ 도메인 패키지 1:1 매핑표

| 도메인 패키지 | 주 담당 | 소유 DB 테이블 (`schema.dbml` v1.3) | 관련 Enum |
| --- | :---: | --- | --- |
| `domain/auth` | 형준 | `refresh_tokens`, `email_verification_codes` | `EmailVerificationPurpose` |
| `domain/user` | 형준 | `users` | `UserRole` |
| `domain/notice` | 형준 | `notices` | - |
| `domain/place` | 형준 | `places`, `place_ai_summaries`, `place_bookmarks` | `PlaceCategory`, `PlaceSummaryType` |
| `domain/feed` | 형준 | `posts`, `post_images`, `post_course_places`, `post_likes` | `PostPlaceMode` |
| `domain/ai` | 형준 | `ai_itineraries`, `ai_itinerary_places`, `ai_call_logs` | `AiItineraryStatus`, `AiCallType`, `AiCallStatus` |
| `domain/trip` | 유진 | `trips`, `trip_members` | - |
| `domain/invitation` | 유진 | `trip_invitations` | `InvitationStatus` |
| `domain/chat` | 유진 | `chat_messages`, `chat_message_places` | `ChatMessageType` |
| `domain/plan` | 유진 | `trip_plan_places` | - |

> **네이밍 통일 근거 (`trip` vs `room`)**: ERD([schema.dbml](../database/schema.dbml))의 테이블·외래키가 `trips`, `trip_id`, `trip_members`, `trip_invitations`, `trip_plan_places`로 확정되어 있으므로, 패키지명·클래스명·API 리소스 모두 `trip`으로 통일합니다. 피드(`feed`/`posts`) 및 장소(`place`/`places`)와 용어가 전혀 겹치지 않습니다. *(WBS 초안의 `room` 표기 → `trip` 전환은 유진 님과 공유 후 동기화)*

### 2.5 도메인 간 의존 및 충돌 방지 규칙

1. **상대 도메인 `Mapper` 직접 주입 금지**: 다른 도메인의 데이터가 필요하면 반드시 상대 도메인의 **`Service` 인터페이스**를 주입받아 호출합니다.
   - 예) `FeedServiceImpl` → `PlaceService` (O) / `PlaceMapper` 직접 주입 (X)
   - 예) `AiItineraryServiceImpl` → `TripService`, `PlanService`의 읽기 메서드 호출 (O) / `TripPlanPlaceMapper` 직접 조회·수정 (X)
2. **소유 테이블 단일 쓰기 원칙**: `INSERT / UPDATE / DELETE`는 해당 테이블을 소유한 도메인 서비스에서만 수행합니다.
   - 예) 회원 탈퇴(`auth`) 시 참여 여행방 일괄 이탈은 `TripService`의 이탈 메서드를 호출하고, AI 추천 일정의 공동 일정 적용은 `PlanService`가 수행합니다.
3. **순환 참조 금지**: `A Service ↔ B Service` 상호 참조가 발생하지 않도록 의존 방향을 단방향으로 유지합니다. 양방향이 필요해 보이면 조회 전용 쿼리·서비스를 분리하거나 상위 유스케이스 서비스로 조합합니다.
4. **`global/` 변경 사전 공유**: `global/`(보안, 공통 응답, 에러 코드, 설정)은 2인 공용 영역이므로 시그니처 변경 전 반드시 상대방과 합의한 뒤 별도 PR로 반영합니다.

---

## 3. Frontend (`main-client`) 폴더 구조

라우트 화면은 `src/views/{도메인}/`, 도메인별 재사용 UI는 `src/components/{도메인}/`에 둡니다. 여러 도메인에서 사용하는 버튼과 모달은 `src/components/common/`에 둡니다.

```text
main-client/
├── .github/workflows/
│   ├── sync-gitlab.yml                 # SSAFY GitLab 자동 미러링
│   └── ci.yml                          # PR 린트(Oxlint·ESLint)·포맷·빌드 CI
├── .coderabbit.yaml                    # FE AI 코드 리뷰 기준
├── .editorconfig
├── .oxlintrc.json                      # Oxlint 정적 검사 설정
├── .prettierrc.json                    # Prettier 포맷 설정 (semi: false)
├── eslint.config.js                    # ESLint Flat Config (eqeqeq, no-var, no-console 등)
├── jsconfig.json                       # `@/*` 경로 별칭 설정
├── index.html
├── vite.config.js                      # 포트 5173 고정(`strictPort: true`), Tailwind CSS 플러그인
├── package.json
├── .env.example                        # VITE_API_BASE_URL (추후 VITE_WS_URL, VITE_KAKAO_MAP_KEY 추가)
└── src/
    ├── main.js
    ├── App.vue
    ├── api/                            # Axios 인스턴스 + 도메인별 API 함수 모듈
    │   ├── axios.js                    # 공통 인스턴스 (`withCredentials: true`, 추후 JWT/401 인터셉터)
    │   ├── health.js                   # 백엔드 헬스체크(`GET /api/v1/health`) 연동
    │   ├── auth.js · user.js · notice.js · place.js · feed.js · ai.js   # [형준]
    │   └── trip.js · invitation.js · chat.js · plan.js                  # [유진]
    ├── assets/                         # 정적 이미지, 아이콘, 전역 스타일 (`main.css`, Pretendard)
    ├── components/                     # 재사용 UI 컴포넌트 (도메인별 분리)
    │   ├── common/                     # 공용 버튼, 모달, 토스트, 로딩, 빈 상태, 확인 다이얼로그
    │   ├── auth/ · user/ · notice/ · place/ · feed/ · ai/               # [형준]
    │   └── trip/ · invitation/ · chat/ · plan/                          # [유진]
    ├── composables/                    # 재사용 Vue Composition 함수 (useAuth.js, useStomp.js 등)
    ├── layouts/                        # MainLayout.vue, AuthLayout.vue
    ├── router/                         # index.js + 인증/권한 네비게이션 가드
    ├── stores/                         # Pinia Setup Store (auth.js, ui.js 등 전역 상태만)
    ├── utils/                          # 날짜 포맷, 입력 검증, 에러 코드 파싱 등 순수 함수
    └── views/                          # 라우트 1:1 매핑 페이지 컴포넌트 (도메인별 분리)
        ├── home/                       # 초기 연결 확인 화면 (`HomeView.vue`)
        ├── auth/ · user/ · notice/ · place/ · feed/ · ai/               # [형준]
        └── trip/ · invitation/ · chat/ · plan/                          # [유진]
```

### FE 충돌 방지 규칙

- `router/index.js`, `api/axios.js`, `stores/auth.js`, `components/common/` 같은 공용 파일은 변경 전 상대방과 공유하고 작은 PR로 빠르게 머지합니다.
- 각자 담당 화면과 컴포넌트는 `views/{도메인}/`, `components/{도메인}/`, `api/{도메인}.js` 안에서 독립적으로 작업합니다.
