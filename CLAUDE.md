# CLAUDE.md

Pixel Studio: a static page that turns drawings into Playdate 1-bit pixel art and lets kids edit it.
No build, no dependencies, no server: plain ES modules served as files (GitHub Pages).

- `src/convert.js`: all image logic, pure functions, no DOM. Anything with decisions goes here with a test.
- `src/app.js`: the page (loading, settings, the editor, saving). Keep it thin.
- `npm test` (node --test), `npm run serve` (http://localhost:8000).
- Pixel values are `BLACK`, `WHITE`, `CLEAR`. Saved PNGs hold only those three.
- Privacy is the point: images never leave the browser. Don't add uploads, analytics or third-party scripts.
- This repo is public. Use only made-up test pictures, never real kids' drawings, names or photos.
