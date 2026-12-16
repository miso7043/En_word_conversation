# 동사 패턴 학습·관리

`wordStudy_/`의 Next.js·PostgreSQL 서버 앱에 제공하는 탭입니다. `htmlVersion/`은 독립 실행형 HTML이며 이 기능을 제공하지 않습니다. 기존 서버 실행 방법(`npm run dev`, 빌드 후 `npm start`)을 그대로 사용합니다.

## 학습

상단 **동사 패턴** 또는 `?tab=verb-patterns`로 접근합니다. to부정사·동명사·둘 다 가능·동사원형의 4개 분류에서 동사, 한국어·영어 뜻, 설명, 예문을 검색합니다. 세부 분류와 표시 순서에 따라 예문을 재생하며 의미 비교는 PC에서 나란히, 모바일에서 위아래로 표시합니다.

예문을 클릭하면 해당 예문만 한 번 읽습니다. **전체 재생**은 현재 검색 결과의 첫 예문부터 순서대로 읽습니다. 일시정지·이어 듣기·정지를 제공하고 **전체 반복**은 연속 재생에만 적용합니다. 개별 예문에는 전체 반복을 적용하지 않습니다. 음성 선택·속도·화면 유지 설정은 기존 학습 설정을 공유합니다. 분류·검색·탭 변경, 편집·삭제 확인 시작과 페이지 종료 시 재생을 중단합니다. 퀴즈, 학습 횟수·암기 기록은 제공하지 않습니다.

## 자료 출처와 최초 이관

[원본 페이지](https://thyoon7043.com/bc_life/ving-toverb)의 4개 분류, 한국어·영어 뜻·설명, 비교 용법과 활용 팁을 `verb-patterns/initial.json`에 정리했습니다. 원본의 to부정사 표시 개수는 50이지만 실제 자료는 49개입니다. 원본 예문 176개는 보존하고 자체 작성 예문을 추가해 각 용법 카드마다 2개를 제공합니다.

| 분류 | 항목 수 | 용법 카드 수 | 예문 수 |
| --- | ---: | ---: | ---: |
| to부정사 | 49 | 49 | 98 |
| 동명사 | 51 | 53 | 106 |
| 둘 다 가능 | 25 | 50 | 100 |
| 동사원형 | 25 | 27 | 54 |
| 합계 | 150 | 179 | 358 |

동명사는 원본 동사 50개에 전치사 `to + -ing` 주의사항 항목 1개(3개 용법 카드)를 더했습니다. 동사원형은 원본 23개에 활용 팁 2개를 포함합니다. 원본에서 두 문장이 함께 있던 예문은 용법별로 분리했습니다.

`0008_verb_patterns`는 전용 `verb_patterns` 테이블과 이관 완료 표시 `verb_pattern_imports`를 추가하고 최초 자료를 같은 마이그레이션 트랜잭션에서 등록합니다. 자료 JSON과 SQL 내 스냅샷의 일치는 검증 스크립트로 검사합니다. 기존 대화·뉴스·진도는 수정하지 않습니다. 일반 기동 시 마이그레이션은 한 번만 적용되므로 관리자 수정이나 삭제를 되돌리지 않습니다. 최초 JSON을 고쳐 재배포해도 기존 운영 자료를 갱신하지 않습니다. 이미 적용한 마이그레이션을 수정하여 운영 자료를 갱신하지 마세요.

## 관리자 편집과 API

기존 `/administration`에서 로그인한 뒤 학습 화면으로 돌아오면 **자료 추가**, 각 항목의 **수정·삭제**가 나타납니다. 분류, 세부 분류, 0~1000000 사이 표시 순서, 동사·뜻·설명, 용법별 설명과 예문을 관리합니다. 영어 예문은 한 줄에 하나씩 입력합니다. 예문을 비우면 뜻·설명만 있는 참고 자료도 저장할 수 있습니다. 최초 자료는 카드마다 2개를 제공하지만 관리자 편집 시에는 용법별 0~50개를 허용합니다.

삭제 확인 화면에 대상 뜻과 예문을 보여줍니다. 저장 실패·수정 충돌 시 입력을 보존합니다. 충돌이 나면 입력을 따로 보관하고 편집창을 닫은 뒤 **목록 새로고침**으로 최신 자료를 다시 열어 반영하세요. 관리자의 작성 중 입력은 브라우저를 닫으면 보존되지 않습니다.

| 메서드·경로 | 접근 권한 | 요청 |
| --- | --- | --- |
| `GET /api/verb-patterns` | 공개 | 표시 순서대로 전체 목록 조회 |
| `POST /api/verb-patterns` | 관리자·CSRF | `{ item: VerbPatternInput }` |
| `PUT /api/verb-patterns/:id` | 관리자·CSRF | `{ item: VerbPatternInput, expectedRevision: string }` |
| `DELETE /api/verb-patterns/:id` | 관리자·CSRF | `{ expectedRevision: string }` |

실제 경로에는 설정된 `APP_BASE_PATH`가 앞에 붙습니다. `VerbPatternInput`은 `shared/verb-pattern.ts`에 정의합니다. `item`에는 category, subgroup, ordinal, verb, meaning, enMeaning, description, enDescription, usages를 포함합니다. usages의 각 원소는 label, meaning, enMeaning, description, enDescription, examples 배열입니다. 빈 선택 텍스트도 빈 문자열로 보냅니다. 서버가 ID와 매 저장마다 새로운 UUID 수정 버전을 부여합니다. 수정·삭제는 버전 조건을 포함한 원자적 쿼리로 처리하며 변경·삭제된 원본은 409로 응답합니다. 입력 오류는 400, 미인증은 401, 권한·CSRF 실패는 403입니다. DB 접속 장애 등 서버 실패는 기존 공통 API 오류 처리 방식을 따릅니다. 편집 권한은 `ENABLE_IMPORT`와 독립적입니다.

## 검증

`wordStudy_/`에서 실행합니다.

```bash
npm run typecheck
npm run build
npm run verify:verb-patterns
# DATABASE_URL은 운영 DB가 아닌 검증용 PostgreSQL로 지정합니다.
npm run verify:verb-patterns:api
# 빌드 후 실행. 설치된 Playwright가 필요한 경우 PLAYWRIGHT_MODULE로 경로를 지정합니다.
node --experimental-transform-types scripts/verify-verb-patterns-browser.mjs
```

API·브라우저 검증은 각각 별도 임시 DB를 생성하고 종료 시 삭제하므로 검증 계정에 DB 생성 권한이 필요합니다. 브라우저 검증은 로컬 43889 포트를 사용합니다. API 검증은 기존 구조에서의 마이그레이션, 자료·진도 보존, 원본 전체 대조, 권한·CSRF, CRUD, 동시 수정 충돌과 재이관 보존을 검사합니다. 브라우저 검증은 실제 로컬 서버·API로 SSR, URL, 검색, 반응형 비교 화면, 편집과 충돌 입력 보존을 검사합니다. 음성은 모의 엔진으로 제어 동작을 검증하며 실제 기기의 음질·음성 제공 여부는 별도 확인이 필요합니다.
