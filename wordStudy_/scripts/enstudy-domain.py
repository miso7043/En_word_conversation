#!/usr/bin/env python3
"""영어 학습 앱의 enstudy 도메인 전환. stage는 앱 사용자, activate는 sudo로 실행한다."""
import argparse, datetime, http.client, json, os, pathlib, re, shutil, subprocess, time, urllib.error, urllib.request
DOMAIN='enstudy.thyoon7043.com'
ORIGIN='https://'+DOMAIN
OWNER='thyoon7043'
HOME=pathlib.Path('/home')/OWNER
APP=HOME/'apps/wordstudy/wordStudy_'
RELEASES=HOME/'apps/wordstudy/domain-releases'
CANDIDATE='wordstudy-enstudy-candidate'

def run(args, **kwargs):
    return subprocess.run([str(x) for x in args],check=True,**kwargs)
def capture(args):return subprocess.check_output([str(x) for x in args],text=True)
def inspect():return json.loads(capture(['podman','inspect','wordStudy_']))[0]
def write_state(release,state):
    p=release/'state.json';p.write_text(json.dumps(state,indent=2)+'\n');p.chmod(0o600)
def check_http(base):
    for route in ['/', '/?tab=news', '/?tab=sentences', '/administration', '/api/health', '/api/auth/session']:
        with urllib.request.urlopen(base+route,timeout=30) as r:
            assert r.status==200,(route,r.status)
            body=r.read().decode()
            if route=='/':
                assert '태환 블로그</h1>' not in body
                assert '/enWordStudy/_next/' not in body
                assets=re.findall(r'(?:src|href)="(/_next/[^"<>]+)"',body)
                assert assets,'루트 경로 정적 파일이 없습니다.'
                for asset in assets[:3]:
                    with urllib.request.urlopen(base+asset,timeout=20) as a:assert a.status==200
            if route=='/api/health':assert json.loads(body).get('ok') is True
            if route=='/api/auth/session':assert json.loads(body).get('enabled') is True
    req=urllib.request.Request(base+'/api/news/import',data=b'[]',headers={'Content-Type':'application/json','Origin':ORIGIN},method='POST')
    try:urllib.request.urlopen(req,timeout=15)
    except urllib.error.HTTPError as e:assert e.code==401,e.code
    else:raise AssertionError('인증 없는 쓰기 요청이 허용되었습니다.')

def counts():
    # 값은 집계만 기록하며 학습·로그인 데이터 본문을 출력하지 않는다.
    sql="SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"
    names=capture(['podman','exec','wordstudy-db','psql','-U','wordstudy','-d','wordstudy','-Atc',sql]).splitlines()
    result={}
    for name in names:
        assert re.fullmatch('[a-zA-Z0-9_]+',name)
        result[name]=int(capture(['podman','exec','wordstudy-db','psql','-U','wordstudy','-d','wordstudy','-Atc',f'SELECT count(*) FROM "{name}"']))
    return result

def stage(release):
    assert os.geteuid()!=0,'앱 사용자로 실행하세요.'
    assert (release/'.next/BUILD_ID').is_file()
    assert not (release/'state.json').exists(),'이미 준비된 릴리스입니다.'
    release.chmod(0o700)
    info=inspect();env=dict(x.split('=',1) for x in info['Config']['Env'] if '=' in x)
    assert env.get('APP_BASE_PATH')=='/enWordStudy','기존 경로를 다시 확인하세요.'
    state={'domain':DOMAIN,'old_image':info['Image'],'image':'localhost/wordstudy-enstudy:'+release.name,
           'enable_import':env.get('ENABLE_IMPORT','0'),'counts_before':counts(),'status':'preparing'}
    write_state(release,state)
    run(['podman','tag',state['old_image'],'localhost/wordstudy-enstudy-previous:'+release.name])
    with (release/'wordstudy.dump').open('wb') as out:
        run(['podman','exec','wordstudy-db','pg_dump','-U','wordstudy','-d','wordstudy','-Fc'],stdout=out)
    with (release/'wordstudy.dump').open('rb') as data:
        run(['podman','exec','-i','wordstudy-db','pg_restore','--list'],stdin=data,stdout=subprocess.DEVNULL)
    run(['tar','--exclude=./node_modules','--exclude=./.next','--exclude=./.git','-czf',release/'app-before.tar.gz','-C',APP,'.'])
    shutil.copy2(APP/'.env',release/'previous.env')
    (release/'Containerfile').write_text(f'FROM {state["old_image"]}\nUSER root\nRUN rm -rf /app/.next\nCOPY --chown=node:node .next /app/.next\nUSER node\n')
    run(['podman','build','--pull=never','--memory=400m','-t',state['image'],'-f',release/'Containerfile',release])
    networks=list(info['NetworkSettings']['Networks']);assert len(networks)==1
    safe_keys=['DATABASE_URL','SESSION_SECRET','ADMIN_USERNAME','ADMIN_PASSWORD_HASH','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','ENABLE_IMPORT','ACCESS_CONFIG']
    runtime={k:env[k] for k in safe_keys if k in env}
    runtime.update(APP_BASE_PATH='',PUBLIC_ORIGIN=ORIGIN,PORT='43871',NODE_ENV='production',NODE_OPTIONS='--max-old-space-size=256')
    assert all('\n' not in v and '\r' not in v for v in runtime.values())
    envfile=release/'candidate.env';envfile.write_text(''.join(k+'='+v+'\n' for k,v in runtime.items()));envfile.chmod(0o600)
    run(['podman','run','-d','--name',CANDIDATE,'--network',networks[0],'--memory=450m','--memory-swap=450m','--ulimit','core=0',
         '-p','127.0.0.1:43873:43871','--env-file',envfile,'-v',str(APP/'config')+':/app/config:ro',state['image']],stdout=subprocess.DEVNULL)
    try:
        for _ in range(45):
            try:
                with urllib.request.urlopen('http://127.0.0.1:43873/api/health',timeout=2) as r:
                    if r.status==200:break
            except Exception:time.sleep(1)
        check_http('http://127.0.0.1:43873')
        state['counts_after_preview']=counts()
        # 사용자 학습 진도 갱신은 허용하고 학습 콘텐츠 건수가 유지되는지 확인한다.
        for key in ['lessons','conversations','lines','news_articles','news_sentences']:
            if key in state['counts_before']:assert state['counts_before'][key]==state['counts_after_preview'][key],key
        state['status']='staged';write_state(release,state)
    except BaseException:
        run(['podman','rm','-f',CANDIDATE],stdout=subprocess.DEVNULL)
        raise
    print('루트 경로 후보·인증 경계·학습 건수 검증 완료:',release)

def change_env(path,origin,base_path):
    lines=[x for x in path.read_text().splitlines() if not x.startswith(('PUBLIC_ORIGIN=','APP_BASE_PATH='))]
    path.write_text('\n'.join(lines)+f'\nPUBLIC_ORIGIN={origin}\nAPP_BASE_PATH={base_path}\n');path.chmod(0o600)
def compose(state):
    env=dict(os.environ,ENABLE_IMPORT=state['enable_import'])
    for key in ['APP_BASE_PATH','PUBLIC_ORIGIN']:env.pop(key,None)
    run(['podman','compose','-p','wordstudy','up','-d','--no-deps','--no-build','--force-recreate','app'],cwd=APP,env=env)
def activate_app(release):
    assert os.geteuid()!=0
    state=json.loads((release/'state.json').read_text());assert state['status']=='staged'
    run(['podman','stop',CANDIDATE],stdout=subprocess.DEVNULL)
    try:
        change_env(APP/'.env',ORIGIN,'')
        run(['podman','tag',state['image'],'localhost/wordstudy_app:latest'])
        compose(state)
        for _ in range(45):
            try:
                with urllib.request.urlopen('http://127.0.0.1:43871/api/health',timeout=2) as r:
                    if r.status==200:break
            except Exception:time.sleep(1)
        else:raise RuntimeError('루트 경로 앱 시작 실패')
        check_http('http://127.0.0.1:43871')
        state['status']='app-active';state['counts_after_activation']=counts();write_state(release,state)
    except BaseException:
        rollback_app(release);raise

def rollback_app(release):
    assert os.geteuid()!=0
    state=json.loads((release/'state.json').read_text())
    shutil.copy2(release/'previous.env',APP/'.env')
    run(['podman','tag',state['old_image'],'localhost/wordstudy_app:latest'])
    compose(state)
    state['status']='staged';write_state(release,state)

def as_user(release,action):
    import pwd
    uid=pwd.getpwnam(OWNER).pw_uid
    run(['runuser','-u',OWNER,'--','env',f'XDG_RUNTIME_DIR=/run/user/{uid}','python3',release/'enstudy-domain.py',action,release])

def check_current(release):
    state=json.loads((release/'state.json').read_text())
    assert inspect()['Image']==state['old_image'],'운영 이미지가 변경됐습니다. 후보를 다시 준비하세요.'
    assert (APP/'.env').read_bytes()==(release/'previous.env').read_bytes(),'운영 환경 파일이 변경됐습니다.'

def full_rollback(release):
    assert os.geteuid()==0,'sudo로 실행하세요.'
    state=json.loads((release/'state.json').read_text());assert state['status']=='active'
    backup=pathlib.Path(state['nginx_backup'])
    assert backup.parent==pathlib.Path('/var/backups/wordstudy') and backup.name.startswith('enstudy-')
    duck=pathlib.Path('/etc/nginx/sites-enabled/z-rp-yoon-duckdns.conf').resolve()
    shutil.copy2(backup/'duck.conf',duck)
    pathlib.Path('/etc/nginx/sites-enabled/enstudy.thyoon7043.conf').unlink()
    pathlib.Path('/etc/nginx/sites-available/enstudy.thyoon7043.conf').unlink()
    as_user(release,'rollback-app')
    run(['nginx','-t']);run(['systemctl','reload','nginx'])
    print('이전 앱과 접속 경로로 복구했습니다. DB는 복원하지 않았습니다.')

def activation(release):
    assert os.geteuid()==0,'sudo로 실행하세요.'
    state=json.loads((release/'state.json').read_text());assert state['status']=='staged'
    check_http('http://127.0.0.1:43873')
    as_user(release,'check-current')
    creds=pathlib.Path('/etc/letsencrypt/cloudflare-myblog.ini')
    assert creds.is_file() and creds.stat().st_mode & 0o777 == 0o600
    run(['/usr/bin/certbot','certonly','--dns-cloudflare','--dns-cloudflare-credentials',creds,
         '--dns-cloudflare-propagation-seconds','60','--cert-name',DOMAIN,'-d',DOMAIN,'--non-interactive','--agree-tos'])
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup=pathlib.Path('/var/backups/wordstudy')/('enstudy-'+stamp);backup.mkdir(mode=0o700,parents=True)
    run(['tar','-czf',backup/'nginx.tar.gz','/etc/nginx'])
    # 전환 직전 DB를 다시 백업한다. DB 복원은 자동 복구 단계에 포함하지 않는다.
    import pwd
    uid=pwd.getpwnam(OWNER).pw_uid
    with (backup/'wordstudy.dump').open('wb') as out:
        run(['runuser','-u',OWNER,'--','env',f'XDG_RUNTIME_DIR=/run/user/{uid}','podman','exec','wordstudy-db','pg_dump','-U','wordstudy','-d','wordstudy','-Fc'],stdout=out)
    duck=pathlib.Path('/etc/nginx/sites-enabled/z-rp-yoon-duckdns.conf').resolve()
    original=duck.read_text();assert 'enstudy-domain-redirect' not in original
    target=pathlib.Path('/etc/nginx/sites-available/enstudy.thyoon7043.conf')
    enabled=pathlib.Path('/etc/nginx/sites-enabled/enstudy.thyoon7043.conf')
    assert not target.exists() and not enabled.exists(),'동일 이름의 설정이 이미 있습니다.'
    shutil.copy2(duck,backup/'duck.conf')
    marker="""    # enstudy-domain-redirect
    location = / { default_type text/html; charset utf-8; return 200 '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>태환 블로그</title></head><body><main><h1>태환 블로그</h1></main></body></html>'; }
    location = /enWordStudy { return 308 https://enstudy.thyoon7043.com/$is_args$args; }
    location ~ ^/enWordStudy/(?<enstudy_path>.*)$ { return 308 https://enstudy.thyoon7043.com/$enstudy_path$is_args$args; }
    location / { return 404; }
"""
    legacy=re.compile(r'^    location / \{\n        proxy_pass http://127\.0\.0\.1:43871;\n.*?^    \}\n',re.M|re.S)
    assert len(legacy.findall(original))==1,'기존 영어 앱 프록시를 확인하세요.'
    updated=legacy.sub(lambda _:marker,original)
    site=f'''server {{
    listen 80;
    server_name {DOMAIN};
    return 308 {ORIGIN}$request_uri;
}}
server {{
    listen 443 ssl;
    server_name {DOMAIN};
    ssl_certificate /etc/letsencrypt/live/{DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/{DOMAIN}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 5m;
    location / {{
        proxy_pass http://127.0.0.1:43871;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }}
}}
'''
    app_changed=False
    try:
        target.write_text(site);enabled.symlink_to(target);duck.write_text(updated)
        run(['nginx','-t'])
        as_user(release,'activate-app');app_changed=True
        run(['systemctl','reload','nginx'])
        check_http(ORIGIN)
        conn=http.client.HTTPSConnection('rp-yoon.duckdns.org',timeout=15)
        conn.request('GET','/enWordStudy/?tab=news&article=redirect-check');r=conn.getresponse()
        assert r.status==308 and r.getheader('Location')==ORIGIN+'/?tab=news&article=redirect-check'
        conn.close()
        state=json.loads((release/'state.json').read_text());state.update(status='active',activated_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),nginx_backup=str(backup))
        write_state(release,state)
        os.chown(release/'state.json',pwd.getpwnam(OWNER).pw_uid,pwd.getpwnam(OWNER).pw_gid)
        print('새 도메인·HTTPS·기존 링크 이동 검증 완료:',ORIGIN)
    except BaseException:
        shutil.copy2(backup/'duck.conf',duck)
        enabled.unlink(missing_ok=True);target.unlink(missing_ok=True)
        if app_changed:as_user(release,'rollback-app')
        run(['nginx','-t']);run(['systemctl','reload','nginx'])
        raise

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('action',choices=['stage','activate-app','rollback-app','activate','rollback','check-current']);parser.add_argument('release',type=pathlib.Path)
    args=parser.parse_args();release=args.release.resolve()
    assert release.parent==RELEASES and release.name.startswith('enstudy-'),'릴리스 경로를 확인하세요.'
    {'stage':stage,'activate-app':activate_app,'rollback-app':rollback_app,'activate':activation,'rollback':full_rollback,'check-current':check_current}[args.action](release)
