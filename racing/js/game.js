'use strict';
// 夕凪グランプリ：画面の切り替え・入力・音・記録。
(function () {
  const $ = id => document.getElementById(id);
  const canvas = $('screen'), field = $('field'), overlay = $('overlay'), msg = $('msg'), mapG = $('map').getContext('2d');
  const view = RaceDraw.create(canvas);
  const LAPS = 3;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  // ---- 保存 ----
  const store = {
    get(k, d) { try { const v = localStorage.getItem('racing.' + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('racing.' + k, String(v)); } catch (e) { /* 保存できなくても遊べる */ } },
  };
  const REV = 2;                 // コースの形を変えたら上げる（前のコースの記録とまざらないように）
  const record = (kind, id) => { const v = +store.get(`${kind}${REV}.${id}`, 0); return v > 0 ? v : 0; };
  function saveRecord(kind, id, t) {      // 新記録なら true
    const old = record(kind, id);
    if (old && old <= t) return false;
    store.set(`${kind}${REV}.${id}`, t.toFixed(3));
    return true;
  }
  const MODES = { race: { name: '1レース' }, gp: { name: 'グランプリ', sub: '3戦の合計点' }, time: { name: 'タイムアタック', sub: 'ひとりで走る' } };
  const GAS = { auto: { name: '自動' }, manual: { name: '手動' } };
  const STEER = { wheel: { name: 'ハンドル' }, button: { name: '◀ ▶' } };   // スマホのハンドル操作
  const COURSES = {};
  for (const c of RaceCourse.COURSES) COURSES[c.id] = { name: c.name, sub: c.level, desc: c.desc, def: c };
  const opts = { mode: 'race', course: 'coast', car: 'balance', level: 'normal', gas: isTouch ? 'auto' : 'manual', steer: 'wheel' };
  const TABLES = { mode: MODES, course: COURSES, car: RaceSim.CARS, level: RaceSim.LEVELS, gas: GAS, steer: STEER };
  for (const k in opts) { const v = store.get('opt.' + k, opts[k]); if (Object.prototype.hasOwnProperty.call(TABLES[k], v)) opts[k] = v; }

  const fmt = t => { const d = Math.round(t * 100); return `${Math.floor(d / 6000)}:${String(Math.floor(d / 100) % 60).padStart(2, '0')}.${String(d % 100).padStart(2, '0')}`; };

  // ---- 音 ----
  let muted = store.get('muted', '0') === '1', ac = null, engine = null, skid = null, out = null;
  function audio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      out = ac.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ac.destination);
      // エンジン：2 つののこぎり波をこもらせた音
      const g = ac.createGain(), f = ac.createBiquadFilter(), a = ac.createOscillator(), b = ac.createOscillator();
      g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 600; a.type = 'sawtooth'; b.type = 'square';
      a.connect(f); b.connect(f); f.connect(g); g.connect(out); a.start(); b.start();
      engine = { g, f, a, b };
      // タイヤ・土の音：雑音
      const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.createBufferSource(), nf = ac.createBiquadFilter(), ng = ac.createGain();
      n.buffer = buf; n.loop = true; nf.type = 'bandpass'; nf.Q.value = 3; ng.gain.value = 0;
      n.connect(nf); nf.connect(ng); ng.connect(out); n.start();
      skid = { f: nf, g: ng, buf };
    } catch (e) { ac = null; }
  }
  function beep(freq, len, type = 'square', vol = 0.16, to = freq, delay = 0) {
    if (!ac || !out) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len);
  }
  function thud(vol) {
    if (!ac || !skid) return;
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
    n.buffer = skid.buf; f.type = 'lowpass'; f.frequency.value = 700; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    n.connect(f); f.connect(g); g.connect(out); n.start(); n.stop(t + 0.35);
  }
  function engineSound(on) {
    if (!ac || !engine) return;
    const t = ac.currentTime, set = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k);
    if (!on) { set(engine.g.gain, 0); set(skid.g.gain, 0); return; }
    const v = S.me.v / RaceSim.TOP;
    const gear = Math.min(4, Math.floor(v * 5)), rev = v < 0.02 ? 0.12 : 0.45 + (v * 5 - gear) * 0.5 + gear * 0.07;
    set(engine.a.frequency, 45 + rev * 95); set(engine.b.frequency, (45 + rev * 95) * 0.502);
    set(engine.f.frequency, 350 + rev * 700 + (S.me.turbo ? 900 : 0)); set(engine.g.gain, 0.1 + v * 0.05);
    set(skid.f.frequency, S.offroad ? 260 : S.drift ? 1150 : 1500); set(skid.g.gain, S.offroad ? Math.min(0.3, v) : S.squeal * (S.drift ? 0.17 : 0.12));
  }
  function showSound() { $('sound').classList.toggle('off', muted); }
  function toggleSound() { muted = !muted; store.set('muted', muted ? '1' : '0'); audio(); if (out) out.gain.value = muted ? 0 : 0.5; showSound(); }

  // ---- 状態 ----
  let state = 'title';          // title / count / race / after（ゴール後） / result / pause
  let resume = null, S = null, clock = 0, count = 0, after = 0, shake = 0, msgUntil = 0, bonusUntil = 0, gp = null, built = {};
  const courseOf = id => built[id] || (built[id] = RaceCourse.build(COURSES[id].def));
  const say = (text, sec = 1.6, big = false) => { msg.textContent = text; msg.classList.toggle('big', big); msgUntil = clock + sec; };

  function demo() {
    S = RaceSim.create({ course: courseOf(opts.course), car: opts.car, level: 'normal', laps: 99, auto: true });
    for (let i = 0; i < 60 * 9; i++) S.step({}, 1 / 60);
    S.events.length = 0; view.clear();
  }
  function setBody() {
    document.body.classList.toggle('touch', isTouch);
    document.body.classList.toggle('wheel', isTouch && opts.steer === 'wheel');
    document.body.classList.toggle('auto', opts.gas === 'auto');
    document.body.classList.toggle('demo', state === 'title');
    document.body.classList.toggle('time', opts.mode === 'time');
    resize();
  }
  function resize() { const w = field.clientWidth, h = field.clientHeight; if (w > 0 && h > 0) view.resize(w, h); }

  // ---- 画面 ----
  function panel(html, actions) {
    overlay.innerHTML = `<div class="panel">${html}</div>`;
    overlay.classList.remove('hidden');
    for (const k in actions) overlay.querySelectorAll(`[data-act="${k}"]`).forEach(b => b.addEventListener('click', () => { audio(); actions[k](b); }));
  }
  const hide = () => { overlay.classList.add('hidden'); overlay.innerHTML = ''; if (document.activeElement) document.activeElement.blur(); };

  function title() {
    state = 'title'; gp = null; msg.textContent = '';
    demo(); setBody(); titlePanel();
  }
  function titlePanel() {
    const sc = overlay.querySelector('.panel') ? overlay.querySelector('.panel').scrollTop : 0;
    const row = (key, label, body = o => o.name + (o.sub ? `<small>${o.sub}</small>` : '')) =>
      `<div class="opt"><span class="lbl">${label}</span><div class="row">${Object.keys(TABLES[key]).map(v =>
        `<button data-act="set" data-key="${key}" data-val="${v}" class="${opts[key] === v ? 'on' : ''}" aria-pressed="${opts[key] === v}">${body(TABLES[key][v], v)}</button>`).join('')}</div></div>`;
    const lap = record('lap', opts.course), total = record('total', opts.course);
    panel(`<h1>夕凪グランプリ</h1>
      ${row('mode', 'あそびかた')}
      ${opts.mode === 'gp' ? '<p class="desc">3 つのコースを順に走り、順位の点数（10・8・6・5・4・3・2・1）の合計をきそいます</p>' : row('course', 'コース') +
        `<p class="desc">${COURSES[opts.course].desc}</p><p class="rec">ベストラップ ${lap ? fmt(lap) : '--'}　${LAPS}周 ${total ? fmt(total) : '--'}</p>`}
      ${row('car', '車', (o, v) => `<canvas data-car="${v}" width="120" height="77"></canvas>${o.name}`)}
      <p class="desc">${RaceSim.CARS[opts.car].desc}</p>
      ${opts.mode === 'time' ? '' : row('level', 'ライバルの強さ')}
      ${isTouch ? `<div class="pair">${row('steer', 'ハンドル操作')}${row('gas', 'アクセル')}</div>` : row('gas', 'アクセル')}
      <button class="go" data-act="start">スタート</button>
      <p class="keys">${isTouch ? (opts.steer === 'wheel' ? 'ハンドルを指で回す。離すとまっすぐに戻ります' : '◀ ▶ で曲がる。きついカーブの前ではブレーキ') : '← → ハンドル / ↑ アクセル / ↓ ブレーキ / Space・Shift ターボ / P ポーズ'}<br>曲がりながらブレーキをちょんと押す → ドリフト<br>水色の印を通る・前の車の真後ろを走る → ターボ回復</p>
      <a href="../index.html">← ゲーム一覧へ</a>`, {
      set(b) {
        const k = b.dataset.key, v = b.dataset.val; opts[k] = v; store.set('opt.' + k, v);
        if (k === 'course' || k === 'car') demo();
        setBody(); titlePanel();
        const same = overlay.querySelector(`[data-key="${k}"][data-val="${v}"]`); if (same) same.focus({ preventScroll: true });
      },
      start() { if (opts.mode === 'gp') gp = { round: 0, points: {} }; begin(); },
    });
    overlay.querySelector('.panel').scrollTop = sc;
    overlay.querySelectorAll('canvas[data-car]').forEach(c => RaceDraw.carIcon(c, RaceSim.CARS[c.dataset.car].color));
  }

  const courseId = () => gp ? RaceCourse.COURSES[gp.round].id : opts.course;
  function begin() {
    hide(); release(); view.clear(); bonusUntil = 0;
    S = RaceSim.create({ course: courseOf(courseId()), laps: LAPS, car: opts.car, level: opts.level, mode: opts.mode === 'time' ? 'time' : 'race' });
    state = 'count'; count = 4.2; after = 0; shake = 0; setBody();
    say((gp ? `第${gp.round + 1}戦\n` : '') + COURSES[courseId()].name, 1.2);
    hud();
  }
  function finish() {
    state = 'after'; after = 3;
    const id = courseId(), t = S.me.finish;
    S.record = saveRecord('total', id, t);
    say(opts.mode === 'time' ? 'ゴール！' : `${S.rank()}位でゴール！`, 3);
    const win = opts.mode === 'time' || S.rank() <= 3;
    (win ? [523, 659, 784, 1047] : [440, 392, 349]).forEach((f, i) => beep(f, 0.22, 'square', 0.14, f, i * 0.14));
  }
  const line = (r, v) => `<tr class="${r.player ? 'me' : ''}"><td class="n">${r.pos}</td><td><i style="background:${r.color}"></i>${r.name}</td>${v.map(x => `<td class="n">${x}</td>`).join('')}</tr>`;
  function result() {
    state = 'result'; msg.textContent = '';
    const res = S.result(), me = res.find(r => r.player), best = Math.min(...S.lapTimes);
    const notes = `${S.record ? `<p class="rec">★ ${LAPS}周の新記録！</p>` : ''}${S.lapRecord ? '<p class="rec">★ ベストラップの新記録！</p>' : ''}`;
    const laps = `<p>タイム ${fmt(me.time)}<br>${S.lapTimes.map((t, i) => `${i + 1}周 ${t === best ? `<span style="color:#ffd060">${fmt(t)}</span>` : fmt(t)}`).join('　')}</p>`;
    if (opts.mode === 'time') {
      panel(`<h2>${COURSES[courseId()].name}</h2>${laps}${notes}<button class="go" data-act="again">もう一度</button><br><button class="sub" data-act="title">タイトルへ</button>`, { again: begin, title });
      return;
    }
    if (gp) res.forEach(r => { gp.points[r.id] = (gp.points[r.id] || 0) + r.points; });
    const head = me.pos === 1 ? '優勝！' : me.pos <= 3 ? `${me.pos}位 表彰台！` : `${me.pos}位`;
    panel(`<h2>${head}</h2>${laps}${notes}<table>${res.map(r => line(r, gp ? [fmt(r.time), `+${r.points}点`] : [fmt(r.time)])).join('')}</table>
      ${gp ? '<button class="go" data-act="table">総合順位へ</button>' : '<button class="go" data-act="again">もう一度</button><br><button class="sub" data-act="title">タイトルへ</button>'}`,
    { again: begin, title, table: () => standings(res) });
  }
  function standings(res) {
    const last = gp.round === RaceCourse.COURSES.length - 1;
    // 同点なら、いまのレースで前にいたほうを上にする
    const all = res.slice().sort((a, b) => gp.points[b.id] - gp.points[a.id] || a.pos - b.pos).map((r, i) => Object.assign({}, r, { pos: i + 1 }));
    const me = all.find(r => r.player);
    panel(`<h2>${last ? (me.pos === 1 ? '総合優勝！' : `総合 ${me.pos}位`) : `総合順位（${gp.round + 1} / ${RaceCourse.COURSES.length} 戦）`}</h2>
      <table>${all.map(r => line(r, [`${gp.points[r.id]}点`])).join('')}</table>
      ${last ? '<button class="go" data-act="title">タイトルへ</button>' : `<p>次は「${RaceCourse.COURSES[gp.round + 1].name}」</p><button class="go" data-act="next">次のレースへ</button>`}`,
    { title, next() { gp.round++; begin(); } });
  }
  function pause() {
    if (state !== 'race' && state !== 'count') return;
    resume = state; state = 'pause'; release();
    panel(`<h2>ポーズ</h2><button class="go" data-act="go">つづける</button><br>${gp ? '' : '<button class="sub" data-act="again">やりなおす</button>'}<button class="sub" data-act="title">タイトルへ</button>`, { go: unpause, again: begin, title });
  }
  function unpause() { if (state !== 'pause') return; state = resume; hide(); }

  // ---- 入力 ----
  const keys = {}, held = {};    // held: 指ごとに押しているボタン
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', KeyZ: 'gas', ArrowDown: 'brake', KeyS: 'brake', KeyX: 'brake', Space: 'turbo', ShiftLeft: 'turbo', ShiftRight: 'turbo' };
  const down = k => !!keys[k] || Object.values(held).includes(k);
  function release() { for (const k in keys) keys[k] = false; for (const k in held) delete held[k]; grip = null; wheelAt = 0; showWheel(); lightPad(); }
  function lightPad() { document.querySelectorAll('#pad button').forEach(b => b.classList.toggle('hit', Object.values(held).includes(b.dataset.key))); }
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) { toggleSound(); return; }
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { state === 'pause' ? unpause() : pause(); return; }
    if (!overlay.classList.contains('hidden')) {
      if (e.code === 'Enter' && !e.repeat && !(document.activeElement && /^(BUTTON|A)$/.test(document.activeElement.tagName))) { const b = overlay.querySelector('.go'); if (b) { e.preventDefault(); b.click(); } }
      return;
    }
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
  // 画面のハンドル。つかんだところが指についてくるように回し、離すとまっすぐに戻る
  const WHEEL_MAX = 100;         // いっぱいに切ったときの角度（度）
  const WHEEL_BACK = 520;        // 離したときに戻る速さ（度／秒）
  const wheel = $('wheel'), wheelSvg = wheel.firstElementChild;
  let grip = null, wheelAt = 0;
  function showWheel() { wheelSvg.style.transform = `rotate(${wheelAt.toFixed(1)}deg)`; wheel.classList.toggle('hit', !!grip); }
  wheel.addEventListener('pointerdown', e => {
    if (grip) return;
    e.preventDefault(); audio();
    const b = wheel.getBoundingClientRect(), r = b.width / 2, cx = b.left + r, cy = b.top + r;
    // 真ん中をつかんだときは角度が決まらないので、左右へのずらしで回す
    grip = { id: e.pointerId, cx, cy, r, x: e.clientX, a: Math.atan2(e.clientY - cy, e.clientX - cx), hub: Math.hypot(e.clientX - cx, e.clientY - cy) < r * 0.4, raw: wheelAt };
    showWheel();
  });
  window.addEventListener('pointermove', e => {
    if (!grip || e.pointerId !== grip.id) return;
    const dx = e.clientX - grip.cx, dy = e.clientY - grip.cy;
    if (grip.hub) grip.raw += (e.clientX - grip.x) / grip.r * 90;
    else if (Math.hypot(dx, dy) > grip.r * 0.2) {
      const a = Math.atan2(dy, dx); let d = a - grip.a;
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      grip.raw += d * 180 / Math.PI; grip.a = a;
    }
    grip.x = e.clientX;
    wheelAt = grip.raw = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, grip.raw));   // 切りすぎた分はためず、戻すとすぐ効く
    showWheel();
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, e => { if (grip && e.pointerId === grip.id) { grip = null; showWheel(); } });
  function wheelBack(dt) {
    if (grip || !wheelAt) return;
    wheelAt = Math.sign(wheelAt) * Math.max(0, Math.abs(wheelAt) - WHEEL_BACK * dt); showWheel();
  }
  const pad = $('pad');
  const padKey = e => { const b = document.elementFromPoint(e.clientX, e.clientY); const t = b && b.closest('#pad button'); return t ? t.dataset.key : null; };
  pad.addEventListener('pointerdown', e => { const k = padKey(e); if (!k) return; e.preventDefault(); audio(); held[e.pointerId] = k; lightPad(); });
  window.addEventListener('pointermove', e => {      // 指をすべらせて左右を持ちかえられる
    if (!held[e.pointerId]) return;
    const k = padKey(e);
    if (k && k !== held[e.pointerId]) { held[e.pointerId] = k; lightPad(); }
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, e => { if (held[e.pointerId]) { delete held[e.pointerId]; lightPad(); } });
  window.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (!e.target.closest('.panel')) e.preventDefault(); }, { passive: false });
  $('pause').addEventListener('click', () => { $('pause').blur(); pause(); });
  $('sound').addEventListener('click', () => { $('sound').blur(); toggleSound(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); engineSound(false); } });
  window.addEventListener('blur', () => pause());
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(field);

  // ---- 進行 ----
  function handle(e) {
    if (e.type === 'lap' && e.lap > 1) {
      const isBest = saveRecord('lap', courseId(), e.time);
      if (isBest) S.lapRecord = true;
      say(`${e.lap === LAPS ? 'ファイナルラップ！\n' : ''}${fmt(e.time)}${isBest ? ' ベスト！' : ''}`, 2.2);
      beep(880, 0.12); beep(1175, 0.2, 'square', 0.16, 1175, 0.12);
    } else if (e.type === 'goal') {
      if (saveRecord('lap', courseId(), e.time)) S.lapRecord = true;
      finish();
    } else if (e.type === 'bump') { thud(0.3 + e.power * 0.5); shake = Math.max(shake, 3 + e.power * 5); S.spark = true; }
    else if (e.type === 'crash') { thud(0.9); shake = 12; S.spark = true; }
    else if (e.type === 'bonus') {
      const name = { perfect: 'ナイスクリップ！', clip: 'クリップ！', corner: 'ナイスコーナー！' }[e.kind], n = e.kind === 'corner' ? 0 : e.combo;
      const text = `${name}${n > 1 ? ` ${n}連続` : ''} +${Math.round(e.gain * 100)}%`;
      $('bonus').textContent = text; $('bonus').className = e.kind; bonusUntil = clock + 1.1;
      const f = e.kind === 'corner' ? 660 : 784 * Math.pow(2, Math.min(4, n - 1) / 6);
      beep(f, 0.1, 'triangle', 0.25); beep(f * 1.5, 0.2, 'triangle', 0.25, f * 1.5, 0.08);
    }
    else if (e.type === 'drift') {
      $('bonus').textContent = `${e.level > 1 ? 'スーパードリフト！' : 'ドリフト！'} ${e.time.toFixed(1)}秒`; $('bonus').className = e.level > 1 ? 'perfect' : ''; bonusUntil = clock + 1.1;
      beep(300, 0.35, 'sawtooth', 0.12, e.level > 1 ? 1100 : 750);
    }
    else if (e.type === 'turbo') beep(220, 0.4, 'sawtooth', 0.1, 900);
  }
  function update(dt) {
    if (state === 'pause' || state === 'result') return;
    wheelBack(dt);
    if (state === 'count') {
      const b = Math.ceil(count); count -= dt;
      const c = Math.ceil(count);
      if (c !== b && c <= 3) {
        if (c > 0) { say(String(c), 0.9, true); beep(440, 0.15); }
        else { state = 'race'; say('GO!', 0.9, true); beep(880, 0.5); }
      }
      return;
    }
    const input = { left: down('left'), right: down('right'), brake: down('brake'), turbo: down('turbo'), gas: opts.gas === 'auto' || down('gas') };
    if (wheelAt && !input.left && !input.right) input.aim = wheelAt / WHEEL_MAX;
    S.step(input, dt);
    const ev = S.events.splice(0);
    if (state !== 'title') ev.forEach(handle);
    if (state === 'after') { after -= dt; if (after <= 0) result(); }
  }
  const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  let shownRank = '', shownLap = '';
  function hud() {
    if (state === 'title') return;
    const r = `${S.rank()}<small>/${S.cars.length}</small>`, l = `${Math.max(1, Math.min(LAPS, S.me.lap))}<small>/${LAPS}</small>`;
    if (r !== shownRank) $('rank').innerHTML = shownRank = r;
    if (l !== shownLap) $('lap').innerHTML = shownLap = l;
    text($('time'), fmt(S.me.finish || S.time));
    const best = record('lap', courseId());
    text($('best'), best ? fmt(best) : '--');
    text($('speed'), String(Math.round(S.me.v * RaceSim.KMH)));
    const g = $('gauge'); g.firstElementChild.style.width = `${Math.round(S.gauge * 100)}%`;
    g.classList.toggle('draft', S.draft); g.classList.toggle('on', S.me.turbo); g.classList.toggle('gain', clock < bonusUntil - 0.6);
    text($('gaugelabel'), S.me.turbo ? 'ターボ！' : S.drift ? 'ドリフト中' : S.draft ? 'スリップ！' : 'ターボ');
    RaceDraw.drawMap(mapG, 200, S);
  }
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
    if (state !== 'pause') clock += dt;
    shake = Math.max(0, shake - dt * 24);
    while (dt > 0.0001) { const d = Math.min(dt, 1 / 50); update(d); dt -= d; }
    if (clock > msgUntil && msg.textContent) msg.textContent = '';
    if (clock > bonusUntil || state === 'title' || state === 'result') text($('bonus'), '');
    S.paused = state === 'pause' || state === 'result';
    view.render(S, clock, shake);
    hud();
    engineSound(state === 'race' || state === 'count' || state === 'after');
  }
  showSound(); title();
  requestAnimationFrame(frame);
})();
