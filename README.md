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
| [논리적_ERD_설계서.md](./database/논리적_ERD_설계서.md) | 7개 도메인 · 19개 테이블 논리적 ERD 설계서 및 설계 근거 9가지 | v1.2 초기 최종본 |
| [schema.dbml](./database/schema.dbml) | DBML 설계 원본 (`dbdiagram.io` 호환) | 단일 원본 (SSOT) |
| [decisions.md](./database/decisions.md) | ERD 설계 결정 기록 (ADR) | v0.1 → v1.2 변경 이력 |
| [erd_v1.2.png](./database/erd_v1.2.png) · [erd_v1.2.svg](./database/erd_v1.2.svg) | 최신 ERD 다이어그램 이미지 (래스터/벡터) | 이전 버전: `erd_v1.0`, `erd_v1.1` |

---

## 2. 향후 추가 예정 산출물

- `conventions/`: FE/BE 코딩 컨벤션, 폴더·패키지 구조, 공통 응답 및 예외 처리 규격
- `api/`: REST API 명세서, WebSocket/STOMP 메시지 규격서, 공통 에러 코드 표
- `presentation/`: 최종 발표 자료(PPT/PDF), 시연 시나리오, 최종 프로젝트 보고서

---

## 3. 저장소 구조

```text
docs/
├── README.md
├── .gitignore
└── database/
    ├── 논리적_ERD_설계서.md
    ├── schema.dbml
    ├── decisions.md
    ├── erd_v1.0.png / .svg
    ├── erd_v1.1.png / .svg
    └── erd_v1.2.png / .svg
```
