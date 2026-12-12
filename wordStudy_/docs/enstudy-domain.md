# enstudy.thyoon7043.com 연결

Next.js 영어 학습 앱(`wordStudy_/`)을 `https://enstudy.thyoon7043.com/`에서 제공하는 절차입니다. 독립 실행하는 `htmlVersion/`에는 적용하지 않습니다.

## 준비와 검증

- Cloudflare의 `enstudy` CNAME 대상은 `rp-yoon.duckdns.org`, 프록시는 DNS only로 설정합니다.
- `APP_BASE_PATH=`로 프런트를 다시 빌드하고, 실행 시 `PUBLIC_ORIGIN=https://enstudy.thyoon7043.com`을 사용합니다.
- 운영 앱과 소스·잠금 파일이 동일한지 확인합니다. 별도 작업 디렉터리에서 Node 24로 빌드하고 `.next/cache`, 환경 파일, node_modules를 업로드하지 않습니다.
- Pi에서 새로 npm 설치·전체 컴파일하지 않습니다. 기존 ARM 운영 이미지를 기반으로 `.next`만 교체한 이미지를 생성합니다. 운영 이미지의 소스와 빌드 소스가 다르면 이 방법을 사용하지 않습니다.
- PostgreSQL dump와 기존 앱·환경 파일을 보호된 릴리스 디렉터리에 백업합니다. 후보는 같은 PostgreSQL 볼륨과 기존 인증 설정을 사용합니다. 초기화는 기존 운영 이미지의 동일한 마이그레이션·seed를 사용하며 학습 콘텐츠 건수를 비교합니다.

서버의 준비된 릴리스 디렉터리에 루트용 `.next/`와 `scripts/enstudy-domain.py`를 `enstudy-domain.py` 이름으로 복사한 뒤 앱 사용자로 실행합니다.

```bash
python3 RELEASE/enstudy-domain.py stage RELEASE
```

`RELEASE`는 준비한 `~/apps/wordstudy/domain-releases/enstudy-날짜시간` 경로입니다. 준비 단계는 실행 중인 앱을 교체하지 않습니다. 후보의 첫 화면·뉴스·문장읽기·관리자·API·로그인 활성 상태·인증 없는 쓰기 차단·정적 파일과 학습 건수를 확인합니다.

## 최종 적용

후보를 검증한 뒤 같은 릴리스 경로로 실행합니다.

```bash
sudo python3 RELEASE/enstudy-domain.py activate RELEASE
```

이 명령은 다음을 처리합니다.

1. 운영 이미지와 환경 파일이 후보 준비 시점과 동일한지 확인합니다.
2. 기존 Cloudflare DNS 인증 설정으로 별도의 `enstudy.thyoon7043.com` 인증서를 발급합니다. 기존 블로그 인증서는 교체하지 않습니다.
3. 전환 직전 DB와 Nginx를 다시 백업합니다.
4. 영어 앱 이미지만 교체하고 환경 파일의 공개 출처·기본 경로를 변경합니다. PostgreSQL 컨테이너나 영속 볼륨은 재생성하지 않습니다.
5. 새 도메인 Nginx 가상 호스트를 추가하고 `nginx -t` 후 reload합니다.
6. 기존 DuckDNS `/enWordStudy` 접속은 쿼리 문자열·하위 경로를 유지해 새 도메인으로 308 이동시킵니다. 기존 DuckDNS 루트 안내와 별도 앱 location은 유지합니다.
7. 새 HTTPS와 기존 주소 이동을 확인합니다. 적용 실패 시 이전 앱·환경 파일·Nginx로 복구하며, DB를 과거 상태로 되돌리지 않습니다.

새 도메인은 별도 쿠키 범위이므로 기존 사용자도 다시 로그인해야 합니다. 계정과 학습 진도는 기존 DB에 보존됩니다. Google 인증이 설정된 배포라면 새 콜백 URL `https://enstudy.thyoon7043.com/api/auth/callback`도 Google Console에 등록해야 합니다. 현재 확인한 운영 배포는 로컬 관리자 인증을 사용합니다.

## 수동 복구

영어뉴스는 단어 학습과 같은 PostgreSQL DB의 `news_articles`·`news_sentences`에 저장합니다. 런타임에 로컬 `json/en_news/` 파일을 직접 읽지 않습니다. 새 기사는 관리자 뉴스 JSON 업로드로 등록합니다.

앱 교체 후에는 `/api/health`뿐 아니라 `/api/news/articles`의 JSON 배열 응답과 `/?tab=news`의 본문도 확인합니다. `column a.heading does not exist` 오류가 발생하면 DB 열을 다시 추가하기 전에 실행 중인 `.next` 빌드와 소스가 일치하는지 확인합니다. 현재 조회는 `kr_title`을 사용하므로 이전 빌드가 남아 있으면 현재 소스로 다시 빌드해야 합니다. 소스 파일만 교체해도 Next.js 서버 번들은 갱신되지 않습니다. 이 안내는 `wordStudy_/` 서버 방식에 해당하며 `htmlVersion/`의 정적 실행 방식과는 별개입니다.

적용이 완료된 뒤 전체 경로와 앱을 이전 상태로 되돌리려면 실행합니다.

```bash
sudo python3 RELEASE/enstudy-domain.py rollback RELEASE
```

백업한 이전 이미지에 별도 태그를 유지합니다. DB 복원은 하지 않으므로 적용 후 생성된 학습 데이터가 유지됩니다. 인증서는 삭제하지 않습니다.

재적용 시에는 복구 후 중지된 후보 컨테이너를 앱 사용자로 다시 시작하고 후보를 검증한 뒤 `activate`를 실행합니다. 이미 존재하는 동일 이름의 Nginx 설정은 자동으로 덮어쓰지 않습니다.
