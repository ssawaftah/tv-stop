"""Serve the same assets Android packages, with live reload for local edits."""
import argparse
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from webbrowser import open as open_browser

ROOT = Path(__file__).resolve().parent.parent
RELOAD = b"""<script>
let revision;
async function checkRevision() {
  try {
    const response = await fetch('/__revision', {cache: 'no-store'});
    const current = await response.json();
    if (revision && revision !== current) { location.reload(); return; }
    revision = current;
  } catch (error) {}
  setTimeout(checkRevision, 1200);
}
checkRevision();
</script>"""


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def respond(self, content_type, data, head):
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def route(self, head=False):
        path = urlsplit(self.path).path
        if path == '/__revision':
            files = [ROOT / 'index.html', *ROOT.glob('web/*'), *ROOT.glob('assets/backgrounds/*')]
            revision = repr(sorted((str(file.relative_to(ROOT)), file.stat().st_mtime_ns) for file in files if file.is_file()))
            self.respond('application/json', json.dumps(revision).encode(), head)
        elif path in ('/', '/index.html'):
            page = (ROOT / 'index.html').read_bytes().replace(b'</body>', RELOAD + b'</body>', 1)
            self.respond('text/html; charset=utf-8', page, head)
        elif path.startswith(('/web/', '/assets/backgrounds/')):
            asset = Path(self.translate_path(path)).resolve()
            allowed = (ROOT / 'web', ROOT / 'assets/backgrounds')
            if asset.parent in allowed and asset.is_file():
                (super().do_HEAD if head else super().do_GET)()
            else:
                self.send_error(404)
        else:
            self.send_error(404)

    def do_GET(self):
        self.route()

    def do_HEAD(self):
        self.route(head=True)

    def log_message(self, format, *args):
        if urlsplit(self.path).path != '/__revision':
            super().log_message(format, *args)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=3000)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Preview) as server:
        print(f'Preview listening on {args.host}:{args.port}', flush=True)
        if args.open:
            open_browser(f'http://localhost:{args.port}')
        server.serve_forever()
