# Bird Sounds Study App — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a mobile-first static web app that plays shuffled xeno-canto bird sound recordings (quality A/B) for studying before a birding trip, with passive and quiz modes.

**Architecture:** A Node.js build script fetches a cloudbirders.com HTML page and outputs a filtered `public/birds.json`. The static app reads that JSON, fetches xeno-canto recordings lazily via a rolling prefetch buffer of 3 species, and plays them through an HTML Audio element.

**Tech Stack:** Node.js 18+ (build script, `node:test` for tests), `node-html-parser` (HTML parsing), Vanilla JS ES modules (frontend), CSS animations (equalizer bars), no frontend build toolchain.

---

## File Map

| File | Responsibility |
|------|---------------|
| `package.json` | `"type": "module"`, build + test scripts |
| `.gitignore` | Ignore `node_modules/`, `public/birds.json` |
| `config.json` | User-edited: cloudbirders URL, exclude list, maxRecordingsPerSpecies |
| `build.js` | Fetch cloudbirders HTML → parse → filter → write `public/birds.json` |
| `test/build.test.js` | Node `node:test` tests for `build.js` exported functions |
| `public/index.html` | Full app HTML structure (overlay, card, controls) |
| `public/style.css` | Dark theme, equalizer bar animation, mobile layout |
| `public/app.js` | All frontend logic: state, xeno-canto fetching, audio player, UI, events |

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `config.json`

- [ ] **Step 1: Create `package.json`**

```json
{
  "type": "module",
  "scripts": {
    "build": "node build.js",
    "test": "node --test"
  }
}
```

- [ ] **Step 2: Install `node-html-parser`**

```bash
npm install node-html-parser
```

Expected: `node_modules/` created, `package-lock.json` created, `package.json` gains `"dependencies": { "node-html-parser": "..." }`.

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
public/birds.json
.superpowers/
```

- [ ] **Step 4: Create `config.json`**

```json
{
  "sourceUrl": "https://cloudbirders.com/assets/us/peru/birds.html",
  "maxRecordingsPerSpecies": 3,
  "exclude": [],
  "forceInclude": []
}
```

- [ ] **Step 5: Create `public/` and `test/` directories**

```bash
mkdir -p public test
```

- [ ] **Step 6: Commit**

```bash
git init
git add package.json package-lock.json .gitignore config.json
git commit -m "feat: project scaffold"
```

---

## Task 2: Build script — HTML parser (TDD)

**Files:**
- Create: `build.js`
- Create: `test/build.test.js`

- [ ] **Step 1: Write the failing test for `parseCloudbirderHtml`**

Create `test/build.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCloudbirderHtml } from '../build.js';

test('parseCloudbirderHtml extracts all bird fields from table rows', () => {
  const html = `
    <table>
      <tr>
        <td>8</td><td></td>
        <td><a href="birds/andtin1.html">Andean Tinamou</a></td>
        <td><i>Nothoprocta pentlandii</i></td>
        <td></td><td></td>
      </tr>
      <tr>
        <td>151</td><td>E</td>
        <td><a href="birds/whwgua1.html">White-winged Guan</a></td>
        <td><i>Penelope albipennis</i></td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);

  assert.equal(birds.length, 2);
  assert.deepEqual(birds[0], {
    commonName: 'Andean Tinamou',
    scientificName: 'Nothoprocta pentlandii',
    observations: 8,
    endemic: false,
  });
  assert.deepEqual(birds[1], {
    commonName: 'White-winged Guan',
    scientificName: 'Penelope albipennis',
    observations: 151,
    endemic: true,
  });
});

test('parseCloudbirderHtml skips rows without a numeric observation count', () => {
  const html = `
    <table>
      <tr><th>Count</th><th>Flag</th><th>Name</th><th>Scientific</th><th></th><th></th></tr>
      <tr>
        <td>8</td><td></td>
        <td><a href="birds/andtin1.html">Andean Tinamou</a></td>
        <td><i>Nothoprocta pentlandii</i></td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);
  assert.equal(birds.length, 1);
});

test('parseCloudbirderHtml handles plain text scientific name (no italic tag)', () => {
  const html = `
    <table>
      <tr>
        <td>10</td><td></td>
        <td><a href="birds/foo.html">Some Bird</a></td>
        <td>Genus species</td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);
  assert.equal(birds.length, 1);
  assert.equal(birds[0].scientificName, 'Genus species');
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test
```

Expected: `ReferenceError: Cannot find module '../build.js'` or similar — confirms test is wired up.

- [ ] **Step 3: Implement `parseCloudbirderHtml` in `build.js`**

Create `build.js`:

```javascript
import { parse } from 'node-html-parser';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

export function parseCloudbirderHtml(html) {
  const root = parse(html);
  const birds = [];

  for (const row of root.querySelectorAll('tr')) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 4) continue;

    const observations = parseInt(cells[0].textContent.trim(), 10);
    if (isNaN(observations)) continue;

    const endemic = cells[1].textContent.trim().includes('E');

    const nameLink = cells[2].querySelector('a');
    if (!nameLink) continue;
    const commonName = nameLink.textContent.trim();

    const sciEl = cells[3].querySelector('i, em') ?? cells[3];
    const scientificName = sciEl.textContent.trim();

    if (!commonName || !scientificName) continue;

    birds.push({ commonName, scientificName, observations, endemic });
  }

  return birds;
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test
```

Expected: 3 tests pass, 0 failures.

- [ ] **Step 5: Commit**

```bash
git add build.js test/build.test.js
git commit -m "feat: build script HTML parser with tests"
```

---

## Task 3: Build script — filters + main (TDD)

**Files:**
- Modify: `build.js` (add `applyFilters`, `main`)
- Modify: `test/build.test.js` (add filter tests)

- [ ] **Step 1: Write failing tests for `applyFilters`**

First, update the import line at the top of `test/build.test.js` to also import `applyFilters`:

```javascript
import { parseCloudbirderHtml, applyFilters } from '../build.js';
```

Then append the following tests to `test/build.test.js` (after the existing tests):

```javascript
const SAMPLE_BIRDS = [
  { commonName: 'Andean Tinamou', scientificName: 'Nothoprocta pentlandii', observations: 8, endemic: false },
  { commonName: 'Black Vulture', scientificName: 'Coragyps atratus', observations: 1871, endemic: false },
  { commonName: 'White-winged Guan', scientificName: 'Penelope albipennis', observations: 151, endemic: true },
];

test('applyFilters removes excluded species', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: ['Black Vulture'], forceInclude: [] });
  assert.equal(result.length, 2);
  assert.ok(!result.some(b => b.commonName === 'Black Vulture'));
});

test('applyFilters forceInclude overrides exclude', () => {
  const result = applyFilters(SAMPLE_BIRDS, {
    exclude: ['Andean Tinamou'],
    forceInclude: ['Andean Tinamou'],
  });
  assert.equal(result.length, 3);
  assert.ok(result.some(b => b.commonName === 'Andean Tinamou'));
});

test('applyFilters with empty config returns all birds', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: [], forceInclude: [] });
  assert.equal(result.length, 3);
});

test('applyFilters exclude is case-sensitive', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: ['black vulture'], forceInclude: [] });
  assert.equal(result.length, 3); // 'black vulture' !== 'Black Vulture', nothing excluded
});
```

- [ ] **Step 2: Run tests — verify new tests fail**

```bash
npm test
```

Expected: 3 pass (from Task 2), 4 new tests fail with `ReferenceError` for `applyFilters`.

- [ ] **Step 3: Add `applyFilters` and `main` to `build.js`**

Append to `build.js` (after `parseCloudbirderHtml`).

**Important:** the `main()` call is guarded with `import.meta.url` so that it does **not** execute when `build.js` is imported by the test runner. Without this guard, every `npm test` would trigger a live network request to cloudbirders.com.

```javascript
import { fileURLToPath } from 'node:url';

export function applyFilters(birds, { exclude, forceInclude }) {
  const excludeSet = new Set(exclude);
  const forceSet = new Set(forceInclude);
  return birds.filter(b => forceSet.has(b.commonName) || !excludeSet.has(b.commonName));
}

async function main() {
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  const { sourceUrl, maxRecordingsPerSpecies = 3, exclude = [], forceInclude = [] } = config;

  console.log(`Fetching ${sourceUrl}…`);
  const res = await fetch(sourceUrl);
  if (!res.ok) {
    console.error(`Failed to fetch ${sourceUrl}: HTTP ${res.status}`);
    process.exit(1);
  }
  const html = await res.text();

  const birds = parseCloudbirderHtml(html);
  console.log(`Parsed ${birds.length} species from cloudbirders.com`);

  const filtered = applyFilters(birds, { exclude, forceInclude });
  console.log(`After filters: ${filtered.length} species`);

  await mkdir('public', { recursive: true });
  const output = { maxRecordingsPerSpecies, birds: filtered };
  await writeFile('public/birds.json', JSON.stringify(output, null, 2));
  console.log(`✓ Wrote public/birds.json`);
}

// Only run when executed directly (node build.js), not when imported by tests
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
```

Also update the import line at the top of `build.js` (which currently reads `import { readFile, writeFile, mkdir } from 'node:fs/promises'`) — the `fileURLToPath` import above should be added alongside it. The full import block at the top of `build.js` should be:

```javascript
import { parse } from 'node-html-parser';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
```

- [ ] **Step 4: Run tests — all pass**

```bash
npm test
```

Expected: 7 tests pass, 0 failures.

- [ ] **Step 5: Run the build script end-to-end**

```bash
npm run build
```

Expected output:
```
Fetching https://cloudbirders.com/assets/us/peru/birds.html…
Parsed NNN species from cloudbirders.com
After filters: NNN species
✓ Wrote public/birds.json
```

Inspect `public/birds.json` — verify it contains a `maxRecordingsPerSpecies` key and a `birds` array with `commonName`, `scientificName`, `observations`, `endemic` fields.

- [ ] **Step 6: Commit**

```bash
git add build.js test/build.test.js
git commit -m "feat: build script filters and main, end-to-end working"
```

---

## Task 4: HTML structure

**Files:**
- Create: `public/index.html`

- [ ] **Step 1: Create `public/index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Bird Sounds Study</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>

  <div id="overlay" class="overlay">
    <div class="overlay-content">
      <div class="overlay-icon">🐦</div>
      <h1>Bird Sounds Study</h1>
      <p>Tap to begin</p>
    </div>
  </div>

  <div id="app" class="app hidden">

    <header class="header">
      <div id="progress" class="progress-text">— / —</div>
      <div class="mode-toggle">
        <button class="mode-btn active" data-mode="quiz">QUIZ</button>
        <button class="mode-btn" data-mode="passive">PASSIVE</button>
      </div>
    </header>

    <div class="card" id="species-card">
      <div class="card-icon">🐦</div>
      <div id="species-name" class="species-name">Loading…</div>
      <div id="species-scientific" class="species-scientific"></div>
      <div class="badges">
        <span id="badge-type" class="badge badge-type">♪ SONG</span>
        <span id="badge-quality" class="badge badge-quality">A</span>
      </div>
      <div class="eq-bars paused" id="eq-bars">
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
      </div>
      <button id="btn-reveal" class="reveal-btn" style="display:none">REVEAL NAME</button>
    </div>

    <div class="type-toggle">
      <button class="type-btn active" data-type="song">SONG</button>
      <button class="type-btn" data-type="call">CALL</button>
      <button class="type-btn" data-type="mix">MIX</button>
    </div>

    <div class="audio-progress">
      <div id="audio-progress-bar" class="audio-progress-bar"></div>
    </div>

    <div class="controls">
      <button id="btn-prev" class="ctrl-btn">⏮</button>
      <button id="btn-play" class="ctrl-btn ctrl-btn--main">▶</button>
      <button id="btn-next" class="ctrl-btn">⏭</button>
    </div>

  </div>

  <script type="module" src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Verify structure in browser**

Open `public/index.html` directly in a browser (File > Open, or `python3 -m http.server 8080 --directory public` then visit `http://localhost:8080`).

Expected: overlay with "🐦 Bird Sounds Study / Tap to begin" visible. No JS errors in console (app.js doesn't exist yet, that error is expected).

- [ ] **Step 3: Commit**

```bash
git add public/index.html
git commit -m "feat: app HTML structure"
```

---

## Task 5: CSS — dark theme and equalizer bars

**Files:**
- Create: `public/style.css`

- [ ] **Step 1: Create `public/style.css`**

```css
:root {
  --bg: #16213e;
  --card: #0f3460;
  --accent: #e94560;
  --text: #eee;
  --muted: #aaa;
  --dim: #555;
  --success: #4ade80;
  --success-bg: #1a4a2e;
}

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ── Overlay ──────────────────────────────────────────── */

.overlay {
  position: fixed;
  inset: 0;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 10;
}

.overlay-content {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: fade-in 0.4s ease;
}

.overlay-icon { font-size: 56px; }
.overlay-content h1 { font-size: 24px; font-weight: bold; }
.overlay-content p { color: var(--muted); font-size: 14px; }

/* ── App shell ────────────────────────────────────────── */

.app {
  width: 100%;
  max-width: 440px;
  padding: 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hidden { display: none !important; }

/* ── Header ───────────────────────────────────────────── */

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-text { font-size: 13px; color: var(--muted); min-width: 60px; }

.mode-toggle { display: flex; gap: 6px; }

.mode-btn {
  border: none;
  border-radius: 20px;
  padding: 5px 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  cursor: pointer;
  background: var(--card);
  color: var(--muted);
  transition: background 0.2s, color 0.2s;
}

.mode-btn.active {
  background: var(--accent);
  color: #fff;
}

/* ── Species card ─────────────────────────────────────── */

.card {
  background: var(--card);
  border-radius: 18px;
  padding: 28px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.card-icon { font-size: 36px; }

.species-name {
  font-size: 20px;
  font-weight: 700;
  text-align: center;
  min-height: 28px;
}

.species-scientific {
  font-size: 13px;
  color: var(--muted);
  font-style: italic;
  text-align: center;
  min-height: 18px;
}

.badges { display: flex; gap: 8px; align-items: center; }

.badge {
  background: var(--bg);
  border-radius: 5px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 600;
}

.badge-type { color: var(--accent); }
.badge-quality { color: var(--muted); }

/* ── Equalizer bars ───────────────────────────────────── */

.eq-bars {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 24px;
}

.eq-bar {
  width: 3px;
  background: var(--accent);
  border-radius: 2px;
  height: 4px;
  animation: eq-bounce 0.9s ease-in-out infinite;
}

.eq-bar:nth-child(1) { animation-delay: 0.00s; }
.eq-bar:nth-child(2) { animation-delay: 0.12s; }
.eq-bar:nth-child(3) { animation-delay: 0.24s; }
.eq-bar:nth-child(4) { animation-delay: 0.08s; }
.eq-bar:nth-child(5) { animation-delay: 0.20s; }
.eq-bar:nth-child(6) { animation-delay: 0.16s; }
.eq-bar:nth-child(7) { animation-delay: 0.04s; }
.eq-bar:nth-child(8) { animation-delay: 0.28s; }

@keyframes eq-bounce {
  0%, 100% { height: 4px; }
  50% { height: 20px; }
}

.eq-bars.paused .eq-bar {
  animation-play-state: paused;
}

/* ── Reveal button ────────────────────────────────────── */

.reveal-btn {
  border: none;
  border-radius: 8px;
  padding: 9px 22px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  background: var(--accent);
  color: #fff;
  transition: background 0.2s, color 0.2s;
}

.reveal-btn.revealed {
  background: var(--success-bg);
  color: var(--success);
  cursor: default;
}

/* ── Type toggle ──────────────────────────────────────── */

.type-toggle { display: flex; gap: 8px; justify-content: center; }

.type-btn {
  border: none;
  border-radius: 20px;
  padding: 6px 18px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.5px;
  cursor: pointer;
  background: var(--card);
  color: var(--muted);
  transition: background 0.2s, color 0.2s;
}

.type-btn.active {
  background: var(--accent);
  color: #fff;
}

/* ── Audio progress bar ───────────────────────────────── */

.audio-progress {
  height: 3px;
  background: var(--card);
  border-radius: 2px;
}

.audio-progress-bar {
  height: 100%;
  background: var(--accent);
  border-radius: 2px;
  width: 0%;
  transition: width 0.5s linear;
}

/* ── Playback controls ────────────────────────────────── */

.controls {
  display: flex;
  justify-content: space-around;
  align-items: center;
}

.ctrl-btn {
  background: none;
  border: none;
  color: var(--text);
  font-size: 26px;
  cursor: pointer;
  padding: 8px 12px;
  line-height: 1;
}

.ctrl-btn--main {
  background: var(--accent);
  border-radius: 50%;
  width: 56px;
  height: 56px;
  font-size: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

/* ── Animations ───────────────────────────────────────── */

@keyframes fade-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
```

- [ ] **Step 2: Verify layout in browser**

Open `http://localhost:8080` (or open `public/index.html` directly — note: `type="module"` scripts require a real HTTP server, so use `python3 -m http.server 8080 --directory public`).

Expected: 
- Overlay shows with bird icon, title, "Tap to begin"
- After tapping: app div appears (still shows "Loading…" card since app.js not yet written)
- All toggle buttons, controls, card visible in dark theme

- [ ] **Step 3: Commit**

```bash
git add public/style.css
git commit -m "feat: dark theme CSS with equalizer bar animation"
```

---

## Task 6: App — utilities and xeno-canto fetcher

**Files:**
- Create: `public/app.js`

- [ ] **Step 1: Create `public/app.js` with constants and utility functions**

```javascript
const PREFETCH_BUFFER = 3;
const AUTO_ADVANCE_DELAY = 3000; // ms before auto-advance after reveal
const RETRY_DELAY = 2000; // ms before retrying a failed xeno-canto fetch

// Fisher-Yates shuffle — returns a new shuffled array
function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Build the xeno-canto API URL for a scientific name and recording type.
// type: 'song' | 'call' | 'mix'
// For mix, no type filter is sent to the API; client-side filtering handles it.
function buildXenoCantoUrl(scientificName, type) {
  const encoded = encodeURIComponent(scientificName);
  const typeFilter = type === 'mix' ? '' : `+type:${type}`;
  return `https://xeno-canto.org/api/2/recordings?query=${encoded}${typeFilter}`;
}

// Filter and rank recordings from a xeno-canto API response.
// Returns up to `max` recordings, quality A before B, matching the type.
function selectRecordings(recordings, type, max) {
  return recordings
    .filter(r => r.q === 'A' || r.q === 'B')
    .filter(r => {
      const t = (r.type || '').toLowerCase();
      if (type === 'mix') return t.includes('song') || t.includes('call');
      return t.includes(type);
    })
    .sort((a, b) => a.q.localeCompare(b.q)) // 'A' < 'B' alphabetically
    .slice(0, max);
}
```

- [ ] **Step 2: Add the xeno-canto fetcher (with one retry)**

Append to `public/app.js`:

```javascript
// Fetches recordings for one species from xeno-canto.
// Retries once after RETRY_DELAY ms on network failure.
// Returns [] on second failure or if no matching recordings exist.
async function fetchSpeciesRecordings(bird, type, maxRecordingsPerSpecies) {
  const url = buildXenoCantoUrl(bird.scientificName, type);

  const attempt = async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.recordings ?? [];
  };

  let raw;
  try {
    raw = await attempt();
  } catch {
    await new Promise(r => setTimeout(r, RETRY_DELAY));
    try {
      raw = await attempt();
    } catch (e) {
      console.warn(`Skipping ${bird.commonName}: fetch failed — ${e.message}`);
      return [];
    }
  }

  const selected = selectRecordings(raw, type, maxRecordingsPerSpecies);
  if (selected.length === 0) {
    console.warn(`No ${type} recordings (quality A/B) found for ${bird.commonName}`);
  }
  return selected;
}
```

- [ ] **Step 3: Verify no console errors**

Serve `public/` and open the app. Open DevTools console. Tap the overlay. Expected: no errors from app.js (the module loads but `init` isn't defined yet so nothing happens after tap — that's fine).

- [ ] **Step 4: Commit**

```bash
git add public/app.js
git commit -m "feat: app utilities and xeno-canto fetcher"
```

---

## Task 7: App — state, prefetch buffer, and audio player

**Files:**
- Modify: `public/app.js`

- [ ] **Step 1: Add application state**

Append to `public/app.js`:

```javascript
// Central application state. Mutated in place throughout the app.
const state = {
  birds: [],                 // full list from birds.json
  shuffled: [],              // birds in shuffled order for this session
  playlist: [],              // flat list of { bird, recording } — grows as species are fetched
  currentIdx: 0,             // current position in playlist
  nextSpeciesIdx: 0,         // next index in shuffled to fetch recordings for
  isFetching: false,
  isPlaying: false,
  mode: 'quiz',              // 'quiz' | 'passive'
  type: 'song',              // 'song' | 'call' | 'mix'
  revealed: false,
  maxRecordingsPerSpecies: 3,
  audio: null,               // HTMLAudioElement, created on first user tap
  progressInterval: null,    // setInterval handle for audio progress bar
  revealTimer: null,         // setTimeout handle for auto-advance after reveal
};
```

- [ ] **Step 2: Add the prefetch buffer**

Append to `public/app.js`:

```javascript
// Fetches the next species (one at a time) until the playlist extends
// PREFETCH_BUFFER entries beyond currentIdx, or all species are exhausted.
async function fillBuffer() {
  if (state.isFetching) return;
  if (state.nextSpeciesIdx >= state.shuffled.length) return;

  const targetLength = state.currentIdx + PREFETCH_BUFFER + 1;
  if (state.playlist.length >= targetLength) return;

  state.isFetching = true;
  while (
    state.nextSpeciesIdx < state.shuffled.length &&
    state.playlist.length < targetLength
  ) {
    const bird = state.shuffled[state.nextSpeciesIdx++];
    const recs = await fetchSpeciesRecordings(bird, state.type, state.maxRecordingsPerSpecies);
    for (const recording of recs) {
      state.playlist.push({ bird, recording });
    }
    updateProgress();
  }
  state.isFetching = false;
}
```

- [ ] **Step 3: Add audio player functions**

Append to `public/app.js`:

```javascript
function playCurrentRecording() {
  const entry = state.playlist[state.currentIdx];
  if (!entry) return;
  state.audio.src = entry.recording.file;
  state.audio.play();
  state.isPlaying = true;
  render();
}

function pauseAudio() {
  state.audio.pause();
  state.isPlaying = false;
  render();
}

function resumeAudio() {
  state.audio.play();
  state.isPlaying = true;
  render();
}

// Advance to a specific playlist index, resetting reveal state.
async function advanceTo(idx) {
  if (state.revealTimer) {
    clearTimeout(state.revealTimer);
    state.revealTimer = null;
  }
  state.currentIdx = idx;
  state.revealed = false;
  state.audio.src = '';
  document.getElementById('audio-progress-bar').style.width = '0%';

  if (state.currentIdx >= state.playlist.length) {
    await fillBuffer();
  }
  if (state.currentIdx >= state.playlist.length) return; // end of all species

  render();
  fillBuffer(); // keep buffer topped up (fire and forget)
  playCurrentRecording();
}

async function nextRecording() {
  await advanceTo(state.currentIdx + 1);
}

async function prevRecording() {
  if (state.currentIdx > 0) await advanceTo(state.currentIdx - 1);
}
```

- [ ] **Step 4: Commit**

```bash
git add public/app.js
git commit -m "feat: app state, prefetch buffer, audio player"
```

---

## Task 8: App — UI rendering, event handlers, init

**Files:**
- Modify: `public/app.js`

- [ ] **Step 1: Add rendering functions**

Append to `public/app.js`:

```javascript
function render() {
  const entry = state.playlist[state.currentIdx];
  renderCard(entry);
  renderProgress();
  renderControls();
  document.getElementById('eq-bars').classList.toggle('paused', !state.isPlaying);
}

function renderCard(entry) {
  const nameEl    = document.getElementById('species-name');
  const sciEl     = document.getElementById('species-scientific');
  const typeEl    = document.getElementById('badge-type');
  const qualEl    = document.getElementById('badge-quality');
  const revealBtn = document.getElementById('btn-reveal');

  if (!entry) {
    nameEl.textContent = 'Loading…';
    sciEl.textContent = '';
    revealBtn.style.display = 'none';
    return;
  }

  // Type badge label
  const rType = (entry.recording.type || '').toLowerCase();
  typeEl.textContent = rType.includes('song') ? '♪ SONG'
                     : rType.includes('call') ? '📣 CALL'
                     : rType.toUpperCase() || '?';
  qualEl.textContent = entry.recording.q;

  if (state.mode === 'passive') {
    nameEl.textContent = entry.bird.commonName;
    sciEl.textContent  = entry.bird.scientificName;
    revealBtn.style.display = 'none';
    return;
  }

  // Quiz mode
  if (!state.revealed) {
    nameEl.textContent = '? ? ?';
    sciEl.textContent  = '';
    revealBtn.textContent = 'REVEAL NAME';
    revealBtn.className = 'reveal-btn';
    revealBtn.style.display = '';
  } else {
    nameEl.textContent = entry.bird.commonName;
    sciEl.textContent  = entry.bird.scientificName;
    revealBtn.textContent = '✓ REVEALED';
    revealBtn.className = 'reveal-btn revealed';
    revealBtn.style.display = '';
  }
}

function renderProgress() {
  const total = state.playlist.length +
    (state.nextSpeciesIdx < state.shuffled.length ? '+' : '');
  document.getElementById('progress').textContent =
    `${state.currentIdx + 1} / ${total}`;
}

function updateProgress() {
  renderProgress();
}

function renderControls() {
  document.getElementById('btn-play').textContent =
    state.isPlaying ? '⏸' : '▶';
}

function startProgressUpdater() {
  state.progressInterval = setInterval(() => {
    const a = state.audio;
    if (a && a.duration) {
      const pct = (a.currentTime / a.duration) * 100;
      document.getElementById('audio-progress-bar').style.width = `${pct}%`;
    }
  }, 500);
}
```

- [ ] **Step 2: Add event handlers**

Append to `public/app.js`:

```javascript
function onModeToggle(mode) {
  state.mode = mode;
  state.revealed = false;
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  render();
}

async function onTypeToggle(type) {
  if (type === state.type) return;
  state.type = type;

  // Reset entire playlist and restart from scratch
  if (state.revealTimer) { clearTimeout(state.revealTimer); state.revealTimer = null; }
  state.audio.src = '';
  state.playlist        = [];
  state.currentIdx      = 0;
  state.nextSpeciesIdx  = 0;
  state.revealed        = false;
  state.isFetching      = false;
  state.shuffled        = shuffleArray(state.birds);

  document.querySelectorAll('.type-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.type === type);
  });
  document.getElementById('audio-progress-bar').style.width = '0%';

  render();
  await fillBuffer();
  playCurrentRecording();
}

function onReveal() {
  if (state.revealed) return;
  state.revealed = true;
  render();
  state.revealTimer = setTimeout(() => {
    state.revealTimer = null;
    nextRecording();
  }, AUTO_ADVANCE_DELAY);
}

function onPlayPause() {
  if (state.isPlaying) pauseAudio();
  else resumeAudio();
}
```

- [ ] **Step 3: Add `init` and wire everything up**

Append to `public/app.js`:

```javascript
async function init() {
  const res = await fetch('birds.json');
  const data = await res.json();
  state.maxRecordingsPerSpecies = data.maxRecordingsPerSpecies ?? 3;
  state.birds   = data.birds;
  state.shuffled = shuffleArray(state.birds);

  // Mode toggle
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => onModeToggle(btn.dataset.mode));
  });

  // Type toggle
  document.querySelectorAll('.type-btn').forEach(btn => {
    btn.addEventListener('click', () => onTypeToggle(btn.dataset.type));
  });

  // Playback controls
  document.getElementById('btn-play').addEventListener('click', onPlayPause);
  document.getElementById('btn-prev').addEventListener('click', prevRecording);
  document.getElementById('btn-next').addEventListener('click', nextRecording);
  document.getElementById('btn-reveal').addEventListener('click', onReveal);

  // Tap-to-start overlay — also unlocks autoplay on mobile
  document.getElementById('overlay').addEventListener('click', async () => {
    state.audio = new Audio();
    state.audio.addEventListener('ended', nextRecording);

    document.getElementById('overlay').style.display = 'none';
    document.getElementById('app').classList.remove('hidden');

    startProgressUpdater();

    render(); // show "Loading…" state immediately
    await fillBuffer();
    playCurrentRecording();
  }, { once: true });
}

init();
```

- [ ] **Step 4: Verify in browser — golden path**

Serve `public/`:
```bash
python3 -m http.server 8080 --directory public
```
Open `http://localhost:8080` on desktop and on phone (use your machine's local IP).

Check:
1. Overlay appears → tap it → app appears
2. "Loading…" briefly shown, then first bird name appears (passive: visible, quiz: `? ? ?`)
3. Audio plays automatically
4. ⏮ / ⏭ navigate; ⏸ pauses; ▶ resumes
5. EQ bars animate during playback, freeze when paused
6. Quiz: tap REVEAL NAME → name appears → after 3 s auto-advances
7. SONG / CALL / MIX toggle restarts the playlist with different recordings
8. QUIZ / PASSIVE toggle switches display without restarting audio
9. Progress counter increments correctly
10. Console shows no errors; skipped species appear as `console.warn`

- [ ] **Step 5: Commit**

```bash
git add public/app.js
git commit -m "feat: complete app — UI rendering, event handlers, init"
```

---

## Task 9: Git hygiene and deployment notes

**Files:**
- Create: `public/.nojekyll` (if deploying to GitHub Pages)

- [ ] **Step 1: Add `.nojekyll` for GitHub Pages**

GitHub Pages runs Jekyll by default and ignores files starting with `_`. The `.nojekyll` file disables this:

```bash
touch public/.nojekyll
git add public/.nojekyll
git commit -m "chore: add .nojekyll for GitHub Pages"
```

Skip this step if not using GitHub Pages.

- [ ] **Step 2: Verify `public/birds.json` is gitignored**

```bash
git status
```

Expected: `public/birds.json` does **not** appear in the output. If it does, check `.gitignore`.

- [ ] **Step 3: Document the deploy workflow**

The deploy process for every new trip:
1. Edit `config.json` — update `sourceUrl` and `exclude`
2. `npm run build` — generates `public/birds.json`
3. Deploy `public/` to your static host

For GitHub Pages: push `public/` to the `gh-pages` branch, or configure Pages to serve from the `public/` directory of `main`.

For Netlify / Vercel: drag-drop the `public/` folder, or connect the repo and set publish directory to `public/`.

- [ ] **Step 4: Final commit**

```bash
git add .
git status  # confirm nothing unexpected staged
git commit -m "chore: project complete and ready to deploy"
```
