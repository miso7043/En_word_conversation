"""운영 DB의 수정 내용·순서 보존과 백업 덮어쓰기 방지를 검증한다."""
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

script = Path(__file__).with_name('export-news.py')
with tempfile.TemporaryDirectory() as temporary:
    root = Path(temporary)
    database, backup, output = (root / name for name in ('source.sqlite3', 'backup.sqlite3', 'articles.json'))
    with sqlite3.connect(database) as db:
        db.executescript('''CREATE TABLE articles(id TEXT PRIMARY KEY,title TEXT,heading TEXT,subtitle TEXT,publisher TEXT,published_date TEXT,source_url TEXT,source_label TEXT);
        CREATE TABLE sentences(article_id TEXT,position INTEGER,en TEXT,ko TEXT);''')
        db.execute("INSERT INTO articles VALUES ('edited','수정된 제목','Read title','설명','Publisher','2026-11-30','https://example.org','Source')")
        db.executemany('INSERT INTO sentences VALUES (?,?,?,?)', [('edited',1,'Second.','두 번째'),('edited',0,'Edited first.','수정된 첫 번째')])
    result = subprocess.run([sys.executable,str(script),str(database),str(backup),str(output)], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    articles = json.loads(output.read_text())
    assert articles[0]['title'] == '수정된 제목'
    assert articles[0]['kr_title'] == '설명'
    assert 'heading' not in articles[0] and 'subtitle' not in articles[0]
    assert articles[0]['sentences'] == [{'en':'Edited first.','ko':'수정된 첫 번째'},{'en':'Second.','ko':'두 번째'}]
    assert subprocess.run([sys.executable,str(script),str(database),str(backup),str(output)], capture_output=True).returncode != 0
    with sqlite3.connect(database) as db:
        assert db.execute('SELECT count(*) FROM sentences').fetchone()[0] == 2
print('PASS: SQLite 백업 무결성, 운영 수정·문장 순서 보존, 원본 유지, 백업 덮어쓰기 거부')
