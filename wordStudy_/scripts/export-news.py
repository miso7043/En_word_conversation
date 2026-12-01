"""실행 중인 SQLite의 일관된 백업을 만들고 백업에서 기사 자료를 추출한다."""
import argparse
import json
import sqlite3
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('database', type=Path)
parser.add_argument('backup', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
if not args.database.is_file():
    parser.error('원본 DB가 없습니다.')
if args.backup.exists() or args.output.exists():
    parser.error('백업 또는 출력 파일이 이미 있습니다. 새 경로를 지정하세요.')
with sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True) as source:
    with sqlite3.connect(args.backup) as backup:
        source.backup(backup)
with sqlite3.connect(args.backup) as db:
    assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    db.row_factory = sqlite3.Row
    articles = [dict(row) for row in db.execute('SELECT id,title,heading,subtitle,publisher,published_date,source_url,source_label FROM articles ORDER BY rowid')]
    for article in articles:
        article.pop('heading')
        subtitle = article.pop('subtitle') or ''
        article['kr_title'] = subtitle if re.search('[가-힣]', subtitle) else ''
        article['sentences'] = [dict(row) for row in db.execute('SELECT en,ko FROM sentences WHERE article_id=? ORDER BY position', (article['id'],))]
with args.output.open('x', encoding='utf8') as output:
    json.dump(articles, output, ensure_ascii=False, indent=2)
print(f"백업·추출: {len(articles)}개 기사, {sum(len(article['sentences']) for article in articles)}개 문장")
