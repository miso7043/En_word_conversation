# Next.js 서버 버전 운영 안내

Node 24·Next.js 16.4.6·React·PostgreSQL 17 버전입니다. 화면과 API가 하나의 Next.js 앱에서 실행됩니다. 서버 없이 쓰는 `../htmlVersion/`과 실행 방식이 다릅니다. 학습 UI와 JSON 형식은 [루트 README](../README.md)를 참조하세요.

라즈베리파이 설치·방화벽·부팅 자동 실행은 [배포 안내](docs/raspberry-pi.md)를 참조하세요.

## 시작·중지

```bash
sh ./start.sh
sh ./compose.sh ps
sh ./compose.sh logs -f app
curl -fsS http://localhost:43871/api/health
# 자료·진도 볼륨을 보존하며 중지
sh ./compose.sh stop
```

운영 업데이트는 [배포 프로세스](../배포_프로세스.md)를 사용합니다. `start.sh`는 최초 설치·로컬 개발용이며, 운영 배포 상태 파일이 있으면 실행을 중단합니다.

기존 `.env`의 DB 암호를 보존하세요. `start.sh`는 앱·DB 컨테이너를 재생성하고 마이그레이션을 적용하며 `wordstudy-data` 볼륨을 삭제하지 않습니다. `down -v`는 사용하지 마세요. DB 포트는 호스트에 공개하지 않습니다.

## Google 로그인과 자료 관리

전체 메뉴는 대시보드 → Word → Collocation → Expressions(Natural English·Proverb·Metaphor·Idiom·Simile) → 영어뉴스 → 동사 패턴 → 문장읽기 순서입니다. PC에서는 접을 수 있는 왼쪽 메뉴, 모바일에서는 메뉴 버튼으로 여는 서랍으로 표시합니다. 현재 위치를 상단에 표시하고 Expressions 하위 화면에 들어가면 그룹을 자동으로 펼칩니다. 로그인과 로그아웃은 상단에 있습니다. Google 인증만 사용합니다.

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, 32자 이상의 `SESSION_SECRET`, HTTPS의 `PUBLIC_ORIGIN`을 비공개 환경 설정에 지정합니다. Google Cloud의 승인된 리디렉션 URI는 `PUBLIC_ORIGIN` + `APP_BASE_PATH` + `/api/auth/callback`입니다. 로그인 후 시작한 사이트 내부 화면으로 돌아옵니다. 관리자 Google 계정 연결은 로그인 기능 확인 후 별도로 진행하며, 이메일 주소를 Google 사용자 식별자(sub)로 사용하지 않습니다.

비로그인 사용자는 기본 제공 자료와 Natural English·영어뉴스·동사 패턴·문장읽기를 이용합니다. 로그인 사용자는 대시보드 안의 **자료 관리**에서 `/administration`에 접근합니다. 전체 메뉴에는 자료관리를 두지 않습니다. 관리 화면은 Word·Collocation·Expressions 하위 분류·영어뉴스를 계층형으로 선택하며 영어뉴스 관리는 관리자 전용입니다. Natural English는 기존 제공 콘텐츠 학습 링크이며 신규 JSON 등록 대상이 아닙니다.

JSON 자료는 파일·폴더로 등록합니다(파일당 3MiB 이하). 같은 파일 재등록은 확인 후 기존 자료를 업데이트합니다. 일반 사용자는 기본 정보와 같은 이름이나 본인의 다른 파일과 같은 이름으로 중복 등록할 수 없습니다. 다른 사용자끼리의 개인 자료 이름 중복은 허용합니다. 관리자는 내 자료의 **기본 정보** 체크로 전체 공개하며, 공개 원본을 수정하면 모든 사용자에게 적용됩니다. 기본 정보는 공개 해제 후 삭제할 수 있습니다.

기본 제공본은 `default-lessons/`의 come up with, keep track of, bear in mind, in a row, wrap up, work out입니다. 기존 별도 사본 6개는 Google 관리자 개인 원본으로 통합하며, 관리자 원본 하나를 공유합니다. 동일 제목은 선등록을 기준으로 하며, 개인 자료가 먼저 있으면 개인 자료를 우선 표시합니다. 기본 자료가 먼저 있으면 동일 제목의 사용자 신규 등록을 차단합니다. 공개 해제 후에도 재시작으로 기본 사본을 다시 만들지 않습니다. 학습 횟수·진도·기억 상태는 계속 사용자별로 저장합니다. 자세한 정책과 이전 방식은 [기본 정보 관리](docs/managed-defaults.md)를 참고하세요. 첫 화면 HTML에는 기본 대화만 포함하고 개인 자료는 인증 후 조회합니다. 뉴스 단어의 대화 연결도 현재 사용자가 볼 수 있는 자료로 제한합니다.

### 기존 자료와 기록의 이전은 별도 실행

관리자 연결 전에도 로그인과 기본 자료 이용은 가능합니다. 기존 자료·기록은 삭제하지 않고 비공개로 보존하며, 앱 시작만으로 Google 계정에 자동 이전하지 않습니다. 이전 대상 Google 계정으로 먼저 로그인한 다음 Google 관리자 설정을 진행합니다. 설정은 Git 제외 파일 `config/access.json`의 `adminGoogleIds`에 검증한 Google sub를 등록합니다. 이 파일을 변경하면 다음 인증 조회부터 적용됩니다. 설정 파일이나 실제 계정 식별자는 커밋하지 마세요.

대상 Google 계정의 유효한 로그인 세션, 관리자 계정 연결과 백업·복원 검증을 확인한 후, 앱 실행 환경에서 아래 명령을 **명시적으로** 실행합니다.

```bash
node --experimental-transform-types scripts/migrate-personal-lessons.mjs
```

대상 관리자가 여러 명이면 비공개 환경 설정 `LESSON_OWNER_GOOGLE_ID`로 대상을 지정합니다. 기존 `local:` 원본 계정이 여러 개이거나 대상 계정이 불명확하면 중단합니다. 기존 자료 ID·본문을 보존하면서 소유자를 지정하고, 완료 이벤트·이어 듣기 위치·기억/복습 상태를 Google 계정으로 복사합니다. 원본 행은 유지하며 Google 계정에 이미 있는 진도·기억 상태는 덮어쓰지 않습니다. 동일 이벤트 ID의 다른 내용이 발견되면 전체 이전을 취소합니다. 재실행해도 중복 복사되지 않습니다. 관리자 연결 전에 같은 파일명으로 등록한 개인 자료가 있어도 덮어쓰지 않고, 기존 원본은 원래 ID로 함께 보존합니다.

이전 대상 Google 계정으로 로그인하면 그 브라우저에 남은 원본 계정의 미전송 이력·부분 학습·이어 듣기·선택 상태도 한 번 복사합니다. 원래 브라우저 저장소 키는 보존합니다. 다른 기기의 브라우저 저장소는 해당 기기에서 로그인할 때 처리됩니다. 문장읽기 텍스트와 재생 설정은 기존처럼 브라우저 공통 설정이며 이번 변경에서 사용자별로 이전하지 않습니다.

관리자 뉴스 등록은 `ENABLE_IMPORT=1`과 Google 관리자 권한이 모두 필요합니다. 개인 대화 등록은 이 관리자용 스위치와 별개입니다. `start.sh`는 Google 설정과 접근 설정 파일이 있을 때 관리자 등록 기능을 활성화합니다. 동일 Origin·CSRF 검사와 요청 사용자 일치 검사를 유지하며, 계정이 바뀐 동안 이전 사용자가 시작한 저장 요청은 거절합니다.

`htmlVersion/`은 별도 정적 앱이며 이 서버 인증과 개인 자료 기능을 사용하지 않습니다. 전체 교체 도구 `scripts/replace-lessons.mjs`는 개인 자료 스키마가 적용된 DB에서 실행을 거절합니다. 되돌릴 때 개인 자료를 모두 공개하는 구버전 앱을 그대로 실행하지 마세요.

## 빌드·배포 속도 개선

운영 업데이트는 [고정 이미지 + 파일 릴리스 배포](../배포_프로세스.md)를 사용한다. Node·빌드/운영 의존성은 `Containerfile.environment` 이미지로 고정하고, 변경되는 앱 코드·Next.js 빌드 결과는 `file-releases/`에 저장해 읽기 전용으로 연결한다. 일반 코드 배포에는 이미지를 만들지 않으며 기존 Next 빌드 캐시를 재사용한다. 최초 전환·의존성·실행 환경 변경 때만 고정 이미지를 만든다. 설치 조건이 바뀌면 dependency-package.json을 갱신한다. 컴파일·필수 검증·백업·앱 교체는 유지한다. 상세 접속값은 [로컬 배포 안내](../docs/deployment.md)(Git 제외), 일반 개선 기준은 [공통 가이드](../docs/container-build-deploy-guide.md)를 참조한다. `Containerfile`은 최초 설치용으로 남아 있고 `htmlVersion/`은 별도 정적 실행 방식이다.

## 개발

```bash
npm ci
npm run build
npm run verify
```

`DATABASE_URL`과 `PUBLIC_ORIGIN`을 설정한 뒤 `npm run dev`로 개발 서버를 실행합니다. 기본 포트는 43871이며 `PORT`로 바꿀 수 있습니다. 프로덕션은 `npm run build` 후 `npm start`입니다. 두 실행 방식 모두 기동 전에 마이그레이션과 미등록 seed 가져오기를 한 번 실행합니다. 요청에서 DB 초기화를 실행하지 않습니다.

화면과 API는 같은 Next.js 프로세스에 있습니다. `server/index.ts`가 Next.js를 기동하고, 실제 연결 주소를 덮어쓸 수 없는 내부 헤더로 전달하여 서버 요청 정보에 사용합니다. 직접 `next start`를 실행하면 초기화와 이 헤더 처리를 건너뛰므로 반드시 `npm start`를 사용하세요.

`APP_BASE_PATH=/enWordStudy`를 사용할 때는 빌드와 실행에 같은 값을 지정합니다. `PUBLIC_ORIGIN`에는 경로 없는 출처만 지정합니다. 모든 API 응답은 `no-store`이며 DB·인증 비밀값은 서버에서만 사용합니다. Compose는 앱과 PostgreSQL만 실행하고 기존 `wordstudy-data` 볼륨을 유지합니다. 브라우저 검증은 Next.js 실행 주소를 `BASE_URL`로 지정합니다.

Python `browser-preview.py`는 정적 HTML 검증용 보조 서버입니다. `http://127.0.0.1:43879/conversation.html`로 접속합니다. Next.js 화면은 이 서버에서 제공하지 않으며 Next.js 실행 주소에서 검증합니다. 자료 백업, 1차 독립 실행 이력과 롤백 조건은 [이전 계획](../docs/nextjs-migration-plan.md)을 참조하세요.

### 대화연습·영어뉴스 서버 렌더링

초기 요청에서 서버가 공개 범위의 DB 자료를 조회하여 제목·영문·한국어 해석을 HTML로 제공합니다. `?tab=news&article=기사ID`로 기사를, `?lesson=자료ID`로 대화를 직접 열 수 있습니다. JavaScript가 꺼져 있어도 본문과 대체 이동 링크를 읽을 수 있습니다. 문장읽기의 개인 입력문·진도·설정은 브라우저에 남기고 hydration 후 복원합니다.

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

일반 숙어는 핵심 단어의 순서를 유지하면서 내용어 앞에 삽입된 관사·정도 표현·내장 목록의 수식어를 최대 6단어까지 허용합니다. `put pressure on`은 `put a lot of pressure on`, `put so much pressure on`, `put extra pressure on`을, `a punch in the gut`은 `a total/real/huge/tough punch in the gut`을 강조합니다. `a`와 `an`은 같은 부정관사로 인식하므로 `have an impact on / have an effect on`은 `have a significant impact on`도 강조합니다. 삽입된 수식어까지 함께 강조하며 문장부호나 별도 절을 건너뛰지는 않습니다. 모든 임의의 삽입을 허용하는 것은 아니며, 목록에 없는 수식어는 `keyPhrase`로 지정해 보완할 수 있습니다.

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

## Expressions와 Natural English 학습

**Expressions › Natural English** 메뉴(`?tab=expressions`)은 제목으로 선택하는 7개 주제, 표현 30개, 해석이 있는 대화 150편을 제공합니다. 본문 영어 전체를 듣고 표현별 개인 학습 횟수를 기록합니다. [자료·재생·완료 기준과 검증](docs/expression-study.md)을 참조하세요. `htmlVersion/` 정적 앱과는 별개이며 운영 배포는 별도 절차로 진행합니다.

## 학습 대시보드와 개인 기억 관리

로그인 사용자별 학습 통계, 미학습·복습 목록과 대화연습의 기억 아이콘을 제공한다. 동사패턴은 분류별 학습 횟수순, 영어표현은 주제의 최소 학습 횟수순으로 표시한다. [대시보드·복습 기준과 API](docs/learning-dashboard.md)를 참고한다. 이 기능은 서버 앱 전용이며 정적 앱 `htmlVersion/`에는 포함되지 않는다.

### 개인 자료·로그인 검증

`npm run verify:personal`은 명시한 `PERSONAL_TEST_DATABASE_URL` 서버에 일회용 DB를 만들어 마이그레이션·원본 보존·자료/기록 격리·기본 변경 차단을 검증합니다. 운영 `DATABASE_URL`은 검증 대상으로 사용하지 않습니다. `npm run build` 후 `npm run verify:personal:browser`는 같은 격리 DB에서 실제 서버와 PC·모바일 브라우저 흐름까지 확인합니다. Playwright가 별도 설치되어 있으면 `PLAYWRIGHT_MODULE`, 브라우저 실행 경로는 `CHROME_PATH`로 지정합니다. Google 외부 계정의 실제 동의 화면은 자동 검증에 포함하지 않습니다.

### 자료 신규 등록: 계정당 한국 날짜별 30개

일반 사용자와 관리자 모두 새 JSON 자료는 하루 30개까지 등록할 수 있습니다. 한국 시간 자정에 다음 날 한도가 적용됩니다. JSON 파일 1개/붙여넣기 자료 1개가 등록 1건이며, 이미 있는 개인 자료의 수정·재등록 확인·변경 없음·건너뛰기는 새 등록으로 세지 않습니다. 기본 제공본·기존 자료 이전·뉴스의 자동 단어 생성도 개인 신규 등록 수에 포함하지 않습니다. 등록 후 삭제해도 그날 사용량은 복구되지 않습니다. 파일 날짜나 사용자의 기기 시간이 아닌 DB 시간을 기준으로 계산합니다.

개인 등록 API와 구형 `/api/import`는 인증 후 1차로 신규 여부와 그날 사용량을 확인합니다. 실제 저장 함수는 자료 삽입 직전 같은 DB 트랜잭션에서 사용량을 다시 원자적으로 확보합니다. 동시 요청·직접 저장 함수 호출도 30개를 초과할 수 없으며, 저장이 실패하면 사용량도 롤백됩니다. 한도 초과 응답은 HTTP 429와 `Retry-After`, 다음 초기화 시각을 포함합니다. PUT 수정 경로는 새 자료를 만들 수 없도록 기존 소유권 검사를 유지합니다.

`dialogue_registration_usage`는 계정·한국 날짜별 등록 수와 `api_rejections`(1차), `storage_rejections`(저장 직전) 차단 횟수를 보존합니다. 저장 직전 차단에는 정상적인 동시 요청 경합도 포함되므로 이 수치만으로 악의적인 우회를 단정하지 않습니다. 관리 화면은 오늘 사용량·남은 수를 표시하고, API 조회도 본인의 사용량만 반환합니다. 별도 검증 DB에서 `npm run verify:quota`로 12개 동시 저장·관리자 동일 한도·구형 API·수정/삭제·실패 롤백·날짜 경계를 검증할 수 있습니다.

### 대화 제목의 발음 강세 표시

대화 제목에 `[əˈfekt]`처럼 발음기호를 쓰면 강세 부분을 빨간색·굵게 표시합니다. 별도 HTML 태그는 필요하지 않습니다. IPA 주강세 `ˈ` 또는 작은따옴표 `'`, `’`, `ʼ`를 인식하며, 부강세 `ˌ`만 있거나 강세 표시가 없으면 강조하지 않습니다. 일반적인 IPA 모음·자음, 자음군, 파찰음, 결합 발음 구별 기호를 처리합니다.

강조 범위는 이 프로젝트의 학습 규칙을 따릅니다. 강세 표시 뒤의 자음군과 첫 모음을 포함하고, 다음 자음 뒤에 모음이 오면 그 자음은 제외하며, 자음이 또 오거나 발음이 끝나면 첫 자음까지 포함합니다. 음절 구분점은 이 판정에서 건너뜁니다. 이중모음의 두 번째 모음과 장음기호는 제외합니다. 예: `[ədˈvaɪs]` → `va`, `[ˈprɪn.sə.pəl]` → `prɪn`, `[ˈkɑːm.plə.mənt]` → `kɑ`. 사전의 음절 전체를 강조하는 방식은 아닙니다.

`wordStudy_/`는 React에서 자동 표시하고, `htmlVersion/`은 `conversation.html`의 정적 스크립트로 동일하게 표시합니다. 정적 버전은 `phonetic-stress.js`도 함께 배포해야 합니다. 판정 함수 변경 시 두 파일을 동일하게 갱신하고 저장소 루트에서 `node wordStudy_/scripts/verify-phonetic-stress.mjs`로 검증합니다. `wordStudy_/` 안에서는 `npm run verify:phonetics`도 사용할 수 있습니다.

Metaphor·Simile는 초기 자료 없이 분류만 추가합니다. 여섯 JSON 자료 분류는 단일 `materials` 테이블을 공유합니다. 관리자가 등록하는 Proverb·Metaphor·Idiom·Simile는 기본 공개하며 분류만 이동할 때 자료 버전·본문·학습 이력은 유지합니다. `/` 단어/구 판정은 Word·Collocation에만 적용합니다. 이 메뉴 구조는 `wordStudy_/` 서버 앱에 적용하며 `htmlVersion/` 정적 앱에는 적용하지 않습니다.
