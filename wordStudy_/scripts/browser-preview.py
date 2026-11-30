# HTML 독립 버전 전용 미리 보기. Next.js는 npm run dev로 실행한다.
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
root = Path(__file__).resolve().parents[2] / "htmlVersion"
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
ThreadingHTTPServer(("127.0.0.1", 43879), handler).serve_forever()
