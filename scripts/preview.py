"""Serve the TV interface and control panel for local development."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from webbrowser import open as open_browser

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIRS = ('web', 'assets/backgrounds', 'assets/art', 'docs')


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def route(self, head=False):
        path = urlsplit(self.path).path
        if path in ('/', '/docs/'):
            path += 'index.html'
        asset = Path(self.translate_path(path)).resolve()
        if asset != ROOT / 'index.html' and asset.parent not in [ROOT / directory for directory in PUBLIC_DIRS]:
            self.send_error(404)
            return
        if not asset.is_file() or asset.name.startswith('.'):
            self.send_error(404)
            return
        self.path = path
        (super().do_HEAD if head else super().do_GET)()

    def do_GET(self):
        self.route()

    def do_HEAD(self):
        self.route(head=True)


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
