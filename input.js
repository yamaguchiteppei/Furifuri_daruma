// カメラ → 認識 → プレイヤー操作(位置・傾き・振り・ボタン) への変換
'use strict';
// ゲームの時計。タブが裏にある間は止めて、もどったときに続きから始める
let away = 0, hidAt = 0;
const now = () => (hidAt || performance.now() / 1000) - away;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const LAG = .07; // カメラの映像がとどくまでの遅れ(秒)。判定のときに差し引く

class Pad {
  constructor(id) {
    this.id = id; this.S = 0; this.last = -9; this.lt = 0; this.armed = true; this.lastSwing = -9;
    this.tx = this.ty = this.x = this.y = 0; this.ta = this.ang = 0; this.spd = 0; this.vx = this.vy = 0;
    this.btn = false; this.n = 0; this.fixed = false; this.pendingLost = false; this.mode = '';
    this.onSwing = this.onTap = null;
  }
  get on() { return now() - this.last < .5; }
  recenter() { this.cx = this.X; this.cy = this.Y; }

  // s: 認識結果 {x,y,size,angle,btn,mode} か null。カメラに向かう人から見て右が+x、上が+y
  feed(s, t) {
    if (!s) {
      // 振った勢いで画面が見えなくなったときも、振ったことにする
      if (!this.pendingLost && this.armed && this.spd > 5 && t - this.lt < .2) { this.swing(t); this.spd = 0; }
      this.pendingLost = true; return;
    }
    const X = 1 - s.x, Y = -s.y;
    if (!this.S || t - this.last > 1.2 || t < this.last) { this.S = s.size; this.X = X; this.Y = Y; this.recenter(); this.n = 0; this.spd = 0; this.lt = t; }
    if (s.mode === 'mark') { this.S += (s.size - this.S) * .12; this.ta = -s.angle; this.setBtn(s.btn); }
    const dt = t - this.lt;
    if (dt > 0 && dt < .2) {
      const vx = (X - this.X) / this.S / dt, vy = (Y - this.Y) / this.S / dt;
      if (vx * this.vx + vy * this.vy < 0 && this.spd > 3) this.armed = true;
      this.vx = vx; this.vy = vy; this.spd = Math.hypot(vx, vy);
      if (this.spd < 5) this.armed = true;
      // 模様と色とで読み方が切りかわった瞬間は位置が少しとぶので、本当に速いときだけ振りとみなす。
      // 色で追っている間は位置がゆれやすいので、少しきびしく見る
      const need = s.mode !== this.mode ? 24 : s.mode === 'color' ? 12 : 9;
      if (this.spd > need && this.armed && t - this.lastSwing > .13) this.swing(t);
    } else if (dt >= .2) { this.spd = 0; this.vx = this.vy = 0; }
    this.X = X; this.Y = Y; this.lt = t; this.last = t; this.mode = s.mode; this.pendingLost = false; this.n++;
    // 画面の端より先へ動かしたら、基準の位置もいっしょにずらす
    const RX = this.S * 4.5, RY = this.S * 3.2;
    if (!this.fixed) {
      this.cx = clamp(this.cx, X - RX * 1.08, X + RX * 1.08); this.cy = clamp(this.cy, Y - RY * 1.08, Y + RY * 1.08);
    }
    const a = clamp(.3 + this.spd * .1, 0, 1);
    this.tx += (clamp((X - this.cx) / RX, -1, 1) - this.tx) * a;
    this.ty += (clamp((Y - this.cy) / RY, -1, 1) - this.ty) * a;
  }
  setBtn(b) { if (b && !this.btn) { this.btn = true; this.onTap && this.onTap(this.id); } this.btn = b; }
  swing(t) { this.armed = false; this.lastSwing = t; this.onSwing && this.onSwing(this.id, { t: this.fixed ? t : t - LAG, dx: this.vx, dy: this.vy, spd: this.spd }); }
  update(dt) {
    const k = 1 - Math.exp(-dt * 24); this.x += (this.tx - this.x) * k; this.y += (this.ty - this.y) * k;
    const d = Math.atan2(Math.sin(this.ta - this.ang), Math.cos(this.ta - this.ang)); this.ang += d * k;
  }
}

class Eye {
  constructor(pads) {
    this.pads = pads; this.res = [null, null, null, null]; this.busy = false; this.W = 960; this.ms = []; this.live = false;
    this.cv = document.createElement('canvas'); this.cx = this.cv.getContext('2d', { willReadFrequently: true });
    this.view = document.createElement('canvas'); this.view.id = 'view'; this.view.width = 640; this.view.height = 360; this.vx = this.view.getContext('2d');
  }
  async start(video) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NoApi' });
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' } });
    stream.getVideoTracks()[0].onended = () => { this.live = false; this.busy = false; this.onLost && this.onLost(); };
    this.vt = -1; this.busy = false; if (this.worker) this.worker.terminate(); this.worker = null;
    this.video = video; this.stream = stream; video.srcObject = stream; await video.play();
    try {
      this.worker = new Worker('vision.js');
      this.worker.onmessage = e => this.done(e.data);
      this.worker.onerror = () => { this.worker = null; this.busy = false; this.local = new Vision(); };
    } catch (e) { this.worker = null; }
    if (!this.worker) this.local = new Vision(); // ファイルを直接開いたときなど、Workerが使えない場合
    this.live = true;
    const tick = () => { if (!this.live) return; this.grab(); video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); };
    tick();
  }
  grab() {
    const v = this.video;
    if (this.busy || !v.videoWidth || v.currentTime === this.vt) return;
    this.vt = v.currentTime;
    const w = Math.min(this.W, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; this.view.height = Math.round(640 * h / w); }
    const t = now();
    this.cx.drawImage(v, 0, 0, w, h);
    const px = this.cx.getImageData(0, 0, w, h);
    this.busy = true;
    if (this.worker) this.worker.postMessage({ buf: px.data.buffer, w, h, t }, [px.data.buffer]);
    else { const s = performance.now(), pads = this.local.process(px.data, w, h, t); this.done({ pads, t, ms: performance.now() - s }); }
  }
  done({ pads, t, ms }) {
    this.busy = false; this.res = pads;
    pads.forEach((s, i) => this.pads[i].feed(s, t));
    this.ms.push(ms);
    if (this.ms.length === 45) { // PCの速さに合わせて認識の細かさをかえる
      const m = this.ms.sort((a, b) => a - b)[22]; this.ms = [];
      if (m > 26 && this.W > 640) { this.W = this.W === 1280 ? 960 : 640; this.fixedW = true; }
      else if (m < 9 && this.W < 1280 && !this.fixedW && this.video.videoWidth >= 1280) this.W = 1280;
    }
    this.paint();
  }
  // 確認用の映像(鏡うつし)に、見つけたスマホの枠を重ねる
  paint() {
    const c = this.vx, W = this.view.width, H = this.view.height;
    if (!this.view.isConnected) return;
    c.save(); c.translate(W, 0); c.scale(-1, 1); c.drawImage(this.cv, 0, 0, W, H); c.restore();
    c.font = '400 26px "Dela Gothic One",sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round';
    this.res.forEach((s, i) => {
      if (!s) return;
      const x = (1 - s.x) * W, y = s.y * W, r = s.size * W;
      c.strokeStyle = CSSCOL[i]; c.lineWidth = 6; c.beginPath();
      if (s.corners) { s.corners.forEach((p, k) => c[k ? 'lineTo' : 'moveTo']((1 - p[0]) * W, p[1] * W)); c.closePath(); } else c.arc(x, y, r, 0, 7);
      c.stroke(); c.lineWidth = 7; c.strokeStyle = '#fff'; c.fillStyle = CSSCOL[i];
      c.strokeText(i + 1 + 'P', x, y - r * 1.5 - 4); c.fillText(i + 1 + 'P', x, y - r * 1.5 - 4);
    });
  }
}
const CSSCOL = ['#e61e1e', '#145af0', '#12a63d', '#f5b800'];

// ---- 効果音と音楽(すべてその場で合成) ----
const Snd = {
  start() {
    if (this.ac) { this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ac = new AC(); this.out = this.ac.createDynamicsCompressor(); this.out.connect(this.ac.destination);
    this.bgm = this.ac.createGain(); this.bgm.gain.value = .5; this.bgm.connect(this.out);
    const n = this.ac.sampleRate; this.noise = this.ac.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.step = 0; this.nt = this.ac.currentTime + .1; setInterval(() => this.seq(), 60);
  },
  tone(f, d, v, type = 'sine', f2 = f, at = 0, dst) {
    if (!this.ac) return; const t = Math.max(this.ac.currentTime, at), o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(dst || this.out); o.start(t); o.stop(t + d + .02);
  },
  hiss(d, v, f, q = 1, at = 0, dst) {
    if (!this.ac) return; const t = Math.max(this.ac.currentTime, at), s = this.ac.createBufferSource(), b = this.ac.createBiquadFilter(), g = this.ac.createGain();
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    s.connect(b).connect(g).connect(dst || this.out); s.start(t, Math.random() * .5, d + .02);
  },
  taiko(v = .7, at = 0, dst) { this.tone(150, .32, v, 'sine', 52, at, dst); this.hiss(.05, v * .5, 900, 1, at, dst); },
  clack(p = 0) { this.tone(1150 + p * 350, .09, .35, 'triangle', 800); this.hiss(.05, .5, 2600, 2); },
  pound() { this.taiko(.9); this.hiss(.12, .35, 420, 1.5); },
  swish(v = .16) { this.hiss(.16, v, 1500, .8); },
  coin() { this.tone(1320, .09, .16, 'square', 1320); this.tone(1760, .22, .14, 'square', 1760, this.ac ? this.ac.currentTime + .07 : 0); },
  good() { [784, 988, 1175].forEach((f, i) => this.tone(f, .2, .14, 'triangle', f, this.ac ? this.ac.currentTime + i * .06 : 0)); },
  bad() { this.tone(260, .4, .25, 'sawtooth', 90); },
  tick() { this.tone(880, .08, .15, 'triangle'); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { this.tone(f, .3, .18, 'triangle', f, this.ac ? this.ac.currentTime + i * .13 : 0); this.taiko(.4, this.ac ? this.ac.currentTime + i * .13 : 0); }); },
  hush(h) { if (this.ac) h ? this.ac.suspend() : this.ac.resume(); },
  tempo: 1,
  seq() {
    if (!this.ac) return;
    const SC = [293.7, 329.6, 392, 440, 493.9, 587.3, 659.3, 784], A = [5, -1, 4, 3, 2, -1, 3, -1, 4, 3, 2, 1, 2, -1, -1, -1, 5, -1, 6, 5, 7, -1, 5, -1, 4, 5, 3, 2, 3, -1, -1, -1];
    if (this.nt < this.ac.currentTime - .5) this.nt = this.ac.currentTime + .05;
    while (this.nt < this.ac.currentTime + .15) {
      const s = this.step++ % 64, m = A[s % 32];
      if (m >= 0) { const f = SC[m] * (s >= 32 && s % 8 === 0 ? 2 : 1); this.tone(f, .5, .13, 'triangle', f, this.nt, this.bgm); this.tone(f * 2.003, .22, .04, 'square', f * 2.003, this.nt, this.bgm); }
      if (s % 8 === 0) this.tone(SC[[0, 2, 3, 1][(s >> 3) % 4]] / 2, .7, .16, 'triangle', SC[[0, 2, 3, 1][(s >> 3) % 4]] / 2, this.nt, this.bgm);
      if (s % 8 === 0 || s % 16 === 11) this.taiko(.3, this.nt, this.bgm);
      if (s % 4 === 2) this.hiss(.04, .1, 5200, 2, this.nt, this.bgm);
      this.nt += .155 / this.tempo;
    }
  }
};
