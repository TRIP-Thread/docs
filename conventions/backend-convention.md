# TRIP Thread · Backend 코딩 컨벤션

> **기준일**: 2026-12-11 · **상태**: 확정  
> **적용 대상**: `TRIP-Thread/main-server` (`Java 21`, `Spring Boot 4.2.0`, `Maven`, `MyBatis 4.1.0`, `MySQL 8.x`, `Spring Security`, `Spring AI 2.0.2`)  
> **연관 문서**: [프로젝트 폴더 및 패키지 구조](./project-structure.md) · [비즈니스 정책서](../../plan/02-specs/TRIP_Thread_비즈니스_정책서.md) *(plan 레포)* · [논리적 ERD 설계서](../database/논리적_ERD_설계서.md)

---

## 1. 포매팅 및 기본 코드 스타일

| 항목 | 규칙 |
| --- | --- |
| 들여쓰기 | **4 spaces** (Tab 문자 금지) |
| 인코딩 / 줄바꿈 | **UTF-8** / **LF (`\n`)** |
| 최대 줄 길이 | **120자** 권장 (초과 시 가독성 좋게 줄바꿈) |
| 중괄호 (`{}`) | K&R 스타일 (여는 중괄호는 같은 줄 끝), `if`/`for`/`while` 한 줄이어도 중괄호 생략 금지 |
| `import` 규칙 | Wildcard import (`import java.util.*;`) 금지, 미사용 `import` 커밋 전 제거 |
| 분기 평탄화 | 불필요한 `else` 중첩을 피하고 **Early Return** 또는 예외 던지기로 조기 종료 |
| 매직 넘버·문자열 | 반복 사용되거나 정책 수치(예: 이미지 최대 5장, 5MB, AI 저장 최대 3개, 인증 코드 5분)는 `static final` 상수 또는 Enum으로 선언 |

---

## 2. 네이밍 규칙

### 2.1 Java 식별자

| 대상 | 규칙 | 예시 |
| --- | --- | --- |
| 패키지 | 영문 소문자 단수 | `com.tripthread.domain.place` |
| 클래스·인터페이스·Record·Enum | `PascalCase` (명사) | `PlaceController`, `PlaceService`, `PlaceCategory` |
| 메서드·변수·파라미터 | `camelCase` (메서드는 동사 시작) | `createPost`, `tripId`, `expectedVersion` |
| 상수 (`static final`) | `UPPER_SNAKE_CASE` | `MAX_SAVED_AI_ITINERARIES`, `MAX_IMAGE_SIZE_BYTES` |
| `boolean` 변수·메서드 | `is`, `has`, `can`, `exists` 접두사 | `isAiGenerated`, `hasActiveMember`, `existsByEmail` |

### 2.2 계층별 클래스 접미사

| 계층 | 접미사 | 예시 |
| --- | --- | --- |
| Controller | `*Controller` | `AuthController`, `PlaceController`, `TripController` |
| Service 인터페이스 | `*Service` | `PlaceService`, `FeedService`, `TripService` |
| Service 구현체 | `*ServiceImpl` | `PlaceServiceImpl`, `FeedServiceImpl`, `TripServiceImpl` |
| MyBatis Mapper | `*Mapper` | `PlaceMapper`, `PostMapper`, `TripMapper` |
| DB 도메인 모델 | 단수 명사 (`VO`/`Entity` 접미사 생략) | `User`, `Place`, `Post`, `Trip`, `AiItinerary` |
| 요청 / 응답 DTO | `*Request` / `*Response` (필요 시 `*Summary`) | `SignUpRequest`, `PlaceDetailResponse`, `PlaceSummary` |
| 외부 연동 클라이언트 | `*Client` / `*Tools` | `TourApiClient`, `SmtpMailClient`, `TripAiTools` |

### 2.3 메서드 동사 표준

| 계층 | 권장 접두사 | 의미 |
| --- | --- | --- |
| **Service** | `create*`, `get*`, `find*`, `update*`, `delete*`, `verify*`, `apply*` | `get*`은 대상이 없으면 예외(`404`) 발생, `find*`는 `Optional` 또는 목록 반환 |
| **Mapper** | `insert*`, `select*By*`, `select*List`, `update*`, `delete*`, `exists*`, `count*` | SQL 동작이 메서드명에서 즉시 드러나도록 작성 |

---

## 3. 계층별 책임 및 금지 규칙

### 3.1 Controller (`domain/{도메인}/controller`)

- **역할**: HTTP 요청 매핑, `@Valid` 입력값 검증, `@AuthenticationPrincipal AuthPrincipal` 인증 정보 추출, `Service` 호출, 공통 응답(`ApiResponse`) 반환.
- **금지 사항**:
  - 비즈니스 로직(권한 판정, 중복 검사, 상태 전이 등) 작성 금지
  - `Mapper` 직접 주입·호출 금지
  - DB 도메인 모델(`User`, `Post` 등)을 요청 바디로 받거나 응답으로 직접 반환 금지

```java
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/posts")
public class FeedController {

    private final FeedService feedService;

    @PostMapping
    public ResponseEntity<ApiResponse<PostDetailResponse>> createPost(
            @AuthenticationPrincipal AuthPrincipal principal,
            @Valid @RequestBody CreatePostRequest request
    ) {
        PostDetailResponse response = feedService.createPost(principal.userId(), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(response));
    }
}
```

### 3.2 Service (`domain/{도메인}/service`)

- **인터페이스 분리 필수**: 모든 비즈니스 서비스는 `*Service` 인터페이스와 `*ServiceImpl` 구현체로 분리합니다.
- **의존성 주입**: **`@RequiredArgsConstructor` + `private final` 생성자 주입만 허용**합니다. 필드 `@Autowired` 주입은 금지합니다.
- **트랜잭션 경계 (`@Transactional`)**:
  - 조회 전용 메서드는 `@Transactional(readOnly = true)` 명시 (클래스 상단에 `@Transactional(readOnly = true)`를 두고 쓰기 메서드에 `@Transactional`을 오버라이드하는 패턴 권장).
  - **외부 API(Spring AI LLM, TourAPI, SMTP 메일) 호출은 절대 `@Transactional` 내부에서 실행하지 않습니다.** DB 커넥션 고갈과 외부 장애 전파를 막기 위해, 짧은 트랜잭션(사전 검증/로그 기록) → 트랜잭션 밖 외부 호출 → 짧은 트랜잭션(결과 저장)으로 분리합니다.
  - `SELECT ... FOR UPDATE` 행 잠금(마지막 멤버 이탈 vs 초대 수락, AI 동시 생성 1건·`SAVED` 최대 3개 제한)은 반드시 짧은 트랜잭션 내부에서만 수행합니다.

### 3.3 MyBatis Mapper 및 XML (`domain/{도메인}/mapper`, `resources/mapper/{도메인}`)

- **매핑 설정**: `mybatis.configuration.map-underscore-to-camel-case: true`를 기본 적용해 DB `snake_case`와 Java `camelCase`를 자동 매핑합니다.
- **XML 위치 및 네임스페이스**: `src/main/resources/mapper/{도메인}/{Mapper명}.xml`에 배치하고, `<mapper namespace="...">`는 Mapper 인터페이스 전체 경로(FQCN)와 100% 일치시킵니다.
- **SQL 작성 필수 규칙**:
  1. **파라미터 바인딩은 `#{}`만 허용**합니다. SQL Injection 방지를 위해 **`${}` 문자열 치환은 원칙적으로 금지**합니다. 정렬 기준 등 동적 분기가 필요하면 Java Enum + MyBatis `<choose>/<when>` 화이트리스트로 처리합니다.
  2. **`SELECT *` 금지**: 스키마 변경 시 예기치 않은 매핑 오류와 불필요한 컬럼 전송을 막기 위해 조회 컬럼을 명시합니다.
  3. **논리 삭제 조건 누락 금지**: `users`, `posts`, `trips` 조회 시 삭제 제외가 필요한 쿼리에는 반드시 `deleted_at IS NULL` 조건을 명시합니다.
  4. **단일 파라미터 외에는 `@Param` 필수**: Mapper 메서드 파라미터가 2개 이상이면 모든 파라미터에 `@Param("...")`을 명시합니다.
  5. **낙관적 락 `UPDATE` 규칙**: 공동 일정 및 여행 기간 변경 시 `UPDATE trips SET planning_version = planning_version + 1, ... WHERE id = #{tripId} AND planning_version = #{expectedVersion} AND deleted_at IS NULL` 결과의 영향 행 수(`int`)가 `0`이면 충돌(`409 Conflict`) 예외를 발생시킵니다.

```xml
<mapper namespace="com.tripthread.domain.trip.mapper.TripMapper">

    <update id="incrementPlanningVersion">
        UPDATE trips
           SET planning_version = planning_version + 1,
               updated_at = NOW()
         WHERE id = #{tripId}
           AND planning_version = #{expectedVersion}
           AND deleted_at IS NULL
    </update>

</mapper>
```

---

## 4. DTO 및 도메인 모델 작성 규칙 (혼합 전략)

### 4.1 HTTP Request / Response DTO → Java 21 `record`

- 모든 API 요청·응답 DTO는 불변 보장과 간결성을 위해 **Java `record`**로 작성합니다.
- 요청 DTO에는 Jakarta Validation(`@NotBlank`, `@NotNull`, `@Size`, `@Email`, `@Min`, `@Max` 등)을 선언하고, Controller에서 `@Valid`로 검증합니다.
- 응답 DTO는 `from(...)` 정적 팩토리 메서드로 도메인 모델에서 변환하는 패턴을 권장합니다.

```java
public record UpdateNicknameRequest(
        @NotBlank(message = "닉네임은 필수입니다.")
        @Size(max = 50, message = "닉네임은 50자 이하로 입력해 주세요.")
        String nickname
) {
}

public record UserProfileResponse(
        Long userId,
        String nickname,
        String profileImageUrl
) {
    public static UserProfileResponse from(User user) {
        return new UserProfileResponse(user.getId(), user.getNickname(), user.getProfileImageUrl());
    }
}
```

### 4.2 DB 도메인 모델 (`domain/{도메인}/domain`) → 일반 `class` + 명시적 Lombok

- MyBatis 리플렉션 매핑과 명확한 상태 변경 제어를 위해 DB 테이블 모델은 일반 `class`로 작성합니다.
- **`@Data` 및 클래스 레벨 `@Setter` 금지**
  - 이유: 무분별한 setter 노출로 불변식이 깨지고, `@ToString`에 비밀번호 해시·토큰 등 민감 정보가 로그로 노출될 위험이 있습니다.
- **권장 어노테이션 조합**:

```java
@Getter
@Builder
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor(access = AccessLevel.PRIVATE)
public class User {

    private Long id;
    private String email;
    private String passwordHash;
    private String nickname;
    private String profileImageUrl;
    private UserRole role;
    private LocalDateTime deletedAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public boolean isDeleted() {
        return deletedAt != null;
    }
}
```

### 4.3 Enum 관리 규칙

- `places.category`를 포함한 모든 도메인 상태·유형 코드(`UserRole`, `PlaceCategory`, `PostPlaceMode`, `InvitationStatus`, `ChatMessageType`, `AiItineraryStatus` 등)는 **영문 대문자 `Enum`**으로 관리합니다.
- DB 저장값과 Java Enum 상수명을 일치시켜 MyBatis 기본 `EnumTypeHandler`로 안전하게 매핑합니다.

---

## 5. 예외 처리, 로깅 및 보안

### 5.1 예외 처리 (세부 규격은 2단계 문서 참조)

- 비즈니스 예외는 `BusinessException(ErrorCode)` 계열로 통일해 던지고, `GlobalExceptionHandler`에서 공통 에러 응답으로 변환합니다.
- `catch (Exception e) {}`처럼 예외를 삼키거나 단순 `RuntimeException("메시지")`를 남발하지 않습니다.

### 5.2 로깅

- `System.out.println()`, `e.printStackTrace()` 사용 금지 → **`@Slf4j`** 사용.
- 로그 레벨 기준:
  - `info`: 주요 상태 변화·외부 연동 완료(예: TourAPI 수집 건수, AI 일정 생성 소요 시간)
  - `warn`: 예상된 비즈니스 예외·권한 거부·낙관적 락 충돌(`409`)·호출 상한 초과(`429`)
  - `error`: 예상치 못한 시스템 장애·외부 API 타임아웃/5xx (스택 트레이스 포함)
- **로그 출력 절대 금지 항목**: 비밀번호(평문·해시), JWT 원문, Refresh Token, 이메일 인증 코드 6자리, API Key, 일반 채팅 원문.

### 5.3 보안 및 파일 업로드

- 인증된 사용자 식별은 반드시 서버가 JWT에서 검증한 `AuthPrincipal.userId()`를 사용합니다. 클라이언트 요청 바디·파라미터의 `senderId`, `userId`, `authorId`를 신뢰하지 않습니다.
- 이미지 파일 업로드(프로필·게시물)는 확장자(`jpg`, `jpeg`, `png`, `webp`), MIME 타입/시그니처, 용량(`5MB`)을 서버에서 검증하고, 저장 파일명은 UUID로 무작위화하여 경로 조작(`../`)을 차단합니다.
- 민감 설정값은 `application-local.yml`(Git 제외) 또는 환경변수로만 관리하며, 설정 키 목록은 `application-local.yml.example`에 예시값으로만 커밋합니다.
