import { CONFIG } from './config';

/**
 * 音と振動。音は Web Audio で、その場で作る（音のファイルは使わない）。
 * ブラウザのきまりで、画面に一度さわるまでは鳴らない（unlock を、さわったときに呼ぶ）。
 * 「音」ボタンで、音と振動をまとめて消せる（ブラウザに覚えておく）
 */

export type SoundName = 'put' | 'floor' | 'bin' | 'clink' | 'drop';

const KEY = 'katazuke.sound';

function loadOn(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

let on = loadOn();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
/** 最後に「ポトッ」を鳴らす時刻（AudioContext の時刻、秒） */
let lastDrop = -Infinity;

export function isSoundOn(): boolean {
  return on;
}

export function setSoundOn(next: boolean): void {
  on = next;
  try {
    window.localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch {
    // 覚えておけなくても、このページを開いているあいだは効く
  }
  if (next) unlock();
}

/** 画面にさわったときに呼ぶ。音を鳴らせるようにする */
export function unlock(): void {
  if (!on) return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    master = ctx.createGain();
    master.connect(ctx.destination);
    // ザッという音のもと（白いノイズ、0.5秒）
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
}

/** 振動（対応しているスマホだけ。iPhone の Safari は対応していない） */
export function buzz(ms: number): void {
  if (!on || ms <= 0) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // 振動できなくても、遊ぶのには困らない
  }
}

/** delaySec 秒あとに鳴らす */
export function play(name: SoundName, delaySec = 0): void {
  if (!on || !ctx || !master || ctx.state !== 'running') return;
  const t = ctx.currentTime + Math.max(0, delaySec);
  const S = CONFIG.sound;
  if (name === 'drop') {
    if (t - lastDrop < S.dropGapMs / 1000) return;
    lastDrop = t;
  }
  master.gain.value = S.volume;
  makeSound(ctx, master, noiseBuf, name, t);
}

/** 音を作って、out につなぐ（テストで OfflineAudioContext に鳴らせるように分けてある） */
export function makeSound(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer | null, name: SoundName, t: number): void {
  const p = CONFIG.sound[name];
  const dur = p.ms / 1000;

  /** 高さ f0 → f1 に下がる音（type の波）。gain で始まって、dur で消える */
  const tone = (type: OscillatorType, f0: number, f1: number, gain: number, len: number, at = t) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + len + 0.02);
  };

  /** ザッという音を、freq あたりだけ通して鳴らす */
  const hiss = (type: BiquadFilterType, freq: number, q: number, gain: number, len: number, attack = 0.003, at = t) => {
    if (!noise) return;
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f).connect(g).connect(out);
    src.start(at);
    src.stop(at + len + 0.02);
  };

  switch (name) {
    case 'put':
      // コトッ：木をたたいた短い音と、カチッという当たりの音
      tone('triangle', p.freq, p.freq * 0.72, p.gain, dur);
      tone('sine', p.freq * 2.4, p.freq * 2, p.gain * 0.25, dur * 0.5);
      hiss('bandpass', 2400, 1.2, p.gain * 0.5, 0.018);
      break;
    case 'floor':
      // ポフ：低い音と、こもったザッ
      tone('sine', p.freq, p.freq * 0.6, p.gain, dur);
      hiss('lowpass', 700, 0.7, p.gain * 0.6, dur * 0.8, 0.006);
      break;
    case 'bin':
      // ポスッ：少しふくらんでから消えるザッと、底に当たる低い音
      hiss('bandpass', p.freq, 0.9, p.gain, dur, 0.012);
      tone('sine', 120, 80, p.gain * 0.6, dur * 0.8);
      break;
    case 'clink':
      // カラン：高い2つの音を、少しずらして2回
      tone('sine', p.freq, p.freq * 0.98, p.gain, dur);
      tone('sine', p.freq * 2.76, p.freq * 2.7, p.gain * 0.5, dur * 0.6);
      tone('sine', p.freq * 1.19, p.freq * 1.17, p.gain * 0.6, dur * 0.7, t + 0.07);
      break;
    case 'drop':
      // ポトッ：小さい、少し高めの床の音
      tone('sine', p.freq, p.freq * 0.6, p.gain, dur);
      hiss('lowpass', 1200, 0.7, p.gain * 0.4, dur * 0.6, 0.004);
      break;
  }
}
