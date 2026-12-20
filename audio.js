let context;
let output;
let muted = false;
let requested = false;
let wake;
let timer;
let muteButton;
let index = 0;
let nextNote = 0;
const musicVoices = new Set();

const BEAT = 0.34;
const NOTES = {
  D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0
};

// [melodyNote, beats, harmonyNote]
const MELODY = [
  // Jingle Bells chorus
  ['E5', 1, 'C5'], ['E5', 1, null], ['E5', 2, 'G4'],
  ['E5', 1, 'C5'], ['E5', 1, null], ['E5', 2, 'G4'],
  ['E5', 1, 'C5'], ['G5', 1, null], ['C5', 1.5, 'E4'], ['D5', 0.5, null], ['E5', 4, 'G4'],
  ['F5', 1, 'D5'], ['F5', 1, null], ['F5', 1.5, 'A4'], ['F5', 0.5, null],
  ['F5', 1, 'C5'], ['E5', 1, null], ['E5', 1, 'G4'], ['E5', 0.5, null], ['E5', 0.5, null],
  ['E5', 1, 'D5'], ['D5', 1, null], ['D5', 1, 'Fs4'], ['E5', 1, null],
  ['D5', 2, 'G4'], ['G5', 2, 'B4'],

  ['E5', 1, 'C5'], ['E5', 1, null], ['E5', 2, 'G4'],
  ['E5', 1, 'C5'], ['E5', 1, null], ['E5', 2, 'G4'],
  ['E5', 1, 'C5'], ['G5', 1, null], ['C5', 1.5, 'E4'], ['D5', 0.5, null], ['E5', 4, 'G4'],
  ['F5', 1, 'D5'], ['F5', 1, null], ['F5', 1.5, 'A4'], ['F5', 0.5, null],
  ['F5', 1, 'C5'], ['E5', 1, null], ['E5', 1, 'G4'], ['E5', 0.5, null], ['E5', 0.5, null],
  ['G5', 1, 'B4'], ['G5', 1, null], ['F5', 1, 'D5'], ['D5', 1, null],
  ['C5', 4, 'E4'],

  // We Wish You a Merry Christmas
  ['D5', 1, 'G4'],
  ['G5', 1, 'B4'], ['G5', 0.5, null], ['A5', 0.5, null], ['G5', 0.5, null], ['Fs4', 0.5, null],
  ['E5', 1, 'C5'], ['E5', 1, null], ['E5', 1, 'G4'],
  ['A5', 1, 'C5'], ['A5', 0.5, null], ['B4', 0.5, null], ['A5', 0.5, null], ['G5', 0.5, null],
  ['Fs4', 1, 'D4'], ['D5', 1, null], ['D5', 1, 'A4'],
  ['B4', 1, 'G4'], ['B4', 0.5, null], ['C5', 0.5, null], ['B4', 0.5, null], ['A4', 0.5, null],
  ['G4', 1, 'E4'], ['E5', 1, null], ['D5', 0.5, 'B4'], ['D5', 0.5, null],
  ['E5', 1, 'C5'], ['A5', 1, 'D5'], ['Fs4', 1, 'D4'],
  ['G4', 3, 'B4']
];

function reflectAudioState() {
  if (!muteButton) return;
  muteButton.dataset.playing = String(timer !== undefined);
  muteButton.setAttribute('aria-pressed', String(muted));
  const label = muted || !requested ? '播放圣诞音乐' : '静音';
  muteButton.setAttribute('aria-label', label);
  muteButton.title = label;
}

export function unlockAudioSync() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    if (!context) {
      context = new AudioContextClass();
      output = context.createGain();
      output.gain.value = muted ? 0 : 1;
      output.connect(context.destination);
    }
    if (context.state !== 'running' && !wake) {
      const active = context;
      wake = active.resume().then(() => active === context && active.state === 'running', () => false)
        .finally(() => { if (active === context) wake = undefined; });
    }
    return true;
  } catch {
    return false;
  }
}

async function audioReady() {
  if (!unlockAudioSync()) return false;
  return context.state === 'running' || await wake;
}

function tone(frequency, start, duration, volume, type = 'sine', music = false) {
  const voice = context.createOscillator();
  const envelope = context.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(frequency, start);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  voice.connect(envelope);
  envelope.connect(output);
  if (music) musicVoices.add(voice);
  voice.addEventListener('ended', () => {
    musicVoices.delete(voice);
    voice.disconnect();
    envelope.disconnect();
  }, { once: true });
  voice.start(start);
  voice.stop(start + duration + 0.02);
}

function schedule() {
  if (context.state !== 'running') return;
  if (nextNote < context.currentTime) nextNote = context.currentTime + 0.04;
  while (nextNote < context.currentTime + 0.28) {
    const [melody, beats, harmony] = MELODY[index];
    const duration = beats * BEAT;
    tone(NOTES[melody], nextNote, Math.min(duration * 1.15, 1.3), 0.055, 'triangle', true);
    tone(NOTES[melody] * 2, nextNote, Math.min(duration * 0.55, 0.45), 0.012, 'sine', true);
    if (harmony) tone(NOTES[harmony], nextNote, Math.min(duration * 1.4, 1.5), 0.026, 'sine', true);
    nextNote += duration;
    index = (index + 1) % MELODY.length;
  }
}

function stopMusic() {
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
  for (const voice of musicVoices) voice.stop();
  musicVoices.clear();
  reflectAudioState();
}

export async function startMusicIfAllowed() {
  if (muted) return false;
  requested = true;
  if (!(await audioReady())) {
    requested = false;
    reflectAudioState();
    return false;
  }
  if (muted || !requested || document.hidden) return false;
  if (timer === undefined) {
    nextNote = context.currentTime + 0.04;
    schedule();
    timer = window.setInterval(schedule, 100);
  }
  reflectAudioState();
  return true;
}

export function bindMuteButton(button, signal) {
  if (!window.AudioContext && !window.webkitAudioContext) return;
  muted = false;
  muteButton = button;
  button.hidden = false;
  reflectAudioState();
  button.addEventListener('click', () => {
    muted = requested && !muted;
    if (output) output.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.018);
    if (muted) {
      requested = false;
      stopMusic();
    } else {
      void startMusicIfAllowed();
    }
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMusic();
    else if (requested) void startMusicIfAllowed();
  }, { signal });
  signal.addEventListener('abort', () => {
    requested = false;
    muted = true;
    stopMusic();
    muteButton = undefined;
    output?.disconnect();
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    context = output = wake = undefined;
  }, { once: true });
}

export async function playBell() {
  if (muted || !(await audioReady()) || muted) return;
  const start = context.currentTime;
  tone(1046.5, start, 0.65, 0.16);
  tone(2180, start, 0.32, 0.075);
  tone(3140, start, 0.19, 0.035);
}

export async function playGiftChord() {
  if (muted || !(await audioReady()) || muted) return;
  const start = context.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => {
    tone(frequency, start + i * 0.075, 0.58, 0.11);
  });
}

export async function playStockingSparkle() {
  if (muted || !(await audioReady()) || muted) return;
  const start = context.currentTime;
  [1318.51, 1567.98, 2093].forEach((frequency, i) => {
    tone(frequency, start + i * 0.048, 0.22, 0.051);
  });
}
