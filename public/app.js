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
