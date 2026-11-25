# 운영 서버 업데이트 배포 매뉴얼

이 문서는 **최초 설치와 HTTPS·관리자 설정이 완료된 운영 서버**에 로컬에서 수정한 `wordStudy_/` 소스를 배포하는 절차입니다. 로컬에서 소스를 복사하고, SSH로 서버에 접속한 다음, **서버에서 빌드·실행**합니다. 로컬 PC에서 `sh ./start.sh`를 실행하면 로컬만 갱신됩니다.

운영 학습 주소: <https://rp-yoon.duckdns.org/enWordStudy/>

## 1. 실행 장소와 준비값

명령 블록 위의 **로컬 PC**, **운영 서버** 표시를 구분하세요. 아래 명령은 Bash 기준이며, 단계별 성공을 확인하고 다음 단계로 진행합니다. 서버 계정·SSH 주소·SSH 포트는 저장소에 확정 정보가 없으므로 실제 사용 중인 값으로 바꿉니다. 웹 도메인과 SSH 접속 주소·포트는 다를 수 있습니다.

| 항목 | 이 문서의 예시 | 확인 방법 |
| --- | --- | --- |
| 로컬 저장소 | `/home/thyoon7043/바탕화면/English/단어 공부` | IDE에서 열어 둔 저장소 |
| 서버 계정 | `서버계정` | 기존 앱을 실행하던 계정 |
| SSH 주소 | `서버주소` | 기존 SSH 접속에 쓰는 IP·호스트명 |
| SSH 포트 | `22` | 별도 포트 사용 시 변경 |
| 서버 앱 디렉터리 | `~/apps/wordstudy/wordStudy_` | 기존 `start.sh`, `.env`, `compose.yaml`이 있는 위치 |

서버는 **기존 Podman 컨테이너를 실행한 동일 계정**으로 접속합니다. 사용자별 Podman 저장소가 다르므로 임의로 `sudo`를 붙이거나 다른 계정으로 실행하지 않습니다. 로컬과 서버에 `rsync`, SSH가 필요합니다. 서버의 Podman·Compose·OpenSSL, HTTPS 프록시는 기존 설정을 사용합니다.

**로컬 PC — 터미널에서 아래 값을 한 번 설정합니다.**

```bash
cd '/home/thyoon7043/바탕화면/English/단어 공부'
WORDSTUDY_SSH_TARGET='서버계정@서버주소'
WORDSTUDY_SSH_PORT='22'
# 홈 디렉터리 기준 상대 경로입니다. 실제 기존 앱 경로에 맞추세요.
WORDSTUDY_REMOTE_DIR='apps/wordstudy/wordStudy_'
```

이 변수들은 이 로컬 터미널에서 계속 사용합니다. SSH에서 `exit`로 돌아오면 그대로 남아 있지만, 새 로컬 터미널을 열었다면 다시 설정해야 합니다. 서버 예시의 `cd ~/apps/wordstudy/wordStudy_`도 실제 경로에 맞춥니다.

## 2. 로컬 변경과 배포할 소스 확인

**로컬 PC**

```bash
git status --short
git log -1 --oneline
cd wordStudy_
npm ci
npm run build
npm run verify
cd ..
```

검증에는 로컬 Node 24 이상이 필요합니다. 실패하면 원인을 해결한 뒤 배포합니다. `npm ci`로 생기는 `node_modules/`와 빌드된 `dist/`는 서버로 보내지 않습니다. 서버의 컨테이너 안에서 다시 설치·빌드합니다.

아래 파일 복사 방식은 **현재 로컬 파일 내용**을 보냅니다. 커밋하지 않은 수정도 포함되므로 `git status`를 보고 배포할 내용인지 확인하세요. 배포할 변경을 커밋해 두면 이후 버전을 추적하기 쉽습니다. 파일 복사 방식에서 서버의 `git log`는 복사된 소스 버전을 증명하지 않습니다.

## 3. SSH 접속과 서버 백업

**로컬 PC — 서버에 접속합니다.**

```bash
ssh -p "$WORDSTUDY_SSH_PORT" "$WORDSTUDY_SSH_TARGET"
```

처음 보는 호스트 키 확인이 나오면 서버의 실제 키 지문과 대조합니다. 로그인하면 이후 명령은 서버에서 실행됩니다.

**운영 서버 — 기존 서비스와 경로를 확인합니다.**

```bash
hostname
whoami
cd ~/apps/wordstudy/wordStudy_
pwd
test -f .env && test -f compose.yaml && test -f start.sh
podman compose -p wordstudy ps
podman volume inspect wordstudy-data
```

파일 확인이 실패하거나 기존 컨테이너·볼륨이 보이지 않으면 경로와 계정부터 확인하세요. 잘못된 디렉터리에서 `start.sh`를 실행하면 새 `.env`를 만들 수 있습니다.

**운영 서버 — 현재 DB와 앱 디렉터리를 백업합니다.**

```bash
umask 077
WORDSTUDY_BACKUP_DIR="$HOME/backups/wordstudy/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$WORDSTUDY_BACKUP_DIR"
podman exec wordstudy-db pg_dump -U wordstudy -d wordstudy -Fc > "$WORDSTUDY_BACKUP_DIR/wordstudy.dump"
podman exec -i wordstudy-db pg_restore --list < "$WORDSTUDY_BACKUP_DIR/wordstudy.dump" > /dev/null
tar --exclude='./node_modules' --exclude='./dist' --exclude='./.git' \
  -czf "$WORDSTUDY_BACKUP_DIR/app-before.tar.gz" .
tar -tzf "$WORDSTUDY_BACKUP_DIR/app-before.tar.gz" > /dev/null
printf '백업 경로: %s\n' "$WORDSTUDY_BACKUP_DIR"
```

각 명령이 성공했는지 확인하고 출력된 백업 경로를 기록합니다. 압축 파일에는 `.env`, 관리자 설정과 seed가 포함되므로 외부에 공개하거나 Git에 넣지 않습니다. DB 덤프 목록 검사는 형식 확인이며 실제 복원 검증을 대신하지 않습니다. 백업은 서버 외부의 안전한 위치에도 보관하세요.

**운영 서버 — 로컬 터미널로 돌아옵니다.**

```bash
exit
```

## 4. 로컬 소스를 서버로 복사

이번 절차는 화면·API 코드 업데이트용입니다. 서버의 `.env`, `config/`, `seed/`, PostgreSQL 볼륨은 유지합니다. seed는 시작 시 DB에 자료를 추가하므로 일반 코드 배포에 로컬 학습 자료를 섞지 않습니다. 현재 로컬 seed에 파일 삭제가 있어도 아래 복사 명령은 서버 seed를 삭제하지 않습니다.

컨테이너 빌드에 필요한 코드와 설정만 명시적으로 복사합니다. `--delete`는 사용하지 않습니다. 따라서 서버에만 있는 파일을 지우지 않지만, 소스 파일 삭제·이름 변경이 포함된 배포라면 서버에 남은 이전 소스가 빌드에 영향을 주는지 따로 검토해야 합니다.

**로컬 PC — 먼저 복사될 파일 목록만 미리 봅니다.**

```bash
rsync -avnc --itemize-changes \
  -e "ssh -p $WORDSTUDY_SSH_PORT" \
  wordStudy_/src wordStudy_/server wordStudy_/shared wordStudy_/drizzle \
  wordStudy_/package.json wordStudy_/package-lock.json \
  wordStudy_/tsconfig.json wordStudy_/vite.config.ts wordStudy_/index.html \
  wordStudy_/Containerfile wordStudy_/compose.yaml wordStudy_/start.sh \
  wordStudy_/.containerignore wordStudy_/.dockerignore \
  "$WORDSTUDY_SSH_TARGET:$WORDSTUDY_REMOTE_DIR/"
```

`-n`은 실제 복사를 하지 않는 미리 보기입니다. `-c`는 내용을 비교해 수정 시각이 같아도 변경된 파일을 찾습니다. 목적지가 기존 앱 경로인지 확인합니다. `src` 등의 소스 디렉터리 뒤에 `/`를 붙이지 않아 서버의 앱 디렉터리 아래에 `src/`, `server/` 구조로 복사합니다.

**로컬 PC — 목록이 맞으면 실제 복사합니다.**

```bash
rsync -avc --itemize-changes \
  -e "ssh -p $WORDSTUDY_SSH_PORT" \
  wordStudy_/src wordStudy_/server wordStudy_/shared wordStudy_/drizzle \
  wordStudy_/package.json wordStudy_/package-lock.json \
  wordStudy_/tsconfig.json wordStudy_/vite.config.ts wordStudy_/index.html \
  wordStudy_/Containerfile wordStudy_/compose.yaml wordStudy_/start.sh \
  wordStudy_/.containerignore wordStudy_/.dockerignore \
  "$WORDSTUDY_SSH_TARGET:$WORDSTUDY_REMOTE_DIR/"
```

오류가 나면 빌드로 넘어가지 말고 연결·권한·경로를 확인합니다.

파일 복사만으로 실행 중인 앱은 갱신되지 않습니다. 다음 단계의 서버 빌드가 필요합니다.

## 5. 서버에서 빌드·재시작

**로컬 PC — 서버에 다시 접속합니다.**

```bash
ssh -p "$WORDSTUDY_SSH_PORT" "$WORDSTUDY_SSH_TARGET"
```

**운영 서버**

```bash
cd ~/apps/wordstudy/wordStudy_
# 복사 대상 경로와 기존 설정·자료 디렉터리를 확인합니다.
test -f .env && test -d config && test -d seed
sh ./start.sh
```

`start.sh`는 서버에서 컨테이너 이미지를 빌드하고 DB·앱 컨테이너를 재생성합니다. 패키지 다운로드에는 인터넷 연결이 필요합니다. 서버 호스트에 Node를 별도로 설치할 필요는 없습니다. DB 볼륨은 유지하고, 앱 시작 시 마이그레이션과 미등록 seed 추가를 실행합니다. 재생성 중 잠시 접속이 끊길 수 있습니다.

정상 종료 시 다음과 같은 출력이 나옵니다.

```text
wordStudy_
0.0.0.0:43871
```

이것은 **명령을 실행한 서버의 컨테이너와 공개 포트** 안내입니다. HTTPS 접속과 새 기능 반영까지 확인한 결과는 아니므로 다음 단계도 수행합니다. `0.0.0.0`은 브라우저에 입력할 접속 주소가 아닙니다.

## 6. 운영 반영 확인

**운영 서버**

```bash
podman compose -p wordstudy ps
podman compose -p wordstudy logs --tail=100 app
curl -fsS http://127.0.0.1:43871/enWordStudy/api/health
curl -fsS https://rp-yoon.duckdns.org/enWordStudy/api/health
```

두 상태 API에서 `{"ok":true}`가 나오는지 확인합니다. 이 API는 DB 연결도 검사합니다. 루트 배포라면 내부 경로를 `/api/health`로 바꾸고 외부 주소도 실제 구성에 맞춥니다.

**로컬 PC·휴대전화 브라우저**

1. <https://rp-yoon.duckdns.org/enWordStudy/>를 엽니다. 로컬의 `localhost:43871`과 다른 주소입니다.
2. 새로고침하고, 필요하면 PC에서 `Ctrl+Shift+R`로 강력 새로고침합니다.
3. **문장읽기**를 선택하고 영어를 두 문장 이상 입력합니다. 예: `Hello there. How are you?`
4. 입력란 아래에 **문장 선택**과 문장별 체크박스가 나타나는지 확인합니다. 입력란이 비어 있으면 선택 목록은 표시되지 않습니다.
5. 문장을 체크해 재생하고, 선택한 문장 반복과 정지를 확인합니다.
6. 기존 자료·진도·관리자 로그인도 확인합니다. 음성 제공은 기기에 따라 다르므로 실제 기기에서 재생까지 확인합니다.

확인을 마치면 서버 터미널에서 `exit`를 실행합니다. 컨테이너는 백그라운드에서 실행하므로 SSH 접속을 종료해도 서비스는 유지됩니다.

## 7. 반영되지 않을 때

| 증상 | 확인·대응 |
| --- | --- |
| 로컬에서만 새 기능이 보임 | rsync 대상과 SSH 접속 서버를 확인하고, 운영 서버에서 `start.sh`를 실행했는지 확인 |
| 문장 선택란이 없음 | 운영 주소인지 확인하고 문장 입력·새로고침. 로컬과 서버의 `src/components/SentenceReader.tsx`에 `문장 선택`이 있는지 확인 |
| 소스는 최신인데 화면은 이전 버전 | 서버 빌드 오류와 앱 로그 확인. 파일 복사나 `podman restart`만으로 새 이미지가 만들어지지 않음 |
| 로그인·등록 실패 | 기존 `.env`와 `config/`가 유지되었는지 확인. 일반 코드 업데이트에서는 관리자 설정을 다시 만들 필요 없음 |
| 502·접속 불가 | `ps`, 앱·DB 로그와 내부 상태 API를 먼저 확인한 뒤 Nginx 확인 |
| 자료가 사라진 것처럼 보임 | 같은 Podman 계정·서버인지, `wordstudy-data` 볼륨인지 확인. 초기화하지 않음 |

과거 서비스 워커가 남아 있다면 해당 등록만 해제합니다. 진도·입력문이 있는 브라우저 저장소 전체를 삭제하지 않습니다.

## 8. 장애 시 되돌리기

빌드에 실패하면 로그와 현재 컨테이너 상태부터 확인합니다. **`podman compose down -v`, `podman volume rm wordstudy-data`는 실행하지 않습니다.**

소스를 되돌려야 한다면 3절의 `app-before.tar.gz`를 별도 디렉터리에 풀어 비교하고, 변경한 소스만 이전 내용으로 복구한 뒤 다시 빌드합니다. 기존 앱 폴더에 압축을 무조건 덮어 풀면 현재 설정까지 되돌릴 수 있으므로 피합니다.

코드를 되돌려도 적용된 DB 마이그레이션은 취소되지 않습니다. 이전 코드와의 호환성을 확인하고, DB 복원이 필요하면 아래 절차를 사용합니다. 복원 시 백업 이후의 학습 변경을 잃으므로 현재 DB도 먼저 백업합니다.

## 9. DB 백업·복원 참고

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

복원 성공을 확인한 뒤 백업과 호환되는 소스로 `sh ./start.sh`를 실행하고 6절을 검증합니다. 복원 실패 시 앱을 중지한 상태에서 원인을 해결합니다. 새 서버로 이전할 때는 보관한 `.env`와 `config/`를 먼저 배치하고, `podman compose -p wordstudy up -d db`로 DB를 준비한 뒤 정상 상태를 확인하고 복원합니다. 앱 시작 시 seed에만 있는 자료가 다시 추가될 수 있으므로 배포 소스의 seed도 백업 시점과 대조하세요.

코드만 이전 버전으로 되돌려도 이미 적용된 DB 마이그레이션은 취소되지 않습니다. 장애 시에는 이전 코드의 DB 호환성을 확인하고, DB까지 되돌려야 한다면 위 복원 절차를 사용합니다. 백업 이후 변경된 자료·진도는 복원 시 사라지므로 현재 백업을 남겨야 합니다.


## 10. HTML 버전과 최초 설정 참고

`htmlVersion/`은 독립된 정적 실행 방식입니다. HTML·JS·목록·학습 JSON을 기존 정적 웹 서버에 복사하며, React 서버의 `start.sh`로 배포되지 않습니다. 자료를 추가했다면 저장소 루트에서 `python3 scripts/update-html-manifest.py`로 Git 추적 JSON 목록을 갱신합니다.

최초 설치, HTTPS와 부팅 자동 실행은 [라즈베리파이 안내](../wordStudy_/docs/raspberry-pi.md), 인증 설정은 [서버 운영 안내](../wordStudy_/README.md), 개발 검증은 [검증 기록](verification.md)을 참조하세요.
