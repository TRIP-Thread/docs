# TRIP Thread · Docs (기술 설계 및 최종 산출물)

**TRIP Thread** 프로젝트의 데이터베이스 설계(ERD), 기술 명세, 개발 컨벤션 및 최종 제출 산출물을 관리하는 저장소입니다.

> **연관 저장소 안내**
> - 기획서·비즈니스 정책서·요구사항 명세서·유스케이스·WBS·UI 프로토타입: `plan` 레포 (`02-specs/`, `03-flows-and-plan/`, `prototype/`)
> - 프론트엔드 (Vue 3): `main-client` 레포 (SSAFY GitLab `Frontend`)
> - 백엔드 (Spring Boot): `main-server` 레포 (SSAFY GitLab `Backend`)

---

## 1. 현재 보유 산출물 (`database/`)

| 파일 | 설명 | 비고 |
| --- | --- | --- |
| [논리적_ERD_설계서.md](./database/논리적_ERD_설계서.md) | 7개 도메인 · 19개 테이블 논리적 ERD 설계서 및 설계 근거 9가지 | v1.2 (2026-12-14 `pending_guard` 가상 생성 컬럼 반영) |
| [schema.dbml](./database/schema.dbml) | DBML 설계 원본 (`dbdiagram.io` 호환) | 단일 원본 (SSOT) |
| [decisions.md](./database/decisions.md) | ERD 설계 결정 기록 (ADR) | v0.1 → v1.2 (2026-12-14 갱신) |
| [erd_v1.2.png](./database/erd_v1.2.png) · [erd_v1.2.svg](./database/erd_v1.2.svg) | 최신 ERD 다이어그램 이미지 (래스터/벡터) | 이전 버전: `erd_v1.0`, `erd_v1.1` |

---

## 2. 개발 컨벤션 (`conventions/`)

| 파일 | 설명 | 비고 |
| --- | --- | --- |
| [project-structure.md](./conventions/project-structure.md) | BE(`main-server`)·FE(`main-client`) 폴더·패키지 구조 및 도메인 경계 규칙 | 확정 |
| [backend-convention.md](./conventions/backend-convention.md) | Java 21 · Spring Boot 4.2.0 · Maven · MyBatis 4.1.0 코딩 컨벤션 | 확정 |
| [frontend-convention.md](./conventions/frontend-convention.md) | Vue 3 · Vite · JavaScript · Pinia · Axios · Tailwind CSS 코딩 컨벤션 | 확정 |
| [api-convention.md](./conventions/api-convention.md) | REST API URL·HTTP 상태코드·`ApiResponse`·페이징·JWT/쿠키·업로드·2인 도메인 계약 | 확정 |
| [error-handling.md](./conventions/error-handling.md) | `ErrorResponse`·`ErrorCode`·`GlobalExceptionHandler`·Security 필터 예외 및 도메인별 에러 코드 표 | 확정 |
| [coderabbit-ci-test.md](./conventions/coderabbit-ci-test.md) | CodeRabbit 세부 리뷰 기준(`.coderabbit.yaml`) · GitHub Actions CI · 핵심 불변식 테스트 범위 | BE/FE 확정 및 적용 완료 |

---

## 3. API 명세서 (`api/`)

| 파일 | 설명 | 담당 |
| --- | --- | :---: |
| [api/README.md](./api/README.md) | 배형준 담당 P0 REST API 41개 전체 인덱스 및 도메인 경계 안내 | 배형준 |
| [auth-user-notice.md](./api/auth-user-notice.md) | 회원·인증(`AUTH` 9) · 프로필·검색·탈퇴(`USER` 8) · 공지사항(`NOTICE` 5) | 배형준 |
| [place-feed.md](./api/place-feed.md) | 장소 탐색·상세·요약·저장(`PLACE` 6) · 여행 피드·좋아요(`FEED` 7) · 초기 구축(`BOOT`) | 배형준 |
| [ai-itinerary.md](./api/ai-itinerary.md) | AI 추천 일정 생성·재생성·저장·조회·삭제(`AI` 6) + 유진 `apply-ai` 연동 계약 | 배형준 |

---

## 4. 향후 추가 예정 산출물

- `api/`: 양유진 담당 REST API 명세서(`trip-invitation`, `plan`) 및 WebSocket/STOMP 메시지 규격서(`chat-stomp`)
- `presentation/`: 최종 발표 자료(PPT/PDF), 시연 시나리오, 최종 프로젝트 보고서

---

## 5. 저장소 구조

```text
docs/
├── README.md
├── .gitignore
├── api/
│   ├── README.md
│   ├── auth-user-notice.md
│   ├── place-feed.md
│   └── ai-itinerary.md
├── conventions/
│   ├── project-structure.md
│   ├── backend-convention.md
│   ├── frontend-convention.md
│   ├── api-convention.md
│   ├── error-handling.md
│   └── coderabbit-ci-test.md
└── database/
    ├── 논리적_ERD_설계서.md
    ├── schema.dbml
    ├── decisions.md
    ├── erd_v1.0.png / .svg
    ├── erd_v1.1.png / .svg
    └── erd_v1.2.png / .svg
```
