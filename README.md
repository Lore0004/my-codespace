# CodeShape local

From `my-codespace/`, run `npm ci` once, then `npm start` and open <http://localhost:8765/>. Stop any old static `http-server` on port 8765 first. `PORT=8766 npm start` is an alternative if you want both running.

**URL** imports readable text from a public HTTP(S) page. The loopback Node server downloads the HTML without browser cookies and uses Defuddle to extract Markdown locally. Pages that require login or client-side rendering may not work. Text and file formatting still run in the browser.

### Use from a phone (optional)

On a Wi-Fi network you trust, run `LAN_HOST=<your-PC-Wi-Fi-IPv4> npm start` from `my-codespace/` (replace the placeholder with the actual IP). Open the printed HTTP address on the phone. The server listens only on that private address; normal `npm start` remains loopback-only. URL imports are disabled in LAN mode. Type or paste directly into the editor if the browser blocks the clipboard button over HTTP. If the phone cannot connect, check the Windows/WSL firewall and whether the Wi-Fi isolates devices. Do not forward this port on your router. Stop LAN mode with Ctrl+C when finished.

The input label is a mode selector: **input.txt** is the plain textarea; **input.md** is an editable Markdown preview. Markdown punctuation reappears when the cursor enters the formatted text. Both modes share the same source. The Markdown editor loads from the local server only when used; no CDN or build step.

In `output.prose`, fenced blocks tagged `zig`, `c`, `python`/`py`, `go`, or `javascript`/`js` get syntax colors. Prism loads only when a supported block appears. Untagged and unsupported blocks, and blocks over 16,000 characters, stay plain.

### GitHub Pages

Run `npm ci` and `npm run build:pages` to create `dist-pages/`. It contains only browser assets and third-party license notices. The hosted version keeps file import, Markdown Live Preview, syntax highlighting, Zen, and Focus. On Pages, URL import sends the address to the public Defuddle.md service; it is subject to their quota and does not send browser cookies. Local URL import still uses the loopback server. In Zen, **Replace** offers URL and file imports without leaving the reading view.

Set **Settings → Pages → Source → GitHub Actions**. The Pages workflow builds and publishes on pushes to `main`.

Run `npm test` for the offline formatter and lifecycle tests.
