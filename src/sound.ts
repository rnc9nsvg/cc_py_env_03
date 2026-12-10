import { CONFIG } from './config';

/**
 * 音。Web Audio で、その場で作る（音のファイルは使わない）。
 * ブラウザのきまりで、画面に一度さわるまでは鳴らない（unlock を、さわったときに呼ぶ）。
 * iPhone はマナーモードのあいだは鳴らない（iPhone のきまりどおり）。
 * 「音」ボタンで消せる（ブラウザに覚えておく）
 */

export type SoundName = 'put' | 'floor' | 'bin' | 'drop' | 'fold' | 'leaf' | 'dish' | 'wipe' | 'purr';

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
/** さわったときに鳴らせるように頼んで、まだ返事が来ていない（そのあいだに鳴らす音は、鳴らせるようになったら鳴る） */
let resuming = false;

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

/**
 * 画面にさわったときに呼ぶ。音を鳴らせるようにする。
 * iPhone の Safari が「さわった」と認めるのは touchend・click などなので、いろいろなイベントから呼ぶ。
 * 画面を消したりアプリを切り替えたりすると、iPhone では止まる（interrupted）ので、そのたびに戻す
 */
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
  if (ctx.state === 'running' || ctx.state === 'closed') return;
  resuming = true;
  ctx
    .resume()
    .catch(() => undefined)
    .finally(() => {
      resuming = false;
    });
}

/** delaySec 秒あとに鳴らす */
export function play(name: SoundName, delaySec = 0): void {
  // 鳴らせるように頼んだばかりのときも、予約しておく（さわった1回目から鳴るように）
  if (!on || !ctx || !master || (ctx.state !== 'running' && !resuming)) return;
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
    case 'drop':
      // ポトッ：小さい、少し高めの床の音
      tone('sine', p.freq, p.freq * 0.6, p.gain, dur);
      hiss('lowpass', 1200, 0.7, p.gain * 0.4, dur * 0.6, 0.004);
      break;
    case 'fold':
      // ファサッ：布がこすれる、ゆっくり立ち上がるザッを2回（2回目は低く、短く）
      hiss('bandpass', p.freq, 0.8, p.gain, dur * 0.6, 0.03);
      hiss('bandpass', p.freq * 0.55, 0.9, p.gain * 0.7, dur * 0.45, 0.02, t + dur * 0.5);
      break;
    case 'leaf':
      // カサッ：乾いた葉っぱの、短く細かいザッを3回（だんだん小さく）と、袋の底のやわらかい音
      hiss('bandpass', p.freq, 1.6, p.gain, dur * 0.35, 0.002);
      hiss('bandpass', p.freq * 1.3, 1.8, p.gain * 0.75, dur * 0.3, 0.002, t + dur * 0.22);
      hiss('bandpass', p.freq * 0.85, 1.6, p.gain * 0.55, dur * 0.35, 0.002, t + dur * 0.45);
      tone('sine', 140, 90, p.gain * 0.35, dur * 0.6);
      break;
    case 'dish':
      // カチャッ：瀬戸物が当たる、高くて澄んだ音（倍音どうしが整数倍でない、短い響き）を2回（2回目は小さく）と、当たった瞬間のカチッ
      for (const [k, at, g] of [
        [1, t, 1],
        [1.08, t + dur * 0.28, 0.5],
      ] as const) {
        tone('sine', p.freq * k, p.freq * k * 0.98, p.gain * g, dur * 0.9, at);
        tone('sine', p.freq * k * 2.76, p.freq * k * 2.7, p.gain * g * 0.45, dur * 0.5, at);
        tone('triangle', p.freq * k * 1.52, p.freq * k * 1.5, p.gain * g * 0.3, dur * 0.35, at);
        hiss('highpass', 5000, 0.7, p.gain * g * 0.5, 0.012, 0.001, at);
      }
      break;
    case 'purr': {
      // ゴロゴロ：こもった低いザッを、1秒に rate 回ふるわせる（ふくらんでから、だんだん消える）
      if (!noise) break;
      const src = c.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = p.freq;
      f.Q.value = 0.8;
      // ふるわせる：音の大きさを 0〜1 のあいだで、1秒に rate 回ゆらす
      const am = c.createGain();
      am.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = CONFIG.sound.purr.rate;
      const depth = c.createGain();
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(am.gain);
      const env = c.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(p.gain, t + dur * 0.25);
      env.gain.setValueAtTime(p.gain, t + dur * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(am).connect(env).connect(out);
      src.start(t);
      lfo.start(t);
      src.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
      break;
    }
    case 'wipe':
      // キュッ：ふきんが床にこすれて止まる、上がっていく短い音（2つ目は少し高く、短く）と、こすれるザッ
      tone('triangle', p.freq, p.freq * 1.7, p.gain, dur * 0.6);
      tone('sine', p.freq * 1.7, p.freq * 2.1, p.gain * 0.6, dur * 0.45, t + dur * 0.5);
      hiss('bandpass', p.freq * 2.5, 1.4, p.gain * 0.35, dur * 0.5, 0.01);
      break;
  }
}
