// 3Dの会場と、だるま・道具のモデル
'use strict';
const T3 = THREE;
const COL = [0xe02418, 0x1c5ee8, 0x18a844, 0xf5b800];
const hue = c => new T3.Color(c).convertSRGBToLinear(); // 画面で見たままの色にする
const mat = (c, r = .75, o = {}) => new T3.MeshStandardMaterial({ color: hue(c), roughness: r, metalness: 0, ...o });
const flat = (c, o = {}) => new T3.MeshBasicMaterial({ color: hue(c), ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const canvasTex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T3.CanvasTexture(c); t.encoding = T3.sRGBEncoding; t.anisotropy = 4; return t; };
// 使い終わったモデルのメモリを返す
const junk = o => o.traverse(q => { if (q.geometry && q.geometry !== World.dot) q.geometry.dispose(); for (const m of [].concat(q.material || [])) { if (m.map) m.map.dispose(); m.dispose(); } });

class World {
  constructor(canvas) {
    this.r = new T3.WebGLRenderer({ canvas, antialias: true });
    this.r.outputEncoding = T3.sRGBEncoding; this.r.shadowMap.enabled = true; this.r.shadowMap.type = T3.PCFSoftShadowMap;
    this.scene = new T3.Scene(); this.cam = new T3.PerspectiveCamera(42, 1.6, .1, 400);
    this.camP = new T3.Vector3(0, 5, 14); this.camL = new T3.Vector3(0, 2, 0); this.look = this.camL.clone(); this.cam.position.copy(this.camP);
    this.fx = []; this.shake = 0;
    this.build(); this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight, a = w / h; this.r.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.r.setSize(w, h, false);
    this.cam.aspect = a; // 縦長の画面でも4人が入るように画角を広げる
    this.cam.fov = a >= 1.6 ? 42 : Math.min(95, 2 * Math.atan(Math.tan(21 * Math.PI / 180) * 1.6 / a) * 180 / Math.PI);
    this.cam.updateProjectionMatrix();
  }
  view(p, l, snap) { this.camP.set(...p); this.camL.set(...l); if (snap) { this.cam.position.copy(this.camP); this.look.copy(this.camL); } }

  build() {
    const s = this.scene;
    s.background = canvasTex(32, 512, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); [[0, '#2f7fc4'], [.3, '#7fbfe0'], [.52, '#ffd9a8'], [.66, '#ffb877'], [1, '#ff9d62']].forEach(q => g.addColorStop(...q)); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    s.fog = new T3.Fog(hue(0xffdcb4).getHex(), 45, 190);
    s.add(new T3.HemisphereLight(0xdff0ff, 0xf0c9a4, .95));
    const sun = new T3.DirectionalLight(0xfff0d8, 1.25); sun.position.set(-9, 17, 12); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -8, far: 50 }); sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0008; sun.shadow.normalBias = .03; s.add(sun);
    // 初日の出
    const disc = new T3.Mesh(new T3.CircleGeometry(15, 48), flat(0xf04a28, { fog: false })); disc.position.set(47, 25, -150); s.add(disc);
    const halo = new T3.Mesh(new T3.CircleGeometry(24, 48), flat(0xffa066, { transparent: true, opacity: .4, fog: false })); halo.position.set(47, 25, -151); s.add(halo);
    // 富士山: 雪は頂上から筋になって降りる
    const prof = [[0, 46], [5, 46], [9, 40], [15, 31], [24, 21], [36, 12], [52, 5], [74, 0]].map(p => new T3.Vector2(p[0], p[1]));
    const fg = new T3.LatheGeometry(prof, 72, 0), fp = fg.attributes.position, fc = [];
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), rid = Math.sin(a * 9) + Math.sin(a * 17 + 1) * .7;
      if (r > 5 && y > 0) { const k = 1 + rid * .025; fp.setX(i, x * k); fp.setZ(i, z * k); }
      const c = hue(y > 28 + rid * 5 ? 0xfffaf2 : y > 14 ? 0x5876a8 : 0x6f8fb5); fc.push(c.r, c.g, c.b);
    }
    fg.setAttribute('color', new T3.Float32BufferAttribute(fc, 3)); fg.computeVertexNormals();
    const fuji = new T3.Mesh(fg, new T3.MeshLambertMaterial({ vertexColors: true, fog: false, side: T3.DoubleSide })); fuji.position.set(-26, -3, -130); s.add(fuji);
    // 地面と雪の丘
    const ground = mesh(new T3.CircleGeometry(170, 48), mat(0xfff3e2, .95)); ground.rotation.x = -Math.PI / 2; ground.castShadow = false; s.add(ground);
    const mall = mesh(new T3.CylinderGeometry(9.6, 10, .3, 48), mat(0xe8b98a, .9), 0, .02, 0); mall.scale.z = .52; s.add(mall);
    const rug = mesh(new T3.CylinderGeometry(9.1, 9.1, .06, 48), mat(0xd23a26, .95), 0, .18, 0); rug.scale.z = .5; s.add(rug);
    this.floor = .21;
    const hill = (x, z, r, c) => { const h = mesh(new T3.SphereGeometry(r, 28, 14), mat(c, 1), x, -r * .62, z); h.castShadow = false; s.add(h); };
    hill(-34, -44, 24, 0xfbe6cd); hill(30, -52, 30, 0xf7dcc0); hill(4, -70, 32, 0xf4d2b2); hill(62, -40, 26, 0xfbe6cd); hill(-68, -50, 34, 0xf6d9bb);
    // 松
    const pine = (x, z, k) => {
      const g = new T3.Group(); g.add(mesh(new T3.CylinderGeometry(.22, .4, 3, 7), mat(0x7a4a2a), 0, 1.5, 0));
      [[0, 3, 2], [.9, 3.8, 1.5], [-.7, 4.6, 1.3], [.1, 5.5, 1]].forEach(([a, b, r], i) => { const f = mesh(new T3.SphereGeometry(r, 14, 8), mat(i % 2 ? 0x2f7d4a : 0x276b41, .95), a, b, 0); f.scale.y = .42; g.add(f); const w = mesh(new T3.SphereGeometry(r * .82, 14, 6), mat(0xffffff, .9), a, b + r * .16, 0); w.scale.y = .36; g.add(w); });
      g.position.set(x, 0, z); g.scale.setScalar(k); s.add(g);
    };
    pine(-14, -7, 1.15); pine(15, -8, 1.25); pine(-20, -16, 1.6); pine(21, -20, 1.7); pine(-9.5, -24, 1.2); pine(11, -28, 1.3);
    // 鳥居
    const tori = new T3.Group(), red = mat(0xd8321f, .6);
    [-2.6, 2.6].forEach(x => tori.add(mesh(new T3.CylinderGeometry(.27, .33, 6, 14), red, x, 3, 0), mesh(new T3.CylinderGeometry(.42, .46, .6, 14), mat(0x3a2a26), x, .3, 0)));
    tori.add(mesh(new T3.BoxGeometry(6.6, .4, .36), red, 0, 4.7, 0), mesh(new T3.BoxGeometry(8.2, .5, .55), red, 0, 6.1, 0), mesh(new T3.BoxGeometry(8.7, .24, .7), mat(0x3a2a26), 0, 6.46, 0));
    tori.position.set(0, 0, -13); s.add(tori);
    // 門松
    const kado = x => {
      const g = new T3.Group(); g.add(mesh(new T3.CylinderGeometry(.62, .56, .9, 18), mat(0xd9b06a), 0, .45, 0)); [.25, .65].forEach(y => g.add(mesh(new T3.TorusGeometry(.62, .05, 6, 20).rotateX(Math.PI / 2), mat(0x8d5a22), 0, y, 0)));
      [[0, 2.5, .1], [-.24, 2, -.05], [.24, 1.7, -.02]].forEach(([a, h, z]) => { const b = mesh(new T3.CylinderGeometry(.17, .17, h, 14), mat(0x5fae54, .5), a, .5 + h / 2, z); g.add(b); const t = mesh(new T3.CylinderGeometry(.13, .17, .02, 14), mat(0xf3ecc4), a, .51 + h, z); g.add(t); });
      for (let i = 0; i < 9; i++) { const a = i * .7, l = mesh(new T3.SphereGeometry(.28, 8, 6), mat(0x2f7d4a), Math.cos(a) * .42, 1.02, Math.sin(a) * .42); l.scale.y = .8; g.add(l); }
      [[-.3, .5], [.32, .45], [0, .58]].forEach(([a, z]) => g.add(mesh(new T3.SphereGeometry(.12, 8, 8), mat(0xe02418), a, 1.12, z)));
      g.position.set(x, 0, -4.6); g.scale.setScalar(1.15); s.add(g);
    };
    kado(-7.6); kado(7.6);
    // ちらちら舞う雪
    const n = 240, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * 44; a[i * 3 + 1] = Math.random() * 20; a[i * 3 + 2] = -Math.random() * 34 + 8; }
    const sg = new T3.BufferGeometry(); sg.setAttribute('position', new T3.BufferAttribute(a, 3));
    this.snow = new T3.Points(sg, new T3.PointsMaterial({ color: 0xffffff, size: .13, transparent: true, opacity: .9 })); s.add(this.snow);
  }

  burst(p, colors, n = 14, spd = 5, size = .13) {
    for (let i = 0; i < n; i++) {
      const m = new T3.Mesh(World.dot, flat(colors[i % colors.length], { transparent: true })); m.position.copy(p); m.scale.setScalar(size * (.6 + Math.random()));
      const a = Math.random() * 7, u = Math.random() * 2 - .5; this.scene.add(m); this.fx.push({ m, v: new T3.Vector3(Math.cos(a) * spd * Math.random(), u * spd, Math.sin(a) * spd * Math.random()), t: 0, L: .5 + Math.random() * .5 });
    }
  }
  render(dt) {
    const k = 1 - Math.exp(-dt * 4); this.cam.position.lerp(this.camP, k); this.look.lerp(this.camL, k);
    this.shake = Math.max(0, this.shake - dt * 1.6); const q = this.shake * .3;
    this.cam.lookAt(this.look.x + (Math.random() - .5) * q, this.look.y + (Math.random() - .5) * q, this.look.z);
    const p = this.snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (.5 + i % 5 * .12); if (y < 0) y = 20; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(y * 1.3 + i) * dt * .3); } p.needsUpdate = true;
    this.fx = this.fx.filter(f => { f.t += dt; f.v.y -= 9 * dt; f.m.position.addScaledVector(f.v, dt); f.m.material.opacity = 1 - f.t / f.L; if (f.t < f.L) return true; this.scene.remove(f.m); f.m.material.dispose(); return false; });
    this.r.render(this.scene, this.cam);
  }
  toScreen(v) { const p = v.clone().project(this.cam); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }
}
World.dot = new T3.SphereGeometry(1, 8, 6);

// ---- だるま ----
class Daruma {
  constructor(id) {
    this.id = id; this.g = new T3.Group(); this.ink = 0; this.mood = 'ok'; this.moodT = 0; this.hop = 0; this.hopV = 0; this.sq = 0; this.fall = 0; this.ph = id * 1.7;
    this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = 512;
    this.tex = new T3.CanvasTexture(this.cv); this.tex.encoding = T3.sRGBEncoding; this.tex.anisotropy = 4;
    const geo = new T3.SphereGeometry(1.15, 40, 30), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -.8) p.setY(i, -.8 - (-.8 - y) * .25); const k = 1 + .07 * Math.max(0, -y); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    geo.computeVertexNormals();
    this.body = new T3.Group(); this.ball = mesh(geo, new T3.MeshStandardMaterial({ map: this.tex, roughness: .42 }), 0, .92, 0); this.body.add(this.ball); this.g.add(this.body);
    this.hand = new T3.Group(); this.hand.add(mesh(new T3.SphereGeometry(.27, 18, 14), mat(COL[id], .45))); this.g.add(this.hand);
    this.off = mesh(new T3.SphereGeometry(.27, 18, 14), mat(COL[id], .45), -1.35, .85, .55); this.g.add(this.off);
    this.tag = new T3.Sprite(new T3.SpriteMaterial({ transparent: true, depthTest: false })); this.tag.scale.set(1.5, .56, 1); this.tag.position.set(0, 2.75, 0); this.g.add(this.tag);
    this.tool = null; this.draw();
  }
  label(txt) {
    if (this.lb === txt) return; this.lb = txt;
    if (this.tag.material.map) this.tag.material.map.dispose();
    this.tag.material.map = canvasTex(256, 96, c => { c.fillStyle = CSSCOL[this.id]; c.beginPath(); c.moveTo(44, 6); c.arcTo(250, 6, 250, 90, 40); c.arcTo(250, 90, 6, 90, 40); c.arcTo(6, 90, 6, 6, 40); c.arcTo(6, 6, 250, 6, 40); c.fill(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = this.id === 3 ? '#3d2c00' : '#fff'; c.font = '400 54px "Dela Gothic One",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 128, 51); });
    this.tag.material.needsUpdate = true;
  }
  draw() {
    const c = this.cv.getContext('2d'), X = 256, Y = 214, css = CSSCOL[this.id], m = this.mood; c.lineCap = c.lineJoin = 'round';
    c.fillStyle = css; c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = '#f7cf4a'; c.lineWidth = 9; // 金の筋
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(X + s * (62 + i * 26), 352 + i * 6); c.quadraticCurveTo(X + s * (100 + i * 32), 360, X + s * (112 + i * 34), 300 - i * 12); c.stroke(); }
    c.fillStyle = '#f7cf4a'; c.font = '900 84px "Zen Maru Gothic",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('福', X, 356);
    c.fillStyle = '#ffe3c2'; c.beginPath(); c.ellipse(X, Y, 116, 90, 0, 0, 7); c.fill(); c.strokeStyle = '#f7cf4a'; c.lineWidth = 8; c.stroke();
    c.fillStyle = 'rgba(240,110,80,.45)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(X + s * 78, Y + 26, 20, 13, 0, 0, 7); c.fill(); }
    const ink = '#241612'; c.strokeStyle = c.fillStyle = ink;
    for (const s of [-1, 1]) {
      c.lineWidth = 17; c.beginPath(); const t = m === 'ouch' ? 14 : m === 'joy' ? -8 : 0; c.moveTo(X + s * 20, Y - 44 + (m === 'ouch' ? -8 : 6)); c.quadraticCurveTo(X + s * 48, Y - 74, X + s * 84, Y - 44 + t); c.stroke();
      if (m === 'joy') { c.lineWidth = 11; c.beginPath(); c.arc(X + s * 42, Y + 4, 20, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
      else if (m === 'ouch') { c.lineWidth = 11; c.beginPath(); c.moveTo(X + s * 60, Y - 16); c.lineTo(X + s * 28, Y - 2); c.lineTo(X + s * 60, Y + 12); c.stroke(); }
      else { c.fillStyle = '#fff'; c.beginPath(); c.arc(X + s * 42, Y - 2, 26, 0, 7); c.fill(); c.lineWidth = 6; c.stroke(); c.fillStyle = ink; c.beginPath(); c.arc(X + s * 38, Y, 13, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(X + s * 38 - 4, Y - 5, 4.5, 0, 7); c.fill(); c.fillStyle = ink; }
      c.lineWidth = 9; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(X + s * (24 + i * 4), Y + 38 + i * 11); c.quadraticCurveTo(X + s * 60, Y + 36 + i * 14, X + s * (84 - i * 10), Y + 42 + i * 13); c.stroke(); }
    }
    c.lineWidth = 9; c.beginPath(); if (m === 'joy') { c.fillStyle = '#b02a1a'; c.arc(X, Y + 38, 17, 0, Math.PI); c.closePath(); c.fill(); } else if (m === 'ouch') c.ellipse(X, Y + 48, 10, 13, 0, 0, 7); else { c.moveTo(X - 14, Y + 46); c.quadraticCurveTo(X, Y + 54, X + 14, Y + 46); } c.stroke();
    // 羽根つきの罰の墨
    c.strokeStyle = 'rgba(16,14,20,.92)'; c.lineWidth = 15;
    if (this.ink > 0) { c.beginPath(); c.arc(X + 44, Y - 2, 40, 0, 6.6); c.stroke(); }
    if (this.ink > 1) { c.beginPath(); c.moveTo(X - 100, Y + 8); c.lineTo(X - 54, Y + 54); c.moveTo(X - 54, Y + 8); c.lineTo(X - 100, Y + 54); c.stroke(); }
    if (this.ink > 2) { c.lineWidth = 20; c.beginPath(); c.moveTo(X - 40, Y - 84); c.lineTo(X + 40, Y - 70); c.moveTo(X - 16, Y - 96); c.lineTo(X + 10, Y - 54); c.stroke(); }
    this.tex.needsUpdate = true;
  }
  feel(m, t = 1) { this.moodT = t; if (this.mood !== m) { this.mood = m; this.draw(); } }
  setInk(n) { this.ink = n; this.draw(); }
  jump(v = 5) { if (this.hop <= .01) this.hopV = v; }
  hold(tool) { if (this.tool) { this.hand.remove(this.tool); junk(this.tool); } this.tool = tool; if (tool) this.hand.add(tool); }
  reset() { this.ink = 0; this.mood = 'ok'; this.fall = 0; this.hop = 0; this.hopV = 0; this.g.visible = true; this.g.rotation.set(0, 0, 0); this.g.scale.setScalar(1); this.body.rotation.set(0, 0, 0); this.off.visible = this.tag.visible = this.hand.visible = true; this.hand.rotation.set(0, 0, 0); this.off.position.set(-1.35, .85, .55); this.hold(null); this.draw(); }
  // 手の位置はスマホの位置、道具のかたむきはスマホのかたむき
  pose(x, y, ang) { this.hand.position.set(1.5 + x * .8, 1.35 + y * .8, .75); this.hand.rotation.z = -ang; }
  update(dt, t) {
    this.hopV -= 22 * dt; this.hop += this.hopV * dt; if (this.hop < 0) { if (this.hopV < -3) this.sq = .18; this.hop = 0; this.hopV = 0; }
    this.sq *= Math.exp(-dt * 9); const b = Math.sin(t * 3 + this.ph) * .018; this.body.scale.set(1 + this.sq - b, 1 - this.sq + b, 1 + this.sq - b); this.body.position.y = this.hop;
    this.body.rotation.z = Math.sin(t * 1.6 + this.ph) * .04 + this.fall * 1.35; this.off.position.y = .85 + this.hop + Math.sin(t * 3 + this.ph) * .05;
    if (this.moodT > 0 && (this.moodT -= dt) <= 0 && this.mood !== 'ok') { this.mood = 'ok'; this.draw(); }
  }
}

const Tools = {
  hagoita(c) {
    const s = new T3.Shape(); s.moveTo(-.13, 0); s.lineTo(-.13, .75); s.lineTo(-.4, 1.05); s.lineTo(-.55, 2.35); s.quadraticCurveTo(0, 2.5, .55, 2.35); s.lineTo(.4, 1.05); s.lineTo(.13, .75); s.lineTo(.13, 0); s.closePath();
    const g = new T3.Group(), b = mesh(new T3.ExtrudeGeometry(s, { depth: .1, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }), mat(0xd79a4a, .6), 0, -.2, -.05); g.add(b);
    const f = mesh(new T3.PlaneGeometry(.86, 1.15), new T3.MeshStandardMaterial({ map: canvasTex(172, 230, x => { x.fillStyle = '#' + new T3.Color(c).getHexString(); x.fillRect(0, 0, 172, 230); x.fillStyle = '#fff6e4'; for (let i = 0; i < 5; i++) { const a = i * 1.2566 - 1.57; x.beginPath(); x.arc(86 + Math.cos(a) * 33, 118 + Math.sin(a) * 33, 26, 0, 7); x.fill(); } x.fillStyle = '#f2b51d'; x.beginPath(); x.arc(86, 118, 17, 0, 7); x.fill(); x.fillRect(0, 0, 172, 14); x.fillRect(0, 216, 172, 14); }), roughness: .6 }), 0, 1.5, .09); f.castShadow = false; g.add(f); return g;
  },
  kine() { const g = new T3.Group(); g.add(mesh(new T3.CylinderGeometry(.1, .1, 2.5, 12).rotateZ(Math.PI / 2), mat(0xb57b3f), -.9, 0, 0)); const h = mesh(new T3.CylinderGeometry(.36, .3, 1.5, 20), mat(0xdca968), -2, -.05, 0); g.add(h); [-.5, .45].forEach(y => g.add(mesh(new T3.CylinderGeometry(.37, .37, .1, 20), mat(0xb57b3f), -2, y, 0))); return g; },
  kite(c) {
    const g = new T3.Group(), css = '#' + new T3.Color(c).getHexString();
    const p = mesh(new T3.BoxGeometry(1.9, 1.9, .06), [0, 0, 0, 0, 1, 1].map(i => i ? new T3.MeshStandardMaterial({ map: canvasTex(256, 256, x => { x.fillStyle = '#fffaf0'; x.fillRect(0, 0, 256, 256); x.fillStyle = css; x.fillRect(0, 0, 256, 74); x.fillRect(0, 196, 256, 60); x.strokeStyle = '#241612'; x.lineCap = 'round'; x.lineWidth = 15; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(128 + s * 20, 104); x.quadraticCurveTo(128 + s * 50, 78, 128 + s * 92, 98); x.stroke(); x.fillStyle = '#241612'; x.beginPath(); x.arc(128 + s * 50, 128, 14, 0, 7); x.fill(); } x.lineWidth = 10; x.beginPath(); x.moveTo(98, 164); x.quadraticCurveTo(128, 184, 158, 164); x.stroke(); }), roughness: .8, side: T3.DoubleSide }) : mat(0xb57b3f))); g.add(p); return g;
  },
  hane() { const g = new T3.Group(); g.add(mesh(new T3.SphereGeometry(.2, 14, 12), mat(0x241612, .35))); [0xe02418, 0xffffff, 0x18a844, 0xffffff].forEach((c, i) => { const s = new T3.Group(), f = mesh(new T3.SphereGeometry(.2, 10, 8), mat(c, .8, { side: T3.DoubleSide }), 0, .62, .24); f.scale.set(.75, 1.9, .16); f.rotation.x = .35; s.rotation.y = i * Math.PI / 2; s.add(f); g.add(s); }); return g; }
};
