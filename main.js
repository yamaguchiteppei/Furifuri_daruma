// 画面の流れ: タイトル → 参加 → えらぶ → 説明 → 遊ぶ → 結果
'use strict';
{
  const $ = id => document.getElementById(id);
  let world;
  try { world = new World($('stage')); }
  catch (e) { $('err').textContent = L('このブラウザでは3D表示(WebGL)が使えません。ChromeかEdgeの最新版で、ハードウェア アクセラレーションを有効にして開いてください。', 'This browser cannot show 3D graphics (WebGL). Open the game in the latest Chrome or Edge with hardware acceleration turned on.'); $('bCam').disabled = $('bMouse').disabled = true; throw e; }
  const pads = [0, 1, 2, 3].map(i => new Pad(i));
  const eye = new Eye(pads);
  const dar = [0, 1, 2, 3].map(i => { const d = new Daruma(i); world.scene.add(d.g); return d; });
  const joined = [false, false, false, false];
  let scr = 'title', mouse = false, game = null, playing = false, queue = [], total = [0, 0, 0, 0], tour = false, lastKey = '', flow = 0;

  // ---- 画面の切りかえ ----
  function show(id) {
    scr = id; document.querySelectorAll('.scr').forEach(e => e.classList.toggle('on', e.id === id));
    $('hud').classList.toggle('on', id === 'play' || id === 'intro');
    const box = id === 'lobby' ? $('lobbyCam') : $('pip'); $('pip').classList.toggle('on', eye.live && id !== 'lobby'); if (eye.live) box.append(eye.view);
    picks = [...document.querySelectorAll('#' + id + '.scr .pick')]; picks.forEach(p => { p.style.setProperty('--p', 0); p.hold = 0; }); quiet = now() + .7; pads.forEach(p => { p.home = null; });
  }
  let picks = [], quiet = 0;
  function pop(txt, pos, color) { const e = document.createElement('div'), [x, y] = world.toScreen(pos); e.className = 'pop'; e.textContent = txt; e.style.left = clamp(x, 90, innerWidth - 90) + 'px'; e.style.top = Math.max(130, y - 40) + 'px'; e.style.setProperty('--k', color); document.body.append(e); setTimeout(() => e.remove(), 900); }

  // だるまをならべて見せる(タイトル・メニュー・参加画面)
  function lineup() {
    if (game) { game.dispose(); game = null; }
    clearPodium(); dar.forEach((d, i) => { d.reset(); d.tag.visible = scr !== 'title'; d.g.position.set(-4.8 + i * 3.2, world.floor, i % 3 ? .2 : .9); d.label(i + 1 + 'P'); d.hold([Tools.hagoita(COL[0]), Tools.kine(), Tools.hagoita(COL[2]), Tools.kite(COL[3])][i]); if (i === 3) { d.tool.scale.setScalar(.75); d.tool.position.y = .9; } if (i === 1) { d.tool.scale.setScalar(.75); d.tool.rotation.z = -1.9; } });
    world.view(scr === 'menu' ? [0, 2.6, 15.5] : [0, 2.4, 13.5], scr === 'menu' ? [0, .1, 0] : [0, 3.1, 0]);
  }

  // ---- 参加画面 ----
  const meta = document.querySelector('meta[name=pad-url]');
  const padUrl = i => { const u = new URL(meta ? meta.content : 'controller.html', location.href); u.searchParams.set('lang', LANG); u.hash = 'p' + (i + 1); return u.href; };
  function qr(txt) { const q = qrcode(0, 'M'); q.addData(txt); q.make(); const n = q.getModuleCount(); let d = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`; return `<svg viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="${L('参加用QRコード', 'QR code to join')}"><path fill="#fff" d="M0 0h${n + 4}v${n + 4}H0z"/><path d="${d}"/></svg>`; }
  $('slots').innerHTML = joined.map((_, i) => `<div class="slot p${i}" id="slot${i}" style="--c:${CSSCOL[i]}">${qr(padUrl(i))}<div><b>${i + 1}P</b><span></span></div></div>`).join('');
  $('phCards').innerHTML = joined.map((_, i) => { const c = VisionCodes[i]; let d = ''; for (let r = 0; r < 6; r++) for (let k = 0; k < 6; k++) if (r % 5 === 0 || k % 5 === 0 || c >> (15 - ((r - 1) * 4 + k - 1)) & 1) d += `M${(k + .6).toFixed(1)} ${(r + .6).toFixed(1)}h1.01v1.01h-1.01z`; return `<div class="ph" style="--c:${['#e61e1e', '#145af0', '#14be46', '#ffcd00'][i]}"><svg viewBox="0 0 7.2 7.2" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h7.2v7.2H0z"/><path d="${d}"/></svg></div>`; }).join('');
  function lobbyTick() {
    let n = 0, key = '';
    pads.forEach((p, i) => { if (!joined[i] && p.on && p.n > 6) { joined[i] = true; Snd.good(); dar[i].jump(7); } n += joined[i]; key += joined[i] ? (p.on ? 2 : 1) : 0; });
    if (key === lastKey) return; lastKey = key;
    pads.forEach((p, i) => { const s = $('slot' + i); s.classList.toggle('in', joined[i]); s.querySelector('span').textContent = !joined[i] ? L('QRを読んで光る画面をカメラへ', 'Scan, then show the glowing screen to the camera') : p.on ? L('みつけた！', 'Found you!') : L('カメラに映してね', 'Show it to the camera'); });
    $('bReady').disabled = !n; $('bReady').textContent = n ? L(n + '人で始める', 'Start with ' + n + (n > 1 ? ' players' : ' player')) : L('スマホを待っています', 'Waiting for phones');
  }
  function toLobby() { lastKey = ''; joined.fill(false); pads.forEach(p => { p.n = 0; }); show('lobby'); lineup(); }
  function toMenu() { flow++; $('count').textContent = ''; playing = false; tour = false; queue = []; Snd.tempo = 1; show('menu'); lineup(); }

  // ---- ゲーム ----
  function play(list, isTour) { tour = isTour; queue = list.slice(); total = [0, 0, 0, 0]; nextGame(); }
  const wait = s => new Promise(r => setTimeout(r, s * 1000));
  async function nextGame() {
    const key = queue.shift(), G = GAMES[key], id = ++flow; curKey = key; if (game) game.dispose(); clearPodium();
    game = new G({ world, dar, pads, human: joined.slice(), pop }); playing = false;
    $('plates').innerHTML = joined.map((h, i) => `<div class="plate" id="pl${i}" style="--c:${CSSCOL[i]}"><b>${h ? i + 1 + 'P' : 'CPU'}</b><b class="v"></b><i>${L('スマホをカメラに見せて', 'Show your phone to the camera')}</i></div>`).join('') + `<button id="quit">${L('やめる', 'Quit')}</button>`; $('quit').onclick = toMenu;
    $('iName').textContent = G.info.name; $('iHow').textContent = G.info.how; $('iBtn').textContent = G.info.btn; show('intro');
    await wait(5); if (id !== flow) return; show('play');
    for (const n of ['3', '2', '1']) { $('count').textContent = n; Snd.taiko(.8); await wait(.8); if (id !== flow) { $('count').textContent = ''; return; } }
    pads.forEach(p => { if (!p.fixed && p.S) p.recenter(); });
    $('count').textContent = L('はじめ！', 'Go!'); Snd.taiko(1); Snd.tempo = 1.12; playing = true; game.begin(now()); await wait(.8); $('count').textContent = '';
  }
  let curKey = '', podium = null;
  function clearPodium() { if (podium) { world.scene.remove(podium); junk(podium); podium = null; } }
  async function finish() {
    playing = false; const id = ++flow, rank = game.ranking(), det = [0, 1, 2, 3].map(i => game.detail(i)); const human = game.human;
    $('count').textContent = L('そこまで！', 'Time!'); Snd.taiko(1); await wait(1.5); $('count').textContent = ''; if (id !== flow) return;
    const pt = rank.map(r => 5 - r); if (tour) pt.forEach((p, i) => { total[i] += p; });
    const last = !queue.length, fin = tour && last, score = fin ? total : pt, place = score.map(v => 1 + score.filter(w => w > v).length);
    game.dispose(); game = null; Snd.tempo = 1; podium = new T3.Group(); world.scene.add(podium);
    dar.forEach((d, i) => { d.reset(); d.hold(null); d.hand.position.set(1.3, 1.1, .6); d.label(human[i] ? i + 1 + 'P' : 'CPU'); const h = [0, 1.9, 1.25, .7, .25][place[i]], x = -4.8 + i * 3.2; const b = mesh(new T3.BoxGeometry(2.7, h, 2.4), mat(place[i] === 1 ? 0xf2b51d : 0xfffaf0, .7), x, world.floor + h / 2, 0); podium.add(b); d.g.position.set(x, world.floor + h, 0); d.feel(place[i] === 1 ? 'joy' : 'ok', 99); });
    world.view([0, 3.4, 13.5], [0, 1.6, 0]); Snd.win();
    const win = [0, 1, 2, 3].filter(i => place[i] === 1).map(i => human[i] ? i + 1 + 'P' : 'CPU');
    const who = [...new Set(win)].join(L('・', ' & ')); $('rTitle').textContent = fin ? L('総合優勝は' + who + '！', 'Overall winner: ' + who + '!') : win.length > 1 ? L(who + 'が同点！', 'Tie: ' + who + '!') : L(win[0] + 'の勝ち！', win[0] + ' wins!');
    $('ranks').innerHTML = place.map((p, i) => `<div style="--c:${CSSCOL[i]}"><b>${L(p + '位', ['', '1st', '2nd', '3rd', '4th'][p])}</b>${human[i] ? i + 1 + 'P' : 'CPU'} ${fin ? L('合計' + total[i] + '点', 'Total ' + total[i] + ' pts') : det[i] + (tour ? L('（合計' + total[i] + '点）', ' (total ' + total[i] + ' pts)') : '')}</div>`).join('');
    $('bNext').textContent = tour && !last ? L('つぎの種目へ', 'Next game') : L('もう一回', 'Play again'); resTour = tour; resPlace = place; show('result');
  }
  let resTour = false, resPlace = null;
  const HINT = $('hint').textContent;

  // ---- ボタン ----
  $('bCam').onclick = async () => {
    Snd.start(); $('err').textContent = ''; $('bCam').disabled = true;
    try { if (!eye.live) await eye.start($('video')); mouse = false; pads[0].fixed = false; pads[0].S = 0; $('hint').textContent = HINT; toLobby(); }
    catch (e) {
      const m = { NotAllowedError: L('カメラを使う許可がありません。アドレスバーのカメラのマークから許可して、もう一度押してください。Claudeのアプリ内ではカメラが使えないことがあるので、そのときはChromeで開いてください。', 'The camera is not allowed. Allow it from the camera icon in the address bar, then press the button again. If that does not help, open the game in Chrome.'), NotFoundError: L('カメラが見つかりません。Webカメラをつないで、もう一度押してください。', 'No camera found. Connect a webcam, then press the button again.'), NotReadableError: L('ほかのアプリがカメラを使っています。閉じてから、もう一度押してください。', 'Another app is using the camera. Close it, then press the button again.'), NoApi: L('このページではカメラが使えません。https:// か localhost で開いてください。', 'The camera cannot be used on this page. Open it from https:// or localhost.') };
      $('err').textContent = m[e.name] || L('カメラを開始できませんでした（' + e.name + '）。', 'Could not start the camera (' + e.name + ').');
    }
    $('bCam').disabled = false;
  };
  $('bMouse').onclick = () => { Snd.start(); mouse = true; pads[0].S = 0; joined.fill(false); joined[0] = true; pads[0].fixed = true; $('hint').textContent = L('マウスが1Pのスマホの代わりです。クリックで選べます', 'Your mouse stands in for the 1P phone. Click to choose'); toMenu(); };
  $('bReady').onclick = toMenu;
  $('bLobby').onclick = () => { if (mouse) { mouse = false; joined.fill(false); show('title'); lineup(); } else toLobby(); };
  $('bPhoto').onclick = () => show('photo'); $('bPhotoX').onclick = () => { lastKey = ''; show('lobby'); };
  document.querySelectorAll('#cards .pick').forEach(b => b.onclick = () => play([b.dataset.g], false));
  $('bAll').onclick = () => play(['hane', 'mochi', 'kite'], true);
  $('bNext').onclick = () => { if (resTour) queue.length ? nextGame() : play(['hane', 'mochi', 'kite'], true); else play([curKey], false); };
  $('bMenu').onclick = toMenu;
  addEventListener('keydown', e => { if (e.key === 'Escape' && (scr === 'play' || scr === 'intro' || scr === 'result')) toMenu(); });

  // カメラが外れたり、ほかのアプリに取られたりしたとき
  eye.onLost = () => { toMenu(); eye.view.remove(); show('title'); lineup(); $('err').textContent = L('カメラとの接続が切れました。つなぎ直して、もう一度「カメラをつけて始める」を押してください。', 'The camera was disconnected. Reconnect it, then press "Start with camera" again.'); };
  // タブを切りかえている間は、時計と音を止める
  document.addEventListener('visibilitychange', () => { const p = performance.now() / 1000; if (document.hidden) { if (!hidAt) hidAt = p; } else if (hidAt) { away += p - hidAt; hidAt = 0; } Snd.hush(document.hidden); });

  // ---- マウスを1Pのスマホに見立てる ----
  const ms = { x: 0, y: 0, b: false };
  addEventListener('pointermove', e => { ms.x = e.clientX / innerWidth * 2 - 1; ms.y = 1 - e.clientY / innerHeight * 2; });
  addEventListener('pointerdown', () => { ms.b = true; }); addEventListener('pointerup', () => { ms.b = false; });
  let mt = 0;
  function mouseTick(t) { if (!mouse || t - mt < 1 / 40) return; mt = t; const p = pads[0], S = .06; p.feed({ x: 1 - ms.x * S * 4.5, y: -ms.y * S * 3.2, size: S, angle: -ms.x * .35, btn: ms.b, mode: 'mark' }, t); p.cx = 0; p.cy = 0; }

  // ---- スマホで画面のボタンをえらぶ ----
  $('curs').innerHTML = pads.map((_, i) => `<div class="cur p${i}" id="cur${i}" style="--c:${['#e61e1e', '#145af0', '#12a63d', '#f5b800'][i]}">${i + 1}P</div>`).join('');
  function pointer(dt, t) {
    const ui = !mouse && eye.live && ['lobby', 'menu', 'result', 'photo'].includes(scr), hit = new Map();
    pads.forEach((p, i) => { const on = ui && joined[i] && p.on, c = $('cur' + i); c.style.display = on ? 'block' : 'none'; if (!on) { p.home = null; return; } if (!p.home) p.home = [p.x, p.y]; if (Math.hypot(p.x - p.home[0], p.y - p.home[1]) > .3) p.home = [9, 9]; /* かまえて止まっているだけの人では選ばない */ const x = (p.x * 1.02 + 1) / 2 * innerWidth, y = (1 - p.y * 1.02) / 2 * innerHeight; c.style.transform = `translate(${x}px,${y}px)`; if (p.home[0] !== 9 || (Math.abs(p.x) < .18 && Math.abs(p.y) < .2)) return; for (const b of picks) { if (b.disabled) continue; const r = b.getBoundingClientRect(); if (x > r.left && x < r.right && y > r.top && y < r.bottom) hit.set(b, Math.max(hit.get(b) || 0, p.spd < 6 ? 1 : .01)); } });
    for (const b of picks) { const h = hit.get(b); b.hold = clamp((b.hold || 0) + (h && t > quiet ? dt * h / 1.4 : -dt * 3), 0, 1); b.style.setProperty('--p', b.hold); if (b.hold >= 1) { b.hold = 0; Snd.clack(2); b.click(); return; } }
  }
  pads.forEach(p => {
    p.onSwing = (i, e) => { if (playing && joined[i]) game.swing(i, e); else if (scr === 'lobby' || scr === 'menu') { dar[i].jump(6); Snd.swish(.1); } };
    p.onTap = i => { if (playing && joined[i]) game.tap(i); else if (!mouse && joined[i] && now() > quiet) { const x = (pads[i].x + 1) / 2 * innerWidth, y = (1 - pads[i].y) / 2 * innerHeight; for (const b of picks) { const r = b.getBoundingClientRect(); if (!b.disabled && x > r.left && x < r.right && y > r.top && y < r.bottom) { Snd.clack(2); b.click(); break; } } } };
  });

  // ---- 毎フレーム ----
  let prev = now(), txt = [];
  function frame() {
    const t = now(), dt = Math.min(.05, t - prev); prev = t;
    mouseTick(t); pads.forEach(p => p.update(dt)); if (scr === 'lobby' || scr === 'photo') lobbyTick(); pointer(dt, t);
    if (game) {
      game.update(dt, t);
      for (let i = 0; i < 4; i++) { const e = $('pl' + i), h = game.plate(i); if (txt[i] !== h || !e.dataset.s) { e.querySelector('.v').innerHTML = h; txt[i] = h; e.dataset.s = 1; } e.classList.toggle('lost', !mouse && joined[i] && t - pads[i].last > 1.2); }
      const l = playing ? game.left() : ''; if ($('left').textContent !== l) $('left').textContent = l;
      if (playing && game.done) finish();
    } else dar.forEach((d, i) => {
      if (podium) { if (resPlace[i] === 1 && Math.random() < dt * 2) { d.jump(6); world.burst(d.g.position.clone().add(V(0, 3.5, 0)), [0xe02418, 0xf5b800, 0xffffff, 0x1c5ee8, 0x18a844], 10, 5, .1); } d.hand.position.y = 1.1 + (resPlace[i] === 1 ? Math.abs(Math.sin(t * 6)) : 0); return; }
      const p = pads[i]; if (joined[i] && p.on) d.pose(p.x, p.y, p.ang); else d.pose(0, Math.sin(t * 2 + i) * .15, Math.sin(t * 1.5 + i) * .12); if (scr === 'title' && Math.random() < dt * .25) d.jump(6);
    });
    dar.forEach(d => d.update(dt, t)); world.render(dt); requestAnimationFrame(frame);
  }
  // だるまの「福」や名札の字は画像に描くので、書体を先に読みこんでから描き直す
  document.fonts && Promise.all([document.fonts.load('900 84px "Zen Maru Gothic"', '福'), document.fonts.load('400 54px "Dela Gothic One"', '1234PCU')]).catch(() => {}).then(() => dar.forEach(d => { const l = d.lb; d.lb = ''; d.draw(); d.label(l); }));
  lineup(); world.view([0, 2.4, 13.5], [0, 3.1, 0], true); frame();
  window.__t = { // 動作確認用
    pads, eye, world, dar, get game() { return game; }, get scr() { return scr; }, joined, total };
}
