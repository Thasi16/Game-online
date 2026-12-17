/**
 * Âm thanh đi quân, tạo bằng Web Audio (không cần tệp âm thanh).
 * Trình duyệt chỉ cho phát tiếng sau khi người dùng đã bấm vào trang ít nhất một lần.
 */
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../engine';

export type SoundKind = 'move' | 'capture' | 'check' | 'end';

const MUTE_KEY = 'co-tuong:tat-tieng';
let ctx: AudioContext | null = null;
let muted = readMuted();
const listeners = new Set<(m: boolean) => void>();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function audio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// Mở khoá âm thanh ở lần bấm đầu tiên để nước đi của đối thủ (online) cũng có tiếng.
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (!muted) audio();
    removeEventListener('pointerdown', unlock);
    removeEventListener('keydown', unlock);
  };
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);
}

/** Tiếng "cộc" gỗ: một nhịp nhiễu ngắn qua bộ lọc cộng một âm trầm. */
function knock(a: AudioContext, at: number, freq: number, gain: number) {
  const len = Math.floor(a.sampleRate * 0.08);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq * 2.5;
  bp.Q.value = 1.2;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(a.destination);
  src.start(at);

  const osc = a.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, at + 0.1);
  const og = a.createGain();
  og.gain.setValueAtTime(gain * 0.6, at);
  og.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
  osc.connect(og).connect(a.destination);
  osc.start(at);
  osc.stop(at + 0.13);
}

function tone(a: AudioContext, at: number, freq: number, dur: number, gain: number) {
  const osc = a.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(a.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export function playSound(kind: SoundKind): void {
  if (muted) return;
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (kind) {
    case 'move':
      knock(a, t, 180, 0.9);
      break;
    case 'capture':
      knock(a, t, 160, 1);
      knock(a, t + 0.07, 230, 0.8);
      break;
    case 'check':
      knock(a, t, 180, 0.9);
      tone(a, t + 0.05, 880, 0.18, 0.25);
      tone(a, t + 0.2, 880, 0.22, 0.25);
      break;
    case 'end':
      tone(a, t, 523, 0.25, 0.25);
      tone(a, t + 0.18, 659, 0.25, 0.25);
      tone(a, t + 0.36, 784, 0.45, 0.25);
      break;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    // bỏ qua
  }
  listeners.forEach((f) => f(m));
}

export function useMuted(): [boolean, (m: boolean) => void] {
  const [m, setM] = useState(muted);
  useEffect(() => {
    listeners.add(setM);
    return () => void listeners.delete(setM);
  }, []);
  return [m, setMuted];
}

/** Tóm tắt ván cờ đủ để chọn tiếng: số nửa nước, đã hết ván chưa, nước cuối có chiếu / ăn quân không. */
export interface SoundInfo {
  plies: number;
  over: boolean;
  lastCheck: boolean;
  lastCapture: boolean;
}

/**
 * Phát tiếng khi ván cờ có nước mới hoặc vừa kết thúc.
 * Không phát lúc mới mở trang, khi đi lại (số nước giảm) hay khi bắt đầu ván mới.
 */
export function useMoveSounds(info: SoundInfo | null): void {
  const prev = useRef<{ plies: number; over: boolean } | null>(null);
  const { plies = 0, over = false, lastCheck = false, lastCapture = false } = info ?? {};
  const has = info !== null;
  useEffect(() => {
    if (!has) return;
    const p = prev.current;
    prev.current = { plies, over };
    if (!p) return;
    if (over && !p.over) return playSound('end');
    if (plies === p.plies + 1) playSound(lastCheck ? 'check' : lastCapture ? 'capture' : 'move');
  }, [has, plies, over, lastCheck, lastCapture]);
}

/** Tiếng cho ván cờ tướng. */
export function useGameSounds(game: GameState | null): void {
  const last = game?.history[game.history.length - 1];
  useMoveSounds(
    game ? { plies: game.history.length, over: !!game.result, lastCheck: !!last?.check, lastCapture: !!last?.captured } : null,
  );
}
