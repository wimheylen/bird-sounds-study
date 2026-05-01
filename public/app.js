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
function buildXenoCantoUrl(scientificName, type, apiKey) {
  const [genus, species = ''] = scientificName.split(' ');
  const terms = [`gen:${genus}`, `sp:${species}`];
  if (type !== 'mix') terms.push(`type:${type}`);
  return `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(terms.join(' '))}&key=${encodeURIComponent(apiKey)}`;
}

// Filter and rank recordings from a xeno-canto API response.
// Recordings from preferCountry are sorted to the front within each quality tier.
// Returns up to `max` recordings.
function selectRecordings(recordings, type, max, preferCountry) {
  const qualified = recordings
    .filter(r => r.q === 'A' || r.q === 'B')
    .filter(r => {
      const t = (r.type || '').toLowerCase();
      if (type === 'mix') return t.includes('song') || t.includes('call');
      return t.includes(type);
    });

  const byQ = (a, b) => a.q.localeCompare(b.q); // 'A' < 'B'
  if (preferCountry) {
    const c = preferCountry.toLowerCase();
    const preferred = qualified.filter(r => (r.cnt || '').toLowerCase() === c).sort(byQ);
    const others    = qualified.filter(r => (r.cnt || '').toLowerCase() !== c).sort(byQ);
    return [...preferred, ...others].slice(0, max);
  }
  return qualified.sort(byQ).slice(0, max);
}

// Fetches recordings for one species from xeno-canto.
// Retries once after RETRY_DELAY ms on network failure.
// Returns [] on second failure or if no matching recordings exist.
async function fetchSpeciesRecordings(bird, type, maxRecordingsPerSpecies, apiKey, preferCountry) {
  const url = buildXenoCantoUrl(bird.scientificName, type, apiKey);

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

  const selected = selectRecordings(raw, type, maxRecordingsPerSpecies, preferCountry);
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
  type: 'mix',               // 'song' | 'call' | 'mix'
  revealed: false,
  maxRecordingsPerSpecies: 3,
  apiKey: '',
  preferCountry: '',
  audio: null,               // HTMLAudioElement, created on first user tap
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
    const recs = await fetchSpeciesRecordings(bird, state.type, state.maxRecordingsPerSpecies, state.apiKey, state.preferCountry);
    for (const recording of recs) {
      // Insert at a random position in the unplayed tail so recordings from
      // different species are interleaved rather than grouped.
      const tail = state.playlist.length - state.currentIdx;
      const pos = state.currentIdx + 1 + Math.floor(Math.random() * Math.max(1, tail));
      state.playlist.splice(pos, 0, { bird, recording });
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
  const locEl     = document.getElementById('recording-location');
  const revealBtn = document.getElementById('btn-reveal');

  if (!entry) {
    nameEl.textContent = 'Loading…';
    sciEl.textContent  = '';
    locEl.textContent  = '';
    revealBtn.style.display = 'none';
    return;
  }

  const { loc, cnt } = entry.recording;
  locEl.textContent = loc && cnt ? `${loc} · ${cnt}` : (loc || cnt || '');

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
  state.isPlaying       = false;
  state.shuffled        = shuffleArray(state.birds);

  document.querySelectorAll('.type-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.type === type);
  });
  render();
  await fillBuffer();
  playCurrentRecording();
}

function scheduleAdvance() {
  state.revealTimer = setTimeout(() => {
    state.revealTimer = null;
    nextRecording();
  }, AUTO_ADVANCE_DELAY);
}

function onRecordingEnded() {
  state.isPlaying = false;
  if (state.mode === 'passive') {
    nextRecording();
  } else if (state.revealed) {
    // Name already shown — give the user a moment to read it then advance.
    render();
    scheduleAdvance();
  } else {
    // Quiz, not yet revealed — pause and wait for the user to tap REVEAL.
    render();
  }
}

function onReveal() {
  if (state.revealed) return;
  state.revealed = true;
  render();
  // If the recording has already ended (isPlaying is false), start the
  // auto-advance timer now. If still playing, onRecordingEnded will do it.
  if (!state.isPlaying) {
    scheduleAdvance();
  }
}

function onPlayPause() {
  if (state.isPlaying) pauseAudio();
  else resumeAudio();
}

async function init() {
  const res = await fetch('birds.json');
  const data = await res.json();
  state.maxRecordingsPerSpecies = data.maxRecordingsPerSpecies ?? 3;
  state.apiKey        = data.apiKey ?? '';
  state.preferCountry = data.preferCountry ?? '';
  state.birds         = data.birds;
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
    state.audio.addEventListener('ended', onRecordingEnded);

    document.getElementById('overlay').style.display = 'none';
    document.getElementById('app').classList.remove('hidden');

    render(); // show "Loading…" state immediately
    await fillBuffer();
    playCurrentRecording();
  }, { once: true });
}

init();
