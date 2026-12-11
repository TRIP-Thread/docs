# TRIP Thread · Frontend 코딩 컨벤션 (초안)

> **기준일**: 2026-12-11 · **상태**: 초안 *(유진 님 확인 및 최종 컨펌 필요)*  
> **적용 대상**: `TRIP-Thread/main-client` (`Vue 3`, `Vite`, `JavaScript`, `Vue Router`, `Pinia`, `Axios`)  
> **연관 문서**: [프로젝트 폴더 및 패키지 구조](./project-structure.md) · [Backend 코딩 컨벤션](./backend-convention.md)

> ⚠️ **유진 님 확인·컨펌 요청 항목**  
> FE 공통 뼈대(`WBS 2.4`) 구성 전 아래 3가지를 확인해 주세요. 확정되는 대로 본 문서에서 `[TBD]` 표시를 제거하겠습니다.
> 1. **CSS 스타일링 도구**: Tailwind CSS vs 순수 Scoped CSS vs SCSS 중 선택
> 2. **Prettier 세미콜론 정책**: 세미콜론 없음(`semi: false`) vs 있음(`semi: true`)
> 3. **폴더 세분화 구조**: [project-structure.md §3](./project-structure.md#3-frontend-main-client-폴더-구조-초안--유진-님-컨펌-필요)의 `views/{도메인}/`, `components/{도메인}/` 배치 동의 여부

---

## 1. 포매팅 및 린트 (ESLint + Prettier)

| 항목 | 규칙 (초안) | 비고 |
| --- | --- | --- |
| 언어 | **JavaScript (ES6+)** | TypeScript 미사용 |
| 들여쓰기 | **2 spaces** | Tab 문자 금지 |
| 인코딩 / 줄바꿈 | **UTF-8** / **LF (`\n`)** | Windows/macOS 협업 일관성 유지 |
| 따옴표 | **Single quote (`'`)** | HTML 템플릿 속성은 Double quote (`"`) |
| 세미콜론 | `[TBD]` 기본 초안: `semi: false` | **유진 님 컨펌 후 확정** |
| Trailing Comma | `es5` (또는 `all`) | Git diff 최소화 |
| 최대 줄 길이 | `100`자 권장 | Prettier `printWidth` 기준 |
| 변수 선언 | `const` 기본, 재할당이 필요한 경우만 `let` | `var` 사용 금지 |
| 비교 연산 | `===`, `!==`만 사용 | `==`, `!=` 금지 |

---

## 2. 네이밍 규칙

| 대상 | 규칙 | 예시 |
| --- | --- | --- |
| 일반 컴포넌트 | `PascalCase.vue` (HTML 태그 충돌 방지 위해 2단어 이상 권장) | `PlaceCard.vue`, `FeedCarousel.vue`, `ConfirmModal.vue` |
| 라우트 페이지 (View) | `PascalCase` + `View.vue` | `LoginView.vue`, `PlaceDetailView.vue`, `TripPlanView.vue` |
| 레이아웃 컴포넌트 | `PascalCase` + `Layout.vue` | `MainLayout.vue`, `AuthLayout.vue` |
| Composable | `use` + `PascalCase` (파일명 `camelCase.js`) | `useAuth.js`, `useStomp.js`, `useTripPlan.js` |
| Pinia Store | 파일명 `stores/{도메인}.js`, 함수명 `use{도메인}Store` | `stores/auth.js` → `useAuthStore` |
| API 모듈 | `src/api/{도메인}.js` | `src/api/place.js`, `src/api/trip.js` |
| 변수·함수·이벤트 핸들러 | `camelCase` (`handle*`, `on*`, `fetch*`, `submit*`) | `handleLikeClick`, `fetchPlaceDetail` |
| 상수 | `UPPER_SNAKE_CASE` | `MAX_POST_IMAGES = 5`, `MAX_FILE_SIZE_MB = 5` |
| Custom Event (`emit`) | `kebab-case` (템플릿 수신) / `camelCase` 또는 `kebab-case` 일관 유지 | `emit('select-place', placeId)` |
| URL 라우트 경로 | `kebab-case` | `/places/:placeId`, `/trips/:tripId/plan` |

---

## 3. Vue 3 SFC 작성 규칙

### 3.1 Composition API (`<script setup>`) 통일

- 모든 컴포넌트는 **`<script setup>`** 문법을 사용합니다. Options API(`export default { data() ... }`)와 혼용하지 않습니다.
- SFC 블록 순서는 **`<script setup>` → `<template>` → `<style scoped>`**로 고정합니다.

```vue
<script setup>
import { computed } from 'vue'

const props = defineProps({
  place: {
    type: Object,
    required: true,
  },
  isBookmarked: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['toggle-bookmark', 'select'])

const categoryLabel = computed(() => props.place.category)
</script>

<template>
  <article class="place-card" @click="emit('select', place.placeId)">
    <h3>{{ place.name }}</h3>
    <span>{{ categoryLabel }}</span>
    <button type="button" @click.stop="emit('toggle-bookmark', place.placeId)">
      {{ isBookmarked ? '저장됨' : '저장' }}
    </button>
  </article>
</template>

<style scoped>
/* 스타일 규칙은 CSS 도구 확정 후 보완 */
</style>
```

### 3.2 템플릿·반응형 필수 규칙

1. **`v-for` 고유 `key` 필수**: `v-for` 사용 시 반드시 데이터 고유 ID(`place.placeId`, `post.postId`, `message.messageId`)를 `:key`로 지정합니다. 항목 추가·삭제·순서 변경이 있는 목록에서 배열 `index`를 `:key`로 사용하지 않습니다.
2. **`v-if`와 `v-for` 동시 사용 금지**: 같은 태그에 함께 쓰지 않고 `computed`로 필터링하거나 `<template>`으로 분리합니다.
3. **`props` 단방향 흐름 준수**: 자식 컴포넌트에서 `props`를 직접 수정하지 않고, `emit`으로 부모에게 변경을 요청합니다.
4. **Props 정의는 객체 문법 사용**: 배열 문법(`defineProps(['place'])`) 대신 `type`, `required`/`default`를 명시합니다.
5. **버튼 기본 `type` 명시**: `<form>` 내부 의도치 않은 submit 방지를 위해 일반 버튼에는 `type="button"`을 명시합니다.

---

## 4. API 호출, 상태 관리 및 에러 처리

### 4.1 API 계층 분리

- 컴포넌트(`.vue`)에서 `axios`를 직접 import해 호출하지 않습니다. 반드시 `src/api/{도메인}.js` 함수를 경유합니다.
- 모든 HTTP 요청은 `src/api/axios.js` 단일 인스턴스를 사용합니다.
  - **Request Interceptor**: 로그인 상태라면 `Authorization: Bearer {accessToken}` 자동 첨부.
  - **Response Interceptor**: `401 Unauthorized` 시 토큰 재발급(Refresh) 시도 후 1회 재요청, 재발급 실패 시 로그인 상태 정리 및 로그인 화면 이동.

### 4.2 Pinia 상태 관리 기준

- **Setup Store 문법** (`defineStore('auth', () => { ... })`)으로 통일합니다.
- **Pinia에 두는 상태**: 여러 화면에서 공유해야 하는 전역 상태(로그인 사용자 정보, 인증 토큰, 전역 토스트/알림 등).
- **컴포넌트/Composable에 두는 상태**: 특정 화면의 검색어, 모달 열림 여부, 폼 입력값, 페이지네이션 상태.

### 4.3 주요 사용자 흐름 UX 규칙 (정책서 연동)

- **낙관적 락 충돌(`409 Conflict`)**: 공동 일정·여행 기간 수정 요청에서 `409` 응답을 받으면 사용자에게 충돌 안내 메시지를 표시하고 최신 일정을 다시 조회하도록 유도합니다(자동 덮어쓰기 금지).
- **중복 클릭 방지**: 회원가입 이메일 인증 발송(60초 쿨타임), AI 일정 생성(방당 동시 1건), 게시물 등록/수정, 초대 수락·거절 버튼은 요청 진행 중 `disabled` 로딩 상태를 적용합니다.
- **비회원 접근 제어**: `router/index.js` 네비게이션 가드에서 공개 경로(로그인, 회원가입, 비밀번호 재설정, 공지사항) 외 보호 경로 접근 시 로그인 화면으로 리다이렉트합니다.

---

## 5. 스타일링 및 보안 규칙

- **스타일링 (`[TBD]` — 유진 님 컨펌 후 상세화)**:
  - 컴포넌트 전용 스타일은 전역 오염을 막기 위해 `<style scoped>`(또는 확정된 유틸리티 클래스 방식)를 기본으로 합니다.
  - 디자인 토큰(주요 색상, 간격, 폰트 크기)은 `src/assets/styles/`(또는 Tailwind 설정) 한 곳에서 관리합니다.
- **디버깅 로그 & 민감 정보**:
  - `console.log`, `debugger`는 PR 생성 전 반드시 제거합니다.
  - 외부 API 키(카카오맵 앱 키 등)는 `.env` 파일에만 두고 Git 커밋을 금지합니다. 필요한 환경변수 키 이름만 `.env.example`에 기록합니다.
