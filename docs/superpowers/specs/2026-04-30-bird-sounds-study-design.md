# Bird Sounds Study App — Design Spec

**Date:** 2026-04-30  
**Status:** Approved

---

## Overview

A mobile-first, statically-hosted web app for studying bird sounds before a birding trip. The user provides a bird list from cloudbirders.com at deploy time; the app plays shuffled xeno-canto recordings in either passive (name always shown) or quiz (name hidden, reveal to check) mode.

---

## Architecture

Three-layer design: config → build → app.

```
config.json          ← user edits: cloudbirders URL + per-species overrides
     ↓
build.js (Node.js)   ← run locally before deploying
     ↓
public/birds.json    ← generated: filtered species list baked into the app
     ↓
public/index.html    ← static web app (reads birds.json, calls xeno-canto live)
     ↓
xeno-canto API       ← fetched at runtime in the browser (quality A/B, song/call/mix)
```

**Deployment:** the `public/` directory is deployed as-is to any static host (GitHub Pages, Netlify, Vercel, etc.). No server required.

---

## Build Step

### Input: `config.json`

```json
{
  "sourceUrl": "https://cloudbirders.com/assets/us/peru/birds.html",
  "maxRecordingsPerSpecies": 3,
  "exclude": ["Black Vulture", "Turkey Vulture"],
  "forceInclude": ["Amazonian Umbrellabird"]
}
```

- `sourceUrl`: the cloudbirders.com trip/region page
- `maxRecordingsPerSpecies`: how many xeno-canto recordings to include per species (default 3)
- `exclude`: species common names to drop from the list entirely
- `forceInclude`: species to keep even if they would otherwise be dropped (reserved for future filter logic)

### What `build.js` does

1. Reads `config.json`
2. Fetches the HTML at `sourceUrl`
3. Parses the bird table: extracts common name, scientific name, observation count, endemic flag
4. Applies `exclude` (drops matching species) and `forceInclude` (keeps matching species regardless)
5. Writes the resulting list to `public/birds.json`

Run with: `node build.js`

### Output: `public/birds.json`

```json
[
  {
    "commonName": "Andean Tinamou",
    "scientificName": "Nothoprocta pentlandii",
    "observations": 8,
    "endemic": false
  },
  {
    "commonName": "White-winged Guan",
    "scientificName": "Penelope albipennis",
    "observations": 151,
    "endemic": true
  }
]
```

---

## Runtime: xeno-canto Integration

### API query

For each species, the app queries:

```
https://xeno-canto.org/api/2/recordings?query=<scientific-name>+q:A+q:B+type:<type>
```

Where `<type>` is `song`, `call`, or omitted for mix mode.

### Type matching

xeno-canto type labels are free-text and inconsistent. The app normalises them:
- **Song**: recording type contains `"song"`
- **Call**: recording type contains `"call"` (covers `"call"`, `"alarm call"`, `"flight call"`, etc.)
- **Mix**: both song and call recordings included

### Prefetch buffer

To avoid overloading the xeno-canto API, recordings are fetched one species at a time using a rolling buffer:

- On load: fetch recordings for the first 3 species sequentially, then start playback
- Buffer size constant: `PREFETCH_BUFFER = 3`
- Trigger: when the last recording of a species finishes playing, fetch the next species in the background
- The species order is shuffled once from `birds.json` at session start; recordings are fetched in that order

### Per-species recording selection

For each species:
1. Fetch recordings from xeno-canto
2. Filter to quality A or B only
3. Filter by type (song / call / mix)
4. Sort by quality (A before B)
5. Pick up to `maxRecordingsPerSpecies` recordings

---

## UI Design

### Visual style

Dark theme. Layout B (as selected during design review):
- Dark navy background (`#16213e`)
- Accent red (`#e94560`)
- Card-based player (`#0f3460`)

### Layout (mobile-first, single page)

```
┌─────────────────────────────┐
│  12 / 47        [QUIZ] [PASSIVE]  │  ← header: position + mode toggle
├─────────────────────────────┤
│                             │
│  🐦  Andean Cock-of-the-rock│  ← species card
│      Rupicola peruvianus    │
│      [♪ SONG]  [A]          │  ← type badge + quality badge
│      ▓▓▓▓▓▓░░░░  eq bars    │  ← animated CSS equalizer bars (decorative, not Web Audio)
│                             │
│      [REVEAL NAME]          │  ← quiz mode only; replaced by [✓ REVEALED]
│                             │
├─────────────────────────────┤
│   [SONG]  [CALL]  [MIX]     │  ← type toggle (updates playlist live)
├─────────────────────────────┤
│     ⏮      ▶/⏸      ⏭     │  ← playback controls
└─────────────────────────────┘
```

### Study modes

**Passive mode:** Species name and scientific name always visible. Playback is continuous.

**Quiz mode:**
1. Species name hidden behind `? ? ?`; scientific name also hidden
2. User listens, then taps **REVEAL NAME**
3. Name appears; button changes to **✓ REVEALED** (green)
4. After ~3 seconds, app auto-advances to the next recording

### Type toggle

The song/call/mix toggle is visible at all times. Changing it resets the playlist entirely: the species list is reshuffled, the prefetch buffer is cleared, and fetching restarts from scratch with the new type. This gives predictable, consistent behaviour rather than attempting to patch a partially-fetched queue.

### "Tap to start" overlay

On first load, a full-screen overlay prompts the user to tap (required to unlock audio autoplay on mobile browsers). After the first tap, autoplay works for the rest of the session.

### Progress counter

`12 / 47` shown in the top-left, counting recordings (not species) played in the current session.

---

## Error Handling

- **Species with no matching recordings** (no A/B quality for the requested type): silently skipped; a console warning is logged. The playlist continues with the next species.
- **Network error fetching xeno-canto**: retry once after 2 seconds, then skip the species with a console warning.
- **cloudbirders.com fetch failure at build time**: `build.js` exits with a non-zero code and an error message. No `birds.json` is written.

---

## File Structure

```
bird-sounds-study/
├── config.json          ← user-edited config
├── build.js             ← build script (Node.js, no framework)
├── package.json         ← just { "type": "module" } + build script
├── public/
│   ├── index.html       ← the app
│   ├── app.js           ← all app logic
│   ├── style.css        ← styles
│   └── birds.json       ← generated by build.js (gitignored)
└── docs/
    └── superpowers/
        └── specs/
            └── 2026-04-30-bird-sounds-study-design.md
```

`public/birds.json` is gitignored — it is generated locally and deployed, not committed.

---

## Out of Scope

- User accounts or server-side storage
- Offline mode / service worker caching
- Multiple simultaneous trip lists
- Automatic rarity-based filtering (handled externally before producing `exclude` list)
