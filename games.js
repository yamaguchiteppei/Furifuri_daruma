// 3つの種目。どれも {update, swing, tap, plate, ranking, done, dispose} を持つ
'use strict';
const V = (x, y, z) => new T3.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];

class Game {
  constructor(ctx) { // ctx: {world, dar(だるま4体), pads, human[4], pop(文字)}
    Object.assign(this, ctx); this.g = new T3.Group(); this.world.scene.add(this.g); this.done = false; this.t0 = 0; this.time = 0;
    this.dar.forEach((d, i) => { d.reset(); d.label(this.human[i] ? i + 1 + 'P' : 'CPU'); });
  }
  dispose() { this.world.scene.remove(this.g); junk(this.g); this.dar.forEach(d => d.reset()); }
  swing() {} tap() {}
  rankBy(score) { const s = [0, 1, 2, 3].map(score); return s.map(v => 1 + s.filter(w => w > v).length); }
}

// ---- 羽根つき: 羽根が手もとに来る瞬間に振る ----
class Hane extends Game {
  constructor(c) {
    super(c); this.miss = [0, 0, 0, 0]; this.outN = [0, 0, 0, 0]; this.outs = 0; this.T = 2; this.anim = [0, 0, 0, 0]; this.cpuA = [0, 0, 0, 0];
    this.pos = [V(-5.3, 0, .9), V(-1.9, 0, -1.3), V(1.9, 0, -1.3), V(5.3, 0, .9)];
    this.dar.forEach((d, i) => { d.g.position.copy(this.pos[i]).setY(this.world.floor); d.g.rotation.y = -this.pos[i].x * .07; d.hold(Tools.hagoita(COL[i])); });
    this.sh = Tools.hane(); this.g.add(this.sh); this.sh.position.set(0, 7, 1);
    this.ring = new T3.Mesh(new T3.TorusGeometry(1, .07, 10, 40), new T3.MeshBasicMaterial({ transparent: true })); this.goal = new T3.Mesh(new T3.TorusGeometry(.62, .05, 10, 40), new T3.MeshBasicMaterial({ color: 0xffffff })); this.g.add(this.ring, this.goal);
    this.world.view([0, 5.2, 14.5], [0, 2.5, 0]); this.state = 'wait'; this.next = 0;
  }
  hp(i) { return V(this.pos[i].x * .9 + .75, 2.55, this.pos[i].z + 1.25); }
  alive() { return [0, 1, 2, 3].filter(i => this.miss[i] < 3); }
  begin(t) { this.b0 = t; this.serve(t); }
  sudden() { return this.b0 && now() - this.b0 > 90; } // 長引いたら1ミスで脱落
  serve(t) { const a = this.alive(), h = a.filter(i => this.human[i] && i !== this.lastMiss); this.sh.position.set(0, 7.5, 1.5); this.fly(t, h.length && Math.random() < .7 ? pick(h) : pick(a), Math.max(this.T, 1.5)); }
  fly(t, to, T) { this.state = 'fly'; this.to = to; this.from = this.sh.position.clone(); this.t1 = t; if (this.sudden()) T *= .85; this.arr = t + T; this.FT = T; this.h = 1.6 + T * 1.1; this.cpuHit = Math.random() > .05 + .5 * clamp((1.25 - T) / .6, 0, 1); this.cpuAt = this.arr + rnd(-.12, .12); }
  swing(i, e) { this.anim[i] = 1; Snd.swish(); if (this.state === 'fly' && i === this.to && this.miss[i] < 3) { const d = e.t - this.arr; if (Math.abs(d) < .36) this.hit(i, d, e.dx, this.pads[i].btn); else if (d < 0 && d > -.75) this.pop(L('はやい！', 'Too soon!'), this.hp(i), CSSCOL[i]); } }
  hit(i, d, dx, smash) {
    const perf = Math.abs(d) < .14, a = this.alive().filter(j => j !== i); if (!a.length) return;
    const side = a.filter(j => dx > 0 ? this.pos[j].x > this.pos[i].x : this.pos[j].x < this.pos[i].x), to = pick(side.length ? side : a);
    this.sh.position.copy(this.hp(i)); this.T = Math.max(.95, this.T * .955); Snd.clack(this.count = ((this.count || 0) + 1) % 4);
    if (this.human[i]) this.pop(smash ? L('スマッシュ！', 'Smash!') : perf ? L('ばっちり！', 'Perfect!') : d < 0 ? L('ちょい早', 'A bit early') : L('ちょい遅', 'A bit late'), this.hp(i), CSSCOL[i]);
    this.world.burst(this.hp(i), perf ? [0xffffff, 0xffd766, COL[i]] : [0xffffff], perf ? 16 : 7, smash ? 7 : 4); if (perf) this.dar[i].feel('joy', .7); if (smash) this.world.shake = .5;
    this.fly(now(), to, Math.max(.72, this.T * (smash ? .74 : perf ? .88 : 1.05)));
  }
  update(dt, t) {
    for (let i = 0; i < 4; i++) {
      const p = this.pads[i], d = this.dar[i]; this.anim[i] = Math.max(0, this.anim[i] - dt * 4);
      if (this.human[i]) d.pose(p.x, p.y, p.ang); else d.pose(Math.sin(t * 1.5 + i) * .25, Math.sin(t * 2 + i) * .2, Math.sin(t + i) * .15);
      const k = this.anim[i]; d.hand.rotation.x = Math.sin(k * Math.PI) * 1.1; d.hand.position.z = .75 + Math.sin(k * Math.PI) * .7;
      if (this.miss[i] >= 3) d.fall = Math.min(1, d.fall + dt * 3);
    }
    if (this.state === 'fly') {
      const k = (t - this.t1) / this.FT, B = this.hp(this.to), s = this.sh.position; s.lerpVectors(this.from, B, Math.min(k, 1)); s.y += this.h * 4 * k * (1 - k); if (k > 1) s.y = Math.max(.3, s.y);
      this.sh.rotation.z = (k - .5) * -.8 * Math.sign(B.x - this.from.x || 1); this.sh.rotation.y += dt * 9; this.sh.rotation.x = k > .5 ? Math.PI * (k - .5) : 0;
      this.ring.visible = this.goal.visible = true; this.ring.position.copy(B); this.goal.position.copy(B); const u = clamp((this.arr - t) / Math.min(1.1, this.FT), 0, 1); this.ring.scale.setScalar(.62 + u * 1.25); this.ring.material.color.copy(hue(COL[this.to])); this.ring.material.opacity = 1 - u * .5; this.goal.material.color.copy(hue(Math.abs(this.arr - t) < .16 ? 0xffe14a : 0xffffff));
      if (!this.human[this.to]) { if (this.cpuHit && t > this.cpuAt) { this.anim[this.to] = 1; this.hit(this.to, t - this.arr, rnd(-1, 1), false); return; } }
      if (t > this.arr + .46) this.fail(t);
    } else { this.ring.visible = this.goal.visible = false; if (this.state === 'drop') { this.sh.position.y = Math.max(.35, this.sh.position.y - dt * 7); if (t > this.next) { const a = this.alive(); if (a.length < 2 || !a.some(i => this.human[i])) this.finish(); else this.serve(t); } } }
  }
  fail(t) {
    const i = this.to, d = this.dar[i]; this.state = 'drop'; this.next = t + 1.5; this.miss[i] = this.sudden() ? 3 : this.miss[i] + 1; this.lastMiss = i; this.T = Math.min(1.9, this.T * 1.28); d.setInk(this.miss[i]); d.feel('ouch', 1.4); Snd.bad(); this.world.shake = .35;
    this.world.burst(V(this.pos[i].x, 2, this.pos[i].z + 1), [0x1a1620], 14, 4, .16);
    if (this.miss[i] >= 3) { this.outN[i] = ++this.outs; this.pop(L('アウト！', 'Out!'), this.hp(i), CSSCOL[i]); } else this.pop(L('墨ぬり！', 'Inked!'), this.hp(i), '#1a1620');
  }
  finish() { this.done = true; }
  plate(i) { return [0, 1, 2].map(k => `<span class="dot${k < 3 - this.miss[i] ? '' : ' x'}"></span>`).join(''); }
  left() { return this.sudden() ? L('サドンデス！1ミスでアウト', 'Sudden death! One miss and you are out') : ''; }
  ranking() { return this.rankBy(i => this.miss[i] < 3 ? 100 - this.miss[i] : this.outN[i]); }
  detail(i) { return this.miss[i] < 3 ? L('ミス' + this.miss[i] + '回', this.miss[i] + (this.miss[i] === 1 ? ' miss' : ' misses')) : L('アウト', 'Out'); }
}
Hane.info = { name: L('羽根つき', 'Hanetsuki'), how: L('輪が重なる瞬間に、スマホをひと振り。振った方向へ羽根が飛びます。3回ミスで脱落、最後まで残れば勝ち。', 'Swing your phone the moment the rings meet. The shuttlecock flies the way you swing. Three misses and you are out. Last one standing wins.'), btn: L('画面を押しながら振るとスマッシュ', 'Hold the screen while you swing to smash') };

// ---- もちつき: 返し手が引っこんだら振りおろす ----
class Mochi extends Game {
  constructor(c) {
    super(c); this.sc = [0, 0, 0, 0]; this.combo = [0, 0, 0, 0]; this.stun = [0, 0, 0, 0]; this.hitC = [-1, -1, -1, -1]; this.slam = [0, 0, 0, 0]; this.sq = [0, 0, 0, 0]; this.N = 24; this.n = -1; this.P = 2.1; this.st = [];
    this.cpuK = this.dar.map(() => rnd(.6, .92));
    this.dar.forEach((d, i) => {
      const x = -5.7 + i * 3.8; d.g.position.set(x + .15, this.world.floor + .75, -1.5); d.g.scale.setScalar(.92); this.g.add(mesh(new T3.CylinderGeometry(1.25, 1.4, .75, 24), mat(0xe8b98a), x + .15, this.world.floor + .375, -1.5)); d.hold(Tools.kine()); d.off.visible = false;
      const s = new T3.Group(); s.position.set(x, this.world.floor, 1.1);
      const usu = new T3.LatheGeometry([[0, 0], [.95, 0], [.8, .35], [.78, .55], [1.12, 1.15], [1.12, 1.3], [.88, 1.3], [.6, .95], [0, .85]].map(p => new T3.Vector2(...p)), 32); s.add(mesh(usu, mat(0xa86a33, .8, { side: T3.DoubleSide })));
      const m = mesh(new T3.SphereGeometry(.72, 28, 18), mat(0xfffdf6, .5), 0, 1.12, 0); m.scale.y = .5; s.add(m);
      const h = new T3.Group(); h.add(mesh(new T3.SphereGeometry(.27, 16, 12), mat(0xffd9b8, .6))); [-.17, 0, .17].forEach(z => h.add(mesh(new T3.SphereGeometry(.1, 10, 8), mat(0xffd9b8, .6), -.26, 0, z))); h.add(mesh(new T3.CylinderGeometry(.25, .33, .7, 16).rotateZ(Math.PI / 2), mat(0x2b5fa8), .55, 0, 0)); s.add(h);
      const ring = new T3.Mesh(new T3.TorusGeometry(1, .06, 8, 44).rotateX(Math.PI / 2), flat(COL[i], { transparent: true })); ring.position.y = 1.36; s.add(ring);
      this.g.add(s); this.st.push({ s, m, h, ring });
    });
    this.world.view([0, 6.3, 13.2], [0, 1.9, 0]);
  }
  begin(t) { this.cs = t; this.n = 0; Snd.tone(620, .1, .2, 'triangle'); this.plan(); }
  plan() { this.cpu = this.dar.map((_, i) => Math.random() < this.cpuK[i] ? .78 + rnd(-.13, .13) : Math.random() < .35 ? rnd(.2, .4) : 9); }
  phase(t) { return (t - this.cs) / this.P; }
  swing(i, e) { if (e.dy < 0 && -e.dy > Math.abs(e.dx) * .6) this.pound(i, this.phase(e.t)); }
  tap(i) { this.pound(i, this.phase(now() - LAG)); }
  pound(i, f) {
    if (this.n < 0 || this.stun[i] > 0) return; let n = this.n; if (f < 0) { f += 1; n--; }
    if (this.hitC[i] === n) return; const s = this.st[i], p = s.s.position.clone().setY(1.7);
    this.slam[i] = 1;
    if (f < .07) return; this.hitC[i] = n; this.sq[i] = 1;
    if (f < .47) { this.stun[i] = 1.1; this.combo[i] = 0; this.sc[i] = Math.max(0, this.sc[i] - 1); this.dar[i].feel('ouch', 1); this.pop(L('いたっ！', 'Ouch!'), p, '#1a1620'); if (this.human[i]) Snd.bad(); s.h.userData.hurt = 1; return; }
    const perf = Math.abs(f - .78) * this.P < .15; this.combo[i] = perf ? this.combo[i] + 1 : 0; this.sc[i] += perf ? (this.combo[i] >= 3 ? 3 : 2) : 1;
    if (this.human[i]) { Snd.pound(); this.world.shake = perf ? .22 : .1; } else Snd.taiko(.18);
    this.pop(perf ? (this.combo[i] >= 3 ? L('ぺったん！+3', 'Pound! +3') : L('ぺったん！', 'Pound!')) : L('ぺた', 'Tap'), p, CSSCOL[i]); if (perf) this.dar[i].feel('joy', .5);
    this.world.burst(p, [0xffffff, 0xfff1d6], perf ? 12 : 5, 3.4, .1);
  }
  update(dt, t) {
    let f = 0;
    if (this.n >= 0) {
      f = this.phase(t);
      for (let i = 0; i < 4; i++) if (!this.human[i] && f > this.cpu[i]) { this.pound(i, this.cpu[i]); this.cpu[i] = 9; }
      if (f >= 1) { this.cs += this.P; this.n++; this.P = Math.max(1.05, this.P * .965); if (this.n > 8 && Math.random() < .3) this.P *= rnd(.88, 1.12); if (this.n >= this.N) { this.done = true; this.n = -1; return; } Snd.tone(620, .1, .2, 'triangle'); this.plan(); f = this.phase(t); }
    }
    const inn = f < .5 ? Math.min(1, Math.min(f / .12, (.5 - f) / .1)) : 0;
    this.st.forEach((s, i) => {
      const d = this.dar[i], p = this.pads[i]; this.stun[i] = Math.max(0, this.stun[i] - dt); this.slam[i] = Math.max(0, this.slam[i] - dt * 4.5); this.sq[i] = Math.max(0, this.sq[i] - dt * 4);
      const g = 1 + Math.min(this.sc[i], 50) * .007; s.m.scale.set(g * (1 + this.sq[i] * .25), .5 * g * (1 - this.sq[i] * .45), g * (1 + this.sq[i] * .25));
      s.h.position.set(.55 + (1 - inn) * 1.1, 1.62 + Math.sin(f * 40) * .07 * inn, .35); s.h.rotation.z = (1 - inn) * -.5;
      const u = clamp((.78 - f) / .5, 0, 1), go = f > .52 && f < .97; s.ring.visible = this.n >= 0 && this.hitC[i] !== this.n; s.ring.scale.setScalar(1.12 + u * .9); s.ring.material.opacity = go ? 1 : .45; s.ring.material.color.copy(hue(go && Math.abs(f - .78) * this.P < .15 ? 0xffe14a : COL[i]));
      const y = this.human[i] ? p.y : clamp(Math.sin((f - .4) * 5), -.4, 1) * .8, k = this.slam[i], down = k > 0 ? Math.sin(Math.min(1, (1 - k) * 2.6 + .35) * Math.PI) : 0;
      const up = 2.1 + y * .5; d.hand.position.set(1.88, up + (.58 - up) * Math.max(0, down) * (k > 0 ? 1 : 0), 2.55); d.hand.rotation.set(0, 0, -.12 - y * .2 + Math.max(0, down) * .1);
      if (this.stun[i] > 0) d.hand.position.x += Math.sin(t * 50) * .06;
    });
  }
  plate(i) { return String(this.sc[i]); }
  left() { return this.n < 0 ? '' : L('あと' + (this.N - this.n) + '回', (this.N - this.n) + ' to go'); }
  ranking() { return this.rankBy(i => this.sc[i]); }
  detail(i) { return this.sc[i] + L('点', this.sc[i] === 1 ? ' pt' : ' pts'); }
}
Mochi.info = { name: L('もちつき', 'Mochi Pounding'), how: L('返し手が引っこんで輪が重なったら、上から下へ振りおろす。手がある間に打つと「いたっ！」', 'When the hand pulls back and the rings meet, swing down. Hit while the hand is still there and... ouch!'), btn: L('画面のタップでも打てます', 'You can also tap the screen to pound') };

// ---- たこあげ: 動かして小判を集める ----
class Kite extends Game {
  constructor(c) {
    super(c); this.sc = [0, 0, 0, 0]; this.L = 50; this.obj = []; this.spin = [0, 0, 0, 0]; this.cool = [0, 0, 0, 0]; this.kv = [0, 1, 2, 3].map(() => V(0, 0, 0)); this.k = []; this.next = 0;
    this.geo = { coin: new T3.CylinderGeometry(.42, .42, .09, 22).rotateX(Math.PI / 2).scale(.8, 1.15, 1), bag: new T3.BoxGeometry(.95, 1.35, .12), cloud: new T3.SphereGeometry(.8, 14, 10) };
    this.mt = { coin: mat(0xf5bd22, .3, { emissive: 0x3a2000 }), cloud: mat(0x4a4560, .95), bolt: flat(0xffe14a), bag: new T3.MeshStandardMaterial({ map: canvasTex(128, 180, x => { x.fillStyle = '#fffaf0'; x.fillRect(0, 0, 128, 180); x.fillStyle = '#d8321f'; x.fillRect(0, 0, 128, 34); x.beginPath(); x.arc(64, 96, 30, 0, 7); x.fill(); x.fillStyle = '#f2b51d'; x.fillRect(0, 140, 128, 14); }), roughness: .6, emissive: 0x1a1010 }) };
    this.dar.forEach((d, i) => {
      const x = -5.4 + i * 3.6; d.g.position.set(x, this.world.floor, 1.5); d.g.rotation.y = Math.PI; d.g.scale.setScalar(.8); d.tag.visible = false;
      const g = Tools.kite(COL[i]); g.position.set(x, 6, 0); this.g.add(g);
      const line = new T3.Line(new T3.BufferGeometry().setFromPoints(Array.from({ length: 13 }, () => V(0, 0, 0))), new T3.LineBasicMaterial({ color: 0xffffff })); line.frustumCulled = false;
      const tails = [-.55, .55].map(a => { const l = new T3.Mesh(new T3.BufferGeometry(), flat(a < 0 ? 0xffffff : COL[i], { side: T3.DoubleSide })); l.geometry.setAttribute('position', new T3.BufferAttribute(new Float32Array(9 * 2 * 3), 3)); const ix = []; for (let k = 0; k < 8; k++) ix.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); l.geometry.setIndex(ix); l.frustumCulled = false; l.userData = { a, p: Array.from({ length: 9 }, (_, k) => V(x, 6 - k * .3, 0)) }; this.g.add(l); return l; });
      this.g.add(line); this.k.push({ g, line, tails, p: V(x, 6, 0), aim: V(x, 6, 0) });
    });
    this.world.view([0, 5.6, 14.5], [0, 5.9, 0]);
  }
  begin(t) { this.s0 = t; this.next = t; }
  add(kind, x, y, z) {
    let m; if (kind === 'cloud') { m = new T3.Group(); [[0, 0, 1], [-.75, -.12, .72], [.8, -.1, .75], [.1, .4, .7]].forEach(([a, b, s]) => { const q = mesh(this.geo.cloud, this.mt.cloud, a, b, 0); q.scale.set(s, s * .8, s * .8); m.add(q); }); const b = new T3.Shape(); [[.1, 0], [-.35, -.75], [-.02, -.7], [-.25, -1.4], [.4, -.5], [.08, -.55], [.35, 0]].forEach((p, i) => b[i ? 'lineTo' : 'moveTo'](...p)); const bm = new T3.Mesh(new T3.ShapeGeometry(b), this.mt.bolt); bm.position.set(0, -.35, .5); m.add(bm); } else m = mesh(this.geo[kind], this.mt[kind]);
    m.traverse(o => { o.castShadow = false; }); m.position.set(x, y, z); this.g.add(m); this.obj.push({ m, kind });
  }
  wave(e) {
    const cx = rnd(-4.5, 4.5), cy = rnd(4.6, 8.4), r = Math.random(), z = -75;
    if (r < .36) { const a = rnd(-.5, .5), b = rnd(-.35, .35); for (let i = 0; i < 6; i++) this.add('coin', clamp(cx + a * i, -6.4, 6.4), clamp(cy + b * i, 3.6, 9.2), z - i * 2.4); }
    else if (r < .66) for (let i = 0; i < 8; i++) this.add('coin', clamp(cx, -4.4, 4.4) + Math.cos(i * .785) * 1.7, clamp(cy, 5.3, 7.7) + Math.sin(i * .785) * 1.7, z);
    else for (let i = 0; i < 7; i++) this.add('coin', Math.sin(i * .9) * 4.6, 6.4 + Math.cos(i * .7) * 1.8, z - i * 2.6);
    if (Math.random() < .3) this.add('bag', rnd(-5.5, 5.5), rnd(4.4, 8.6), z - 9);
    const n = e < 6 ? 0 : e < 24 ? 1 : 2; for (let i = 0; i < n; i++) this.add('cloud', rnd(-6, 6), rnd(4.2, 8.8), z - rnd(3, 14));
  }
  tap(i) {
    const t = now(); if (!this.s0 || this.spin[i] > 0 || t < this.cool[i]) return; this.cool[i] = t + 4; const me = this.k[i].p; this.pop(L('突風！', 'Gust!'), me, CSSCOL[i]); Snd.swish(.5); this.world.burst(me, [0xffffff, 0xdff0ff], 22, 9, .12);
    this.k.forEach((o, j) => { if (j === i) return; const d = o.p.clone().sub(me), l = d.length(); if (l < 4) this.kv[j].addScaledVector(d.normalize(), 16 * (1 - l / 5)); });
  }
  update(dt, t) {
    const e = this.s0 ? t - this.s0 : -1, spd = 24 + clamp(e, 0, 50) * .34;
    if (e >= 0 && t > this.next && e < this.L - 3) { this.wave(e); this.next = t + Math.max(.72, 1.35 - e * .012); }
    if (e > this.L) { this.done = true; return; }
    this.k.forEach((k, i) => {
      if (this.human[i]) k.aim.set(this.pads[i].x * 6.8, 6.5 + this.pads[i].y * 2.9, 0);
      else { let b = null, bd = 99; for (const o of this.obj) { if (o.kind === 'cloud' || o.m.position.z > -2 || o.m.position.z < -34) continue; const q = Math.hypot(o.m.position.x - k.p.x, o.m.position.y - k.p.y) - o.m.position.z * .16; if (q < bd) { bd = q; b = o; } } if (b) k.aim.set(b.m.position.x + Math.sin(t * 1.1 + i * 2) * .75, b.m.position.y + Math.cos(t * 1.4 + i) * .75, 0); else k.aim.set(-4.5 + i * 3 + Math.sin(t + i), 6.5 + Math.cos(t * .8 + i), 0); }
      const old = k.p.x, f = 1 - Math.exp(-dt * (this.human[i] ? 13 : 2.6 + i * .35)); if (this.spin[i] <= 0) { k.p.x += (k.aim.x - k.p.x) * f; k.p.y += (k.aim.y - k.p.y) * f; } else { this.spin[i] -= dt; k.p.y -= dt * 1.2; }
      k.p.addScaledVector(this.kv[i], dt); this.kv[i].multiplyScalar(Math.exp(-dt * 5)); k.p.x = clamp(k.p.x, -7.2, 7.2); k.p.y = clamp(k.p.y, 3.2, 9.8); k.p.z = i * .06;
      k.g.position.copy(k.p); k.g.rotation.set(-.12, 0, this.spin[i] > 0 ? this.spin[i] * 14 : (this.human[i] ? -this.pads[i].ang * .8 : 0) - clamp((k.p.x - old) / Math.max(dt, .001) * .03, -.5, .5));
      const d = this.dar[i]; d.hand.position.set(-.2, 1.9, .95); d.off.position.set(.2, 1.6, .95); d.off.position.z = 1;
      const h = V(d.g.position.x + .1, 1.8, .6), c = h.clone().lerp(k.p, .5); c.y -= .9; const lp = k.line.geometry.attributes.position; new T3.QuadraticBezierCurve3(h, c, k.p.clone().setY(k.p.y - .2)).getPoints(12).forEach((q, j) => lp.setXYZ(j, q.x, q.y, q.z)); lp.needsUpdate = true;
      k.tails.forEach(l => { const P = l.userData.p, A = k.g.localToWorld(V(l.userData.a, -.95, 0)); P[0].copy(A); for (let j = 1; j < 9; j++) { P[j].y -= dt * 3; P[j].x += Math.sin(t * 7 + j * .9 + i) * dt * .5; const v = P[j].clone().sub(P[j - 1]); v.setLength(.27); P[j].copy(P[j - 1]).add(v); } const b = l.geometry.attributes.position; P.forEach((q, j) => { b.setXYZ(j * 2, q.x - .11, q.y, q.z - .05); b.setXYZ(j * 2 + 1, q.x + .11, q.y, q.z - .05); }); b.needsUpdate = true; });
    });
    this.obj = this.obj.filter(o => {
      const p = o.m.position, was = p.z; p.z += spd * dt; if (o.kind !== 'cloud') o.m.rotation.y += dt * 3;
      if (was < .3 && p.z >= -.5) for (const i of [0, 1, 2, 3].sort((a, b) => Math.hypot(p.x - this.k[a].p.x, p.y - this.k[a].p.y) - Math.hypot(p.x - this.k[b].p.x, p.y - this.k[b].p.y))) { // 近い人から順に判定
        if (this.spin[i] > 0) continue; const d = Math.hypot(p.x - this.k[i].p.x, p.y - this.k[i].p.y);
        if (o.kind === 'cloud') { if (d < 1.35) { this.spin[i] = .9; this.sc[i] = Math.max(0, this.sc[i] - 3); this.pop(L('ビリビリ！-3', 'Zap! -3'), this.k[i].p, '#4a4560'); this.dar[i].feel('ouch', 1); if (this.human[i]) { Snd.bad(); this.world.shake = .35; } } }
        else if (d < (o.kind === 'bag' ? 1.45 : 1.3)) { const v = o.kind === 'bag' ? 5 : 1; this.sc[i] += v; if (this.human[i]) v > 1 ? Snd.good() : Snd.coin(); if (v > 1) this.pop(L('お年玉 +5', 'Lucky money +5'), this.k[i].p, CSSCOL[i]); this.world.burst(p, [0xffe14a, 0xf5bd22], v > 1 ? 18 : 5, 4, .1); this.g.remove(o.m); return false; }
      }
      if (p.z > 13) { this.g.remove(o.m); return false; } return true;
    });
  }
  plate(i) { return String(this.sc[i]); }
  left() { return this.s0 ? L('あと', '') + Math.max(0, Math.ceil(this.L - (now() - this.s0))) + L('秒', ' s left') : ''; }
  ranking() { return this.rankBy(i => this.sc[i]); }
  detail(i) { return this.sc[i] + L('枚', this.sc[i] === 1 ? ' coin' : ' coins'); }
}
Kite.info = { name: L('たこあげ', 'Kite Flying'), how: L('スマホを上下左右に動かすと、たこが同じように動きます。小判は1点、お年玉は5点。雷雲に当たると3点マイナス。', 'Your kite follows your phone up, down, left and right. Coins are worth 1 point, lucky money envelopes 5. Storm clouds cost you 3.'), btn: L('画面のタップで突風。近くのたこを吹き飛ばせます', 'Tap the screen for a gust that blows nearby kites away') };

const GAMES = { hane: Hane, mochi: Mochi, kite: Kite };
