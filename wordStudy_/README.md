# Next.js 서버 버전 운영 안내

Node 24·Next.js 16.4.6·React·PostgreSQL 17 버전입니다. 화면과 API가 하나의 Next.js 앱에서 실행됩니다. 서버 없이 쓰는 `../htmlVersion/`과 실행 방식이 다릅니다. 학습 UI와 JSON 형식은 [루트 README](../README.md)를 참조하세요.

라즈베리파이 설치·방화벽·부팅 자동 실행은 [배포 안내](docs/raspberry-pi.md)를 참조하세요.

## 시작·중지

```bash
sh ./start.sh
podman compose -p wordstudy ps
podman compose -p wordstudy logs -f app
curl -fsS http://localhost:43871/api/health
# 자료·진도 볼륨을 보존하며 중지
podman compose -p wordstudy stop
```

기존 `.env`의 DB 암호를 보존하세요. `start.sh`는 앱·DB 컨테이너를 재생성하고 마이그레이션을 적용하며 `wordstudy-data` 볼륨을 삭제하지 않습니다. `down -v`는 사용하지 마세요. DB 포트는 호스트에 공개하지 않습니다.

## 관리자 인증과 자료 등록

`/administration`은 로그인 전에는 아이디·비밀번호 입력 화면만 표시합니다. 로그인 후에는 등록된 리스트, JSON 파일 등록, JSON 폴더 등록과 로그아웃만 표시하며 자료 내용·학습 메뉴·재생바는 표시하지 않습니다. 일반 학습 화면은 `/`입니다. `htmlVersion/`은 별도의 정적 실행 방식이며 이 서버 인증을 사용하지 않습니다.

관리자 설정은 Git에서 제외되는 `wordStudy_/.env`에 `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`로 저장합니다. 비밀번호는 무작위 salt를 사용하는 scrypt 해시(`salt:hash`)로만 저장하며 평문은 기록하지 않습니다. 아이디는 로그인 비교를 위한 일반 설정입니다. `SESSION_SECRET`은 `start.sh`가 없을 때 생성합니다. 인증 설정을 변경한 뒤 `sh ./start.sh`로 적용합니다. 기존 DB 암호와 볼륨은 보존하세요.

`start.sh`는 관리자 인증 설정이 있으면 파일 등록을 활성화합니다. Compose를 직접 실행한다면 `ENABLE_IMPORT=1`을 설정해야 합니다. 세션은 7일간 유효하고 HttpOnly·SameSite=Lax 쿠키를 사용합니다. 로그인 실패는 IP별 15분 동안 5회까지 허용합니다. 파일 등록·로그아웃에는 동일한 Origin과 CSRF 토큰이 필요합니다. 외부 서비스에서는 HTTPS와 일치하는 `PUBLIC_ORIGIN`을 설정하세요.

기존 Google OAuth API는 호환성을 위해 유지하지만 관리자 화면에서 Google 설정은 필요하지 않습니다.

## 개발

```bash
npm ci
npm run build
npm run verify
```

`DATABASE_URL`과 `PUBLIC_ORIGIN`을 설정한 뒤 `npm run dev`로 개발 서버를 실행합니다. 기본 포트는 43871이며 `PORT`로 바꿀 수 있습니다. 프로덕션은 `npm run build` 후 `npm start`입니다. 두 실행 방식 모두 기동 전에 마이그레이션과 미등록 seed 가져오기를 한 번 실행합니다. 요청에서 DB 초기화를 실행하지 않습니다.

화면과 API는 같은 Next.js 프로세스에 있습니다. `server/index.ts`가 Next.js를 기동하고, 실제 연결 주소를 덮어쓸 수 없는 내부 헤더로 전달하여 로그인 시도 제한에 사용합니다. 프록시 뒤에서는 프록시의 연결 주소를 기준으로 제한하므로 한 프록시를 공유하는 로그인 실패 횟수도 합산됩니다. 직접 `next start`를 실행하면 초기화와 이 헤더 처리를 건너뛰므로 반드시 `npm start`를 사용하세요.

`APP_BASE_PATH=/enWordStudy`를 사용할 때는 빌드와 실행에 같은 값을 지정합니다. `PUBLIC_ORIGIN`에는 경로 없는 출처만 지정합니다. 모든 API 응답은 `no-store`이며 DB·인증 비밀값은 서버에서만 사용합니다. Compose는 앱과 PostgreSQL만 실행하고 기존 `wordstudy-data` 볼륨을 유지합니다. 브라우저 검증은 Next.js 실행 주소를 `BASE_URL`로 지정합니다.

Python `browser-preview.py`는 정적 HTML 검증용 보조 서버입니다. `http://127.0.0.1:43879/conversation.html`로 접속합니다. Next.js 화면은 이 서버에서 제공하지 않으며 Next.js 실행 주소에서 검증합니다. 자료 백업, 1차 독립 실행 이력과 롤백 조건은 [이전 계획](../docs/nextjs-migration-plan.md)을 참조하세요.

### 대화연습·영어뉴스 서버 렌더링

초기 요청에서 서버가 공개 DB 자료를 조회하여 제목·영문·한국어 해석을 HTML로 제공합니다. `?tab=news&article=기사ID`로 기사를, `?lesson=자료ID`로 대화를 직접 열 수 있습니다. JavaScript가 꺼져 있어도 본문과 대체 이동 링크를 읽을 수 있습니다. 문장읽기의 개인 입력문·진도·설정은 브라우저에 남기고 hydration 후 복원합니다.

서버 스냅샷에는 관리자 학습 횟수·암기 상태·계정 진도·인증 정보를 포함하지 않습니다. 로그인 후 API를 통해 권한에 맞는 데이터를 불러옵니다. 페이지는 요청마다 렌더링하며 DB 변경을 다음 요청에 반영합니다. 음성·반복·키보드·화면 유지는 브라우저에서 동작합니다.

`DATABASE_URL`을 일회용 PostgreSQL로 지정하고 `npm run verify:ssr`를 실행하면 임시 DB를 생성하여 초기 HTML·선택 URL·관리 정보 비노출·이스케이프·DB 갱신 반영을 검사합니다. `PLAYWRIGHT_MODULE`을 지정하면 JavaScript 비활성·hydration·기존 저장값 보존도 검사합니다. 운영 DB 접속 정보를 검증 명령에 사용하지 않습니다.

### 제공하는 API

- `POST /api/auth/login` (아이디·비밀번호), `GET /api/auth/session`, `GET /api/auth/login`, `GET /api/auth/callback`, `POST /api/auth/logout`
- `POST /api/import`: `name`, `modified`, `data`, 선택 `policy: update|skip`. 기존 자료 변경 시 `confirmation_required`와 기존 `id`, `title`, `revision`을 반환합니다. 승인 후 같은 요청에 `confirmation: { id, revision }`을 추가해 재요청하면 `updated`를 반환합니다. 확인 대상이 바뀌었으면 409이며, 그 밖의 결과는 `added|unchanged|skipped`입니다.
- `PUT /api/progress`: 로그인 계정의 `id`, `position`; 익명은 브라우저에 저장
- `GET /api/study-records`: 로그인 사용자 본인의 자료별 학습 횟수·마지막 완료 시각
- `POST /api/study-completions`: 로그인 사용자 본인의 완료 이력 기록; `kind`, `id`, `version`, `sentenceCount`, `eventId`, `completedAt`, `method`
- `PUT /api/memorized`: 관리자 암기 상태 변경; `id`, `memorized`
- `POST /api/admin/claim-progress`: 관리자 자신의 기존 공동 진도 복사

상태를 변경하는 인증 요청에는 동일한 Origin과 세션에서 받은 `X-CSRF-Token`이 필요합니다. OAuth 토큰·클라이언트 비밀값은 브라우저 저장소에 넣지 않습니다.

## 프런트엔드 파일 구성

| 위치 | 역할 |
| --- | --- |
| `app/layout.tsx`, `app/client.tsx`, `src/StudyApp.tsx` | 스타일과 클라이언트 전용 앱·ToastProvider를 연결하는 진입점 |
| `src/App.tsx` | 대화연습·문장읽기·관리자 화면과 목록/선택 팝업을 조립 |
| `src/components/` | 재생 바, 대화 카드, 자료 목록/항목, 선택 팝업, 상단 메뉴, 문장읽기, 관리자 화면/가져오기 결과 등 작은 화면 컴포넌트 |
| `src/hooks/useStudyApp.ts` | 로그인 상태, 자료 조회, 선택·연속 재생, 진도·사용자별 학습 이력 |
| `src/hooks/useLessonImport.ts` | JSON 가져오기와 결과·진행 상태 |
| `src/hooks/useSentenceReader.ts` | 문장읽기 음성·일시정지·반복·원문 저장 |
| `src/hooks/usePlaybackKeyboard.ts` | 대화 재생의 스페이스바 제어 |
| `src/api.ts`, `src/types.ts` | 공통 API/CSRF 처리와 화면 사이의 타입 |
| `src/usePlayback.ts`, `src/study.tsx`, `src/ui.tsx` | 기존 대화 재생, 학습 설정, 아이콘·토스트 공통 기능 |

컴포넌트는 props로 상태와 동작을 전달받습니다. API 경로·로그인 권한·브라우저 저장 키·재생 세션 키는 유지합니다. `htmlVersion/`은 독립된 정적 실행 방식입니다.

## 코드·데이터 유지보수

### 단어·숙어 강조 (React 버전)

영어 문장의 `keyPhrase`가 있으면 해당 표현을, 없으면 학습 자료의 메인 `title`을 강조 대상으로 사용합니다. 단어 단위로 비교하며 규칙 변화(과거형·진행형·복수형 등), 내장 목록의 불규칙 변화, 숙어의 `one's` 소유격과 `oneself` 재귀대명사 변형을 브라우저에서 처리합니다. 외부 API나 인터넷 연결은 필요하지 않습니다. 원문 철자·띄어쓰기·문장부호는 유지합니다.

예를 들어 `foot the bill`은 `footed the bill`을, `sink one's teeth into`는 `sank her teeth into`를 강조합니다. 종이색 고정 디자인에서 갈색 `#8A5A24`와 볼드체 700을 사용합니다. 복잡한 의역, 단어가 삽입되거나 분리된 숙어, 목록에 없는 불규칙형은 자동 인식하지 않을 수 있으며 이때 문장별 `keyPhrase`에 실제 표현을 지정할 수 있습니다. 문맥에 따른 품사·의미 구분은 하지 않습니다. 이 기능은 `wordStudy_/` React 서버 버전에만 적용되며 `htmlVersion/`은 별도의 정적 실행 방식입니다.

`npm run verify:highlight`로 변형 인식과 오탐 방지 사례를 검증합니다.

`could have + PP`처럼 과거분사 자리를 포함하는 문형도 지원합니다. `PP`, `p.p.`, `p. p.`를 과거분사 자리로 처리하며, `could have done`, `could have worked`, `could’ve gone` 등을 강조합니다. `would/should/might/must have + PP`에도 같은 규칙이 적용됩니다. 규칙형 `-ed`와 내장 불규칙 과거분사 목록을 사용하므로 인터넷이 필요하지 않습니다. 문형 사이에 부사가 삽입된 경우나 목록에 없는 불규칙 과거분사는 인식하지 못할 수 있습니다.

기본 조동사 완료 문형은 `could not have done`, `couldn’t have finished` 같은 부정형과 `Could you have left` 같은 대명사 주어 의문형도 인식합니다. `I could have.`처럼 과거분사가 생략된 문장은 PP가 없으므로 이 규칙에서는 강조하지 않습니다.

제목의 `/`(또는 `／`)는 대안 구분자로 사용합니다. `denote / denoting`은 두 표현과 그 규칙 변화를 각각 찾으며, `take off / give up`처럼 숙어 대안도 지원합니다. `~`, `～`, `〜`는 실제 글자로 비교하지 않습니다. 앞뒤의 물결표는 생략하고, 중간의 물결표는 같은 문장 안에서 최대 24단어의 생략 자리로 처리합니다. `It comes after ~`는 긴 주어 뒤의 `comes after`에도 대응합니다.

영문·한글 문법 표기는 다음과 같이 자리표시자로 처리합니다. `+`는 구분 기호입니다.

| 자리 | 지원 표기 |
| --- | --- |
| 명사·명사구 | noun, n., N, 명사, noun phrase, NP, 명사구 |
| 주어·동사·목적어·보어 | subject/주어/S, verb/동사/V, object/목적어/O, complement/보어/C |
| 대명사 | pronoun, 대명사 |
| 형용사·부사 | adjective/adj/형용사, adverb/adv/부사 |
| 전치사·접속사·감탄사 | preposition/prep/전치사, conjunction/conj/접속사, interjection/interj/감탄사 |
| 한정사·관사 | determiner, det, 한정사, 관사 |
| 분사·동명사·부정사 | PP/p.p./past participle/과거분사, present participle/현재분사, gerund/동명사, infinitive/부정사 |

예를 들어 `be up for + noun`은 `is still up for debate`, `you’re up for a promotion`, `Are you up for dinner`를, `That's what + 주어 + 동사 ~ as they explain ~`은 `That’s what customers tell me as they explain`을 강조합니다. 뒤의 `as he explains` 같은 대명사·동사 변화도 인식합니다. 문형의 고정 표현과 자리의 범위를 함께 강조하며 원문은 바꾸지 않습니다.

이 기능은 문형 표기를 해석하는 오프라인 규칙이며 문장의 품사를 완전히 분석하는 도구는 아닙니다. 명사구·주어·동사 등은 최대 8단어 안에서 고정 표현과 문장부호를 기준으로 추정하므로 복잡한 문장에서는 과소·과다 강조가 생길 수 있습니다. 자리표시자만 있는 제목은 모든 문장을 강조하지 않도록 제외합니다. 예외는 실제 표현을 문장별 `keyPhrase`로 지정해 보완하세요.

`dismiss someone from one's post`, `criticize A for B`처럼 `someone`·`somebody`·`something`과 문형의 대문자 A/B도 자리표시자로 처리합니다. A는 대상, B는 이유·내용의 범위를 찾습니다. `dismissed from her post`, `blamed for the crash`처럼 과거분사 뒤에 목적어가 생략된 수동태도 지원합니다. 문두의 관사 A와 A가 없는 `plan B`의 B는 기존처럼 실제 단어로 비교합니다. 문장부호·절 경계와 기존 길이 제한을 지키는 오프라인 규칙이므로 복잡한 표현은 문장별 `keyPhrase`로 보완할 수 있습니다. 이 자동 문형 강조는 React 버전에 적용되며, HTML 정적 버전은 기존 `keyPhrase` 기반 강조를 사용합니다.

일반 숙어는 핵심 단어의 순서를 유지하면서 내용어 앞에 삽입된 관사·정도 표현·내장 목록의 수식어를 최대 6단어까지 허용합니다. `put pressure on`은 `put a lot of pressure on`, `put so much pressure on`, `put extra pressure on`을, `a punch in the gut`은 `a total/real/huge/tough punch in the gut`을 강조합니다. 삽입된 수식어까지 함께 강조하며 문장부호나 별도 절을 건너뛰지는 않습니다. 모든 임의의 삽입을 허용하는 것은 아니며, 목록에 없는 수식어는 `keyPhrase`로 지정해 보완할 수 있습니다.

`npm run build`는 TypeScript의 미사용 선언·매개변수 검사도 실행합니다. 현재 직접 의존성은 React·Next.js·PostgreSQL 접근과 프런트 빌드에 필요한 패키지로 구성됩니다.

적용된 `drizzle/` 마이그레이션 이력은 수정하지 않습니다. 과거 DB에 남은 추가 메타데이터 열은 보존하지만 현재 ORM 스키마·API·가져오기에서는 읽거나 갱신하지 않습니다. 기존 학습 JSON과 진도 데이터는 그대로 유지합니다.

과거 버전의 서비스 워커가 브라우저에 남은 경우에는 해당 등록만 수동 해제합니다. 진도·체크·원문이 있는 브라우저 저장소 전체를 지울 필요는 없습니다.

파일·폴더 등록은 같은 파일명의 기존 자료를 우선 찾고, 없으면 메인 `title`과 `conversations` 제목 목록·순서가 같은 자료를 찾습니다. 영어 뉴스에 연결된 단어는 규칙적인 단수·복수형(`fluctuation`/`fluctuations`, `company`/`companies`, `box`/`boxes`)도 업데이트 대상으로 찾습니다. 여러 파일을 등록하면 변경된 단어별로 확인창을 한 번씩 표시하고, 승인한 단어의 뉴스 연결과 표제어를 등록한 형태로 맞춥니다. 이 기능은 `wordStudy_/`의 DB 등록 기능이며 `htmlVersion/`의 실행 방식에는 적용하지 않습니다. 내용 해시가 같으면 `unchanged`로 처리합니다. 내용이 바뀌면 **업데이트 / 건너뛰기** 확인창을 띄우고, 승인했을 때만 기존 ID의 내용을 갱신합니다. 파일명이 달라도 중복 자료를 새로 만들지 않습니다. 학습 횟수·암기 상태는 유지하며 진도는 새 문장에 맞춥니다. 확인 중 다른 갱신이 생기면 덮어쓰지 않고 재등록을 안내합니다. `skip` 정책과 시작 시 seed는 기존 자료를 계속 건너뜁니다. JSON 문법 오류는 형식을 수정한 뒤 다시 등록해야 합니다.

대화 목록의 `Memorized` 체크박스는 공통 암기 상태를 DB에 저장합니다(기본 false). 미암기 자료가 위에, 암기 자료는 `Memorized` 구분선 아래에 표시되며 각 영역의 기존 날짜 정렬을 유지합니다. 체크 해제 시 위 영역으로 돌아갑니다. 관리자로 로그인한 경우에만 학습 횟수·암기 체크박스·구분선·암기 기준 정렬을 표시하며 새로고침·재시작·자료 갱신 후 상태를 유지합니다. 비로그인·일반 계정에는 표시하지 않고, 해당 API 응답에서도 학습 횟수·암기 상태를 제외합니다. 일반 사용자의 학습은 횟수에 반영하지 않습니다. `PUT /api/memorized`는 `{ id, memorized }`를 받으며 관리자 인증·권한·동일 출처·CSRF를 모두 확인합니다.

모바일(767px 이하)의 각 대사는 화자와 한 문장 반복 버튼을 같은 윗줄에 배치하고 영문·해석은 다음 줄에서 카드 전체 너비를 사용합니다. 768px 이상에서는 화자 아래 반복 버튼과 오른쪽 본문 배치를 사용합니다.

## 대화 재생 코드 구성

React 서버 방식(`wordStudy_/`)의 대화 재생은 아래 역할로 나눕니다. `htmlVersion/`은 별도 정적 실행 방식이며 이 모듈을 사용하지 않습니다.

| 파일 | 역할 |
| --- | --- |
| `src/usePlayback.ts` | 재생·일시정지·정지, 현재 위치와 진도, 반복 모드 전환, 자동 재생 및 화면 이동 조정 |
| `src/playback/voices.ts` | 영어 음성 필터링·중복 제거, 화자 배정, 문장·대화 반복 시 목소리 변경 |
| `src/playback/useRoleTurn.ts` | 내 역할 음소거 발화 시간과 추가 3초 연습 타이머, 일시정지·재개·취소 |
| `src/playback/useIntroduction.ts` | 영어 제목 → 한국어 설명 → 대사 연결, 도입부 재생 상태 |
| `src/playback/types.ts` | 재생 모드·화자 음성·역할 연습·도입부 공통 타입 |

음성 취소와 예약 재생의 기준인 참조는 `usePlayback.ts`에서 공유해 이전 음성의 늦은 이벤트가 새 재생을 바꾸지 않도록 합니다. `npm run verify`의 재생 검사는 분리된 실제 모듈들을 같은 결정적 음성·타이머 환경에서 실행합니다.

## 영어뉴스 통합

세 번째 영어뉴스 탭과 운영 SQLite 이관·새 도메인 설정은 [통합 운영 안내](docs/news-integration.md)를 참조하세요. 새 기사 등록은 관리자 영어뉴스 탭 또는 통합 앱의 CLI를 사용하며 별도 Python 서비스는 필요하지 않습니다.

관리자 `/administration`의 **영어뉴스** 탭에서 **뉴스 JSON 업로드**로 기사 배열 JSON(4MB 이하)을 등록할 수 있습니다. 동일 ID는 건너뛰고 기존 내용을 유지합니다. 저장 API와 인증 요건은 [통합 운영 안내](docs/news-integration.md)를 참조하세요.

등록된 뉴스 제목을 누르면 관리자 수정 화면이 열립니다. 제목·부제·출처·각 영문/해석을 편집하고 저장할 수 있으며, 학습 화면은 수정 화면의 별도 링크로 엽니다.

반복 재생 UI와 화면별 키보드 조작은 [키보드 조작 안내](docs/keyboard-shortcuts.md)에 정리합니다. 단축키 안내 문구는 학습 화면에 표시하지 않습니다.

관리자 설정 조회가 실패하면 오류와 **관리자 설정 다시 시도** 버튼을 표시합니다. 실패·재시도 중에는 가져오기·편집 권한을 허용하지 않으며, 설정이 복구되면 다시 사용할 수 있습니다. 설정 조회는 `src/hooks/useAdminConfig.ts`, 재생 반복 구간 판단은 `src/playback/repeat-policy.ts`에서 관리합니다.

## 동사 패턴 학습·관리

`?tab=verb-patterns`로 공개 학습 자료를 직접 열 수 있으며 최초 HTML에도 자료를 제공합니다. 관리자 로그인 후 학습 화면의 추가·수정·삭제 버튼으로 편집합니다. 동사 패턴 편집은 관리자 권한과 CSRF를 검사하며 파일 가져오기 설정(`ENABLE_IMPORT`)과 독립적입니다. `htmlVersion/`에는 적용하지 않습니다.

최초 자료는 `0008_verb_patterns` 마이그레이션에서 한 번만 등록하며 기존 자료와 학습 진도를 보존합니다. 이후 자료 변경은 DB에서 관리합니다. 세부 기능·API와 검증 명령은 [동사 패턴 안내](docs/verb-patterns.md)를 참조하세요.

## 사용자별 학습 완료 이력

대화·뉴스·동사 패턴 카드에서 모든 문장을 한 번씩 완료하면 로그인 사용자별로 날짜·시간이 있는 이력을 1건 저장합니다. 한 문장 반복·개별 듣기·일반 재생을 섞어도 문장별로 누적하고 완료 후 초기화합니다. 기존 공통 횟수는 현재 관리자에게 귀속하며 자료별 마지막 기록 시각으로 횟수만큼 복원합니다. 해당 시각이 없으면 전체 과거 기록 중 최신 시각을 사용합니다. 이관 원본과 추정 기준은 보존합니다.

`0009_learning_history`는 신규 테이블·인덱스만 만들고, `initialize`가 기존 데이터 이관을 같은 트랜잭션에서 한 번 수행합니다. 관리자 ID는 기존 로컬 인증 설정으로 결정하며 명시적 계정 지정이 필요하면 `LEGACY_STUDY_USER_ID`를 사용합니다. 사용자 ID와 비밀값을 문서·커밋에 적지 마세요. 통계에 필요한 컬럼·시간대·복원·재시도·검증은 [사용자별 학습 이력 안내](docs/learning-history.md)를 참조하세요. 이 기능은 `htmlVersion/`에 적용하지 않습니다.

## 영어 표현 학습

**영어 표현** 탭(`?tab=expressions`)은 제목으로 선택하는 7개 주제, 표현 30개, 해석이 있는 대화 150편을 제공합니다. 본문 영어 전체를 듣고 표현별 개인 학습 횟수를 기록합니다. [자료·재생·완료 기준과 검증](docs/expression-study.md)을 참조하세요. `htmlVersion/` 정적 앱과는 별개이며 운영 배포는 별도 절차로 진행합니다.

## 학습 대시보드와 개인 기억 관리

로그인 사용자별 학습 통계, 미학습·복습 목록과 대화연습의 기억 아이콘을 제공한다. 동사패턴은 분류별 학습 횟수순, 영어표현은 주제의 최소 학습 횟수순으로 표시한다. [대시보드·복습 기준과 API](docs/learning-dashboard.md)를 참고한다. 이 기능은 서버 앱 전용이며 정적 앱 `htmlVersion/`에는 포함되지 않는다.
