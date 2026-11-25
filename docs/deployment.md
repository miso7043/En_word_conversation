# 배포 매뉴얼

이 문서는 저장소 루트에서 시작합니다. `htmlVersion/`은 정적 파일 배포이고, `wordStudy_/`는 React·Fastify 앱과 PostgreSQL을 함께 운영하는 서버 배포입니다. 두 버전의 자료와 진도는 자동 동기화하지 않습니다.

## 1. 배포 방식 선택

| 구분 | HTML 버전 | React 서버 버전 |
| --- | --- | --- |
| 배포 대상 | `htmlVersion/` 전체 | `wordStudy_/` 소스와 컨테이너 |
| 서버 | 정적 웹 서버 | Podman + Compose 제공자 + PostgreSQL 17 |
| 학습 자료 | 내장 자료, JSON 폴더, 정적 목록 | DB, seed, 관리자 JSON 등록 |
| 진도 | 브라우저 저장소 | 익명은 브라우저, 로그인은 DB |
| 관리자 | 서버 로그인 없음 | `/administration`에서 로그인 |

## 2. HTML 버전 배포

`conversation.html`, `study.js`, `lessons.json`과 학습 JSON을 경로 구조 그대로 정적 웹 서버에 복사합니다. 로컬에서 확인하려면 다음을 실행합니다.

```bash
cd htmlVersion
python3 -m http.server 8765 --bind 127.0.0.1
```

`http://localhost:8765/conversation.html`에 접속합니다. 운영에서는 정적 호스팅의 HTTPS 주소를 사용합니다. Python 명령은 로컬 확인용입니다.

자료를 추가했다면 저장소 루트에서 `python3 scripts/update-html-manifest.py`를 실행한 뒤 갱신된 목록도 배포합니다. 이 스크립트는 Git이 추적하는 JSON만 목록에 포함합니다. 목록이 없으면 앱이 디렉터리 목록을 탐색하지만, 정적 호스팅은 디렉터리 목록을 제공하지 않을 수 있으므로 `lessons.json`을 함께 배포하세요.

파일을 직접 열 수도 있습니다. 이 경우 `study.js`를 같은 폴더에 두고 내장 자료 또는 **JSON 폴더 열기**를 사용합니다. PostgreSQL과 서버 관리자 설정은 필요하지 않습니다.

## 3. React 서버 최초 배포

### 준비

- 서버에 Podman, Compose 제공자(예: `podman-compose`), OpenSSL을 준비합니다.
- 최초 이미지 다운로드와 npm 패키지 설치에는 인터넷 연결이 필요합니다.
- 컨테이너는 Node 24와 PostgreSQL 17을 사용합니다. 컨테이너 배포만 한다면 호스트에 Node를 설치할 필요는 없습니다.
- 소스를 서버에 배치합니다. 아래 예시는 `~/apps/wordstudy/`가 저장소 루트입니다.
- 기존 서버를 이전한다면 먼저 7절의 백업 절차로 DB와 `.env`를 확보합니다. 소스만 복사하면 DB의 자료·진도는 이전되지 않습니다.

```bash
cd ~/apps/wordstudy/wordStudy_
podman --version
podman compose version
openssl version
sh ./start.sh
podman compose -p wordstudy ps
curl -fsS http://127.0.0.1:43871/api/health
```

`start.sh`는 `.env`가 없으면 DB 암호와 세션 비밀값을 생성하고 앱을 빌드·재생성합니다. 기존 `.env`는 유지하며 `SESSION_SECRET` 항목이 없을 때만 추가합니다. 빈 값으로 설정한 항목은 자동으로 채우지 않습니다. 앱 시작 시 DB 마이그레이션을 적용하고 seed에서 없는 자료를 추가합니다. 기존 DB 자료를 seed로 자동 덮어쓰지 않습니다.

기본 접속 주소는 `http://서버_IP:43871`입니다. DB 포트는 호스트에 공개하지 않으며, 데이터는 `wordstudy-data` 볼륨에 보관합니다. **`podman compose down -v`와 `podman volume rm wordstudy-data`는 실행하지 않습니다.**

### 환경 설정

`wordStudy_/.env`를 편집합니다. 실제 비밀값은 저장소에 커밋하지 않습니다. `.env.example`은 설정 항목 참고용이며 기존 `.env` 위에 복사하지 않습니다.

| 변수 | 설정 방법 |
| --- | --- |
| `WORDSTUDY_DB_PASSWORD` | 최초 생성값 유지. 기존 볼륨의 DB 암호와 일치해야 함 |
| `WORDSTUDY_PORT` | 호스트에서 접속할 포트. 기본 `43871` |
| `PUBLIC_ORIGIN` | 외부 접속 출처. 예: `https://rp-yoon.duckdns.org` (경로 제외) |
| `APP_BASE_PATH` | 루트 배포는 빈 값, 하위 경로는 `/enWordStudy` |
| `SESSION_SECRET` | 32자 이상의 무작위 비밀값. 재배포 시 유지 |
| `ADMIN_USERNAME` | 관리자 로그인 아이디 |
| `ADMIN_PASSWORD_HASH` | scrypt `salt:hash` 형식의 비밀번호 해시 |
| `ENABLE_IMPORT` | 직접 Compose 실행 시 등록 허용은 `1`. `start.sh`는 인증 설정을 확인해 자동 결정 |

`.env` 접근 권한은 `chmod 600 .env`로 제한합니다. DB 암호를 `.env`에서만 바꾸면 기존 DB의 암호는 바뀌지 않아 앱 연결이 실패합니다.

### 관리자 설정

관리자 비밀번호 해시는 Node 24에서 아래 예시로 생성할 수 있습니다. 비밀번호를 명령 인자나 셸 기록에 넣지 않도록 Bash에서 숨김 입력을 받습니다. 로컬 Node가 없다면 Node 24가 있는 별도 관리 환경에서 실행합니다.

```bash
read -r -s -p '관리자 비밀번호: ' WORDSTUDY_ADMIN_PASSWORD
printf '\n'
printf '%s' "$WORDSTUDY_ADMIN_PASSWORD" | node --input-type=module -e '
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
const password = readFileSync(0, "utf8");
if (!password) throw new Error("빈 비밀번호는 사용할 수 없습니다.");
const salt = randomBytes(16).toString("hex");
console.log(`${salt}:${scryptSync(password, salt, 64).toString("hex")}`);
'
unset WORDSTUDY_ADMIN_PASSWORD
```

출력된 해시를 `.env`의 `ADMIN_PASSWORD_HASH`에, 아이디를 `ADMIN_USERNAME`에 설정하고 `sh ./start.sh`를 실행합니다. 관리자 화면에 접속해 로그인하고 JSON 파일·폴더 등록을 확인합니다. 일반 학습 화면에는 관리자 링크가 없으므로 주소를 직접 엽니다. 로컬 관리자 로그인에는 Google OAuth 설정이 필요하지 않습니다.

## 4. HTTPS와 하위 경로

공개 운영에서는 HTTPS 리버스 프록시를 앞에 두고 앱의 `43871` 포트로 전달합니다. 공유기와 방화벽에서는 HTTPS 프록시의 TCP 443, 인증서 발급·갱신에 필요한 TCP 80을 연결합니다. PostgreSQL은 외부에 공개하지 않습니다. 프록시를 통한 접속만 필요하면 앱 포트의 외부 접근을 방화벽으로 제한합니다.

현재 운영 주소에 맞춘 `.env` 예시는 다음과 같습니다.

```dotenv
PUBLIC_ORIGIN=https://rp-yoon.duckdns.org
APP_BASE_PATH=/enWordStudy
```

Nginx의 기존 HTTPS `server` 블록에서 앱으로 전달하는 예시입니다. 인증서 설정은 별도로 준비해야 하며 아래 블록만으로 HTTPS가 구성되지는 않습니다.

```nginx
location / {
    proxy_pass http://127.0.0.1:43871;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`proxy_pass`에 URI를 덧붙이지 않아 `/enWordStudy` 경로가 그대로 앱에 전달되도록 합니다. 도메인 루트도 앱으로 전달하면 앱의 “태환 블로그” 첫 화면을 제공합니다. 기존 사이트가 같은 도메인을 사용한다면 해당 사이트의 라우팅에 맞게 조정하세요.

`APP_BASE_PATH`는 프런트 빌드에도 반영되므로 설정 후 반드시 `sh ./start.sh`로 다시 빌드합니다. Nginx 설정은 `sudo nginx -t` 성공 후 `sudo systemctl reload nginx`로 적용합니다.

| 용도 | 하위 경로 배포 주소 |
| --- | --- |
| 학습 | `https://rp-yoon.duckdns.org/enWordStudy/` |
| 관리자 | `https://rp-yoon.duckdns.org/enWordStudy/administration` |
| 상태 확인 | `https://rp-yoon.duckdns.org/enWordStudy/api/health` |

루트 배포라면 `APP_BASE_PATH`를 비우고 `/`, `/administration`, `/api/health`를 사용합니다. 포트를 바꿨다면 프록시의 전달 포트와 `PUBLIC_ORIGIN`도 실제 접속 방식에 맞춥니다. 모바일 로그인과 화면 유지 기능은 HTTPS 주소에서 확인하세요.

라즈베리파이의 부팅 자동 실행과 공인 IP HTTPS 구성은 [기존 라즈베리파이 안내](../wordStudy_/docs/raspberry-pi.md)를 참조합니다.

## 5. 배포 확인

하위 경로를 사용하는 서버에서는 다음을 확인합니다.

```bash
cd ~/apps/wordstudy/wordStudy_
podman compose -p wordstudy ps
podman compose -p wordstudy logs --tail=100 app
curl -fsS http://127.0.0.1:43871/enWordStudy/api/health
curl -fsS https://rp-yoon.duckdns.org/enWordStudy/api/health
```

루트 배포에서는 상태 확인 경로를 `/api/health`로 바꿉니다. 컨테이너 실행 여부와 상태 API 외에도 브라우저에서 다음을 확인합니다.

- 학습 목록과 JS·CSS가 정상 로드되는지
- 대화연습·문장읽기에서 음성과 재생 제어가 동작하는지
- 관리자 로그인, 자료 등록, 로그아웃이 동작하는지
- 기존 자료·진도·관리자 학습 횟수·암기 상태가 유지되는지
- 모바일 데이터 등 외부 네트워크에서도 HTTPS로 접속되는지

브라우저 음성은 기기와 OS가 제공하므로 서버 상태 API만으로 재생까지 검증할 수는 없습니다.

## 6. 업데이트와 중지

1. 현재 커밋을 `git rev-parse HEAD`로 기록하고 7절의 백업을 수행합니다.
2. `git status --short`로 로컬 변경을 확인한 뒤 배포할 소스를 반영합니다. 기존 학습 JSON, `.env`, DB 볼륨은 보존합니다.
3. `wordStudy_/`에서 `sh ./start.sh`로 다시 빌드합니다. 앱·DB 컨테이너 재생성 중에는 잠시 접속이 중단될 수 있습니다.
4. 5절의 상태·브라우저 검증을 수행합니다.

자료 등록은 관리자 화면을 사용합니다. seed는 없는 자료를 추가하는 용도이며, 기존 자료 갱신 수단으로 사용하지 않습니다. 자료 전체 교체는 삭제를 수반하므로 [별도 절차](../wordStudy_/docs/raspberry-pi.md#영어-학습-자료-전체-교체)를 확인합니다.

```bash
# 볼륨을 유지하고 중지
podman compose -p wordstudy stop
# 기존 이미지로 다시 시작
podman compose -p wordstudy up -d
# 로그 확인
podman compose -p wordstudy logs --tail=100 app db
```

직접 Compose로 시작할 때는 `.env`의 `ENABLE_IMPORT=1`이 있어야 관리자 등록이 활성화됩니다. 소스·인증·경로 설정을 바꾼 경우에는 `start.sh`를 사용합니다.

## 7. 백업·복원과 이전

아래 명령은 `wordStudy_/`에서 실행합니다. DB 덤프는 자료·진도·인증 세션 등을 포함하므로 접근을 제한하고 서버 외부에도 안전하게 보관합니다. `.env`, 필요한 `config/`, 원본 학습 JSON, 배포 커밋도 별도로 보관합니다. 백업은 Git에 추가하지 않습니다.

### 백업

```bash
umask 077
WORDSTUDY_BACKUP_DIR="$HOME/backups/wordstudy/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$WORDSTUDY_BACKUP_DIR"
podman exec wordstudy-db pg_dump -U wordstudy -d wordstudy -Fc > "$WORDSTUDY_BACKUP_DIR/wordstudy.dump"
# 덤프 형식을 검사합니다. 실제 복원 검증은 별도 DB에서 수행합니다.
podman exec -i wordstudy-db pg_restore --list < "$WORDSTUDY_BACKUP_DIR/wordstudy.dump" > /dev/null
cp .env "$WORDSTUDY_BACKUP_DIR/.env"
cp -R config "$WORDSTUDY_BACKUP_DIR/config"
git rev-parse HEAD > "$WORDSTUDY_BACKUP_DIR/commit.txt"
```

각 명령이 성공했는지 확인합니다. `pg_restore --list` 성공만으로 완전한 복원이 보장되지는 않으므로 정기적으로 별도 테스트 DB에서 복원을 검증합니다. JSON 원본은 실제 보관 위치에서 별도로 백업하세요.

### 복원

**복원은 대상 DB의 현재 내용을 백업 시점으로 되돌립니다.** 대상 서버·파일을 확인하고 현재 DB도 먼저 백업합니다. 아래 예시의 덤프 경로를 실제 파일로 바꿉니다. 앱을 중지해 자료 변경과 DB 연결을 차단하고 DB 컨테이너는 실행 상태로 둡니다.

```bash
podman compose -p wordstudy stop app
podman exec -i wordstudy-db pg_restore -U wordstudy -d wordstudy \
  --clean --if-exists --no-owner --exit-on-error --single-transaction < /안전한/백업/wordstudy.dump
```

복원 성공을 확인한 뒤 백업과 호환되는 소스로 `sh ./start.sh`를 실행하고 5절을 검증합니다. 복원 실패 시 앱을 중지한 상태에서 원인을 해결합니다. 새 서버로 이전할 때는 보관한 `.env`와 `config/`를 먼저 배치하고, `podman compose -p wordstudy up -d db`로 DB를 준비한 뒤 정상 상태를 확인하고 복원합니다. 앱 시작 시 seed에만 있는 자료가 다시 추가될 수 있으므로 배포 소스의 seed도 백업 시점과 대조하세요.

코드만 이전 버전으로 되돌려도 이미 적용된 DB 마이그레이션은 취소되지 않습니다. 장애 시에는 이전 코드의 DB 호환성을 확인하고, DB까지 되돌려야 한다면 위 복원 절차를 사용합니다. 백업 이후 변경된 자료·진도는 복원 시 사라지므로 현재 백업을 남겨야 합니다.

## 8. 문제 해결

| 증상 | 확인할 내용 |
| --- | --- |
| 앱이 시작되지 않음 | `logs --tail=100 app db`, DB 정상 상태, 기존 DB 암호와 `.env` 일치 여부 |
| 프록시에서 502 | 앱 실행 여부, `WORDSTUDY_PORT`와 Nginx 전달 포트, 로컬 상태 API |
| JS·CSS 또는 API 404 | `APP_BASE_PATH` 일치 여부, 변경 후 재빌드 여부, 프록시의 경로 보존 |
| 로그인·등록 실패 | 실제 주소와 `PUBLIC_ORIGIN` 일치, HTTPS, 관리자 해시, `ENABLE_IMPORT` 설정 |
| 이전 자료가 안 보임 | 같은 Podman 사용자·서버인지, `wordstudy-data` 볼륨을 사용하는지 확인. 볼륨을 삭제하거나 초기화하지 않음 |
| 브라우저에 이전 화면이 남음 | 새로고침 후 확인. 과거 서비스 워커가 있으면 해당 등록만 해제하고 진도가 있는 저장소 전체 삭제는 피함 |

추가 설정은 [React 서버 운영 안내](../wordStudy_/README.md), 개발·화면 검증은 [검증 기록](verification.md)을 참조하세요.
