# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm test          # run build.js unit tests (node:test, no framework)
npm run build     # fetch cloudbirders.com and write public/birds.json
node --test test/build.test.js  # run a single test file
```

After editing `config.json`, run `npm run build` to regenerate `public/birds.json`. Serve `public/` with any static server (e.g. `npx serve public`) to test in browser.

## Architecture

**Two-phase design: build-time scraping → runtime API calls.**

`build.js` (Node.js, ES modules) scrapes a cloudbirders.com species checklist, applies include/exclude filters from `config.json`, and writes `public/birds.json` — a static JSON bundle that ships with the app. The browser never calls cloudbirders.com.

`public/app.js` (vanilla JS, no bundler) runs entirely in the browser. On startup it loads `public/birds.json`, shuffles the species list, then lazily fetches recordings from the xeno-canto v3 API as the user listens. Only `build.js` (which exports `parseCloudbirderHtml` and `applyFilters`) has unit tests; `app.js` has no test harness.

### xeno-canto API usage

API v3 requires tagged queries — free-text scientific names are rejected. Queries are built as `gen:Genus sp:species` (plus `type:song` or `type:call` for non-mix modes). The API key is read from `birds.json` at runtime, not hardcoded. WAV files served by xeno-canto lack `Content-Length`, so `audio.duration` is `NaN`/`Infinity` until the browser parses the RIFF header — don't rely on it.

### Playlist and buffering (`app.js`)

Species are shuffled once per session. A rolling prefetch buffer (`PREFETCH_BUFFER = 3`) fetches one species at a time as the user advances. Each species' recordings are inserted at a **random position in the unplayed tail** of the playlist, so recordings from different species interleave instead of clustering.

Country preference (`preferCountry` in `config.json`/`birds.json`) sorts matching recordings to the front within each quality tier (A before B) without excluding non-matching ones.

### Quiz vs Shuffle modes

- **Quiz**: species name is hidden; recording pauses when it ends until the user taps "REVEAL NAME"; then a 3-second auto-advance timer starts. The timer starts immediately on reveal if the recording has already ended.
- **Shuffle**: name shown throughout; auto-advances immediately when recording ends.

### Config (`config.json`)

| Field | Purpose |
|---|---|
| `sourceUrl` | cloudbirders.com checklist page to scrape |
| `maxRecordingsPerSpecies` | cap per species fetched from xeno-canto |
| `apiKey` | xeno-canto v3 API key |
| `preferCountry` | country name to prioritise in recording selection |
| `exclude` | common names to drop (exact, case-sensitive) |
| `forceInclude` | common names that override `exclude` |
