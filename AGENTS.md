# CodeShape

- Use `prose-engine.mjs` for renderer-neutral layout and token categories. Pi imports it from this checkout; keep the module dependency-free and preserve its public exports and defaults.
- Use `document-renderer.mjs` for the web app's Markdown, rows, source offsets, and escaped HTML. It may import the prose engine, not browser or Node APIs. Keep browser state and DOM events in `app.js`. Preserve source text, UTF-16 offsets, and literal fences.
- Only the newest document read may publish text, metadata, errors, or navigation. For touch changes, check that a second Zen swipe cancels any previous glide; see [STATE-MACHINES.md](STATE-MACHINES.md).
- Local and GitHub Pages import policies differ. Register new browser assets in `server.mjs`; verify the generated Pages artifact, not just the local server. Restart the local server after changing its asset table or the cached Prism bundle.
- Run `npm run lint`, `npm test`, and `npm run build:pages` before handing off. Put a small regression next to changed behavior; use [PROSE-EXAMPLES.md](PROSE-EXAMPLES.md) for subjective reading comparisons. Don't claim real-device behavior from mocked events.
