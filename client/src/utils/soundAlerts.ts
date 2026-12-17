const SOUND_MUTED_KEY = 'smart_dine_sound_muted';

let audioContext: AudioContext | null = null;
let unlockListenersAttached = false;
const muteSubscribers = new Set<() => void>();

function readMutedState() {
  try {
    return localStorage.getItem(SOUND_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export let isMuted = readMutedState();

function getAudioContext() {
  if (typeof window === 'undefined' || !window.AudioContext) return null;
  audioContext ??= new window.AudioContext();
  return audioContext;
}

export async function unlockAudio() {
  const context = getAudioContext();
  if (context?.state === 'suspended') {
    try {
      await context.resume();
    } catch (error) {
      console.warn('Unable to unlock audio playback:', error);
    }
  }
}

function attachFirstInteractionUnlock() {
  if (typeof window === 'undefined' || unlockListenersAttached) return;
  unlockListenersAttached = true;
  const unlockOnce = () => {
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
    void unlockAudio();
  };
  window.addEventListener('pointerdown', unlockOnce, { once: true });
  window.addEventListener('keydown', unlockOnce, { once: true });
}

function subscribeToMute(callback: () => void) {
  muteSubscribers.add(callback);
  return () => muteSubscribers.delete(callback);
}

export function getIsMuted() {
  return isMuted;
}

export function subscribeToMuteChanges(callback: () => void) {
  return subscribeToMute(callback);
}

export function toggleMute() {
  isMuted = !isMuted;
  try {
    localStorage.setItem(SOUND_MUTED_KEY, String(isMuted));
  } catch (error) {
    console.warn('Unable to persist sound preference:', error);
  }
  muteSubscribers.forEach(callback => callback());
  return isMuted;
}

function playTone(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  volume: number,
  waveform: OscillatorType = 'sine'
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration);
}

function playNotes(notes: Array<{ frequency: number; offset: number; duration?: number; volume?: number; waveform?: OscillatorType }>) {
  if (isMuted) return;
  const context = getAudioContext();
  if (!context) return;
  if (context.state === 'suspended') void unlockAudio();
  const startAt = context.currentTime + 0.015;
  for (const note of notes) {
    playTone(
      context,
      note.frequency,
      startAt + note.offset,
      note.duration ?? 0.24,
      note.volume ?? 0.055,
      note.waveform ?? 'sine'
    );
  }
}

attachFirstInteractionUnlock();

export function playNewOrderBell() {
  playNotes([
    { frequency: 1318.51, offset: 0, duration: 0.2, volume: 0.055 },
    { frequency: 1760, offset: 0.015, duration: 0.18, volume: 0.025, waveform: 'triangle' },
    { frequency: 1318.51, offset: 0.27, duration: 0.2, volume: 0.055 },
    { frequency: 1760, offset: 0.285, duration: 0.18, volume: 0.025, waveform: 'triangle' }
  ]);
}

export function playWaiterCallChime(type: string) {
  const isBillRequest = type.trim().toLowerCase() === 'request bill';
  const frequencies = isBillRequest ? [987.77, 783.99, 987.77] : [659.25, 880];
  playNotes(frequencies.map((frequency, index) => ({
    frequency,
    offset: index * (isBillRequest ? 0.17 : 0.24),
    duration: 0.22,
    volume: isBillRequest ? 0.065 : 0.05,
    waveform: 'sine' as OscillatorType
  })));
}

export function playOrderReadyChime() {
  playNotes([
    { frequency: 523.25, offset: 0, duration: 0.34, volume: 0.045 },
    { frequency: 659.25, offset: 0.16, duration: 0.34, volume: 0.05 },
    { frequency: 783.99, offset: 0.32, duration: 0.46, volume: 0.055 }
  ]);
}
