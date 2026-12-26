// 画像認識エンジン: カメラ画像からスマホのマーカー(1P〜4P)を探す。
// 1. 明暗の二値化 → 2. 輪郭をたどる → 3. 四角形を選ぶ → 4. 4x4の模様を読む
// 5. 速く振ってブレたときは、スマホ画面の色のかたまりを追いかける
// ページ本体からもWorkerからも同じファイルを読み込む。
(function (root) {
  'use strict';
  // 0〜3 = 1P〜4P、4〜7 = 1P〜4Pがボタンを押している状態。どの向き・裏返しでも6ビット以上違う
  const CODES = [16156, 7309, 17389, 54629, 10697, 16510, 57524, 25411];

  const rot90 = c => { let v = 0; for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) v = v * 2 + (c >> (15 - ((3 - k) * 4 + r)) & 1); return v; };
  const mirror = c => { let v = 0; for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) v = v * 2 + (c >> (15 - (r * 4 + 3 - k)) & 1); return v; };
  const TABLE = [];
  CODES.forEach((c, id) => {
    let a = c, b = mirror(c);
    for (let k = 0; k < 4; k++) { TABLE.push({ v: a, id, k, m: false }, { v: b, id, k, m: true }); a = rot90(a); b = rot90(b); }
  });
  const pop = n => { let c = 0; while (n) { n &= n - 1; c++; } return c; };

  class Vision {
    constructor() { this.w = 0; this.tracks = [null, null, null, null]; }

    resize(w, h) {
      this.w = w; this.h = h;
      this.tracks = [null, null, null, null];
      this.gray = new Uint8Array(w * h); this.prev = new Uint8Array(w * h);
      this.bin = new Uint8Array(w * h);
      this.seen = new Uint8Array(w * h);
      this.sum = new Uint32Array((w + 1) * (h + 1));
      this.cx = new Int16Array(6000); this.cy = new Int16Array(6000);
      this.off = [1, w + 1, w, w - 1, -1, -w - 1, -w, -w + 1];
    }

    // rgba: 画素, t: 秒。戻り値は4人分の {x,y,size,angle,btn,mode} または null
    // 座標は画像の幅を1とした単位 (左上が原点、左右反転なし)
    process(rgba, w, h, t) {
      if (w !== this.w || h !== this.h) this.resize(w, h);
      [this.gray, this.prev] = [this.prev, this.gray]; // 1つ前の画像は、動いた場所を知るために残す
      this.threshold(rgba);
      // 映像のざらつきを測り、「動いた」とみなす明るさの差を決める(暗い部屋ほどざらつく)
      const hist = new Uint32Array(256); let m = 0, c = 0;
      for (let i = 0; i < this.gray.length; i += 97) { hist[Math.abs(this.gray[i] - this.prev[i])]++; m++; }
      this.move = 0; while (c < m / 2) c += hist[this.move++];
      this.move = Math.min(60, Math.max(16, this.move * 4.5));
      const found = this.findMarkers();
      const out = [null, null, null, null];
      for (let p = 0; p < 4; p++) {
        const tr = this.tracks[p];
        let best = null, bd = Infinity;
        for (const f of found) {
          if ((f.id & 3) !== p) continue;
          const near = tr ? Math.hypot(f.x - tr.x, f.y - tr.y) / tr.size : 0;
          if (f.err > 1 && !(tr && near < 2)) continue;
          const d = near - f.size / w + f.err * 0.5;
          if (d < bd) { bd = d; best = f; }
        }
        if (best) out[p] = this.lock(p, best, rgba, t);
        else if (tr) out[p] = this.followColor(p, rgba, t);
      }
      return out;
    }

    threshold(rgba) {
      const { w, h, gray, bin, sum } = this, W = w + 1;
      for (let i = 0, j = 0, n = w * h; i < n; i++, j += 4) gray[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
      for (let y = 0; y < h; y++) {
        let row = 0;
        for (let x = 0, g = y * w, s = (y + 1) * W + 1; x < w; x++, g++, s++) { row += gray[g]; sum[s] = sum[s - W] + row; }
      }
      const R = Math.max(6, Math.round(w / 80));
      bin.fill(0); this.seen.fill(0);
      for (let y = 1; y < h - 1; y++) {
        const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
        for (let x = 1; x < w - 1; x++) {
          const x0 = x < R ? 0 : x - R, x1 = x + R + 1 > w ? w : x + R + 1;
          const area = (x1 - x0) * (y1 - y0);
          const s = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0];
          if (gray[y * w + x] * area < s - 8 * area) bin[y * w + x] = 1;
        }
      }
    }

    findMarkers() {
      const { w, h, bin, seen } = this, found = [];
      for (let y = 1; y < h - 1; y++) {
        for (let p = y * w + 1, e = y * w + w - 1; p < e; p++) {
          if (!bin[p] || bin[p - 1] || seen[p]) continue;
          const n = this.trace(p);
          if (n < 36) continue;
          const q = this.quad(n);
          if (q) { const m = this.decode(q); if (m) found.push(m); }
        }
      }
      return found;
    }

    trace(start) {
      const { w, bin, seen, off, cx, cy } = this;
      let cur = start, d = 4, n = 0, first = -1;
      for (;;) {
        let nd = -1;
        for (let k = 1; k <= 8; k++) { const t = (d + k) & 7; if (bin[cur + off[t]]) { nd = t; break; } }
        if (nd < 0) return 0;
        const nx = cur + off[nd];
        if (cur === start) { if (first < 0) first = nx; else if (nx === first) return n; }
        if (n >= 6000) return 0;
        seen[cur] = 1; cx[n] = cur % w; cy[n++] = (cur / w) | 0;
        cur = nx; d = (nd + (nd & 1 ? 5 : 6)) & 7;
      }
    }

    // 輪郭が四角形なら、直線をあてはめて角を小数精度で返す
    quad(n) {
      const { cx, cy } = this;
      let mx = 0, my = 0;
      for (let i = 0; i < n; i++) { mx += cx[i]; my += cy[i]; }
      mx /= n; my /= n;
      const far = (x, y) => { let b = -1, k = 0; for (let i = 0; i < n; i++) { const d = (cx[i] - x) ** 2 + (cy[i] - y) ** 2; if (d > b) { b = d; k = i; } } return k; };
      const a = far(mx, my), c = far(cx[a], cy[a]);
      const dx = cx[c] - cx[a], dy = cy[c] - cy[a], L = Math.hypot(dx, dy);
      if (L < 11) return null;
      let hi = 0, lo = 0, b = -1, d = -1;
      for (let i = 0; i < n; i++) { const s = (dx * (cy[i] - cy[a]) - dy * (cx[i] - cx[a])) / L; if (s > hi) { hi = s; b = i; } if (s < lo) { lo = s; d = i; } }
      if (hi < L * 0.17 || -lo < L * 0.17) return null;
      const ix = [a, b, c, d].sort((p, q) => p - q), lines = [];
      for (let s = 0; s < 4; s++) {
        const i0 = ix[s], i1 = s < 3 ? ix[s + 1] : ix[0] + n, len = i1 - i0;
        if (len < 6) return null;
        const pad = Math.max(1, Math.round(len * 0.1));
        let sx = 0, sy = 0, m = 0;
        for (let i = i0 + pad; i <= i1 - pad; i++) { sx += cx[i % n]; sy += cy[i % n]; m++; }
        if (m < 3) return null;
        sx /= m; sy /= m;
        let xx = 0, xy = 0, yy = 0;
        for (let i = i0 + pad; i <= i1 - pad; i++) { const u = cx[i % n] - sx, v = cy[i % n] - sy; xx += u * u; xy += u * v; yy += v * v; }
        const th = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(th), uy = Math.sin(th);
        let dev = 0;
        for (let i = i0 + pad; i <= i1 - pad; i++) dev += Math.abs(uy * (cx[i % n] - sx) - ux * (cy[i % n] - sy));
        if (dev / m > 0.55 + len * 0.025) return null;
        lines.push([sx, sy, ux, uy]);
      }
      const q = [];
      for (let s = 0; s < 4; s++) {
        const A = lines[(s + 3) % 4], B = lines[s], det = A[2] * B[3] - A[3] * B[2];
        if (Math.abs(det) < 0.25) return null;
        const t = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / det;
        q.push([A[0] + A[2] * t, A[1] + A[3] * t]);
      }
      let area = 0; const side = [];
      for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) & 3]; area += p[0] * r[1] - r[0] * p[1]; side.push(Math.hypot(r[0] - p[0], r[1] - p[1])); }
      if (area < 0) { q.reverse(); area = -area; }
      area /= 2;
      const mn = Math.min(...side), mxs = Math.max(...side);
      if (mn < 7 || mn / mxs < 0.3 || area < mn * mxs * 0.45) return null;
      // 輪郭は黒画素の中心を通るので、半画素ぶん外へ広げる
      const gx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, gy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, k = 1 + 1 / Math.sqrt(area);
      return q.map(p => [gx + (p[0] - gx) * k, gy + (p[1] - gy) * k]);
    }

    decode(q) {
      const { w, h, gray } = this;
      // 6x6マスの正方形 → 画像 の射影変換
      const [p0, p1, p2, p3] = q;
      const sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1];
      const d1x = p1[0] - p2[0], d1y = p1[1] - p2[1], d2x = p3[0] - p2[0], d2y = p3[1] - p2[1], det = d1x * d2y - d2x * d1y;
      if (!det) return null;
      const g = (sx * d2y - d2x * sy) / det, H = (d1x * sy - sx * d1y) / det;
      const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + H * p3[0], d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + H * p3[1];
      const map = (u, v) => { u /= 6; v /= 6; const z = g * u + H * v + 1; return [(a * u + b * v + p0[0]) / z, (d * u + e * v + p0[1]) / z]; };
      const at = (u, v) => {
        const [x, y] = map(u, v), xi = Math.floor(x), yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= h - 1) return 0;
        const fx = x - xi, fy = y - yi, i = yi * w + xi;
        return (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + w] * (1 - fx) + gray[i + w + 1] * fx) * fy;
      };
      const cell = (c, r) => (2 * at(c + .5, r + .5) + at(c + .32, r + .32) + at(c + .68, r + .32) + at(c + .32, r + .68) + at(c + .68, r + .68)) / 6;
      let black = 0, white = 0; const rim = [], inner = [];
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
        const v = cell(c, r);
        if (r === 0 || c === 0 || r === 5 || c === 5) { rim.push(v); black += v / 20; } else { inner.push(v); if (v > white) white = v; }
      }
      const quiet = (at(-.32, 3) + at(6.32, 3) + at(3, -.32) + at(3, 6.32)) / 4;
      if (white - black < 22 || quiet - black < 16) return null;
      const T = (black + (white + Math.max(white, quiet)) / 2) / 2;
      let bad = 0; for (const v of rim) if (v > T) bad++;
      if (bad > 2) return null;
      let bits = 0; for (const v of inner) bits = bits * 2 + (v < T ? 1 : 0);
      let hit = null, err = 3;
      for (const s of TABLE) { const x = pop(s.v ^ bits); if (x < err) { err = x; hit = s; } }
      if (!hit) return null;
      const [x, y] = map(3, 3);
      // k回まわっている → 本来の左上の角は q[k]
      const tl = q[hit.k], tr = q[(hit.k + (hit.m ? 3 : 1)) & 3];
      const ux = (tl[0] + tr[0]) / 2 - x, uy = (tl[1] + tr[1]) / 2 - y;
      let area = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) & 3]; area += p[0] * r[1] - r[0] * p[1]; }
      const long = Math.max(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
      return { id: hit.id, k: hit.k, m: hit.m, err: err + (bad ? .5 : 0), x, y, size: (Math.sqrt(area / 2) + long) / 2, ux, uy, rx: (tr[0] - tl[0]) / 2, ry: (tr[1] - tl[1]) / 2, angle: Math.atan2(ux, -uy), corners: q };
    }

    // マーカーが読めた: 位置を記録し、画面の色も覚えておく
    lock(p, m, rgba, t) {
      const { w } = this, old = this.tracks[p];
      // マーカーの上下の色つき部分を見る。手で隠れていない(あざやかな)ほうを採用
      let col = null, best = 0;
      for (const side of [1, -1]) {
        let r = 0, g = 0, b = 0, n = 0;
        for (const [a, e] of [[0, 1.55], [-.4, 1.6], [.4, 1.6], [0, 1.95], [.5, 1.9]]) {
          const xi = Math.round(m.x + m.rx * a + m.ux * e * side), yi = Math.round(m.y + m.ry * a + m.uy * e * side);
          if (xi < 0 || yi < 0 || xi >= w || yi >= this.h) continue;
          const i = (yi * w + xi) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
        }
        const s = r + g + b, sat = s ? (Math.max(r, g, b) - Math.min(r, g, b)) / s : 0;
        if (n >= 3 && sat > .2 && s / n > 120 && sat > best) { best = sat; col = { r: r / s, g: g / s, lum: s / n }; }
      }
      const tr = { x: m.x, y: m.y, size: m.size, angle: m.angle, vx: 0, vy: 0, t, tm: t, n: 1, btn: m.id >= 4, color: old && old.color };
      if (col) tr.color = col;
      if (old && t - old.t < .3 && t > old.t) { tr.vx = (m.x - old.x) / (t - old.t); tr.vy = (m.y - old.y) / (t - old.t); tr.n = old.n + 1; }
      this.tracks[p] = tr;
      return { x: m.x / w, y: m.y / w, size: m.size / w, angle: m.angle, btn: tr.btn, mode: 'mark', corners: m.corners.map(c => [c[0] / w, c[1] / w]) };
    }

    // マーカーがブレて読めない: 覚えた色のかたまりを平均値シフトで追う
    followColor(p, rgba, t) {
      const tr = this.tracks[p], { w, h, gray, prev } = this;
      if (t - tr.tm > 1) { this.tracks[p] = null; return null; }
      if (!tr.color || tr.n < 3) return null;
      const dt = Math.min(t - tr.t, .15), S = tr.size, step = Math.max(1, Math.round(S / 9)), c = tr.color;
// 色みの方向で比べる。ブレて白や背景が混ざると色はうすくなるが、方向は残る
      const kr = c.r - 1 / 3, kg = c.g - 1 / 3, kk = kr * kr + kg * kg;
      let still = 1;
      const hit = i => {
        const r = rgba[i], g = rgba[i + 1], s = r + g + rgba[i + 2]; if (s < c.lum * .3 || s < 60) return 0;
        const a = r / s - 1 / 3, b = g / s - 1 / 3, along = (a * kr + b * kg) / kk, side = (a * kg - b * kr) / kk;
        if (along < .42 || along > 1.4 || side > .24 || side < -.24) return 0;
        const j = i >> 2, moved = Math.abs(gray[j] - prev[j]) > this.move; // 動いていない背景の似た色は軽く数える
        return moved ? 4 : along > .75 ? still : 0;
      };
      let X = tr.x + tr.vx * dt, Y = tr.y + tr.vy * dt;
      // まわりに似た色が広くある(同じ色の服など)ときは、動いた部分だけを数える
      let same = 0; const q = 2.2 * S, st = Math.max(1, step * 2);
      for (let y = Math.max(0, Math.round(Y - q)); y < Math.min(h, Y + q); y += st) for (let x = Math.max(0, Math.round(X - q)); x < Math.min(w, X + q); x += st) if (hit((y * w + x) * 4)) same++;
      if (same * st * st > S * S * 4) still = 0;
      const R = 3 * S + Math.hypot(tr.vx, tr.vy) * dt, cs = S * .85, N = Math.ceil(2 * R / cs) + 1, grid = new Uint16Array(N * N);
      const X0 = X - R, Y0 = Y - R, reach = 1.3 * S + Math.hypot(tr.vx, tr.vy) * dt * .5;
      for (let y = Math.max(0, Math.round(Y0)); y < Math.min(h, Y + R); y += step) for (let x = Math.max(0, Math.round(X0)); x < Math.min(w, X + R); x += step)
        grid[((y - Y0) / cs | 0) * N + ((x - X0) / cs | 0)] += hit((y * w + x) * 4);
      let top = 0, tx = 0, ty = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (y + j >= 0 && y + j < N && x + i >= 0 && x + i < N) s += grid[(y + j) * N + x + i];
        s *= Math.exp(-((X0 + (x + .5) * cs - X) ** 2 + (Y0 + (y + .5) * cs - Y) ** 2) / (2 * reach * reach)); // 予想位置に近いほど優先
        if (s > top) { top = s; tx = x; ty = y; }
      }
      if (!top) return null;
      X = X0 + (tx + .5) * cs; Y = Y0 + (ty + .5) * cs;
      let cnt = 0; const rr = 1.9 * S;
      for (let k = 0; k < 5; k++) {
        let sx = 0, sy = 0, sw = 0; cnt = 0;
        for (let y = Math.max(0, Math.round(Y - rr)); y < Math.min(h, Y + rr); y += step) for (let x = Math.max(0, Math.round(X - rr)); x < Math.min(w, X + rr); x += step)
          if ((x - X) ** 2 + (y - Y) ** 2 < rr * rr) { const q = hit((y * w + x) * 4); if (q) { sx += x * q; sy += y * q; sw += q; cnt++; } }
        if (!cnt) return null;
        const nx = sx / sw, ny = sy / sw, mv = Math.abs(nx - X) + Math.abs(ny - Y); X = nx; Y = ny; if (mv < .3) break;
      }
      if (cnt * step * step < S * S * .22) return null;
      if (dt > 0) { tr.vx = (X - tr.x) / dt; tr.vy = (Y - tr.y) / dt; }
      tr.x = X; tr.y = Y; tr.t = t;
      return { x: X / w, y: Y / w, size: S / w, angle: tr.angle, btn: tr.btn, mode: 'color', corners: null };
    }
  }

  root.VisionCodes = CODES;
  root.Vision = Vision;

  if (typeof importScripts === 'function') {
    const v = new Vision();
    onmessage = e => {
      const { buf, w, h, t } = e.data, s = performance.now();
      const pads = v.process(new Uint8ClampedArray(buf), w, h, t);
      postMessage({ pads, t, ms: performance.now() - s, buf }, [buf]);
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
