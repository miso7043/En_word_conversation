# 영어 학습 통합 운영

React 서버 앱은 **대화연습 / 문장읽기 / 영어뉴스** 세 탭을 제공합니다. HTML 버전은 별도로 유지합니다. 현재 운영 주소는 `https://rp-yoon.duckdns.org/enWordStudy/`, 뉴스 공유 주소는 `/enWordStudy/?tab=news&article=기사ID`입니다. `https://enstudy.thyoon7043.com/`은 아래 도메인 전환 절차의 목표 주소이며 아직 운영 주소가 아닙니다. 기사 읽기는 공개이며 별도 뉴스 서버나 SQLite가 런타임에 필요하지 않습니다.

## 디자인·기사 선택 순서

앱 전체에 기존 뉴스 앱의 크림색 배경·짙은 녹색 글자·연녹색 선택 강조·세리프 제목 스타일을 고정 적용합니다. 밝게/어둡게/시스템 선택은 제거하고 브라우저에 저장된 이전 테마 설정은 사용하지 않습니다. 학습 속도·진도 등 다른 설정은 유지합니다. 모바일·데스크톱 뉴스 본문은 대화연습과 같은 영문 1rem(기본 16px), 한국어 해석 .875rem(기본 14px)을 사용합니다.

기사 선택과 관리자 뉴스 목록은 **최근 등록한 기사부터** 표시합니다. 발행일 기준이 아닌 등록 순서 기준이며, 이미 있는 ID를 다시 업로드해도 순서는 바뀌지 않습니다. 기사 내부 문장 순서는 그대로 유지합니다.

중복 판단 기준은 기사 ID입니다. 파일명이 달라도 ID가 같으면 등록·갱신하지 않고 건너뜁니다. 다른 ID라면 내용이나 출처 URL이 같아도 별도 기사로 등록합니다. 한 JSON 안에 같은 ID가 두 번 있으면 전체 업로드를 거부합니다. 동시 업로드 중 같은 ID는 DB 기본 키와 트랜잭션 잠금으로 한 번만 등록합니다.

## 제목 데이터 형식

영문 제목은 `title`, 제목의 한국어 해석은 `kr_title`을 사용합니다. `heading`과 `subtitle`은 DB·API·편집 화면에서 제거했습니다. `kr_title`을 생략하면 빈 문자열로 저장하므로 업로드 전에 제목 해석을 넣으세요. 제목 재생은 영문 `title`만 읽고, A가(한국어 해석 표시)는 제목·본문 해석을 함께 표시하거나 숨깁니다.

`0005_news_kr_title` 마이그레이션은 기존 `title`·본문·문장 순서·등록 순서를 유지하고, 확인한 기존 기사 제목의 번역을 채운 뒤 이전 두 열을 삭제합니다. 그 밖의 기사는 한국어가 포함된 기존 부제를 해석으로 이관하며 없는 경우 빈 값입니다. 삭제 전 전체 DB 백업을 보존해야 합니다. 적용 후에는 이전 코드를 그대로 실행할 수 없으므로 되돌릴 때 이전 두 열을 복구하고 백업의 기사 메타데이터를 복원해야 합니다. 학습 기록 보존을 위해 전체 DB를 과거 상태로 덮어쓰지 않습니다.

로컬 보관 JSON도 같은 형식입니다. 이전 SQLite 추출 도구는 원본 DB를 유지하고 결과 JSON에서만 이전 두 필드를 제거하며 한국어 부제를 `kr_title`로 옮깁니다. 추출 후 제목 번역의 정확성을 확인하세요.

## 제목 클릭 재생

기사 제목을 클릭하거나 Tab으로 제목에 초점을 맞춘 뒤 Enter/Space를 누르면 제목부터 재생합니다. 현재 본문 재생·일시정지를 취소하고 제목으로 이동하며 반복 모드는 유지합니다. 한 문장 반복이면 제목을 반복하고, 전체 반복·반복 꺼짐이면 제목 뒤 본문으로 이어집니다. 제목 재생 중 강조 표시도 유지합니다.

## 뉴스 한 문장 반복 키보드

**1(한 문장 반복)**을 켠 상태에서 **→는 다음 본문 문장**, **←는 이전 본문 문장**을 즉시 반복 재생합니다. 마지막에서 다음은 첫 본문으로, 첫 본문에서 이전은 마지막으로 이동합니다. 제목을 반복 중이면 →는 첫 본문으로 이동합니다. 일시정지 중에도 이동하면 새 문장 재생을 시작합니다. 반복 버튼이나 문장 버튼에 초점이 있어도 동작하며, 기사 선택·속도 슬라이더·입력란·대화상자의 기본 키 동작과 조합 단축키는 유지합니다.

## 관리자 페이지에서 JSON 업로드

`/administration`에서 관리자 로그인 후 **영어뉴스** 탭을 선택하고 **뉴스 JSON 업로드**로 파일을 선택하면 저장합니다. 영문·해석과 출처 정보를 가진 기사 배열 형식이며, docs/enNews의 전문 JSON을 그대로 사용할 수 있습니다. 저장 후 등록·건너뛰기 개수와 뉴스 목록을 표시합니다. 목록의 제목으로 해당 뉴스 학습 화면을 엽니다.

- 업로드 한도: 4MB. 파일을 선택하면 저장을 시작합니다.
- 같은 기사 ID는 건너뛰며 기존 내용을 덮어쓰지 않습니다. 추가 자료는 새 ID를 사용합니다.
- 묶음에 잘못된 기사·빈 해석·중복 ID가 있으면 전체 묶음을 저장하지 않습니다. DB 처리 중 실패해도 전체를 롤백합니다.
- `ENABLE_IMPORT=1`과 기존 관리자 인증 설정을 사용합니다. 일반 계정·비로그인 사용자는 저장할 수 없습니다.

API는 `POST /api/news/import`이며 `APP_BASE_PATH`가 있으면 앞에 붙습니다. 현재 운영 주소는 `/enWordStudy/api/news/import`입니다. 요청 본문은 파일의 JSON 배열 자체이고 `Content-Type: application/json`, 같은 출처의 `Origin`, 관리자 세션 쿠키, 세션의 `X-CSRF-Token`이 필요합니다. 별도 API 키나 공개 쓰기 권한을 만들지 않습니다. 성공 응답은 `{"added": 1, "skipped": 0}` 형식입니다. 잘못된 내용은 400, 미인증은 401, 권한·CSRF 오류는 403, 용량 초과는 413, 등록 비활성화 시 404를 반환합니다.

## 관리자 페이지에서 기존 기사 수정

관리자 로그인 후 **영어뉴스 → 등록된 뉴스 제목**을 누르면 학습 화면 대신 수정 화면이 열립니다. 영문 제목(목록·본문·제목 읽기 공용)·제목 한국어 해석·매체·발행일·출처 URL/표시 이름과 모든 학습 구간의 영문·한국어 해석을 수정하고 **저장**합니다. **목록으로**는 뉴스 관리 목록으로 돌아가고 **학습 화면 보기**는 새 탭에서 학습 화면을 엽니다.

- 기사 ID·학습 구간 수·문장 순서·최근 등록 순서는 유지합니다. 이번 편집 화면은 기존 텍스트 수정용이며 추가·삭제·순서 변경 기능은 제공하지 않습니다.
- 제목 한국어 해석은 `kr_title`에 저장하며 해석 표시를 켜면 영문 제목 아래 나타납니다. 비우면 숨깁니다. 본문 문장의 해석은 별도 필드이므로 함께 바꾸려면 해당 구간도 수정합니다.
- 저장하지 않고 목록·다른 관리 탭·로그아웃으로 이동할 때 확인하며 새로고침·페이지 닫기에도 브라우저의 미저장 경고를 사용합니다. 저장 실패 시 입력을 유지합니다.
- 편집을 연 뒤 다른 곳에서 내용을 변경했다면 409로 덮어쓰기를 막습니다. 입력을 복사해 두고 목록에서 기사를 다시 열어 최신 내용과 합칩니다. 수동 DB 작업이 잠금을 오래 잡고 있어도 무한 대기하지 않습니다.
- 제목과 모든 문장 수정은 한 트랜잭션으로 저장합니다. 중간 오류 시 전체를 취소합니다. 같은 ID JSON 재업로드는 계속 건너뛰므로 기존 기사는 이 수정 화면을 사용합니다.
- 저장 후 학습 화면을 새로고침하면 반영됩니다. DB와 로컬 보관 JSON은 자동 동기화하지 않습니다.

저장 API는 `PUT /api/news/articles/:id`이며 운영 경로 앞에는 `/enWordStudy`가 붙습니다. 관리자 세션·같은 출처 Origin·CSRF·ENABLE_IMPORT 검사는 신규 업로드와 동일합니다. 본문은 `{"expectedRevision":"원본 내용의 SHA-256","article":{기사 객체}}`입니다. 원본 해시는 `parseNews([원본기사])[0]`를 `JSON.stringify`한 문자열의 UTF-8 SHA-256 소문자 64자리이며 관리자 화면에서 자동 계산합니다. 원본 전문을 요청에 중복 전송하지 않습니다. 성공 시 저장된 기사 객체를 반환하고, 잘못된 내용/ID/구간 수는 400, 없는 기사는 404, 충돌/잠금 대기 제한은 409, 용량 초과는 413을 반환합니다. 최대 요청 크기는 4MB입니다.

## 관리자 페이지에서 기사 삭제

`/administration`의 **영어뉴스** 목록에서 **수정**으로 제목·본문·해석을 편집하고, **삭제**로 기사 전체를 삭제합니다. 삭제 확인창에서 기사 제목을 확인한 뒤 승인하면 해당 기사와 본문·해석을 함께 삭제하고 목록에서 제거합니다. 취소하거나 저장이 실패하면 기존 기사는 유지합니다. 로컬 JSON 파일과 단어 학습 자료는 삭제하지 않습니다. 삭제한 기사는 JSON 업로드로 다시 등록할 수 있습니다.

삭제 API는 `DELETE /api/news/articles/:id`이며 본문은 `{"expectedRevision":"원본 내용의 SHA-256"}`입니다. 관리자 세션·같은 출처 Origin·CSRF·ENABLE_IMPORT 검사는 수정과 같습니다. 목록을 연 뒤 다른 수정이 반영됐다면 409로 삭제를 중단하므로 목록을 새로고침하고 내용을 다시 확인하세요. 없는 기사는 404를 반환합니다. 루트 도메인 배포에서는 앞의 `/enWordStudy` 없이 API를 호출합니다. 이 기능은 `wordStudy_/` 서버 방식에만 적용하며 `htmlVersion/` 정적 방식과는 별개입니다.

## 기사 등록·검증

아래 명령은 `wordStudy_/`에서 실행합니다. `DATABASE_URL`은 기존 PostgreSQL 접속 환경을 사용하며 출력하거나 Git에 저장하지 않습니다.

```bash
node --experimental-transform-types scripts/import-news.mjs import news/source/articles.json
node --experimental-transform-types scripts/import-news.mjs verify news/source/articles.json
```

등록 명령은 없는 ID만 트랜잭션으로 추가합니다. 이미 있는 ID의 본문·해석·메타데이터를 수정하지 않습니다. 새 기사는 `news/source/articles.json` 형식의 파일로 준비하고 같은 명령으로 등록합니다. 기존 기사 수정은 관리자 영어뉴스 목록에서 제목을 눌러 수정 화면에서 처리합니다. 공개 쓰기 API는 없으며 관리자 전용 업로드 API를 제공합니다.

최초 이관에는 원본 JSON보다 **실제 운영 SQLite에서 추출한 JSON**을 사용합니다. Python은 이 일회성 백업 도구에만 필요합니다.

```bash
umask 077
python3 scripts/export-news.py /실제/운영.sqlite3 /안전한/새백업.sqlite3 /안전한/추출.json
node --experimental-transform-types scripts/import-news.mjs import /안전한/추출.json
node --experimental-transform-types scripts/import-news.mjs verify /안전한/추출.json
```

`export-news.py`는 SQLite backup API로 일관된 백업을 만든 뒤 무결성 검사·추출합니다. 원본을 생성하거나 수정하지 않고 이미 있는 백업·출력 파일은 덮어쓰지 않습니다. API는 기사 순서와 문장 순서대로 모든 메타데이터를 반환합니다. `verify`는 ID·내용·출처·문장·순서를 비교합니다. 다른 기사가 추가된 DB에서도 이관 대상 기사를 확인할 수 있습니다.

운영 컨테이너에는 import CLI가 포함됩니다. 비공개 추출 JSON을 `/tmp/news-migration.json`으로 복사한 다음 다음처럼 실행할 수 있습니다.

```bash
podman exec wordStudy_ node --experimental-transform-types scripts/import-news.mjs import /tmp/news-migration.json
podman exec wordStudy_ node --experimental-transform-types scripts/import-news.mjs verify /tmp/news-migration.json
```

## 운영 배포 전 경로 확인

배포 전 실행 중인 앱의 `APP_BASE_PATH`·`PUBLIC_ORIGIN`을 확인하고 동일한 경로로 빌드합니다. 목표 도메인과 현재 운영 주소를 혼동하지 않습니다. 환경 파일과 실행 중인 컨테이너의 값이 다를 수 있으므로 전체 환경을 출력하지 말고 필요한 공개 설정만 확인합니다.

```bash
podman exec wordStudy_ node -e 'console.log(JSON.stringify({base_path:process.env.APP_BASE_PATH,public_origin:process.env.PUBLIC_ORIGIN}))'
# 새 이미지의 빌드 경로가 위 base_path와 같은지 앱 교체 전에 확인합니다.
podman run --rm --network none --entrypoint node 새이미지 -e 'console.log(JSON.parse(require("fs").readFileSync(".next/required-server-files.json")).config.basePath)'
```

기존 빌드 이미지를 재사용하면 상속된 `ENV`가 같은 이름의 `ARG`보다 우선할 수 있습니다. 실제 빌드 결과를 확인한 뒤 앱을 교체하고, 같은 경로의 초기 HTML·정적 자산·API를 함께 검증합니다. DB 열을 삭제하는 이번 이관을 되돌릴 때는 앱을 중지하고 백업의 기사 메타데이터만 역이관한 뒤 이전 이미지를 실행합니다.

## 도메인 전환 순서

DNS·인증서 권한이 없는 상태에서는 기존 경로 배포를 유지합니다. 아래 절차는 서버의 기존 앱 디렉터리에서 실행합니다. 기존 앱·DB·환경 설정·Nginx 파일을 먼저 백업하세요. PostgreSQL 볼륨은 삭제하지 않습니다.

1. DNS 관리 화면에 `english-study.thyoon7043.com`을 기존 서버의 공인 주소로 연결합니다. 기존 `thyoon7043.com`이 같은 서버를 가리킨다면 `english-study` CNAME을 `thyoon7043.com`으로 등록합니다. DNS 프록시를 쓰면 인증서 검증 요청이 서버로 전달되는지 확인합니다. `getent ahostsv4 english-study.thyoon7043.com`으로 확인합니다.
2. 인증서 발급용 HTTP 사이트를 설치합니다. 같은 이름의 기존 설정이 있으면 백업·비교 후 적용합니다.

```bash
sudo mkdir -p /var/www/wordstudy-acme
sudo install -m 644 deploy/english-study-http.conf /etc/nginx/sites-available/english-study.conf
sudo ln -s /etc/nginx/sites-available/english-study.conf /etc/nginx/sites-enabled/english-study.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/wordstudy-acme -d english-study.thyoon7043.com
```

3. Google 인증을 사용하면 승인된 리디렉션 URI에 `https://enstudy.thyoon7043.com/api/auth/callback`을 먼저 등록합니다. 현재 운영 앱은 로컬 관리자 인증을 사용하므로 Google 설정 변경이 필요하지 않습니다.
4. 기존 `.env`의 다른 값은 유지하고 `PUBLIC_ORIGIN=https://enstudy.thyoon7043.com`, `APP_BASE_PATH=`로 변경합니다. 환경 파일은 셸에서 source하지 않습니다. `sh ./start.sh`로 루트 경로 앱을 다시 빌드합니다. 이 단계부터 기존 경로 접속에 잠시 중단이 발생합니다.
5. 내부 `/api/health`, `/api/news/articles`, `/administration`을 확인하고 HTTPS 사이트를 설치합니다.

```bash
curl -fsS http://127.0.0.1:43871/api/health
sudo install -m 644 deploy/english-study.conf /etc/nginx/sites-available/english-study.conf
sudo nginx -t && sudo systemctl reload nginx
curl -fsS https://enstudy.thyoon7043.com/api/health
```

6. 새 주소에서 기사 3개·64개 문장, 기존 대화 자료·기록, 관리자 로그인, 모바일 화면과 실제 음성을 확인합니다. 도메인 변경 후 다시 로그인해야 합니다. 예전 브라우저 설정·익명 진도·붙여넣은 원문은 자동 이전되지 않습니다.
7. **새 주소 검증 후에만** 옛 경로 종료를 적용합니다. 먼저 미리 보기를 검토합니다. 이 도구는 기존 두 가상 호스트의 학습 경로만 410으로 변경하며 다른 앱·블로그 설정은 유지합니다. 검사·reload 실패 시 Nginx 파일을 복구합니다.

```bash
python3 scripts/retire-legacy-paths.py
sudo python3 scripts/retire-legacy-paths.py --apply
curl -s -o /dev/null -w '%{http_code}\n' https://rp-yoon.duckdns.org/enWordStudy/
curl -s -o /dev/null -w '%{http_code}\n' https://rp-yoon.duckdns.org/study_enNews/
systemctl --user disable --now study-enNews.service
```

두 기존 주소는 410이어야 합니다. `thyoon7043.com/study_enNews/`와 이전 `study_wallstreet` 별칭도 종료합니다. 서비스 상태·다른 사이트를 확인하고 나서 사용자가 이전 뉴스 폴더를 삭제할 수 있습니다. 통합 앱은 이전 폴더를 참조하지 않습니다. 서버의 원본 DB 백업은 앱 폴더 밖에 보관합니다.

## 복구

새 도메인 검증에 실패하면 기존 `.env`와 앱 소스를 백업에서 복구하고 `sh ./start.sh`로 기존 경로 빌드를 재생성합니다. 변경한 Nginx 설정을 백업으로 돌리고 `nginx -t` 후 reload합니다. 이미 중지한 뉴스 서비스가 있으면 `systemctl --user enable --now study-enNews.service`로 복원합니다. 뉴스 마이그레이션은 별도 테이블 추가여서 기존 앱 코드와 호환됩니다. 일반적인 코드 복구에 DB 덤프 복원은 필요하지 않습니다.

## 검증

```bash
npm run build
npm run verify
npm run verify:news
python3 scripts/verify-news-export.py
# 임시 DB 생성 권한이 있는 테스트 PostgreSQL 환경
npm run verify:api
npm run verify:news:api
```

`verify:api`와 `verify:news:api`는 별도 임시 DB를 생성하고 제거합니다. 운영 자료를 테스트용으로 변경하지 않습니다. 실제 음성·기기 화면 유지·Google 외부 인증은 해당 기기·설정에서 별도로 확인합니다.

2026-12-09: 목표 주소를 `https://enstudy.thyoon7043.com/`으로 확정했습니다. 후보 준비와 최종 sudo 적용 절차는 [전용 안내](enstudy-domain.md)를 따릅니다.

## 연결된 본문·6하원칙·단어 (2026-12-12)

`wordStudy_/`은 기존 기사 배열과 함께 단일 객체 `{title, title_ko, link, article:[{sentence, translation}], summary:{Who,When,Where,What,Why,How}, vocabulary:[{word,description}]}`를 등록할 수 있다. ID가 없으면 제목에서 안정적인 ID를 만든다. 같은 ID의 재등록은 기존처럼 건너뛴다.

영문은 연결된 본문으로 표시하고 각 문장을 눌러 기존 전체/한 문장 반복으로 읽는다. 한국어 해석은 본문 아래에서 표시 버튼으로 켜고 끈다. summary의 빈 값은 무시하고, 본문의 동일 표현을 대소문자 구분 없이 단어 경계로 찾는다. 겹치는 요약도 보존한다. 읽는 위치에 도달하면 해당 표현의 색을 바꾸고 굵은 항목명이 위로 올라가며 사라진다. 반복 재생 시 다시 표시한다. 음성의 boundary 이벤트가 있으면 실제 위치를 사용하며, 제공하지 않는 기기에서는 속도에 따른 예상 위치를 사용하므로 타이밍에 차이가 있을 수 있다. 동작 줄이기 설정에서는 이동 없이 사라진다.

Vocabulary는 등록 시 기존 학습 자료를 찾아 재사용하고 없는 단어는 새 자료로 등록한 후 해당 ID를 새 탭으로 연다. 연결 자료가 삭제된 단어는 일반 텍스트로 남긴다. JSON의 임의 외부 링크는 사용하지 않는다. summary와 vocabulary 연결은 DB에 저장하며 기존 텍스트 수정 시에도 보존한다. `htmlVersion/`은 독립 정적 실행 방식으로 이 뉴스 화면 변경 대상이 아니다.

검증 명령: `npm run verify:news`, `node --experimental-transform-types scripts/verify-news-summary.mjs`. `scripts/verify-news-summary-browser.mjs`는 새 은하수 기사가 등록된 후보 서버에서 실행한다. `NEWS_TEST_URL`로 후보 주소를 지정하고 필요한 경우 `PLAYWRIGHT_MODULE`, `CHROME_EXECUTABLE`을 지정한다. 브라우저 검증은 음성 위치 이벤트를 모의하여 라벨·단어 링크를 재현하며 실제 기기 음질·음성 타이밍 확인은 별도다.

## Vocabulary의 학습 자료 ID 연결

새 vocabulary 형식은 `{word, description}`이며 `meaning_in_context`는 필요 없다. 기존 필드는 이전 JSON을 읽을 때만 description의 대체값으로 허용한다. 서버는 단어를 등록할 때 학습 자료의 정규화된 제목(NFKC·대소문자·공백·구분 기호)을 DB에서 검색하고 기존 ID를 재사용한다. 기존 설명·대화·진도는 덮어쓰지 않는다. 없는 단어만 대화 없는 학습 자료로 추가한다. 동시 등록도 일반 학습 자료 등록과 같은 잠금으로 직렬화한다.

뉴스는 `news_vocabulary`의 `lesson_id` 외래 키로 자료를 참조하며 화면에서 제목을 다시 검색하지 않는다. 기존 JSONB vocabulary는 마이그레이션 시 단어·설명과 순서를 보존하여 연결한다. 단어 자료 삭제 시 `ON DELETE SET NULL`로 링크를 해제하고 단어는 일반 텍스트로 남긴다. 기사 삭제는 독립 학습 자료를 삭제하지 않는다. 대화 없는 자료를 열면 제목만 표시하며 재생기는 만들지 않는다. 등록된 단어 자료의 삭제는 관리자 자료 목록에서 처리한다.

관리자 `DELETE /api/lessons/:id`는 인증·권한·Origin·CSRF와 원본 revision을 검사하고 대화·진도·뉴스 연결을 트랜잭션으로 정리한다. 삭제 ID 기록으로 seed 재등록도 막고, 관리자가 직접 다시 등록하면 삭제 기록을 해제한다. 운영 seed는 사용자 요청에 따라 비워 두었다.

추가 검증: `scripts/verify-news-vocabulary-db.mjs`는 별도 임시 DB를 생성하여 기존 데이터 이관·재사용·동시 등록·삭제·롤백과 API 권한을 확인한 뒤 DB를 삭제한다. `scripts/verify-vocabulary-admin-browser.mjs`는 임시 DB 앱의 로컬 터널 주소를 `VOCABULARY_TEST_URL`로 지정해 실제 관리자 등록·삭제 UI를 검증한다. 운영 주소에서 실행하지 않는다.

## 대화·단어 자료 JSON 전체 수정

관리자 페이지의 **대화 자료 → 해당 항목의 JSON 수정**에서 현재 자료의 전체 JSON을 확인하고 붙여넣어 수정한다. `title`은 필수이며 `description`, `conversations`, `date`를 지원한다. 대화가 없는 뉴스 단어 자료에도 설명과 대화를 추가할 수 있다. 저장 시 문법 오류와 형식 오류를 표시하며 입력한 내용은 지우지 않는다. 정상 JSON은 추가 확인창 없이 기존 ID에 저장한다. 수정하지 않고 이동할 때는 저장하지 않은 내용의 폐기를 확인한다.

`PUT /api/lessons/:id`는 관리자·Origin·CSRF·원본 revision을 검사하고 3MB 이하 JSON 텍스트만 받는다. ID·뉴스 단어 연결·학습 횟수·암기 상태를 유지하며 기존 진도 보정 로직을 재사용한다. 날짜가 생략되면 기존 날짜를 유지한다. 다른 곳에서 수정했거나 삭제된 자료는 덮어쓰거나 다시 생성하지 않고 충돌을 표시한다. 정상 저장 응답은 해당 트랜잭션에서 저장한 revision을 돌려줘 연속 편집에도 사용한다. `htmlVersion/`은 별도 정적 실행 방식이므로 이 관리자 편집 기능의 대상이 아니다.

검증: `scripts/verify-lesson-json.mjs`, 별도 임시 DB 전용 `scripts/verify-lesson-json-db.mjs`, 임시 앱의 로컬 주소를 `LESSON_JSON_TEST_URL`로 지정하는 `scripts/verify-lesson-json-browser.mjs`를 사용한다. 브라우저 검증은 관리자 저장을 실행하므로 임시 DB 앱에서만 실행한다.

## 뉴스 라벨 가독성·데스크톱 좌우 해석

6하원칙 라벨은 2.4rem으로 기존 0.8rem의 3배 크기이며 글자 외곽선을 표시한다. 라벨 전체 opacity로 글자와 외곽선이 함께 사라진다. Who·What·How 등은 줄바꿈하지 않으며 모바일 화면 가장자리에서도 단어 전체가 보이도록 위치를 맞춘다.

화면 폭 1024px 이상의 데스크톱에서는 뉴스 영역을 최대 1400px로 넓히고, 문장별로 왼쪽 영문과 오른쪽 해석을 대응시킨다. `A가`로 해석을 끄면 영문만 표시한다. 모바일은 기존 연결 영문과 아래쪽 해석 표시를 유지한다. 마우스 오버 툴팁은 사용하지 않는다.

## 뉴스 단축키·6하원칙 색상

Space는 현재 재생을 일시정지하거나 이어 읽고, 정지 상태에서는 재생한다. ↑/←는 이전 본문 문장, ↓/→는 다음 본문 문장으로 이동해 읽는다. 전체/한 문장/반복 꺼짐 모드와 관계없이 동작하며 반복 모드는 유지한다. 처음·마지막 본문 사이에서는 순환한다. Esc는 기존 정지 버튼과 동일하게 음성을 취소하고 제목 위치로 돌아간다. 키를 누르고 있을 때 반복 발생한 이벤트와 수정 키·IME 조합 입력은 무시하며 선택 상자·속도 슬라이더의 화살표 입력은 유지한다. 문장·버튼에 포커스가 있어도 Space가 문장을 다시 시작하거나 버튼을 잘못 누르지 않고 일시정지·재개한다.

Who는 파랑, When은 보라, Where는 초록, What은 주황, Why는 분홍, How는 청록으로 구분하며 범례·강조 표현·떠오르는 라벨에 같은 계열 색을 사용한다. 겹치는 구간은 짧고 구체적인 표현을 주색으로 표시하고 바깥 표현의 색을 밑줄로 남긴다. 예를 들어 What 안의 `the Milky Way`는 Where 초록색으로 표시되면서 What의 주황색 밑줄을 갖는다. 읽기 위치에 도달한 구간만 기존처럼 강조한다.

## 관리자 6하원칙·단어 편집

`wordStudy_/`의 **관리자 → 영어뉴스 → 기사 수정**에서 Who·When·Where·What·Why·How를 각각 수정하고 저장할 수 있다. 본문 재생 강조에는 본문에 포함된 영어 표현을 사용한다. 단어는 입력 후 **단어 추가**(또는 Enter)로 목록에 넣거나 각 단어의 **삭제**로 제거한 뒤 **저장**한다. 단어를 기사에서 삭제해도 기존 단어 학습 자료와 진도는 보존한다. 추가한 단어는 기존 자료 연결·신규 자료 생성 정책을 따른다. 같은 ID의 JSON 재업로드는 기존 기사를 덮어쓰지 않으므로 등록된 기사는 수정 화면에서 편집한다. `htmlVersion/`은 별도 정적 실행 방식이며 이 관리자 편집 기능의 대상이 아니다.
