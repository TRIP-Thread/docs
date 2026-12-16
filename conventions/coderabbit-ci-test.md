# TRIP Thread · CodeRabbit 리뷰 기준 · CI/CD 및 테스트 범위

> **기준일**: 2026-12-14 · **상태**: BE/FE 확정 및 적용 완료\
> **연관 문서**: [폴더 및 패키지 구조](./project-structure.md) · [Backend 코딩 컨벤션](./backend-convention.md) · [Frontend 코딩 컨벤션](./frontend-convention.md) · [API 및 DTO 규격](./api-convention.md) · [예외 처리 및 에러 코드](./error-handling.md)

---

## 1. CodeRabbit 운영 원칙

- **리뷰 언어**: 한국어 (`language: "ko-KR"`)
- **리뷰 강도**: **`chill` 프로필** — 2주 스프린트 일정에서 사소한 스타일 지적 피로를 줄이고, **버그·보안·트랜잭션·도메인 불변식 위반** 위주로 집중 리뷰합니다.
- **적용 위치**: 각 레포지토리 루트(`main-server/.coderabbit.yaml`, `main-client/.coderabbit.yaml`)에 배치합니다.
  - `main-server/.coderabbit.yaml`은 BE 초기 세팅(`main-server#4`)에 적용 완료되었습니다.
  - `main-client/.coderabbit.yaml`은 FE 초기 세팅(`main-client#4`)에 적용 완료되었습니다.
- **리뷰 활용 원칙**: AI 리뷰는 1차 보조 수단이며, 최종 수용 여부는 작성자와 팀원(2차 리뷰어)이 판단합니다.

---

## 2. Backend CodeRabbit 기준 (`main-server/.coderabbit.yaml`)

1~2단계에서 확정한 BE 아키텍처·컨벤션·비즈니스 정책을 파일 경로별 지침(`path_instructions`)으로 직접 반영합니다.

```yaml
language: "ko-KR"
early_access: false

reviews:
  profile: "chill"
  request_changes_workflow: false
  high_level_summary: true
  poem: false
  review_status: true
  collapse_walkthrough: false
  auto_review:
    enabled: true
    drafts: false
    base_branches:
      - develop
      - main

  path_filters:
    - "!**/*.md"
    - "!.mvn/**"
    - "!mvnw"
    - "!mvnw.cmd"

  path_instructions:
    - path: "src/main/java/**/controller/**/*.java"
      instructions: |
        - Controller에 비즈니스 로직이 들어가 있거나 Mapper를 직접 주입·호출하는지 점검하세요.
        - 요청 DTO는 @Valid 검증이 걸려 있는지, 인증 사용자는 @AuthenticationPrincipal AuthPrincipal로 받는지 확인하세요.
        - DB 도메인 모델(User, Post, Trip 등)을 직접 반환하지 않고 Java record 응답 DTO와 ApiResponse<T>로 감싸 반환하는지 확인하세요.
        - 삭제·로그아웃 등 반환값이 없는 성공 응답도 200 OK + ApiResponse.ok() 규격을 따르는지 확인하세요.

    - path: "src/main/java/**/service/**/*.java"
      instructions: |
        - Service 인터페이스(*Service)와 구현체(*ServiceImpl)가 분리되어 있고, @RequiredArgsConstructor 생성자 주입만 사용하는지(@Autowired 필드 주입 금지) 확인하세요.
        - 외부 API(Spring AI LLM, TourAPI, SMTP 메일) 호출이 @Transactional 내부에서 실행되고 있지 않은지 반드시 점검하세요.
        - 다른 도메인의 Mapper를 직접 주입하거나 소유 외 테이블에 직접 쓰기를 시도하지 않는지 확인하세요.
        - 예외는 BusinessException(ErrorCode)으로 통일하여 던지고, 민감 정보(비밀번호, JWT, 인증코드, API 키, 일반 채팅 원문)가 로그에 출력되지 않는지 확인하세요.
        - 공동 일정·여행 기간 수정 시 planning_version 낙관적 락 검증(영향 행 0 → 409 Conflict)이 누락되지 않았는지 확인하세요.

    - path: "src/main/java/**/domain/**/*.java"
      instructions: |
        - @Data 및 클래스 레벨 @Setter 사용을 금지합니다. @Getter + @Builder + 명시적 생성자 패턴을 따르는지 확인하세요.

    - path: "src/main/java/**/dto/**/*.java"
      instructions: |
        - HTTP Request/Response DTO가 Java record로 작성되었는지, 요청 DTO에 적절한 Jakarta Validation 애노테이션이 선언되었는지 확인하세요.
        - 응답 JSON의 ID 필드명이 모호한 id 대신 {도메인}Id(userId, placeId, postId, tripId 등)로 명시되었는지 확인하세요.

    - path: "src/main/java/**/mapper/**/*.java"
      instructions: |
        - 파라미터가 2개 이상인 메서드에 @Param 애노테이션이 모두 명시되어 있는지 확인하세요.

    - path: "src/main/resources/mapper/**/*.xml"
      instructions: |
        - SQL Injection 방지를 위해 ${} 문자열 치환 사용 여부를 최우선으로 점검하세요(원칙 금지, #{} 바인딩만 허용).
        - SELECT * 사용을 지양하고 컬럼을 명시했는지 확인하세요.
        - 논리 삭제 테이블(users, posts, trips) 조회 쿼리에 deleted_at IS NULL 조건이 누락되지 않았는지 점검하세요.

    - path: "src/main/java/**/global/security/**/*.java"
      instructions: |
        - 비회원 허용 화이트리스트(회원가입/로그인/재발급/비번재설정/이메일인증/공지 조회) 외 보호 API가 모두 인증을 강제하는지 확인하세요.
        - Refresh Token이 HttpOnly 쿠키로 전달되고 DB에는 SHA-256 해시만 저장되는지, 401/403 응답이 공통 ErrorResponse 포맷을 따르는지 확인하세요.

chat:
  auto_reply: true
```

---

## 3. Frontend CodeRabbit 기준 (`main-client/.coderabbit.yaml`)

```yaml
# yaml-language-server: $schema=https://coderabbit.ai/integrations/schema.v2.json
# 팀 기준: https://github.com/TRIP-Thread/docs/blob/main/conventions/frontend-convention.md
language: "ko-KR"

reviews:
  profile: "chill"
  request_changes_workflow: false
  high_level_summary: true
  poem: false
  review_status: true
  auto_review:
    enabled: true
    drafts: false
    base_branches:
      - "^develop$"
      - "^main$"

  path_filters:
    - "!**/*.md"
    - "!package-lock.json"
    - "!dist/**"

  path_instructions:
    - path: "src/**/*.vue"
      instructions: |
        - <script setup> 다음에 <template>을 배치하고, Tailwind CSS를 기본으로 사용하며 필요한 컴포넌트 스타일만 <style scoped>에 두는지 확인하세요.
        - 화면은 views/{도메인}/, 재사용 UI는 components/{도메인}/, 여러 도메인의 공용 UI는 components/common/에 두는지 확인하세요.
        - v-for의 고유 ID 기반 key, v-if와 v-for의 분리, 객체형 props 선언, props 변경 대신 emit 사용을 점검하세요.
        - 컴포넌트에서 Axios를 직접 호출하지 않고 도메인 API 모듈을 사용하는지 확인하세요.
        - 로딩·빈 결과·실패 상태, 비동기 버튼의 중복 제출 방지, 폼과 모달의 키보드 조작을 확인하세요.

    - path: "src/api/**/*.js"
      instructions: |
        - src/api/axios.js의 공통 인스턴스를 사용하는지, API 경로와 ApiResponse.data 및 ErrorResponse.code 처리 방식이 계약과 일치하는지 확인하세요.
        - withCredentials 설정, 보호 API의 401 AUTH_TOKEN_EXPIRED에 대한 재발급 공유 및 최대 1회 재시도, 로그인·재발급 요청의 재시도 제외가 지켜지는지 확인하세요.
        - 로그에 인증 정보가 남는지, VITE_* 변수를 통해 서버용 비밀값이 브라우저에 노출되는지 확인하세요.

    - path: "src/stores/**/*.js"
      instructions: |
        - Pinia Setup Store를 사용하고, 전역에서 공유하는 상태만 두는지 확인하세요.
        - Access Token은 메모리에 두고, Refresh Token을 JavaScript로 읽거나 토큰을 브라우저 저장소에 기록하지 않는지 확인하세요.

    - path: "src/router/**/*.js"
      instructions: |
        - 보호 라우트의 인증 가드가 새로고침 시 세션 복구 결과를 기다리는지, 공개 라우트 접근 및 로그인 리다이렉트가 정상 동작하는지 확인하세요.

    - path: "src/**/*.{js,vue}"
      instructions: |
        - 공동 일정 버전 충돌(409 PLAN_VERSION_CONFLICT)을 안내하고 최신 일정 조회를 유도하는지 확인하세요. 다른 409는 도메인 에러 코드별로 처리하세요.
        - console.log 및 debugger 잔존 여부를 확인하고, 기계적으로 확인할 수 있는 포맷은 ESLint와 Prettier 검사 결과를 따르세요.

chat:
  auto_reply: true
```

---

## 4. CI / CD 전략 (GitHub Actions)

### 4.1 저장소별 자동화 범위

| 저장소 | GitLab 미러링 | PR CI (적용 완료) | CD (자동 배포) |
| --- | --- | --- | --- |
| `main-server` | `sync-gitlab.yml` (SSAFY GitLab `Backend`) | **`ci.yml`**: PR 대상 `develop`/`main` 시 Java 21 + `./mvnw -B test` (`main-server#4`) | 배포 서버(EC2/Docker 등) 확정 시 추후 추가 (`TBD`) |
| `main-client` | `sync-gitlab.yml` (SSAFY GitLab `Frontend`) | **`ci.yml`**: PR 대상 `develop`/`main` 시 Node 22 + `npm ci` + `npm run lint`(Oxlint·ESLint) + `npm run format:check` + `npm run build` (`main-client#4`) | 배포 환경 확정 시 추후 추가 (`TBD`) |
| `plan` / `docs` | `sync-gitlab.yml` (SSAFY GitLab `plan`/`docs`) | 문서 전용 저장소이므로 빌드 CI 생략 | - |

### 4.2 Backend CI 워크플로우 기준 (`main-server/.github/workflows/ci.yml`)

```yaml
name: Backend CI

on:
  pull_request:
    branches:
      - develop
      - main

permissions:
  contents: read

concurrency:
  group: ci-backend-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build-and-test:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 21
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21
          cache: maven

      - name: Grant execute permission for mvnw
        run: chmod +x mvnw

      - name: Build and run tests
        run: ./mvnw -B test
```

> **CI 테스트 격리 원칙**: GitHub Actions 러너에는 외부 MySQL·SMTP·LLM 키가 없으므로, `./mvnw -B test`로 실행되는 기본 단위·슬라이스 테스트는 **외부 네트워크·운영 DB 없이 100% 독립 실행**되어야 합니다. (`@ExtendWith(MockitoExtension.class)`, `@WebMvcTest` 등 활용)

### 4.3 Frontend CI 워크플로우 기준 (`main-client/.github/workflows/ci.yml`)

```yaml
name: Frontend CI

on:
  pull_request:
    branches:
      - develop
      - main

permissions:
  contents: read

concurrency:
  group: ci-frontend-${{ github.ref }}
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Lint source files
        run: npm run lint

      - name: Check formatting
        run: npm run format:check

      - name: Build production bundle
        run: npm run build
```

---

## 5. 테스트 범위 및 단계별 전략

2주 일정(12/18 P0 기능 마감 · 12/19~20 통합 테스트)에 맞춰 **단순 getter/setter 커버리지 숫자 채우기를 지양하고, 깨지면 치명적인 핵심 비즈니스 불변식과 보안·동시성 검증에 집중**합니다.

### 5.1 계층별 테스트 범위

| 구분 | 도구 | 실행 시점 | 필수 검증 범위 |
| --- | --- | --- | --- |
| **BE Service 단위 테스트 (필수)** | JUnit 5 + Mockito | 매 PR (`./mvnw test`) | 도메인 핵심 불변식·상태 전이·예외 분기 (아래 5.2 표 참고) |
| **BE Controller / Security 슬라이스 테스트 (핵심)** | `@WebMvcTest` + `MockMvc` | 매 PR (`./mvnw test`) | `@Valid` 400 응답 포맷, 비회원 401 / 권한 부족 403(`ADMIN` 공지 등), `ApiResponse`/`ErrorResponse` 직렬화 |
| **BE MyBatis / DB 통합 테스트 (선택·로컬)** | MySQL 로컬 DB (`@Tag("integration")`) | 기능 완료 시 로컬·12/19~20 | 복잡한 SQL(낙관적 락 `planning_version`, `pending_guard` 유니크, `joined_after_message_id` 경계, `ON DELETE CASCADE`) 실DB 검증 |
| **FE 빌드·시나리오 검증** | `npm run build` + 수동 시나리오 | 매 PR + 12/19~20 | 번들 빌드 오류 차단 + 모바일 UI 핵심 흐름 수동 확인 *(여유 시 Vitest 유틸 단위 테스트 추가)* |

### 5.2 도메인별 필수 단위 테스트 대상 (요구사항 `TC-01~53` 연계)

| 담당 | 도메인 | 반드시 작성할 핵심 테스트 케이스 | 연계 TC |
| :---: | --- | --- | --- |
| **형준** | `auth` | 이메일 중복 선검사, 6자리 코드 5분 만료·60초 쿨타임·5번째 오입력부터 검증 차단·재발급 시 실패 횟수 초기화·목적 분리(`SIGNUP`/`PASSWORD_RESET`)·1회 사용 차단, JWT 재발급 회전·탈퇴 계정 로그인 차단 | `TC-28`, `TC-40`, `TC-41`, `TC-48`, `TC-49`, `TC-52` |
| **형준** | `user` / `notice` | 닉네임 중복 차단(탈퇴 포함), 프로필 이미지 확장자·5MB 검증·삭제 시 `NULL` 복귀, 회원 탈퇴 시 비밀번호 확인 및 연관 처리, 공지 `ADMIN` 전용 쓰기 권한 | `TC-41`, `TC-42`, `TC-50`, `TC-51` |
| **형준** | `place` / `feed` | TourAPI 필수 6필드 누락 필터링, AI 요약 부재 시 기본 정보 정상 반환, 게시물 이미지 1~5장·모든 이미지 `place_id` 필수 검증, 본문만 수정 허용·타인 수정/삭제 403 | `TC-04`, `TC-05`, `TC-26`, `TC-43`, `TC-47`, `TC-53` |
| **형준** | `ai` | 등록 장소 0개 차단, 방당 동시 생성 1건(`409`), 회원별 호출 상한(`429`), `SAVED` 최대 3개 한도(`409`) 및 기존 삭제 후 `DRAFT` 재저장, LLM 출력 ID/DAY/중복 검증·누락 장소 후보지 안내, 외부 장애 격리(`502`/`504`) | `TC-18`, `TC-19`, `TC-20`, `TC-25`, `TC-46` |
| **유진** | `trip` / `invitation` | `startDate <= endDate`, 마지막 멤버 이탈 시 방 논리 삭제 및 동시 대기 수락 우선순위, 중복 `PENDING` 차단·거절 후 재초대·미참여 접근 403 | `TC-01`, `TC-02`, `TC-24`, `TC-29`~`34` |
| **유진** | `chat` / `plan` | 참여 경계(`joined_after_message_id`) 기반 채팅 차단 + 과거 공유 장소 허용, 게시물 삭제 후 장소 스냅샷 유지, 후보지↔DAY 이동 및 기간 단축 자동 복귀, **`planning_version` 낙관적 락 `409`**, AI 적용 교체·초과 DAY 후보지 이동 | `TC-06`~`16`, `TC-21`~`23`, `TC-35`~`38`, `TC-44`, `TC-45` |

### 5.3 PR 머지 전 완료 기준 (DoD)

- [ ] `./mvnw test` (BE) 또는 `npm run build` (FE) CI 통과
- [ ] CodeRabbit 1차 리뷰 확인 및 치명적 지적(보안·트랜잭션·데이터 정합성) 반영
- [ ] 팀원 2차 리뷰 Approve 후 `Squash and Merge` (`develop` 대상)
