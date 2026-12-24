'use strict';
// ひだまりゴルフ：9 ホール回るゴルフゲーム。「かんたん」は針を金色で止めるだけ、「じっくり」は 3 回押し。
(function () {
  const canvas = document.getElementById('screen');
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx;   // 3D のときは、ボールやピンを粗いドットの絵（lo）に描く
  const field = document.getElementById('field');
  const overlay = document.getElementById('overlay');
  const $ = (id) => document.getElementById(id);
  const $hole = $('hole'), $par = $('par'), $strokes = $('strokes'), $total = $('total');
  const $clubName = $('clubName'), $clubDist = $('clubDist');
  const $shot = $('shot'), $sound = $('sound');

  // 押せない見た目にする。disabled にすると iPhone ではタップの処理が届かず、
  // 続けて押したときにダブルタップの拡大が起きるので、aria-disabled だけを使う（押されたかは各処理で確かめる）
  const setOff = (el, off) => { if (off) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); };
  const isOff = (el) => el.getAttribute('aria-disabled') === 'true';

  // ---- 設定 ----
  const PX = 3;           // コース画像の 1 ヤードあたりのピクセル数
  const G = 30;           // 重力（ヤード/秒²）
  const WIND_K = 0.85;    // 風 1m/s あたりの横向きの加速度（ヤード/秒²）
  const CURVE_K = 200;    // インパクトのずれ → 曲がり（ヤード/秒²）
  const JUST = 0.025;     // インパクトがこの範囲なら「ジャスト」
  const ROLL_G = 21;      // 坂で転がる球にかかる加速度（傾き 1 あたり、ヤード/秒²）
  const CLUBS = [
    { id: '1W', name: 'ドライバー', carry: 230, loft: 13, keep: 0.42, curve: 1.25 },
    { id: '3W', name: '3番ウッド', carry: 210, loft: 15, keep: 0.36, curve: 1.15 },
    { id: '5I', name: '5番アイアン', carry: 180, loft: 20, keep: 0.28, curve: 1.05 },
    { id: '7I', name: '7番アイアン', carry: 155, loft: 27, keep: 0.2, curve: 1 },
    { id: '9I', name: '9番アイアン', carry: 130, loft: 35, keep: 0.14, curve: 0.9 },
    { id: 'PW', name: 'ピッチング', carry: 105, loft: 43, keep: 0.1, curve: 0.8 },
    { id: 'SW', name: 'サンド', carry: 80, loft: 53, keep: 0.06, curve: 0.7 },
    { id: 'PT', name: 'パター', carry: 0, loft: 0, putter: true },
  ];
  const PT = CLUBS.length - 1;
  // 地面の種類
  const OB = 0, ROUGH = 1, FAIRWAY = 2, TEE = 3, GREEN = 4, BUNKER = 5, WATER = 6;
  const LIE = [
    { name: 'OB', shot: 30, putt: 30, rest: 0.2, err: 1 },
    { name: 'ラフ', shot: 70, putt: 30, rest: 0.12, err: 1.4 },
    { name: 'フェアウェイ', shot: 28, putt: 10, rest: 0.28, err: 1 },
    { name: 'ティー', shot: 28, putt: 10, rest: 0.28, err: 1 },
    { name: 'グリーン', shot: 9, putt: 4.2, rest: 0.22, err: 1 },
    { name: 'バンカー', shot: 400, putt: 400, rest: 0, err: 1.6 },
    { name: '池', shot: 999, putt: 999, rest: 0, err: 1 },
  ];
  // クラブセット
  //   dist: 飛距離  curve: ねらって曲げる大きさ  hmul: 高い球・低い球の差  just: 金色・ジャストの帯の幅
  //   miss: インパクトのずれによる曲がり  keep: 落ちてからの転がり  back / top: 強いスピンで戻る・走る速さ
  //   combo: 何連続でスーパーショットか  sup: そのときの飛距離  near: ピンをねらうときのばらつき
  //   tough: ラフ・バンカーでも金色がせまくならない  easySpin: 1 回押すだけで強いスピン
  //   col: 色  trail: 軌道の形  fx: インパクトの絵の大きさ  stat: 画面の目もり（飛距離・曲げ・スピン・金色）
  const BASE = { dist: 1, curve: 1, hmul: 1, just: 1, miss: 1, keep: 1, back: 1, top: 1, combo: 3, sup: 1.15, near: 1, fx: 1 };
  const SETS = {
    standard: { ...BASE, name: 'バランス', col: [110, 220, 110], stat: [3, 3, 3, 3], combo: 2,
      skill: 'のりのり', desc: '2 連続パーフェクトで、もうスーパーショット（ほかは 3 連続）', desc2: 'くせがなく、どんなコースでも同じように打てる' },
    power: { ...BASE, name: 'パワー', col: [255, 96, 64], stat: [5, 1, 2, 1], trail: 'thick', fx: 1.3,
      dist: 1.18, curve: 0.3, hmul: 0.5, just: 0.68, keep: 1.35, back: 0.6, top: 1.35, sup: 1.25,
      skill: 'かっとばし', desc: 'とにかく飛んで、よく転がる。スーパーショットは 25% 増し。金色はせまい', desc2: 'とにかく飛んで、よく転がる。曲げられず、白い帯はせまい' },
    tech: { ...BASE, name: '技巧派', col: [90, 180, 255], stat: [1, 5, 3, 5], trail: 'star',
      dist: 0.88, curve: 2.3, hmul: 1.5, just: 1.6, miss: 0.5, keep: 0.85, tough: true,
      skill: 'どこからでも', desc: 'ラフやバンカーでも金色がせまくならない。ぐいっと大きく曲がる。飛ばない', desc2: 'ラフやバンカーでもミスが大きくならない。ぐいっと大きく曲がる。飛ばない' },
    spin: { ...BASE, name: 'スピン', col: [205, 130, 255], stat: [2, 3, 5, 3], trail: 'coil',
      dist: 0.94, curve: 1.2, hmul: 1.1, keep: 0.4, back: 1.45, near: 0.65, easySpin: true,
      skill: 'ギュルギュル', desc: '▲▼を 1 回押すだけで強いスピン。戻りは 2 倍で、ピンのそばにピタッと止まる', desc2: '▲▼を 1 回押すだけで強いスピン。戻りは 2 倍で、グリーンでピタッと止まる' },
  };
  let SET = SETS.standard;
  const justW = () => JUST * SET.just;
  const SWINGS = {
    simple: { name: 'かんたん', desc: '針を金色で止めるだけ。向きとクラブはキャディにおまかせ' },
    normal: { name: 'じっくり', desc: '向き・クラブ・球すじ・風を自分で考える 3 回押し' },
  };
  const WINDS = {
    none: { name: 'なし', min: 0, max: 0 },
    normal: { name: 'ふつう', min: 0, max: 4 },
    strong: { name: 'つよい', min: 2, max: 8 },
  };

  // ---- コース（ヤード単位。ティーが (0,0)、画面の上（y が負）へ進む） ----
  //   pts: コースの中心線（最後がグリーンの中心）  fw: フェアウェイの幅  fwStart: フェアウェイが始まる距離
  //   green: グリーンの半径  slope: グリーン全体の傾き（ボールが転がる向きの加速度。ほかに小さな起伏が乗る）
  //   bunkers: [x,y,半径]  water: [x,y,横半径,縦半径]  trees: [x,y,半径]
  const HIDAMARI = [
    { par: 4, pts: [[0, 0], [0, -120], [5, -240], [25, -355]], fw: 42, green: 15, slope: [0.35, 0.2],
      bunkers: [[-26, -232, 10], [31, -252, 9], [-14, -372, 8], [42, -345, 7]],
      trees: [[36, -150, 7], [-38, -180, 8], [-32, -300, 7], [44, -300, 8]] },
    { par: 3, pts: [[0, 0], [0, -75], [8, -155]], fw: 30, fwStart: 118, green: 13, slope: [-0.45, 0.3],
      water: [[2, -82, 40, 24]], bunkers: [[-17, -166, 7], [23, -150, 6]],
      trees: [[-35, -40, 8], [34, -120, 7]] },
    { par: 5, pts: [[0, 0], [0, -150], [-10, -270], [-90, -390], [-150, -490]], fw: 40, green: 16, slope: [0.3, -0.45],
      water: [[-92, -447, 18, 12]], bunkers: [[26, -282, 11], [-128, -512, 7], [-168, -472, 7], [-40, -258, 8]],
      trees: [[-55, -290, 9], [-70, -310, 8], [-46, -326, 8], [-30, -100, 8], [32, -170, 8]] },
    { par: 4, pts: [[0, 0], [5, -140], [15, -240], [100, -350]], fw: 38, green: 14, slope: [-0.3, -0.4],
      water: [[54, -212, 24, 44]], bunkers: [[-22, -252, 10], [84, -372, 8], [121, -337, 7]],
      trees: [[-30, -120, 8], [-40, -300, 9], [50, -300, 7]] },
    { par: 3, pts: [[0, 0], [-5, -90], [-15, -185]], fw: 30, fwStart: 130, green: 14, slope: [0.55, 0],
      bunkers: [[-36, -186, 8], [6, -196, 8], [-18, -208, 7], [1, -168, 5]],
      trees: [[26, -100, 9], [-40, -80, 9], [-46, -150, 8]] },
    { par: 4, pts: [[0, 0], [0, -150], [-10, -330]], fw: 44, green: 13, slope: [0, 0.5],
      water: [[-6, -275, 56, 6]], bunkers: [[-30, -200, 9], [20, -215, 9], [-6, -352, 8]],
      trees: [[32, -90, 8], [-34, -60, 8], [30, -300, 8]] },
    { par: 5, pts: [[0, 0], [30, -180], [-25, -360], [0, -525]], fw: 40, green: 15, slope: [-0.4, 0.35],
      water: [[-34, -228, 20, 30]], bunkers: [[50, -340, 10], [-42, -402, 9], [23, -540, 8], [-20, -522, 7]],
      trees: [[60, -150, 8], [30, -300, 8], [-50, -300, 8], [26, -440, 8]] },
    { par: 4, pts: [[0, 0], [-20, -200], [-15, -300], [5, -415]], fw: 36, green: 14, slope: [0.25, 0.5],
      bunkers: [[-46, -230, 10], [6, -240, 10], [25, -420, 8], [-14, -431, 7]],
      trees: [[22, -120, 8], [-50, -130, 8], [30, -320, 8], [-42, -330, 8]] },
    { par: 4, pts: [[0, 0], [0, -230], [-30, -310], [-45, -390]], fw: 42, green: 15, slope: [0.45, 0.35],
      water: [[-14, -357, 20, 14]], bunkers: [[-70, -396, 8], [-32, -411, 7], [26, -236, 10], [-26, -224, 9]],
      trees: [[30, -150, 9], [-35, -100, 8], [-70, -330, 8]] },
  ];
  // くせの強いコース。ほかに使える項目：
  //   rise: [高さの変化, 始まる距離, 終わる距離]（中心線にそってティーからの高さが変わる。距離を省くとホール全体）
  //   mounds: [x,y,高さ,半径]（大きな丘やくぼみ）  hillAmp: ふつうの起伏の大きさ（1 が標準）
  //   water の 5 番目の数：池の中心からこの半径の内側は陸（アイランドグリーン用）
  //   note: ホールの紹介
  const ARASHI = [
    { par: 4, note: '高台からの打ち下ろし。飛びすぎに注意',
      pts: [[0, 0], [0, -200], [-15, -390]], fw: 46, green: 15, slope: [0.3, 0.3], rise: [-24],
      bunkers: [[-28, -215, 10], [26, -262, 9], [8, -404, 8], [-36, -382, 7]],
      trees: [[40, -120, 8], [-40, -300, 8], [36, -330, 8]] },
    { par: 3, note: 'アイランドグリーン。外せば池',
      pts: [[0, 0], [0, -80], [0, -160]], fw: 28, fwStart: 999, green: 12, slope: [0.2, -0.3],
      water: [[0, -160, 44, 54, 15]], trees: [[-30, -30, 8], [30, -50, 8]] },
    { par: 5, note: 'ずっと上り坂。思ったより飛ばない',
      pts: [[0, 0], [10, -180], [-10, -330], [0, -480]], fw: 36, green: 14, slope: [0, 0.5], rise: [26],
      bunkers: [[-28, -190, 9], [20, -345, 9], [-16, -498, 7], [18, -470, 7]],
      trees: [[-30, -100, 8], [35, -160, 8], [-35, -250, 9], [25, -300, 8], [-30, -420, 8], [30, -440, 7]] },
    { par: 5, note: 'ティーの前は大きな池。まず150yをこえて',
      pts: [[0, 0], [0, -260], [40, -400], [40, -510]], fw: 38, fwStart: 150, green: 15, slope: [-0.3, 0.3],
      water: [[0, -95, 58, 46], [10, -432, 18, 22]], bunkers: [[70, -500, 8], [18, -528, 7], [-25, -262, 10]],
      trees: [[45, -200, 8], [-45, -330, 8]] },
    { par: 3, note: '大きな打ち下ろし。番手を下げて',
      pts: [[0, 0], [0, -100], [10, -195]], fw: 28, fwStart: 150, green: 15, slope: [-0.35, 0.25], rise: [-32, 10, 170],
      bunkers: [[-18, -207, 8], [29, -190, 7], [12, -220, 7]], trees: [[-30, -60, 9], [30, -110, 9]] },
    { par: 4, note: '池にそって右へ。池ごえの近道も',
      pts: [[0, 0], [0, -220], [60, -330], [150, -380]], fw: 40, green: 14, slope: [0.35, -0.2],
      water: [[78, -232, 55, 60]], bunkers: [[-26, -235, 10], [130, -402, 8], [170, -366, 7], [22, -344, 8]],
      trees: [[-35, -150, 8], [-40, -300, 9]] },
    { par: 4, note: '台の上のグリーン。手前の坂は転がり戻る',
      pts: [[0, 0], [0, -200], [15, -320]], fw: 40, green: 13, slope: [0, 0.35], rise: [18, 225, 292],
      bunkers: [[-19, -316, 6], [31, -330, 6], [10, -339, 6]], trees: [[35, -120, 8], [-35, -170, 8]] },
    { par: 3, note: '池につき出たグリーン。逃げるなら左',
      pts: [[0, 0], [0, -70], [-5, -135]], fw: 26, fwStart: 999, green: 12, slope: [-0.3, 0.2],
      water: [[20, -85, 40, 40], [27, -140, 19, 30]], bunkers: [[-25, -143, 6], [-12, -153, 5]], trees: [[-40, -60, 8]] },
    { par: 5, note: 'うねるフェアウェイ。最後はクリークごえ',
      pts: [[0, 0], [0, -200], [-20, -380], [0, -530]], fw: 40, green: 15, slope: [0.25, 0.4], rise: [-8], hillAmp: 0.4,
      mounds: [[0, -150, 6, 24], [-8, -250, -5, 24], [-16, -330, 6, 22], [-8, -420, -4, 20]],
      water: [[-8, -472, 62, 6]], bunkers: [[25, -210, 10], [-45, -370, 9], [20, -542, 7], [-20, -546, 7]],
      trees: [[35, -100, 8], [-40, -150, 8], [30, -400, 8]] },
  ];
  const COURSES = {
    hidamari: { name: 'ひだまりコース', desc: 'ひろびろとした、やさしいコース', holes: HIDAMARI },
    arashi: { name: 'あらし山コース', desc: '高低差・池越え・アイランドグリーン', holes: ARASHI },
  };
  let COURSE = HIDAMARI, HOLES = 9, PAR_TOTAL = 36;
  function useCourse(k) {
    COURSE = COURSES[k].holes; HOLES = COURSE.length; PAR_TOTAL = COURSE.reduce((a, h) => a + h.par, 0);
  }

  // ---- 保存 ----
  const store = {
    get(k, d) { try { const v = localStorage.getItem('golf.' + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('golf.' + k, String(v)); } catch (e) { /* 保存できなくても遊べる */ } },
    del(k) { try { localStorage.removeItem('golf.' + k); } catch (e) { /* なにもしない */ } },
  };
  const opts = { swing: 'simple', wind: 'normal', course: 'hidamari', set: 'standard' };
  for (const [k, table] of [['swing', SWINGS], ['wind', WINDS], ['course', COURSES], ['set', SETS]]) {
    const v = store.get(k, opts[k]);
    if (table[v]) opts[k] = v;
  }
  useCourse(opts.course);
  SET = SETS[opts.set];
  const simple = () => opts.swing === 'simple';
  const windKey = () => (simple() ? 'none' : opts.wind);   // かんたんでは風なし
  const bestKey = () => `best.${opts.course === 'hidamari' ? '' : opts.course + '.'}${opts.set === 'standard' ? '' : opts.set + '.'}${opts.swing}.${windKey()}`;
  const getBest = () => { const v = parseInt(store.get(bestKey(), ''), 10); return v > 0 ? v : 0; };
  function loadSave() {
    try {
      const s = JSON.parse(store.get('save', 'null'));
      if (s && s.swing === 'easy') s.swing = 'simple';   // むかしの 2 回押し
      if (s && Array.isArray(s.scores) && s.scores.length > 0 && SWINGS[s.swing] && WINDS[s.wind] && COURSES[s.course || 'hidamari'] && s.scores.length < COURSES[s.course || 'hidamari'].holes.length) return s;
    } catch (e) { /* こわれていたら無視 */ }
    return null;
  }

  // ---- スター（ホールごとに 3 つ。1：パー以内、2：バーディー以上、4：コース上のスター） ----
  function starsOf(k) {
    try { const a = JSON.parse(store.get('stars.' + k, '[]')); if (Array.isArray(a)) return COURSES[k].holes.map((_, i) => a[i] & 7); } catch (e) { /* こわれていたら 0 から */ }
    return COURSES[k].holes.map(() => 0);
  }
  const bits = (v) => (v & 1) + (v >> 1 & 1) + (v >> 2 & 1);
  const starSum = (k) => starsOf(k).reduce((a, v) => a + bits(v), 0);
  const starTotal = () => Object.keys(COURSES).reduce((a, k) => a + starSum(k), 0);
  function addStars(k, i, v) { const a = starsOf(k); a[i] |= v; store.set('stars.' + k, JSON.stringify(a)); }
  // スターの数でふえる服（need 個で着られる。trail は球の尾の色）
  const OUTFITS = [
    { name: 'ひだまり', need: 0, shirt: [232, 84, 66], pants: [56, 78, 150], cap: [255, 255, 255], band: [232, 84, 66], pom: [232, 84, 66], shoe: [255, 255, 255], trail: '255,255,255' },
    { name: 'わかば', need: 5, shirt: [92, 196, 104], pants: [246, 240, 222], cap: [70, 158, 84], band: [255, 224, 110], pom: [255, 224, 110], shoe: [150, 96, 56], trail: '150,255,160' },
    { name: 'あおぞら', need: 12, shirt: [86, 176, 246], pants: [255, 255, 255], cap: [255, 255, 255], band: [48, 116, 214], pom: [86, 176, 246], shoe: [48, 116, 214], trail: '140,215,255' },
    { name: 'さくら', need: 20, shirt: [255, 160, 196], pants: [255, 250, 250], cap: [255, 196, 218], band: [240, 104, 156], pom: [255, 255, 255], shoe: [240, 104, 156], trail: '255,170,210' },
    { name: 'よぞら', need: 30, shirt: [104, 88, 190], pants: [58, 54, 96], cap: [58, 54, 120], band: [255, 214, 90], pom: [255, 214, 90], shoe: [255, 255, 255], trail: '190,160,255' },
    { name: 'おうごん', need: 42, shirt: [255, 206, 74], pants: [150, 84, 44], cap: [255, 226, 120], band: [214, 60, 52], pom: [255, 255, 255], shoe: [214, 60, 52], trail: '255,215,70' },
  ];
  let outfit = parseInt(store.get('outfit', '0'), 10) || 0;
  if (!OUTFITS[outfit] || OUTFITS[outfit].need > starTotal()) outfit = 0;

  // ---- 音 ----
  let muted = store.get('muted', '0') === '1';
  let ac = null;
  function audio() {
    if (muted) return null;
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC(); } catch (e) { return null; }
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type = 'square', vol = 0.08, slide = 0, delay = 0) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.1, freq = 1200, delay = 0, q = 0.8) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay;
    const len = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(a.destination); src.start(t);
  }
  const sfx = {
    tick() { tone(880, 0.03, 'square', 0.03); },
    // 長いクラブは低くて重い音、短いクラブは高くて軽い音
    hit(p, ci = 3) { noise(0.12 + (ci < 2 ? 0.1 : 0), 0.25, 1500 + ci * 420, 0, 1.5); tone(1000 + ci * 170 + p * 300, 0.05, 'triangle', 0.08); if (ci < 2) tone(170, 0.16, 'triangle', 0.12, -100); if (ci === 2 || ci === 4) tone(2300 + ci * 200, 0.16, 'triangle', 0.05, 0, 0.02); },
    putt() { tone(700, 0.05, 'triangle', 0.08); },
    perfect(n) { const b = 1 + Math.min(n, 4) * 0.12; [1047, 1319, 1568].forEach((f, i) => tone(f * b, 0.12, 'triangle', 0.09, 0, i * 0.05)); },
    good() { tone(988, 0.08, 'triangle', 0.07); },
    miss() { tone(260, 0.14, 'triangle', 0.08, -90); },
    charge() { for (let i = 0; i < 7; i++) tone(320 + i * 95, 0.05, 'sawtooth', 0.025, 60, i * 0.058); noise(0.42, 0.07, 2600, 0, 2); },
    dash(d) { noise(0.2, 0.16, d > 0 ? 1400 : 2200, 0, 0.8); tone(d > 0 ? 900 : 420, 0.18, 'triangle', 0.08, d > 0 ? -500 : 600); },
    star() { [1319, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.12, 'square', 0.05, 0, i * 0.06)); },
    just() { tone(1320, 0.08, 'triangle', 0.07, 0, 0.02); tone(1760, 0.1, 'triangle', 0.06, 0, 0.08); },
    land(v) { noise(0.08, Math.min(0.25, 0.05 + v * 0.004), 300); },
    sand() { noise(0.25, 0.2, 900, 0, 0.5); },
    tree() { noise(0.18, 0.18, 1800, 0, 0.6); tone(200, 0.08, 'square', 0.04); },
    water() { noise(0.5, 0.3, 500, 0, 0.6); tone(300, 0.3, 'sine', 0.06, -150); },
    ob() { tone(330, 0.2, 'square', 0.06); tone(220, 0.35, 'square', 0.06, 0, 0.18); },
    cup() { tone(1200, 0.06, 'triangle', 0.1); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.14, 'square', 0.06, 0, 0.25 + i * 0.1)); },
    cheer() { for (let i = 0; i < 6; i++) noise(0.25, 0.08, 1500 + Math.random() * 1500, 0.6 + i * 0.12, 2); },
    sad() { tone(392, 0.2, 'triangle', 0.06); tone(330, 0.3, 'triangle', 0.06, 0, 0.2); },
  };
  function updateSoundBtn() { $sound.classList.toggle('off', muted); }
  $sound.addEventListener('click', () => {
    muted = !muted; store.set('muted', muted ? '1' : '0'); updateSoundBtn();
    if (!muted) sfx.putt();
  });
  updateSoundBtn();

  // ---- 乱数・小物 ----
  const rnd = Math.random;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2; // だいたい -1〜1
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const yd = (v) => `${Math.round(v)}y`;
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  // ---- ホールの準備 ----
  let H = null; // いまのホール
  function prepHole(i) {
    const def = COURSE[i];
    const h = { idx: i, par: def.par, seed: i * 1.7 + 0.3 };
    h.pts = def.pts.map(([x, y]) => ({ x, y }));
    h.segs = []; let s = 0;
    for (let k = 0; k < h.pts.length - 1; k++) {
      const a = h.pts[k], b = h.pts[k + 1], len = dist(a.x, a.y, b.x, b.y);
      h.segs.push({ ax: a.x, ay: a.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, len, s0: s });
      s += len;
    }
    h.total = s;
    h.fw = def.fw / 2;
    h.fwStart = def.fwStart != null ? def.fwStart : 28;
    h.rw = 30;
    h.tee = h.pts[0];
    h.gc = h.pts[h.pts.length - 1];
    h.gr = def.green;
    h.slope = { x: def.slope[0], y: def.slope[1] };
    h.bunkers = (def.bunkers || []).map(([x, y, r], k) => ({ x, y, r, k: k * 2.1 + i }));
    h.water = (def.water || []).map(([x, y, rx, ry, ir], k) => ({ x, y, rx, ry, ir: ir || 0, k: k * 1.3 + i }));
    h.def = def; h.note = def.note || '';
    h.trees = (def.trees || []).map(([x, y, r]) => ({ x, y, r, h: r * 2.2 }));
    const sd = h.segs[0];
    h.teeDir = { x: sd.dx, y: sd.dy };
    // 範囲
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of h.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const m = h.fw + h.rw * 1.3 + 50;
    h.bounds = { x0: Math.floor(x0 - m), y0: Math.floor(y0 - m), x1: Math.ceil(x1 + m), y1: Math.ceil(y1 + m) };
    h.view = { x0: x0 - h.fw - 20, y0: y0 - h.gr - 15, x1: x1 + h.fw + 20, y1: y1 + 15 };
    buildHeights(h);
    // ピンの位置は毎回少し変わる（なるべく平らなところに切る）
    let bestPin = null, bestG = Infinity;
    for (let t = 0; t < 60; t++) {
      const a = rnd() * Math.PI * 2, r = h.gr * 0.6 * Math.sqrt(rnd());
      const px = h.gc.x + Math.cos(a) * r, py = h.gc.y + Math.sin(a) * r;
      if (terrainAt(h, px, py) !== GREEN || terrainAt(h, px, py + 3) !== GREEN) continue;
      const g = gradAt(h, px, py), m = Math.hypot(g.x, g.y);
      if (m < 0.03) { bestPin = { x: px, y: py }; break; }
      if (m < bestG) { bestG = m; bestPin = { x: px, y: py }; }
    }
    h.pin = bestPin || { x: h.gc.x, y: h.gc.y };
    renderCourse(h);
    return h;
  }

  // コース上のスターの候補：ショートはグリーンのピンから遠い側、ほかは 1 打目でとどくフェアウェイの、ハザードに近いところ
  function starSpots(h) {
    const c = [];
    if (h.par === 3) {
      for (let k = 0; k < 16; k++) for (const q of [0.6, 0.4]) {
        const a = h.seed + k * 0.3927, x = h.gc.x + Math.cos(a) * h.gr * q, y = h.gc.y + Math.sin(a) * h.gr * q;
        if (terrainAt(h, x, y) === GREEN) c.push({ x, y, r: 4, got: false, sc: dist(x, y, h.pin.x, h.pin.y) });
      }
    } else {
      for (let s = 115; s <= 215; s += 5) {
        const g = h.segs.find((q) => s <= q.s0 + q.len) || h.segs[h.segs.length - 1], t = s - g.s0;
        for (const side of [-0.8, -0.55, 0.55, 0.8]) {
          const o = side * fwHalf(h, s), x = g.ax + g.dx * t - g.dy * o, y = g.ay + g.dy * t + g.dx * o;
          if (terrainAt(h, x, y) !== FAIRWAY || h.trees.some((q) => dist(x, y, q.x, q.y) < q.r + 8)) continue;
          let sc = s >= 165 ? 4 : 0;
          for (let k = 0; k < 16; k++) for (const r of [9, 16]) { const q = terrainAt(h, x + Math.cos(k * 0.3927) * r, y + Math.sin(k * 0.3927) * r); if (q === BUNKER || q === WATER) sc += r < 10 ? 0.4 : 1; if (q === OB) sc -= 0.5; }
          c.push({ x, y, r: 6.5, got: false, sc });
        }
      }
    }
    return c.sort((p, q) => q.sc - p.sc);
  }

  // ---- 起伏（アンジュレーション） ----
  function mulberry(a) {
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const smooth = (e0, e1, v) => { const t = clamp((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  // ホールごとに決まった丘とくぼみを置き、1 ヤードごとの高さの表を作る
  function buildHeights(h) {
    const r = mulberry(h.idx * 7919 + 17);
    const hills = [];
    const n = Math.round(h.total / 30) + 6;
    for (let k = 0; k < n; k++) {
      const sAlong = r() * h.total;
      const g = h.segs.find((q) => sAlong <= q.s0 + q.len) || h.segs[h.segs.length - 1];
      const t = sAlong - g.s0, side = (r() * 2 - 1) * 75;
      hills.push({ x: g.ax + g.dx * t - g.dy * side, y: g.ay + g.dy * t + g.dx * side, a: (r() < 0.5 ? -1 : 1) * (1.2 + r() * 3.6), rad: 16 + r() * 34 });
    }
    for (const w of h.water) hills.push({ x: w.x, y: w.y, a: -2.5, rad: Math.max(w.rx, w.ry) * 1.3 });
    const gbumps = [];
    const gn = 2 + Math.floor(r() * 2);
    for (let k = 0; k < gn; k++) {
      const a = r() * Math.PI * 2, d = h.gr * 0.65 * Math.sqrt(r());
      gbumps.push({ x: h.gc.x + Math.cos(a) * d, y: h.gc.y + Math.sin(a) * d, a: (r() < 0.5 ? -1 : 1) * (0.15 + r() * 0.2), rad: h.gr * (0.3 + r() * 0.25) });
    }
    const ph = r() * 6;
    const def = h.def, amp = def.hillAmp != null ? def.hillAmp : 1;
    for (const b of hills) b.a *= amp;
    for (const [x, y, a, rad] of def.mounds || []) hills.push({ x, y, a, rad });
    const rise = def.rise ? { a: def.rise[0], s0: def.rise[1] != null ? def.rise[1] : 0, s1: def.rise[2] != null ? def.rise[2] : h.total } : null;
    const hillAt = (x, y) => {
      let v = 1.2 * amp * Math.sin(x * 0.021 + ph) * Math.sin(y * 0.017 + ph * 2);
      if (rise) { const sp = pathInfo(h, x, y).s; v += rise.a * (rise.s1 - rise.s0 > 120 ? clamp((sp - rise.s0) / (rise.s1 - rise.s0), 0, 1) : smooth(rise.s0, rise.s1, sp)); }
      for (const b of hills) { const dx = x - b.x, dy = y - b.y, d2 = dx * dx + dy * dy, r2 = b.rad * b.rad; if (d2 < r2 * 9) v += b.a * Math.exp(-d2 / r2); }
      return v;
    };
    const gBase = hillAt(h.gc.x, h.gc.y), tBase = hillAt(h.tee.x, h.tee.y);
    const heightFn0 = (x, y) => {
      let v = hillAt(x, y);
      // ティーは平らに
      const td = dist(x, y, h.tee.x, h.tee.y);
      if (td < 14) v += (tBase - v) * smooth(14, 7, td);
      // グリーン：全体の傾き＋小さな起伏
      const gd = dist(x, y, h.gc.x, h.gc.y);
      if (gd < h.gr + 10) {
        let gv = gBase - (h.slope.x * (x - h.gc.x) + h.slope.y * (y - h.gc.y)) / ROLL_G;
        for (const b of gbumps) { const dx = x - b.x, dy = y - b.y; gv += b.a * Math.exp(-(dx * dx + dy * dy) / (b.rad * b.rad)); }
        v += (gv - v) * smooth(h.gr + 10, h.gr + 1, gd);
      }
      // バンカーは少しくぼむ
      for (const b of h.bunkers) { const d = dist(x, y, b.x, b.y); if (d < b.r * 1.4) v -= 0.5 * smooth(b.r * 1.4, b.r * 0.6, d); }
      return v;
    };
    // 池の水面は平らに（ふちのいちばん低いところ）。まわりはなだらかな岸に。島は水面より上に
    const pools = h.water.map((w) => {
      let m = Infinity;
      for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2; m = Math.min(m, heightFn0(w.x + Math.cos(a) * w.rx * 1.1, w.y + Math.sin(a) * w.ry * 1.1)); }
      const level = m - 0.3;
      let lift = 0;
      if (w.ir) {
        let lo = Infinity;
        for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; for (const r of [0, w.ir * 0.5, w.ir]) lo = Math.min(lo, heightFn0(w.x + Math.cos(a) * r, w.y + Math.sin(a) * r)); }
        lift = Math.max(0, level + 0.6 - lo);
      }
      return { w, level, lift };
    });
    const heightFn = (x, y) => {
      let v = heightFn0(x, y);
      for (const { w, level, lift } of pools) {
        const dx = (x - w.x) / w.rx, dy = (y - w.y) / w.ry, e = Math.sqrt(dx * dx + dy * dy);
        if (e > 1.45) continue;
        let t = smooth(1.02, 1.45, e);
        if (w.ir) {
          const d = dist(x, y, w.x, w.y), ti = smooth(w.ir + 3, w.ir, d);
          t = Math.max(t, ti);
          v += lift * ti;
        }
        v = level + (v - level) * t;
      }
      return v;
    };
    const B = h.bounds, gw = B.x1 - B.x0 + 1, gh = B.y1 - B.y0 + 1;
    const grid = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) grid[j * gw + i] = heightFn(B.x0 + i, B.y0 + j);
    h.hg = { grid, gw, gh, x0: B.x0, y0: B.y0 };
  }
  function heightAt(h, x, y) {
    const g = h.hg;
    const fx = clamp(x - g.x0, 0, g.gw - 1.001), fy = clamp(y - g.y0, 0, g.gh - 1.001);
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const o = j * g.gw + i, a = g.grid;
    return (a[o] * (1 - u) + a[o + 1] * u) * (1 - v) + (a[o + g.gw] * (1 - u) + a[o + g.gw + 1] * u) * v;
  }
  const GR = { x: 0, y: 0 };
  function gradAt(h, x, y) {
    GR.x = (heightAt(h, x + 0.5, y) - heightAt(h, x - 0.5, y));
    GR.y = (heightAt(h, x, y + 0.5) - heightAt(h, x, y - 0.5));
    return GR;
  }

  // 中心線までの距離 d と、中心線にそった距離 s
  const PI = { d: 0, s: 0 };
  function pathInfo(h, x, y) {
    let bd = Infinity, bs = 0;
    for (const g of h.segs) {
      let t = (x - g.ax) * g.dx + (y - g.ay) * g.dy;
      t = clamp(t, 0, g.len);
      const d = Math.hypot(x - (g.ax + g.dx * t), y - (g.ay + g.dy * t));
      if (d < bd) { bd = d; bs = g.s0 + t; }
    }
    PI.d = bd; PI.s = bs;
    return PI;
  }
  const fwHalf = (h, s) => h.fw * (1 + 0.13 * Math.sin(s * 0.043 + h.seed) + 0.07 * Math.sin(s * 0.11 + h.seed * 2));
  const roughEdge = (h, s) => fwHalf(h, s) + h.rw * (1 + 0.18 * Math.sin(s * 0.06 + h.seed * 3));
  // 描画用の細かい情報
  const TI = { s: 0, d: 0, e: 0, g: 0 };
  function terrainAt(h, x, y) {
    for (const w of h.water) {
      const dx = (x - w.x) / w.rx, dy = (y - w.y) / w.ry;
      if (Math.abs(dx) > 1.2 || Math.abs(dy) > 1.2) continue;
      const e = dx * dx + dy * dy;
      if (w.ir && dist(x, y, w.x, w.y) < w.ir * (1 + 0.06 * Math.sin(Math.atan2(dy, dx) * 4 + w.k))) continue; // 池の中の島
      const lim = 1 + 0.08 * Math.sin(Math.atan2(dy, dx) * 3 + w.k);
      if (e < lim) { TI.e = e / lim; return WATER; }
    }
    for (const b of h.bunkers) {
      const dx = x - b.x, dy = y - b.y;
      if (Math.abs(dx) > b.r * 1.25 || Math.abs(dy) > b.r * 1.25) continue;
      const a = Math.atan2(dy, dx);
      const lim = b.r * (1 + 0.14 * Math.sin(a * 3 + b.k) + 0.06 * Math.sin(a * 5 + b.k * 2));
      const d = Math.hypot(dx, dy);
      if (d < lim) { TI.e = d / lim; return BUNKER; }
    }
    const gd = dist(x, y, h.gc.x, h.gc.y);
    if (gd < h.gr * 1.15) {
      const lim = h.gr * (1 + 0.08 * Math.sin(Math.atan2(y - h.gc.y, x - h.gc.x) * 2 + h.seed));
      if (gd < lim) { TI.g = gd / lim; return GREEN; }
    }
    // ティーグラウンド（ティーの向きにそった長方形）
    const tx = x - h.tee.x, ty = y - h.tee.y;
    const u = tx * h.teeDir.x + ty * h.teeDir.y, v = -tx * h.teeDir.y + ty * h.teeDir.x;
    if (u > -7 && u < 5 && Math.abs(v) < 5) return TEE;
    const p = pathInfo(h, x, y);
    TI.s = p.s; TI.d = p.d;
    const hw = fwHalf(h, p.s);
    if (p.s >= h.fwStart && p.s < h.total - h.gr * 0.5 && p.d < hw) return FAIRWAY;
    if (p.d < roughEdge(h, p.s) || gd < h.gr + 18) return ROUGH;
    return OB;
  }

  // コースの絵を 1 枚の画像に描いておく
  const COLORS = {
    ob: [36, 82, 44], rough: [76, 142, 58], cut: [88, 156, 64],
    fwA: [108, 182, 74], fwB: [99, 172, 68], tee: [112, 188, 80],
    grA: [130, 210, 96], grB: [124, 204, 90], fringe: [104, 182, 76],
    sand: [236, 218, 160], sandEdge: [214, 192, 128], water: [52, 126, 204], waterEdge: [96, 166, 224],
  };
  function hash(x, y) { let n = x * 374761393 + y * 668265263; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) & 255) / 255; }
  function renderCourse(h) {
    const b = h.bounds;
    const w = (b.x1 - b.x0) * PX, ht = (b.y1 - b.y0) * PX;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = ht;
    const c = cv.getContext('2d');
    const img = c.createImageData(w, ht);
    const data = img.data;
    for (let py = 0; py < ht; py++) {
      const wy = b.y0 + (py + 0.5) / PX;
      for (let px = 0; px < w; px++) {
        const wx = b.x0 + (px + 0.5) / PX;
        const t = terrainAt(h, wx, wy);
        let col, n = hash(px, py), amp = 8;
        switch (t) {
          case WATER: col = TI.e > 0.82 ? COLORS.waterEdge : COLORS.water; amp = 5;
            if (((px + py * 3) % 23) === 0 && n > 0.6) col = COLORS.waterEdge; break;
          case BUNKER: col = TI.e > 0.86 ? COLORS.sandEdge : COLORS.sand; amp = 14; break;
          case GREEN: col = TI.g > 0.92 ? COLORS.fringe : ((Math.floor((wx + wy) / 3) & 1) ? COLORS.grA : COLORS.grB); amp = 4; break;
          case TEE: col = COLORS.tee; amp = 5; break;
          case FAIRWAY: col = (Math.floor(TI.s / 9) & 1) ? COLORS.fwA : COLORS.fwB; amp = 6; break;
          case ROUGH: col = TI.d < fwHalf(h, TI.s) + 2.5 && TI.s >= h.fwStart ? COLORS.cut : COLORS.rough; amp = 12; break;
          default: col = COLORS.ob; amp = 14;
        }
        const k = (n - 0.5) * amp;
        // 起伏の陰（左上から光）。グリーンは小さな起伏も見えるよう強めに、等高線も引く
        let sh = 1;
        if (t !== WATER) {
          const g = gradAt(h, wx, wy);
          sh = 1 + clamp((g.x + g.y) * (t === GREEN ? 5 : 1.6), -0.2, 0.2);
          sh *= 1 + clamp(heightAt(h, wx, wy) * 0.006, -0.15, 0.15);   // 高いところは明るく
          if (t === GREEN) { const hv = heightAt(h, wx, wy) / 0.12; if (hv - Math.floor(hv) < 0.07) sh *= 0.93; }
        }
        const o = (py * w + px) * 4;
        data[o] = (col[0] + k) * sh; data[o + 1] = (col[1] + k) * sh; data[o + 2] = (col[2] + k * 0.6) * sh; data[o + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
    // 木（コースの中の木と、OB の森）
    const trees = h.trees.map((t) => ({ ...t, dark: false }));
    const rs = (a) => { const v = Math.sin(a * 91.7 + h.seed * 13.1) * 43758.5; return v - Math.floor(v); };
    let k = 0;
    for (let y = b.y0; y < b.y1; y += 8) {
      for (let x = b.x0; x < b.x1; x += 8) {
        k++;
        const tx = x + rs(k) * 7, ty = y + rs(k + 0.5) * 7;
        if (terrainAt(h, tx, ty) !== OB) continue;
        const p = pathInfo(h, tx, ty);
        const edge = roughEdge(h, p.s);
        if (p.d < edge + 4) continue;
        if (p.d > edge + 60 && rs(k + 0.3) < 0.6) continue;
        if (rs(k + 0.7) < 0.25) continue;
        trees.push({ x: tx, y: ty, r: 4.5 + rs(k + 0.9) * 3.5, dark: true });
      }
    }
    trees.sort((a, bb) => a.y - bb.y);
    const X = (v) => (v - b.x0) * PX, Y = (v) => (v - b.y0) * PX;
    for (const t of trees) {
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.beginPath(); c.ellipse(X(t.x + t.r * 0.35), Y(t.y + t.r * 0.35), t.r * PX, t.r * PX * 0.8, 0, 0, Math.PI * 2); c.fill();
    }
    // 3D 用：木の葉を描く前の絵（木は 3D で立てて描く）
    const base = document.createElement('canvas'); base.width = w; base.height = ht;
    base.getContext('2d').drawImage(cv, 0, 0);
    h.imgBase = base; h.treeList = trees;
    for (const t of trees) {
      const r = t.r * PX;
      c.fillStyle = t.dark ? '#1c4a22' : '#21602a';
      c.beginPath(); c.arc(X(t.x), Y(t.y), r, 0, Math.PI * 2); c.fill();
      c.fillStyle = t.dark ? '#2a6430' : '#33803a';
      c.beginPath(); c.arc(X(t.x) - r * 0.2, Y(t.y) - r * 0.22, r * 0.72, 0, Math.PI * 2); c.fill();
      c.fillStyle = t.dark ? '#3a7a3c' : '#4a9a48';
      c.beginPath(); c.arc(X(t.x) - r * 0.36, Y(t.y) - r * 0.4, r * 0.34, 0, Math.PI * 2); c.fill();
    }
    // ティーマーカー
    const tl = { x: h.tee.x - h.teeDir.y * 4, y: h.tee.y + h.teeDir.x * 4 }, tr = { x: h.tee.x + h.teeDir.y * 4, y: h.tee.y - h.teeDir.x * 4 };
    h.teeMarks = [tl, tr];
    for (const cc of [c]) {
      for (const m of [tl, tr]) {
        cc.fillStyle = '#fff'; cc.beginPath(); cc.arc(X(m.x), Y(m.y), PX * 0.9, 0, Math.PI * 2); cc.fill();
        cc.fillStyle = '#d03030'; cc.beginPath(); cc.arc(X(m.x), Y(m.y), PX * 0.55, 0, Math.PI * 2); cc.fill();
      }
    }
    h.img = cv;
  }

  // ---- ゲームの状態 ----
  let state = 'title';   // title / intro / aim / swing / fly / msg / holed / card / over
  let holeIdx = 0, scores = [], strokes = 0;
  let wind = { x: 0, y: 0, v: 0, a: 0 };
  let ball = null;       // {x,y,z,vx,vy,vz,...}
  let shotFrom = null;   // 打つ前の位置（OB のとき戻る）
  let shotAim = 0, shotClub = 0, followT = 9;   // 打ったときの向き・クラブ、打ってからの時間（フォロースルー）
  let lie = TEE;
  let club = 0, aim = -Math.PI / 2;
  let swing = null;      // {phase, g, power}
  // 球すじ：c は曲がり（-1 左へ 〜 +1 右へ）、h は高さ（-1 低い 〜 +1 高い）。打つたびにもとにもどる
  let spin = { c: 0, h: 0 };
  let putMax = 20;
  let cam = { x: 0, y: 0, s: 2 }, camT = { x: 0, y: 0, s: 2 };
  let introT = 0, msgT = 0, msgNext = null, stopT = 0;
  let popups = [], particles = [], trail = [];
  let lastShot = null;   // 結果表示用

  let single = false;    // 1 ホールだけ遊ぶとき true
  let starAtStart = 0;   // ホールを始めたときに持っていたスター
  function playHole(i) { single = true; holeIdx = i; scores = []; streak = 0; startHole(); }
  function newRound(save) {
    single = false; streak = 0;
    if (save) { holeIdx = save.scores.length; scores = save.scores.slice(); }
    else { holeIdx = 0; scores = []; store.del('save'); }
    startHole();
  }
  function startHole() {
    hideOverlay();
    H = prepHole(holeIdx);
    strokes = 0;
    cam3.lift = 0;
    const wt = WINDS[windKey()];
    starAtStart = starsOf(opts.course)[holeIdx];
    const v = wt.max ? Math.round(wt.min + rnd() * (wt.max - wt.min)) : 0;
    const a = rnd() * Math.PI * 2;
    wind = { v, a, x: Math.cos(a) * v * WIND_K, y: Math.sin(a) * v * WIND_K };
    ball = { x: H.tee.x, y: H.tee.y, z: 0, vx: 0, vy: 0, vz: 0 };
    lie = TEE;
    trail = []; particles = []; popups = []; impact = null; hitStop = shake = 0;
    state = 'intro'; introT = 0;
    spin = { c: 0, h: 0 };
    H.star = starSpots(H).find((q) => starPlan(q)) || null;   // ティーから安全にとどくところに置く
    fitView(H.view, 1);
    cam = { ...camT };
    prepareAim();
    updateHud();
  }

  function prepareAim() {
    lie = terrainAt(H, ball.x, ball.y);
    ff = false;
    if (simple()) { planShots(); return; }
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    // クラブを自動で選ぶ
    if (lie === GREEN || (d < 22 && dist(ball.x, ball.y, H.gc.x, H.gc.y) < H.gr + 4 && (lie === FAIRWAY || lie === TEE))) club = PT;
    else {
      // 高低差をおぎなった距離（上りは長く、下りは短く）で選ぶ
      const dh = heightAt(H, H.pin.x, H.pin.y) - heightAt(H, ball.x, ball.y);
      const de = Math.max(5, d + dh * (d > 60 ? 1.1 : 0.5));
      let best = 0, bd = Infinity;
      for (let i = 0; i < PT; i++) {
        if (i === 0 && lie !== TEE) continue;
        const c = carryOf(i);
        const diff = c >= de ? c - de : (de - c) * 1.2;
        if (diff < bd) { bd = diff; best = i; }
      }
      club = best;
    }
    autoAim();
    updateClub();
  }
  function lieMul(i, l) {
    const c = CLUBS[i];
    if (l === BUNKER) return c.id === 'SW' ? 0.85 : 0.55;
    if (l === ROUGH) return c.id === '1W' ? 0.65 : (c.carry >= 180 ? 0.78 : 0.86);
    if (l === TEE) return 1;
    return c.id === '1W' ? 0.9 : 1;
  }
  const carryOf = (i) => CLUBS[i].carry * (i === PT ? 1 : SET.dist) * lieMul(i, lie) * (i === PT ? 1 : spin.h > 0 ? 1 - 0.06 * spin.h : 1 + 0.03 * spin.h);
  function pointAlong(s) {
    for (const g of H.segs) {
      if (s <= g.s0 + g.len) { const t = clamp(s - g.s0, 0, g.len); return { x: g.ax + g.dx * t, y: g.ay + g.dy * t }; }
    }
    return { x: H.gc.x, y: H.gc.y };
  }
  function autoAim() {
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    let tx = H.pin.x, ty = H.pin.y;
    if (club !== PT) {
      aim = Math.atan2(H.pin.y - ball.y, H.pin.x - ball.x);
      const c = fullDist();
      if (d > c * 1.08) {
        // ボールからクラブの飛距離だけ先の、中心線の上をねらう
        const p0 = pathInfo(H, ball.x, ball.y).s;
        for (let s = p0; s <= H.total; s += 2) {
          const p = pointAlong(s);
          if (dist(ball.x, ball.y, p.x, p.y) >= c) { tx = p.x; ty = p.y; break; }
        }
      }
    }
    aim = Math.atan2(ty - ball.y, tx - ball.x);
    if (club === PT) setPutMax();
    else if (spin.c || spin.h) aim += angDiff(aim, landAngle()); // 曲げるぶん向きをずらして、落ちる所を合わせる
  }
  function setPutMax() {
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    putMax = d * 1.25 <= 8 ? 8 : d * 1.25 <= 16 ? 16 : d * 1.25 <= 32 ? 32 : 50;
  }
  function changeClub(dir) {
    if (state !== 'aim') return;
    let c = club;
    for (let n = 0; n < CLUBS.length; n++) {
      c = (c + dir + CLUBS.length) % CLUBS.length;
      if (!(c === 0 && lie !== TEE)) break;
    }
    club = c;
    if (club === PT) setPutMax();
    sfx.tick();
    updateClub();
  }
  function updateClub() {
    const c = CLUBS[club];
    document.body.classList.toggle('simple', simple());
    document.body.style.setProperty('--club', rgba(CLUB_FX[club].col));
    if (simple()) {
      const p = plan();
      $planName.textContent = p ? p.name : '';
      $planDist.textContent = p ? (p.putt ? `パター ${p.d.toFixed(1)}y` : `${c.name} ${yd(p.d)}`) : '';
      setOff($planBtn, state !== 'aim' || plans.length < 2);
      $planBtn.classList.toggle('one', plans.length < 2);
      $planNo.textContent = plans.length > 1 ? `ねらいを変える ${planIdx < 0 ? '・' : planIdx + 1}/${plans.length}` : 'ねらい';
    }
    $clubName.textContent = c.name;
    $clubDist.textContent = c.putter ? `最大 ${putMax}y` : `${c.id} ${yd(carryOf(club))}`;
    const can = state === 'aim';
    for (const id of ['clubPrev', 'clubNext', 'aimL', 'aimR']) setOff($(id), !can);
    setOff($shot, !(state === 'aim' || state === 'swing' || (state === 'fly' && simple())));
    $spin.classList.toggle('hidden', !!c.putter || !(state === 'aim' || state === 'swing'));
    $spin.classList.toggle('dim', state !== 'aim');
    $shot.classList.toggle('swing', state === 'swing');
    $shot.textContent = simple() ? (state === 'swing' ? '止める!' : state === 'fly' ? '早送り ▶▶' : c.putter ? 'パット' : 'ショット') : state === 'swing' ? (swing && swing.phase === 'down' ? (swing.back ? 'インパクト!' : '戻りを待つ…') : 'パワー決定') : 'ショット';
  }
  function updateHud() {
    $hole.textContent = `${holeIdx + 1}/${HOLES}`;
    $par.textContent = COURSE[holeIdx].par;
    $strokes.textContent = strokes;
    const rel = totalRel();
    $total.textContent = rel === 0 ? '±0' : (rel > 0 ? '+' + rel : String(rel));
    $total.classList.toggle('under', rel < 0);
  }
  function totalRel() {
    let r = 0;
    scores.forEach((s, i) => { r += s - COURSE[i].par; });
    return r;
  }

  // ---- かんたん操作 ----
  // キャディがねらいの候補を用意し、プレーヤーは針を金色で止めるだけ。
  // 針は 0〜1 を行ったり来たりする。GT がねらいどおりの強さ（どのクラブでも同じ場所）
  const GT = 0.78, STEP = 1 / 200;
  const $planBtn = $('planBtn'), $planName = $('planName'), $planDist = $('planDist'), $planNo = $('planNo');
  let plans = [], planIdx = 0, custom = null;   // planIdx が -1 のときは自分で決めたねらい（custom）
  let streak = 0;        // 連続パーフェクト。3 で次のショットがスーパーショット
  let superOn = false;   // いま飛んでいる球がスーパーショット
  let ff = false, physT = 0, flash = 0;
  let shotsMade = parseInt(store.get('shots', '0'), 10) || 0;   // はじめの数打は針をゆっくりに
  // 難しさ：金色の幅（ゲージの長さに対する片側の割合。near：60y、far：230y）と、パーフェクトのときのばらつき（ヤード＋距離の割合）、
  // 金色を外したときの強さのずれ（miss）と左右のずれ（side）
  const ZONE = { near: 0.04, far: 0.026, putt: 0.058, puttMin: 0.015, err: 4, errK: 0.085, miss: 1.7, side: 1.2 };
  const plan = () => (planIdx < 0 ? custom : plans[planIdx]);
  const superReady = () => streak >= SET.combo;
  const needleSpeed = () => 0.95 * (opts.course === 'arashi' ? 1.12 : 1) * (club === PT ? 0.9 : 1) * Math.min(1, 0.6 + shotsMade * 0.1);

  // 本番と同じ計算で、球がどうなるかを先に調べる
  function ghost(v, o) {
    const b = { x: ball.x, y: ball.y, z: v.vz ? 0.01 : 0, ...v, ghost: true, first: true, putt: false, club, ...o };
    const track = o && o.track;
    for (let i = 0; i < 6000; i++) {
      stepBall(b, STEP);
      if (track) track(b, i);
      if (b.end || (!(b.hold > 0) && b.z <= 0 && b.vz <= 0 && Math.hypot(b.vx, b.vy) < 0.06)) break;
    }
    b.lie = b.end === 'water' ? WATER : b.end === 'ob' ? OB : terrainAt(H, b.x, b.y);
    return b;
  }
  const bad = (g) => g.lie === WATER || g.lie === OB || g.tree;
  const flyDist = (p) => { const l = predict(p).land; return dist(ball.x, ball.y, l.x, l.y); };
  const fullMul = () => (superReady() ? SET.sup : 1);
  // (tx, ty) に落とすクラブと強さを決める（club と aim を書きかえる）。とどかなければ、とどく所まで
  function solve(tx, ty, mul) {
    const d = dist(ball.x, ball.y, tx, ty);
    aim = Math.atan2(ty - ball.y, tx - ball.x);
    let long = -1, longC = 0, pick = -1;
    for (let i = PT - 1; i >= 0; i--) {
      if (i === 0 && lie !== TEE) continue;
      club = i;
      const c = flyDist(1);
      if (c > longC) { longC = c; long = i; }
      if (c >= d) { pick = i; break; }
    }
    club = pick >= 0 ? pick : long;
    let lo = 0.01, hi = pick >= 0 ? 1 : mul;
    if (flyDist(hi) <= d) return hi;
    for (let k = 0; k < 13; k++) { const m = (lo + hi) / 2; if (flyDist(m) < d) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // 曲げるぶん向きをずらして、(tx, ty) の方向に落ちるようにする
  function bendAim(tx, ty, power) {
    if (!spin.c) return;
    const want = Math.atan2(ty - ball.y, tx - ball.x);
    for (let k = 0; k < 2; k++) { const l = predict(power).land; aim += angDiff(want, Math.atan2(l.y - ball.y, l.x - ball.x)); }
  }
  function makePlan(name, kind, tx, ty, mul = fullMul()) {
    const power = solve(tx, ty, mul);
    bendAim(tx, ty, power);
    const pr = predict(power), L = pr.land;
    return { name, kind, club, aim, power, spin: { ...spin }, dir: Math.atan2(ty - ball.y, tx - ball.x), tx, ty, pts: pr.pts, x: L.x, y: L.y, d: dist(ball.x, ball.y, L.x, L.y), over: power > fullMul() + 0.001 };
  }
  // プランどおりに（ratio 倍の強さで）打ったらどこで止まるか
  function tryPlan(p, ratio = 1) { club = p.club; aim = p.aim; spin = { ...p.spin }; return ghost(launch(p.power * ratio, 0)); }
  function usePlan(i) {
    planIdx = i;
    const p = plan();
    club = p.club; aim = p.aim; spin = p.spin ? { ...p.spin } : { c: 0, h: 0 };
    updateClub(); drawSpin();
  }

  function planShots(sp = { c: 0, h: 0 }) {
    spin = { ...sp }; custom = null; plans = [];
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    if (lie === GREEN || (d < 22 && dist(ball.x, ball.y, H.gc.x, H.gc.y) < H.gr + 4 && (lie === FAIRWAY || lie === TEE))) {
      plans = [planPutt()]; usePlan(0); return;
    }
    const left = (g) => dist(g.x, g.y, H.pin.x, H.pin.y);
    const safe = (p) => !bad(tryPlan(p, 0.94)) && !bad(tryPlan(p, 1.05));
    // ピン：転がる分をひいて、止まる所がピンに近くなるように落とす
    const toPin = (mul) => {
      let tx = H.pin.x, ty = H.pin.y, best = null, bs = Infinity;
      for (let k = 0; k < 5; k++) {
        const p = makePlan('ピン', 'pin', tx, ty, mul), g = tryPlan(p), sc = left(g) + (bad(g) ? 200 : 0);
        if (sc < bs) { bs = sc; best = p; p.res = g; }
        if (left(g) < 0.8) break;
        tx += (H.pin.x - g.x) * 0.9; ty += (H.pin.y - g.y) * 0.9;
      }
      return best && !bad(best.res) && bs < Math.max(9, d * 0.12) ? best : null;
    };
    let pin = toPin(fullMul()), run = null;
    if (pin && pin.d < d * 0.8 && d > 60) { run = pin; pin = null; }   // 坂を長く転がして乗せるのは「せめる」
    // 木がじゃまなときは、高い球や曲げる球でピンをねらえないかさがす
    if (!pin && !run && !sp.c && !sp.h && tryPlan(makePlan('', 'pin', H.pin.x, H.pin.y)).tree) {
      for (const [c, h] of [[0, 0.5], [0, 1], [-0.5, 0], [0.5, 0], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, -1]]) {
        spin = { c, h };
        const q = toPin(fullMul());
        if (q) { q.name = 'ピン・' + (c ? (c < 0 ? '左' : '右') + '曲げ' : '') + (h ? (h > 0 ? '高く' : '低く') : ''); pin = q; break; }
      }
    }
    let main = pin && safe(pin) ? pin : null;
    spin = { ...sp };
    if (!main) {
      // 刻む：フェアウェイの真ん中で、少しずれても池や OB にならない、いちばん遠いところ
      solve(H.pin.x, H.pin.y, 1);
      const reach = 1.02 * Math.max(...CLUBS.slice(0, PT).map((_, i) => { if (i === 0 && lie !== TEE) return 0; club = i; return flyDist(fullMul()); }));
      const spots = [];
      for (let s = pathInfo(H, ball.x, ball.y).s + 15; s < H.total - H.gr; s += 8) { const q = pointAlong(s); if (dist(ball.x, ball.y, q.x, q.y) <= reach) spots.push(q); }
      let second = null;
      for (const q of spots.reverse()) {
        const p = makePlan('フェアウェイ', 'safe', q.x, q.y), g = tryPlan(p);
        if (bad(g)) continue;
        p.res = g;
        if (!second) second = p;
        if (g.lie === FAIRWAY && safe(p)) { main = p; break; }
      }
      main = main || pin || second;
    }
    // どうしても見つからないとき（木のうしろなど）は、まわりを広くさがす
    if (!main) {
      const a0 = Math.atan2(H.pin.y - ball.y, H.pin.x - ball.x);
      let bs = Infinity;
      for (let k = 0; k < 24; k++) for (const r of [30, 70, 130]) {
        const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13;
        const p = makePlan('出すだけ', 'safe', ball.x + Math.cos(a) * r, ball.y + Math.sin(a) * r), g = tryPlan(p);
        const sc = left(g) + (bad(g) ? 1000 : 0) + (g.lie === BUNKER ? 40 : 0);
        if (sc < bs) { bs = sc; main = p; p.res = g; }
      }
    }
    plans.push(main);
    if (pin && main !== pin) { if (pin.name === 'ピン') pin.name = 'ピン（きけん）'; plans.push(pin); }
    // せめる：いっぱいに振って（金色がせまい）、ピンにいちばん近づくところ
    if (!pin) {
      const mul = fullMul() * 1.08, a0 = Math.atan2(H.pin.y - ball.y, H.pin.x - ball.x);
      let best = run || toPin(mul), bs = best ? left(best.res) : Infinity;
      if (!best) for (let k = -10; k <= 10; k++) {
        const a = a0 + k * 0.07, p = makePlan('せめる', 'attack', ball.x + Math.cos(a) * 400, ball.y + Math.sin(a) * 400, mul), g = tryPlan(p);
        if (bad(g) || g.lie === BUNKER) continue;
        const sc = left(g) + (g.lie === ROUGH ? 12 : 0);
        if (sc < bs) { bs = sc; best = p; p.res = g; }
      }
      if (best && bs < left(main.res) - 10) { best.name = best.kind === 'pin' ? 'ピンをせめる' : 'せめる'; best.kind = 'attack'; plans.push(best); }
    }
    // スター
    if (H.star && !H.star.got && left(H.star) < d - 5) {
      const p = starPlan(H.star);
      if (p) plans.push(p);
    }
    usePlan(0);
  }
  function starPlan(S) {
    const p = makePlan('★ スター', 'star', S.x, S.y);
    return dist(p.x, p.y, S.x, S.y) < 3 && !bad(p.res = tryPlan(p)) ? p : null;
  }

  // パット：傾きを読んで、カップに入る向きと強さを見つける
  function planPutt() {
    club = PT;
    const px = H.pin.x, py = H.pin.y, sx = ball.x, sy = ball.y, d = Math.max(0.3, dist(sx, sy, px, py));
    const a0 = Math.atan2(py - sy, px - sx), dec = LIE[lie].putt;
    let a = a0, v2 = 2 * dec * d + 5, best = null, bs = Infinity;
    for (let k = 0; k < 24; k++) {
      const v = Math.sqrt(v2);
      let m = Infinity, at = null;
      const pts = [];
      ghost({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0, cx: 0, cy: 0, km: 1, wm: 1 }, { putt: true, noCup: true, track(b, i) {
        const q = dist(b.x, b.y, px, py);
        if (q < m) { m = q; at = { x: b.x, y: b.y, s: Math.hypot(b.vx, b.vy) }; if (i % 6 === 0) pts.push({ x: b.x, y: b.y, z: 0 }); }
      } });
      const sc = m + Math.abs(at.s - 2.4) * 0.05;
      if (sc < bs) { bs = sc; best = { a, v, pts }; }
      if (m < 0.03 && Math.abs(at.s - 2.4) < 0.15) break;
      a += clamp(angDiff(a0, Math.atan2(at.y - sy, at.x - sx)), -0.3, 0.3);
      v2 = Math.max(1, v2 + clamp((5.76 - at.s * at.s) + 2 * dec * m, -15, 15) * 0.8);
    }
    best.pts.push({ x: px, y: py, z: 0 });
    return { name: 'カップ', kind: 'putt', putt: true, club: PT, aim: best.a, v: best.v, pts: best.pts, x: px, y: py, d, over: false };
  }

  // 金色の幅（GT からの片側）。長い距離・悪いライ・せめるほどせまい。連続パーフェクトで広がる
  function zone() {
    const p = plan();
    let w;
    if (p.putt) w = clamp(ZONE.putt - p.d * 0.0035, ZONE.puttMin, 0.055);
    else {
      w = ZONE.near + (ZONE.far - ZONE.near) * clamp((p.d - 60) / 170, 0, 1);
      if (!SET.tough) w *= lie === ROUGH ? 0.78 : lie === BUNKER ? 0.65 : 1;
      if (p.kind === 'attack') w *= 0.75;
      w *= SET.just;
    }
    w *= 1 + 0.12 * Math.min(streak, 3);
    return { w, good: w * 2.4 + 0.02 };
  }
  // 針を止めた場所から、ショットの出来を決める。f は左右のずれ（飛距離に対する割合。負が左）
  function judge(g) {
    const p = plan(), z = zone(), e = g - GT, ae = Math.abs(e);
    if (ae <= z.w) {
      if (p.putt) return { v: 'perfect', r: 1, f: 0 };
      // パーフェクトでも、ピンをねらうときは少しばらつく（毎回べったりだとパットがなくなる）
      const err = (p.kind === 'pin' ? SET.near : 0.4) * (ZONE.err + p.d * ZONE.errK) / Math.max(8, p.d);
      return { v: 'perfect', r: 1 + gauss() * err, f: gauss() * err * 0.8 };
    }
    const k = ZONE.miss * (1 + 14 / Math.max(10, p.d));   // 短い寄せほど、ずれの割合が大きい
    const r = p.putt ? Math.max(0.05, g / GT) : e < 0 ? Math.max(0.05, 1 + e * k) : 1 + Math.min(p.d > 60 ? 0.15 : 0.5, e * k * 0.7);
    return { v: ae <= z.good ? 'good' : e < 0 ? 'early' : 'late', r, f: Math.sign(e) * Math.min(0.22, (ae - z.w) * ZONE.side) };
  }
  function simplePress() {
    if (state === 'aim') {
      swing = { phase: 'osc', g: 0, dir: 1, t: 0, power: 0 };
      state = 'swing'; sfx.tick(); updateClub(); return;
    }
    if (state !== 'swing' || swing.phase !== 'osc' || swing.t < 0.2) return;   // 押しまちがい（二度押し）は無視
    const res = judge(swing.g), p = plan();
    if (res.v === 'perfect' && !p.putt) {
      // パーフェクトなら、ばらつきのせいで池や OB に入ることはない
      const { power, acc } = shotOf(res);
      if (bad(ghost(launch(power, acc)))) { res.r = 1; res.f = 0; }
    }
    swing.res = res; swing.power = swing.g;
    superOn = superReady() && !p.putt;
    if (res.v === 'perfect') {
      if (superOn) streak = 0; else if (!p.putt || p.d > 1.5) streak = Math.min(SET.combo, streak + 1);
      flash = 1; sfx.perfect(streak);
      popup(superOn ? 'スーパーショット!!' : 'パーフェクト!', '#ffe066', 1.2);
      if (superReady()) popup('次はスーパーショット!', '#ffb050', 1.5, 28);
      else if (streak === 2) popup('2連続!', '#ffd080', 1.2, 28);
    } else {
      if (superOn || res.v !== 'good') streak = 0;
      if (res.v === 'good') { sfx.good(); popup(p.putt ? 'おしい?' : 'ナイスショット', '#c8ff9a', 1); }
      else { sfx.miss(); popup(res.v === 'early' ? '早い… よわめ' : '遅い… つよめ', '#ffb0a0', 1.1); }
    }
    shotsMade++; store.set('shots', shotsMade);
    strike(0);
  }
  function simpleShoot(res) {
    const p = plan();
    if (p.putt) { aim += res.f; shoot(1, 0, false, { v: p.v * Math.sqrt(res.r) }); return; }
    const { power, acc } = shotOf(res);
    shoot(power, acc, false, { v: 0 });
  }
  // 出来（judge の結果）から、launch に渡す強さとインパクトのずれへ
  function shotOf(res) {
    const c = CLUBS[club], power = plan().power * res.r, C = c.carry * SET.dist * power * lieMul(club, lie);
    const T2 = 2 * C * Math.tan(loftOf(c) * Math.PI / 180) / G;   // 滞空時間の 2 乗
    return { power, acc: -res.f * C / (0.5 * CURVE_K * c.curve * T2 + 0.15 * C) };
  }
  // 球すじを変えたら、同じねらいのまま打ち方を作り直す
  function replan(sp) {
    const old = plan();
    if (!old || old.putt) return;
    planShots(sp);
    const i = plans.findIndex((q) => q.kind === old.kind);
    if (old.kind === 'custom' || i < 0) { spin = { ...sp }; custom = makePlan('じぶんで', 'custom', old.tx, old.ty); usePlan(-1); }
    else usePlan(i);
  }
  // 自分でねらいを決める（コースをタップ・左右にドラッグ・矢印キー）
  function aimCustom(x, y) {
    if (club === PT || state !== 'aim') return;
    custom = makePlan('じぶんで', 'custom', x, y);
    usePlan(-1);
  }
  function turnCustom(a, dd = 0) {
    const p = plan(); if (!p || p.putt) return;
    const d = Math.max(8, p.d + dd);
    aimCustom(ball.x + Math.cos(a) * d, ball.y + Math.sin(a) * d);
  }
  $planBtn.addEventListener('click', () => {
    audio();
    if (state !== 'aim' || plans.length < 2) return;
    sfx.tick(); usePlan((planIdx + 1) % plans.length);
  });

  // ---- スイング ----
  function swingPress() {
    audio();
    if (state === 'intro') { endIntro(); return; }
    if (state === 'fly') { if (followT > 0.4) ff = true; return; }   // 飛んでいる間に押すと早送り
    if (simple()) { simplePress(); return; }
    if (state === 'aim') {
      swing = { phase: 'up', g: 0, power: 0 };
      state = 'swing'; sfx.tick(); updateClub(); return;
    }
    if (state !== 'swing') return;
    if (swing.phase === 'up') {
      swing.power = Math.max(0.03, swing.g);
      if (club === PT) {
        strike(gauss() * 0.004);
      } else { swing.phase = 'down'; sfx.tick(); updateClub(); }
    } else if (swing.phase === 'down') {
      if (!swing.back) return; // 針が戻りはじめるまでは押しても打たない
      shoot(swing.power, swing.g, true);
    }
  }
  // 2 回押し（パター・かんたん）：パワーを決めたら、ゴルファーがクラブを振り下ろしてから打つ
  function strike(acc) {
    swing.phase = 'strike'; swing.acc = acc; swing.st = 0; swing.top = swing.g;
    updateClub();
  }
  const strikeDur = () => (club === PT ? 0.32 : 0.2);
  function cancelSwing() {
    if (state === 'swing' && (swing.phase === 'up' || swing.phase === 'osc')) { state = 'aim'; swing = null; updateClub(); }
  }
  function updateSwing(dt) {
    if (state !== 'swing') return;
    if (swing.phase === 'osc') {
      // かんたん：止めるまで針が行ったり来たりする
      swing.t += dt;
      swing.g += swing.dir * dt * needleSpeed();
      if (swing.g >= 1) { swing.g = 2 - swing.g; swing.dir = -1; }
      if (swing.g <= 0) { swing.g = -swing.g; swing.dir = 1; }
    } else if (swing.phase === 'up') {
      swing.g += dt * (club === PT ? 0.7 : 0.95);
      if (swing.g >= 1.1) {
        swing.g = 1.1; swing.power = 1.1;
        if (club === PT) strike(gauss() * 0.06);
        else { swing.phase = 'down'; swing.back = true; updateClub(); }
      }
    } else if (swing.phase === 'strike') {
      swing.st += dt;
      if (swing.st >= strikeDur()) { if (swing.res) simpleShoot(swing.res); else shoot(swing.power, swing.acc, false); }
    } else if (swing.phase === 'down') {
      // パワーを決めたあとも針は右はしまで進み、そこから戻ってくる（弱いショットでもインパクトまでの間が同じ）
      if (!swing.back) {
        swing.g += dt * 0.95;
        if (swing.g >= 1.1) { swing.g = 1.1; swing.back = true; updateClub(); }
      } else {
        swing.g -= dt * 1.05;
        if (swing.g <= -0.15) shoot(swing.power, -0.15, true);
      }
    }
  }

  const loftOf = (c) => clamp(c.loft * (1 + 0.4 * SET.hmul * spin.h), 7, 66);   // 高い球はロフトが増える
  // 打ち出し（パター以外）。acc はインパクトのずれ
  function launch(power, acc) {
    const c = CLUBS[club];
    const C = c.carry * SET.dist * power * lieMul(club, lie) * (spin.h > 0 ? 1 - 0.06 * spin.h : 1 + 0.03 * spin.h);
    const loft = loftOf(c);
    const la = loft * Math.PI / 180;
    const v = Math.sqrt(C * G / Math.sin(2 * la));
    const T = 2 * v * Math.sin(la) / G;                         // 滞空時間
    const dir = aim - acc * 0.15;           // 早いと左（フック）、遅いと右（スライス）
    const vh = v * Math.cos(la);
    const laN = c.loft * Math.PI / 180, vhN = Math.sqrt(C * G / Math.sin(2 * laN)) * Math.cos(laN);
    const lx = Math.sin(aim), ly = -Math.cos(aim);  // 左向き
    // ねらって曲げる：落ちるまでに飛距離の 1 割ほど横へ
    const k = acc * CURVE_K * c.curve - spin.c * (2 * C * 0.1 * SET.curve / (T * T));
    return {
      vx: Math.cos(dir) * vh, vy: Math.sin(dir) * vh, vz: v * Math.sin(la),
      cx: lx * k, cy: ly * k,
      // 低い球はよく転がり、高い球はすぐ止まる（打ち出しの角度による速さのちがいはならす）
      km: SET.keep * (spin.h > 0 ? 1 - 0.45 * spin.h : 1 - 0.4 * spin.h) * vhN / vh,
      sh: Math.abs(spin.h) >= (SET.easySpin ? 0.5 : 1) ? Math.sign(spin.h) : 0,   // 強いスピン（1：バック、-1：トップ）
      wm: 1 + 0.25 * spin.h,   // 高い球は風に流されやすい
    };
  }
  // 風なし・ずれなしで飛ばしたときの軌道
  function predict(power) {
    const L = launch(power, 0);
    let x = ball.x, y = ball.y, z = 0, { vx, vy, vz } = L;
    const pts = [{ x, y, z }];
    const dt = 1 / 30;
    let g0 = heightAt(H, x, y);
    for (let i = 0; i < 600; i++) {
      vx += L.cx * dt; vy += L.cy * dt; vz -= G * dt;
      x += vx * dt; y += vy * dt;
      const g1 = heightAt(H, x, y);
      z += vz * dt - (g1 - g0); g0 = g1;
      if (z <= 0) { const f = (z - vz * dt) / (vz * dt) * -1; pts.push({ x: x - vx * dt * (1 - f), y: y - vy * dt * (1 - f), z: 0 }); break; }
      pts.push({ x, y, z });
    }
    return { pts, land: pts[pts.length - 1] };
  }
  // フルショットで落ちる所までの距離（高低差こみ）
  function fullDist() { const l = predict(1).land; return dist(ball.x, ball.y, l.x, l.y); }
  function landAngle() {
    const l = predict(1).land;
    return Math.atan2(l.y - ball.y, l.x - ball.x);
  }
  // 球すじを変える（落ちる所の向きは変えない）
  function setSpin(c, h) {
    if (state !== 'aim' || club === PT) return;
    c = clamp(Math.round(c * 2) / 2, -1, 1); h = clamp(Math.round(h * 2) / 2, -1, 1);
    if (c === spin.c && h === spin.h) return;
    if (simple()) { sfx.tick(); replan({ c, h }); return; }
    const a0 = landAngle();
    spin = { c, h };
    aim += angDiff(a0, landAngle());
    sfx.tick();
    updateClub(); drawSpin();
  }
  function shoot(power, acc, timed, raw) {
    const c = CLUBS[club];
    strokes++;
    shotFrom = { x: ball.x, y: ball.y };
    shotAim = aim; shotClub = club; followT = 0;
    trail = [];
    let just = false;
    if (timed) {
      if (Math.abs(acc) <= justW()) { just = true; acc = gauss() * 0.004; }
      else acc -= Math.sign(acc) * justW() * 0.5;
      if (power > 1) acc *= 1 + (power - 1) * 6;
    }
    if (!raw) acc *= (SET.tough ? 1 : LIE[lie].err) * (lie === BUNKER && c.id === 'SW' ? 0.75 : 1) * (c.putter ? 1 : SET.miss);
    lastShot = { club, from: shotFrom, lie, just, putt: !!c.putter, acc };
    startImpact(timed ? (just ? 1 : Math.abs(acc) > 0.08 ? 0.35 : 0.65) : swing && swing.res ? ({ perfect: 1, good: 0.65 }[swing.res.v] || 0.35) : 0.65);
    ball.club = club; physT = 0;
    ball.sh = 0; ball.kick = null; ball.hold = 0; ball.spun = 0;
    ball.landAt = null; ball.tree = false; ball.hitTree = null; ball.first = true; ball.putt = !!c.putter; ball.lipped = false; ball.waterAt = null;
    if (c.putter) {
      const D = power * putMax;
      const v = raw ? raw.v : Math.sqrt(2 * LIE[lie].putt * D);
      ball.vx = Math.cos(aim) * v; ball.vy = Math.sin(aim) * v; ball.z = 0; ball.vz = 0;
      ball.cx = 0; ball.cy = 0; ball.km = 1; ball.wm = 1;
      sfx.putt();
    } else {
      const L = launch(power, acc);
      Object.assign(ball, L); ball.z = 0.01;
      sfx.hit(power, club);
      if (lie === BUNKER) { sfx.sand(); burst(ball.x, ball.y, '#f0e0b0', 14, 8); }
    }
    if (just) { sfx.just(); popup('ナイスインパクト!', '#ffe066'); }
    else if (timed && Math.abs(acc) > 0.08) popup(acc > 0 ? 'ひっかけ…' : 'すっぽぬけ…', '#ffb0a0');
    swing = null;
    spin = { c: 0, h: 0 }; drawSpin();
    state = 'fly'; stopT = 0;
    updateClub(); updateHud();
  }

  // ---- ボールの動き ----
  function stepBall(b, dt) {
    const real = !b.ghost;
    // 強いスピン：その場で回ってためてから、いっきに走り出す
    if (b.hold > 0) {
      b.hold -= dt;
      if (b.hold <= 0) { b.vx = b.kick.x; b.vy = b.kick.y; b.kick = null; b.spun = b.sh; if (real) spinRelease(); }
      return;
    }
    if (b.z > 0 || b.vz > 0) {
      b.vx += (wind.x * b.wm + b.cx) * dt; b.vy += (wind.y * b.wm + b.cy) * dt;
      b.vz -= G * dt;
      const g0 = heightAt(H, b.x, b.y);
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.z += b.vz * dt - (heightAt(H, b.x, b.y) - g0);   // z は地面からの高さ
      // 木に当たる
      for (const t of H.trees) {
        if (b.hitTree === t || b.z > t.h) continue;
        const d = dist(b.x, b.y, t.x, t.y);
        if (d < t.r * 0.8) {
          b.hitTree = t;
          const nx = (b.x - t.x) / (d || 1), ny = (b.y - t.y) / (d || 1);
          const dot = b.vx * nx + b.vy * ny;
          b.vx = (b.vx - 2 * Math.min(0, dot) * nx) * 0.25 + nx * 3;
          b.vy = (b.vy - 2 * Math.min(0, dot) * ny) * 0.25 + ny * 3;
          b.vz = Math.min(b.vz, 0) * 0.3; b.cx = b.cy = 0;
          b.tree = true;
          if (real) { sfx.tree(); burst(b.x, b.y, '#4aa048', 10, 6, b.z); popup('木に当たった!', '#c8f0a0'); }
        }
      }
      if (b.z <= 0) { b.z = 0; land(b); }
      return;
    }
    // 転がる
    const t = terrainAt(H, b.x, b.y);
    if (t === WATER) { if (real) inWater(); else b.end = 'water'; return; }
    if (t === OB) { if (real) outOfBounds(); else b.end = 'ob'; return; }
    let sp = Math.hypot(b.vx, b.vy);
    if (t !== BUNKER && sp > 0.02) {
      // 坂を転がる
      const g = gradAt(H, b.x, b.y);
      b.vx -= g.x * ROLL_G * dt; b.vy -= g.y * ROLL_G * dt; sp = Math.hypot(b.vx, b.vy);
    }
    // カップ
    const dc = dist(b.x, b.y, H.pin.x, H.pin.y);
    if (!b.noCup && dc < 0.25 && sp < 4) { if (real) holeOut(); else b.end = 'cup'; return; }
    if (!b.noCup && dc < 0.18 && !b.lipped) {
      if (!real) { b.end = 'lip'; return; }
      b.lipped = true;
      const a = Math.atan2(b.vy, b.vx) + (rnd() - 0.5) * 1.2;
      sp *= 0.55; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      tone(500, 0.05, 'triangle', 0.06); popup('カップにけられた!', '#ffd0a0');
    }
    if (dc > 0.6) b.lipped = false;
    const dec = b.putt ? LIE[t].putt : LIE[t].shot;
    const ns = sp - dec * dt;
    if (ns <= 0.05) { b.vx = b.vy = 0; return; }
    b.vx *= ns / sp; b.vy *= ns / sp;
    b.x += b.vx * dt; b.y += b.vy * dt;
  }
  // 強いスピン：ためる時間（秒）、はねる速さ（横・上）、走り出す速さ（ヤード/秒）
  const SPIN = { hold: 0.5, hop: 4, up: 4, back: 7, loft: 2.5, top: 9 };
  function spinCharge() { sfx.charge(); }
  function spinRelease() {
    sfx.dash(ball.sh);
    popup(ball.sh > 0 ? 'バックスピン!' : 'トップスピン!', ball.sh > 0 ? '#8fdcff' : '#ffb060', 1.1);
    burst(ball.x, ball.y, rgba(SPIN_COL[ball.sh]), 12, 6);
  }
  const SPIN_COL = { 1: [110, 210, 255], '-1': [255, 150, 60] };
  function land(b) {
    const real = !b.ghost;
    if (!b.landAt) b.landAt = { x: b.x, y: b.y };
    const t = terrainAt(H, b.x, b.y);
    const impact = -b.vz;
    b.cx = b.cy = 0;
    if (dist(b.x, b.y, H.pin.x, H.pin.y) < 0.35 && t === GREEN) { if (real) holeOut(true); else b.end = 'cup'; return; }
    if (t === WATER) { if (real) inWater(); else b.end = 'water'; return; }
    if (t === BUNKER) {
      b.vx *= 0.04; b.vy *= 0.04; b.vz = 0;
      if (real && b.first) { sfx.sand(); burst(b.x, b.y, '#f0e0b0', 12, 6); }
      b.first = false;
      return;
    }
    const grip = t === GREEN || t === FAIRWAY || t === TEE;   // ラフではスピンがかからない
    if (b.kick) {
      // 小さくはねて、2 回目についたところでためる
      if (grip) { b.vx = b.vy = b.vz = 0; b.hold = SPIN.hold; if (real) spinCharge(); return; }
      b.kick = null;
    }
    const keep = b.first ? CLUBS[b.club].keep * b.km * (t === GREEN ? 0.5 : t === ROUGH ? 0.45 : 1) : 0.7;
    b.vx *= keep; b.vy *= keep;
    if (b.first && b.sh && grip) {
      const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v;
      // バックは、ロフトの大きいクラブほど強く戻る。トップは、転がるはずだった勢いをためて出す
      const k = b.sh > 0 ? -(SPIN.back + SPIN.loft * clamp((CLUBS[b.club].loft - 20) / 33, 0, 1)) * Math.min(1, impact / 22) * SET.back : Math.max(SPIN.top, v) * SET.top;
      b.kick = { x: ux * k, y: uy * k };
      b.vx = ux * Math.min(v, SPIN.hop); b.vy = uy * Math.min(v, SPIN.hop); b.vz = SPIN.up; b.z = 0.001;
      b.first = false;
      if (real) { burst(b.x, b.y, t === GREEN ? '#c0f0a0' : '#80c060', 8, 4); sfx.land(impact); }
      return;
    }
    // 坂に落ちると、下りのほうへはねる
    const gl = gradAt(H, b.x, b.y);
    b.vx -= gl.x * impact * 0.8; b.vy -= gl.y * impact * 0.8;
    b.vz = impact * LIE[t].rest;
    if (b.vz < 2.5) b.vz = 0; else b.z = 0.001;
    if (real && b.first && t !== OB) burst(b.x, b.y, t === GREEN ? '#c0f0a0' : '#80c060', 5, 3);
    if (real) sfx.land(impact);
    b.first = false;
  }
  function inWater() {
    const b = ball;
    sfx.water(); burst(b.x, b.y, '#c0e8ff', 18, 10);
    b.waterAt = { x: b.x, y: b.y };
    b.vx = b.vy = b.vz = 0; b.z = 0; b.hidden = true;
    strokes++;
    // 入ったところから、打った場所の方へもどって池の外に落とす
    const drop = dropSpot(b);
    showMsg('池ポチャ!', '1打罰。池の手前から打ちます', '#9fd8ff', () => { b.x = drop.x; b.y = drop.y; b.hidden = false; toAim(); });
  }
  // 罰のあとに打つところ：入ったところから、打った場所の方へもどって最初の打てる地面
  function dropSpot(b) {
    const from = shotFrom;
    const d = dist(b.x, b.y, from.x, from.y);
    let drop = { x: from.x, y: from.y };
    for (let s = 1; s < d; s += 1) {
      const x = b.x + (from.x - b.x) * s / d, y = b.y + (from.y - b.y) * s / d;
      const tt = terrainAt(H, x, y);
      if (tt !== WATER && tt !== OB) {
        const s2 = Math.min(d, s + 2);
        drop = { x: b.x + (from.x - b.x) * s2 / d, y: b.y + (from.y - b.y) * s2 / d };
        if (terrainAt(H, drop.x, drop.y) === WATER) drop = { x, y };
        break;
      }
    }
    return drop;
  }
  function outOfBounds() {
    const b = ball;
    b.vx = b.vy = b.vz = 0; b.z = 0;
    strokes++;
    sfx.ob();
    if (simple()) {
      const drop = dropSpot(b);
      showMsg('OB', '1打罰。近くの打てるところから', '#ffffff', () => { b.x = drop.x; b.y = drop.y; toAim(); });
      return;
    }
    showMsg('OB', '1打罰。打ったところから打ち直し', '#ffffff', () => { b.x = shotFrom.x; b.y = shotFrom.y; toAim(); });
  }
  function holeOut(dunk) {
    const b = ball;
    b.vx = b.vy = b.vz = 0; b.z = 0; b.x = H.pin.x; b.y = H.pin.y; b.hidden = true;
    sfx.cup();
    burst(H.pin.x, H.pin.y, '#ffe066', 24, 6);
    const rel = strokes - H.par;
    if (rel < 0 || strokes === 1) sfx.cheer();
    const name = scoreName(strokes, H.par);
    state = 'holed';
    updateHud(); updateClub();
    setTimeout(() => finishHole(strokes, name, dunk), 1700);
    popup(strokes === 1 ? 'ホールインワン!!' : 'カップイン!', '#ffe066', 1.6);
  }
  function scoreName(s, par) {
    if (s === 1) return 'ホールインワン';
    const r = s - par;
    return ({ '-3': 'アルバトロス', '-2': 'イーグル', '-1': 'バーディー', '0': 'パー', '1': 'ボギー', '2': 'ダブルボギー', '3': 'トリプルボギー' })[r] || (r < 0 ? `${r}` : `+${r}`);
  }
  function ballStopped() {
    const t = terrainAt(H, ball.x, ball.y);
    const from = lastShot.from;
    const carry = dist(from.x, from.y, ball.x, ball.y);
    // ダブルパーで打ち切り
    if (strokes >= H.par * 2) {
      sfx.sad();
      showMsg('打ち切り', `ダブルパー（${H.par * 2}打）でホールアウトします`, '#ffd0a0', () => {
        state = 'holed'; finishHole(H.par * 2, scoreName(H.par * 2, H.par));
      });
      return;
    }
    // かんたん：カップのすぐそばなら OK（1 打たしてカップイン）
    if (simple() && t === GREEN && dist(ball.x, ball.y, H.pin.x, H.pin.y) < 0.9) {
      strokes++; popup('OKパット', '#c8ff9a', 1.2, 26); holeOut(); return;
    }
    if (lastShot.putt) {
      const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
      popup(`あと ${d < 1 ? d.toFixed(1) : Math.round(d)}y`, '#ffffff', 0.9);
      msgT = 0.7; state = 'msg'; msgNext = toAim; return;
    }
    let color = '#ffffff';
    let text = LIE[t].name;
    if (t === GREEN) { text = 'グリーンオン!'; color = '#c8ff9a'; }
    else if (t === BUNKER) color = '#ffe8b0';
    else if (t === ROUGH) color = '#d0e8b0';
    popup(text, color, 1.1);
    popup(`${CLUBS[lastShot.club].id}  ${yd(carry)}`, '#ffffff', 1.1, 26);
    msgT = 1.1; state = 'msg'; msgNext = toAim;
  }
  function toAim() {
    state = 'aim';
    prepareAim();
    updateClub(); updateHud();
  }
  // 大きめのメッセージ（池・OB）を出して、少し待ってから次へ
  let bigMsg = null;
  function showMsg(title, sub, color, next) {
    bigMsg = { title, sub, color, t: 0 };
    state = 'msg'; msgT = 1.6; msgNext = () => { bigMsg = null; next(); };
    updateHud(); updateClub();
  }

  function finishHole(score, name) {
    scores[holeIdx] = score;
    updateHud();
    const rel = score - H.par;
    const got = (rel <= 0 ? 1 : 0) | (rel <= -1 ? 2 : 0) | (H.star && H.star.got ? 4 : 0);
    const before = starTotal();
    addStars(opts.course, holeIdx, got);
    const total = starTotal(), unlocked = OUTFITS.filter((o) => o.need > before && o.need <= total);
    const starHtml = starResult(got) + unlocked.map((o) => `<p class="note">★${o.need} 達成！ 新しい服「${o.name}」が着られます</p>`).join('');
    if (single) {
      state = 'card';
      showOverlay(`<h2 class="${rel < 0 || score === 1 ? 'good' : ''}">${name}</h2>
        <p>HOLE ${holeIdx + 1}（パー${H.par}）を ${score} 打</p>
        ${starHtml}
        <button class="go" data-act="retry">もう一度</button><br>
        ${holeIdx + 1 < HOLES ? '<button class="sub" data-act="nextone">次のホール ▶</button>' : ''}
        <button class="sub" data-act="title">タイトルへ</button>`);
      return;
    }
    if (holeIdx + 1 < HOLES) store.set('save', JSON.stringify({ scores, swing: opts.swing, wind: opts.wind, course: opts.course, set: opts.set }));
    else store.del('save');
    state = 'card';
    const good = rel < 0 || score === 1;
    if (holeIdx + 1 >= HOLES) { showFinal(starHtml); return; }
    showOverlay(`<h2 class="${good ? 'good' : ''}">${name}</h2>
      <p>HOLE ${holeIdx + 1}（パー${H.par}）を ${score} 打</p>
      ${starHtml}
      ${scoreCard(holeIdx)}
      <button class="go" data-act="next">次のホールへ ▶</button><br>
      <button class="sub" data-act="title">タイトルへ</button>`);
  }
  // このホールでとったスター（白ぬきは前にとったもの）
  function starResult(got) {
    return `<div class="stars3">${[[1, 'パー以内'], [2, 'バーディー'], [4, 'コースの★']].map(([b, t]) =>
      `<div class="${got & b ? 'on' : starAtStart & b ? 'had' : ''}"><b>${(got | starAtStart) & b ? '★' : '☆'}</b><span>${t}</span></div>`).join('')}</div>`;
  }
  function showFinal(starHtml) {
    const total = scores.reduce((a, b) => a + b, 0);
    const rel = total - PAR_TOTAL;
    const prev = getBest();
    const isBest = !prev || total < prev;
    if (isBest) store.set(bestKey(), total);
    if (rel <= 0) sfx.cheer();
    showOverlay(`<h2 class="${rel < 0 ? 'good' : ''}">ラウンド終了</h2>
      <p class="big">${total} <span style="font-size:20px">（${rel === 0 ? '±0' : rel > 0 ? '+' + rel : rel}）</span></p>
      <p>${rankText(rel)}</p>
      ${starHtml}
      <p class="bests">${COURSES[opts.course].name} ★ ${starSum(opts.course)}/${HOLES * 3}・クラブセット：${SET.name}</p>
      ${scoreCard(-1)}
      ${isBest ? '<p class="note">★ ベストスコア更新！</p>' : `<p class="bests">ベストスコア ${prev}</p>`}
      <button class="go" data-act="start">もう一度回る</button><br>
      <button class="sub" data-act="title">タイトルへ</button>
      <p><a href="../index.html">← ゲーム一覧へ</a></p>`);
  }
  function rankText(rel) {
    if (rel <= -4) return 'プロもびっくりのスーパーラウンド！';
    if (rel <= 0) return 'アンダーパー！ すばらしい！';
    if (rel <= 5) return 'シングルの腕前。ナイスラウンド！';
    if (rel <= 12) return 'いいラウンドでした。';
    return 'おつかれさまでした。次はもっといけるはず！';
  }
  function scoreCard(cur) {
    const cls = (s, p) => { const r = s - p; return r <= -2 ? 's-eagle' : r === -1 ? 's-birdie' : r === 0 ? 's-par' : r === 1 ? 's-bogey' : 's-double'; };
    let h1 = '<tr><th>H</th>', h2 = '<tr><th>パー</th>', h3 = '<tr><th>打数</th>';
    let tp = 0, ts = 0;
    for (let i = 0; i < HOLES; i++) {
      const p = COURSE[i].par, s = scores[i];
      tp += p;
      h1 += `<th>${i + 1}</th>`; h2 += `<td>${p}</td>`;
      if (s != null) { ts += s; h3 += `<td class="${cls(s, p)}${i === cur ? ' cur' : ''}">${s}</td>`; }
      else h3 += '<td></td>';
    }
    h1 += '<th>計</th></tr>'; h2 += `<td>${tp}</td></tr>`; h3 += `<td class="tot">${scores.length ? ts : ''}</td></tr>`;
    return `<table class="card">${h1}${h2}${h3}</table>`;
  }

  // ---- 演出 ----
  function popup(text, color, life = 1.2, dy = 0) { popups.push({ text, color, t: 0, life, dy }); }
  function burst(x, y, color, n, sp, z = 0) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, v = sp * (0.3 + rnd());
      particles.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 4 + rnd() * sp, t: 0, life: 0.6 + rnd() * 0.4, color });
    }
  }

  // ---- カメラ ----
  let W = 300, Hh = 300, dpr = 1;
  // 3D 表示（WebGL が使えないときは上からの表示だけ）
  const canvas3d = $('screen3d');
  let R3 = null;
  try { R3 = window.Golf3D ? window.Golf3D.create(canvas3d) : null; } catch (e) { R3 = null; }
  let view3d = !!R3 && store.get('view', '3d') === '3d';
  let r3Hole = null;
  const cam3 = { e: [0, 0, 0], t: [0, 0, 0], init: false, lift: 0 };   // lift：0＝ボールのうしろ、1＝真上から見下ろす
  function applyView() {
    field.classList.toggle('v3d', view3d);
    canvas3d.style.display = view3d ? 'block' : 'none';
    const vb = $('view');
    vb.style.display = R3 ? '' : 'none';
    vb.textContent = view3d ? '上' : '3D';
    vb.title = view3d ? '上から見る表示にする（V）' : 'プレーヤー視点の 3D 表示にする（V）';
    cam3.init = false;
  }
  function toggleView() {
    if (!R3) return;
    view3d = !view3d; store.set('view', view3d ? '3d' : '2d'); applyView();
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = field.clientWidth; Hh = field.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
    if (R3) R3.resize(W, Hh, dpr);
  }
  window.addEventListener('resize', resize);
  function fitView(v, pad) {
    const w = v.x1 - v.x0, h = v.y1 - v.y0;
    camT.s = Math.min(W / (w * pad), (Hh - 70) / (h * pad));
    camT.x = (v.x0 + v.x1) / 2; camT.y = (v.y0 + v.y1) / 2 + 30 / camT.s;
  }
  function aimTarget() {
    if (simple()) { const p = plan(); return { pts: p.pts, land: { x: p.x, y: p.y }, x: p.x, y: p.y }; }
    if (club === PT) {
      const D = (state === 'swing' ? swing.g : 1) * putMax;
      return { x: ball.x + Math.cos(aim) * D, y: ball.y + Math.sin(aim) * D };
    }
    const p = state === 'swing' ? (swing.phase === 'up' ? swing.g : swing.power) : 1;
    return predict(Math.max(0.03, p));
  }
  function updateCam(dt) {
    if (state === 'intro') {
      fitView(H.view, 1.05);
    } else if (state === 'aim' || state === 'swing') {
      const pts = club === PT ? [{ x: H.pin.x, y: H.pin.y }] : simple() ? plan().pts : predict(1).pts;
      const minSize = club === PT ? Math.max(10, simple() ? dist(ball.x, ball.y, H.pin.x, H.pin.y) * 1.2 : putMax * 0.9) : 70;
      let x0 = ball.x, x1 = ball.x, y0 = ball.y, y1 = ball.y;
      for (const t of pts) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const hw = Math.max(minSize, x1 - x0) / 2 + 12, hh = Math.max(minSize, y1 - y0) / 2 + 12;
      fitView({ x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh }, 1.15);
      camT.s = Math.min(camT.s, 40);
    } else if (state === 'fly' || state === 'msg' || state === 'holed') {
      if (!bigMsg) { camT.x = ball.x; camT.y = ball.y; }
    }
    const k = 1 - Math.exp(-dt * (state === 'fly' ? 5 : 3.5));
    cam.x += (camT.x - cam.x) * k; cam.y += (camT.y - cam.y) * k;
    cam.s *= Math.pow(camT.s / cam.s, k);
    if (view3d) updateCam3(dt);
  }
  // 3D のカメラ：ねらうときはボールのうしろ、飛んでいる間はボールを追いかける
  const gh = (x, y) => heightAt(H, x, y);
  const clubSel = () => club;
  function cam3Goal() {
    if (state === 'intro' || state === 'title') {
      const d = H.teeDir, mid = pointAlong(H.total * 0.55);
      return { e: [H.tee.x - d.x * 45, H.tee.y - d.y * 45, gh(H.tee.x, H.tee.y) + 55], t: [mid.x, mid.y, gh(mid.x, mid.y)], k: 2 };
    }
    // 打った直後は、少しの間フィニッシュの形を見せてから球を追う
    const follow = (state === 'fly' && shotFrom && followT < 0.75);
    if (state === 'aim' || state === 'swing' || state === 'menu' || state === 'card' || follow) {
      const o = follow ? shotFrom : ball, a = follow ? shotAim : aim, club = follow ? shotClub : clubSel();
      const swingCam = state === 'swing' || follow;
      const dx = Math.cos(a), dy = Math.sin(a), g = gh(o.x, o.y);
      // ボールのうしろ上から。ボールが画面の下のほう（中心から 14° 下）に見える角度で前を向く
      let back = club === PT ? 6 : 9, up = club === PT ? 2.6 : 4.5;
      if (club !== PT) {
        // 落ちるあたりが丘のかげにならない高さまで上がる
        const L = Math.min(simple() && !follow ? plan().d : carryOf(club), dist(o.x, o.y, H.pin.x, H.pin.y) + 10);
        const lx = o.x + dx * L, ly = o.y + dy * L, gL = gh(lx, ly) + 0.5;
        let need = g + up;
        for (let s2 = 10; s2 < L - 5; s2 += 5) {
          const f = (s2 + back) / (L + back);
          const gs = gh(o.x + dx * s2, o.y + dy * s2) + 1;
          need = Math.max(need, (gs - gL * f) / (1 - f));
        }
        up = clamp(need - g, 4.5, 30);
        back = Math.max(9, up * 2);
        // スイング中はゴルファーのすぐうしろへ寄る
        if (swingCam) { up = Math.min(up, 2.6 + (up - 4.5) * 0.25); back = Math.min(back, 6 + (back - 9) * 0.2); }
      }
      const ex = o.x - dx * back, ey = o.y - dy * back, eh = g + up;
      const pitch = Math.atan2(up, back) - 14 * Math.PI / 180;
      const base = { e: [ex, ey, eh], t: [ex + dx * Math.cos(pitch) * 50, ey + dy * Math.cos(pitch) * 50, eh - Math.sin(pitch) * 50], k: 5 };
      const lift = swingCam ? 0 : cam3.lift;
      if (lift <= 0) return base;
      // 上から見下ろす：ボールから落ちるあたり（ピン）までが入る高さ
      const L = club === PT ? Math.max(8, dist(o.x, o.y, H.pin.x, H.pin.y) + 4) : Math.min(carryOf(club) + 20, dist(o.x, o.y, H.pin.x, H.pin.y) + 15);
      const cx = o.x + dx * L * 0.5, cy = o.y + dy * L * 0.5, ch = gh(cx, cy);
      const tall = L * 0.62 / Math.tan(R3.fov / 2) * Math.max(1, Hh / W * 0.75);
      const top = { e: [cx - dx * tall * 0.06, cy - dy * tall * 0.06, Math.max(ch, g) + tall], t: [cx, cy, ch] };
      const u = lift * lift * (3 - 2 * lift);
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * u);
      // 途中は弧をえがいて上がる
      const e = mix(base.e, top.e); e[2] += Math.sin(u * Math.PI) * tall * 0.15;
      return { e, t: mix(base.t, top.t), k: 6 };
    }
    // 飛んでいる・転がっている：打った向きのうしろから追う
    const from = shotFrom || ball;
    let dx = ball.x - from.x, dy = ball.y - from.y, l = Math.hypot(dx, dy);
    if (l < 3) { dx = Math.cos(aim); dy = Math.sin(aim); l = 1; }
    dx /= l; dy /= l;
    const bh = gh(ball.x, ball.y) + ball.z;
    // カップイン：喜ぶゴルファーの全身とカップが入るところまで引く
    if (state === 'holed') return { e: [ball.x - dx * 7.5, ball.y - dy * 7.5, Math.max(gh(ball.x - dx * 7.5, ball.y - dy * 7.5) + 1.5, bh + 2.4)], t: [ball.x, ball.y, bh + 1], k: 7 };
    const back = lastShot && lastShot.putt ? 4 : ball.landAt && ball.sh ? 9 : 16, up = lastShot && lastShot.putt ? 1.8 : ball.landAt && ball.sh ? 3.6 : 6;
    const ex = ball.x - dx * back, ey = ball.y - dy * back;
    return { e: [ex, ey, Math.max(gh(ex, ey) + up, bh + up * 0.5)], t: [ball.x, ball.y, bh], k: lastShot && lastShot.putt ? 4 : 2.5 };
  }
  function updateCam3(dt) {
    const g = cam3Goal();
    if (!cam3.init) { cam3.e = g.e.slice(); cam3.t = g.t.slice(); cam3.init = true; }
    const k = 1 - Math.exp(-dt * g.k), kt = 1 - Math.exp(-dt * g.k * 2.5);
    for (let i = 0; i < 3; i++) { cam3.e[i] += (g.e[i] - cam3.e[i]) * k; cam3.t[i] += (g.t[i] - cam3.t[i]) * kt; }
    // 地面にもぐらない
    const gr = gh(cam3.e[0], cam3.e[1]) + 0.8;
    if (cam3.e[2] < gr) cam3.e[2] = gr;
  }
  const SX = (x) => (x - cam.x) * cam.s + W / 2;
  const SY = (y) => (y - cam.y) * cam.s + Hh / 2;
  const WX = (sx) => (sx - W / 2) / cam.s + cam.x;
  const WY = (sy) => (sy - Hh / 2) / cam.s + cam.y;

  // ---- 描画 ----
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (view3d && H) { draw3d(); return; }
    ctx.fillStyle = '#1f4a28'; ctx.fillRect(0, 0, W, Hh);
    if (!H) return;
    const b = H.bounds;
    ctx.imageSmoothingEnabled = cam.s * dpr < PX;
    ctx.drawImage(H.img, SX(b.x0), SY(b.y0), (b.x1 - b.x0) * cam.s, (b.y1 - b.y0) * cam.s);
    if (cam.s > 3) drawSlope();
    drawStar2d();
    drawPin();
    if (state === 'aim' || state === 'swing') drawAim();
    drawGolfer2d();
    drawImpact2d();
    drawBall();
    drawParticles();
    drawHud();
    if (state === 'swing' || state === 'aim') drawGauge();
    drawPopups();
    if (state === 'intro') drawIntro();
    if (bigMsg) drawBigMsg();
  }
  function drawSlope() {
    // グリーンの傾き：下りの向きに流れる矢印（長いほど急）
    const t = performance.now() / 1000;
    ctx.save();
    ctx.beginPath(); ctx.arc(SX(H.gc.x), SY(H.gc.y), H.gr * cam.s * 1.02, 0, Math.PI * 2); ctx.clip();
    const alpha = clamp((cam.s - 3) / 6, 0, 0.75);
    ctx.lineWidth = Math.max(1.5, cam.s * 0.09);
    const step = 2.5;
    for (let gy = -H.gr; gy <= H.gr; gy += step) {
      for (let gx = -H.gr; gx <= H.gr; gx += step) {
        const cx = H.gc.x + gx, cy = H.gc.y + gy;
        if (terrainAt(H, cx, cy) !== GREEN) continue;
        const g = gradAt(H, cx, cy), m = Math.hypot(g.x, g.y);
        if (m < 0.004) continue;
        const ux = -g.x / m, uy = -g.y / m;
        const L = 0.35 + Math.min(1, m * 22);         // 矢印の長さ
        const ph = ((t * (0.4 + m * 25) + (gx * 0.37 + gy * 0.61)) % 1);
        const off = (ph - 0.5) * 0.8;
        const x = cx + ux * off, y = cy + uy * off;
        ctx.strokeStyle = `rgba(255,255,255,${alpha * (1 - Math.abs(ph - 0.5) * 1.6)})`;
        ctx.beginPath();
        ctx.moveTo(SX(x - ux * L), SY(y - uy * L)); ctx.lineTo(SX(x + ux * L), SY(y + uy * L));
        ctx.moveTo(SX(x + ux * L - (ux + uy) * 0.4), SY(y + uy * L - (uy - ux) * 0.4));
        ctx.lineTo(SX(x + ux * L), SY(y + uy * L));
        ctx.lineTo(SX(x + ux * L - (ux - uy) * 0.4), SY(y + uy * L - (uy + ux) * 0.4));
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawPin() {
    const x = SX(H.pin.x), y = SY(H.pin.y);
    const r = Math.max(2.2, 0.18 * cam.s);
    ctx.fillStyle = '#10200c';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    if (state === 'holed' && ball.hidden) return; // カップインの後は旗を抜く演出はしない
    const ph = clamp(cam.s * 3.5, 22, 70);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ph * 0.45, y + ph * 0.12); ctx.stroke();
    ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - ph); ctx.stroke();
    const fl = ph * 0.42 * (wind.v > 0 ? clamp(0.6 + wind.v / 10, 0.6, 1.2) : 0.6);
    const wx = wind.v > 0 ? Math.sign(Math.cos(wind.a)) || 1 : 1;
    const wave = Math.sin(performance.now() / 150) * 2;
    ctx.fillStyle = '#e83a3a';
    ctx.beginPath(); ctx.moveTo(x, y - ph); ctx.lineTo(x + wx * fl, y - ph + ph * 0.13 + wave); ctx.lineTo(x, y - ph + ph * 0.28); ctx.closePath(); ctx.fill();
  }
  // コース上のスター（くるくる回る金の星）
  function starShape(x, y, r) {
    const c = Math.cos(performance.now() / 350), w = (c < 0 ? -1 : 1) * Math.max(0.35, Math.abs(c));
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.45 : r, X = x + Math.cos(a) * q * w, Y = y + Math.sin(a) * q; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.closePath();
    ctx.fillStyle = '#ffd830'; ctx.fill(); ctx.strokeStyle = '#7a4a00'; ctx.stroke();
  }
  function drawStar2d() {
    if (!H.star || H.star.got) return;
    const S = H.star, x = SX(S.x), y = SY(S.y);
    ctx.strokeStyle = 'rgba(255,216,48,0.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, S.r * cam.s, 0, Math.PI * 2); ctx.stroke();
    starShape(x, y, clamp(cam.s * 2.5, 8, 16));
  }
  function drawStar3d() {
    if (!H.star || H.star.got) return;
    const S = H.star, g = P3(S.x, S.y, 0), q = P3(S.x, S.y, 3);
    if (!g || !q || q.d < 2) return;
    const ring = [];
    for (let k = 0; k <= 20; k++) { const a = k / 20 * Math.PI * 2; ring.push(P3(S.x + Math.cos(a) * S.r, S.y + Math.sin(a) * S.r, 0.1)); }
    ctx.strokeStyle = 'rgba(255,216,48,0.55)'; ctx.lineWidth = PIXW; line3d(ring); ctx.stroke();
    const r = clamp(q.s * 1.6, PIXW * 4, 34), y = Math.min(q.y, g.y - r * 1.2);
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x, y); ctx.stroke();
    starShape(q.x, y, r);
  }
  function drawAim() {
    const pr = aimTarget();
    const t = club === PT ? pr : pr.land;
    const bx = SX(ball.x), by = SY(ball.y), tx = SX(t.x), ty = SY(t.y);
    ctx.save();
    if (club !== PT) {
      // 球の高さの線（うすく）
      const hk = Math.min(cam.s, 4) * 0.6;
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); pr.pts.forEach((q, i) => { const X = SX(q.x), Y = SY(q.y) - q.z * hk; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    }
    ctx.setLineDash([6, 6]); ctx.lineDashOffset = -performance.now() / 40;
    ctx.strokeStyle = rgba(CLUB_FX[club].col, 0.95); ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (club === PT && !simple()) { ctx.moveTo(bx, by); ctx.lineTo(tx, ty); }
    else pr.pts.forEach((q, i) => { i ? ctx.lineTo(SX(q.x), SY(q.y)) : ctx.moveTo(SX(q.x), SY(q.y)); });
    ctx.stroke();
    ctx.setLineDash([]);
    if (club !== PT) {
      const r = Math.max(6, 4 * cam.s);
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx - r * 0.5, ty); ctx.lineTo(tx + r * 0.5, ty); ctx.moveTo(tx, ty - r * 0.5); ctx.lineTo(tx, ty + r * 0.5); ctx.stroke();
      // 落下地点の地面
      const lt = terrainAt(H, t.x, t.y);
      ctx.font = '13px DotGothic16, monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const label = LIE[lt].name;
      const lw = ctx.measureText(label).width + 10;
      ctx.fillRect(tx - lw / 2, ty - r - 22, lw, 18);
      ctx.fillStyle = lt === WATER || lt === OB ? '#ff9a8a' : lt === BUNKER ? '#ffe0a0' : '#ffffff';
      ctx.fillText(label, tx, ty - r - 8);
    } else {
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(3, cam.s * 0.2), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---- クラブごとの見た目（CLUBS と同じ順。長いクラブから虹の順） ----
  //   col：軌道・残像・ヘッドの色  sub：絵の 2 色目  art：インパクトの絵  word：効果音の文字  size：大きさ
  const CLUB_FX = [
    { col: [255, 84, 56], sub: [255, 206, 70], art: 'fire', word: 'ドッカーン!', size: 1.3 },
    { col: [255, 160, 40], sub: [255, 240, 170], art: 'wind', word: 'ビューン!', size: 1.15 },
    { col: [255, 226, 60], sub: [255, 255, 255], art: 'bolt', word: 'カキーン!', size: 1.1 },
    { col: [130, 255, 190], sub: [70, 190, 90], art: 'leaf', word: 'スパッ!', size: 1 },
    { col: [90, 205, 255], sub: [235, 250, 255], art: 'ice', word: 'シャキーン!', size: 1 },
    { col: [255, 140, 200], sub: [255, 235, 150], art: 'flower', word: 'フワッ!', size: 0.95 },
    { col: [196, 150, 255], sub: [255, 236, 130], art: 'star', word: 'キラッ!', size: 0.9 },
    { col: [255, 255, 255], sub: [170, 225, 255], art: 'ripple', word: 'コツン', size: 0.55 },
  ];
  const rgba = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let impact = null, hitStop = 0, shake = 0;
  // 打った瞬間。q は出来（1：パーフェクト、0.65：ふつう、0.35：ミス）。良いほど大きくはでに
  function startImpact(q) {
    const F = CLUB_FX[club];
    impact = { t: 0, club, q, x: ball.x, y: ball.y, a: aim, seed: rnd() * 9, size: F.size * (0.5 + 0.5 * q) * (club === PT ? 1 : SET.fx) };
    hitStop = q >= 1 && club !== PT ? 0.07 : 0;
    shake = calm || club === PT ? 0 : q * (club <= 1 ? 1 : 0.45);
    if (club !== PT) burst(ball.x, ball.y, rgba(F.col), Math.round(14 * q), 7, 0.2);
  }
  function updateImpact(dt) {
    shake = Math.max(0, shake - dt * 4);
    if (impact) { impact.t += dt; if (impact.t > 0.75) impact = null; }
  }
  function starPath(x, y, n, r1, r2, rot = 0) {
    ctx.beginPath();
    for (let k = 0; k < n * 2; k++) { const a = rot + k * Math.PI / n, r = k % 2 ? r2 : r1; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath();
  }
  const ovalPath = (x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); };
  // インパクトの絵。(X, Y) は打った場所、S は大きさの基準（ピクセル）、u は進み（0〜1）
  function drawImpactArt(X, Y, S, u) {
    const { art, col, sub } = CLUB_FX[impact.club], out = 1 - (1 - u) ** 3, fade = clamp((1 - u) * 1.8, 0, 1), sd = impact.seed;
    const lw = Math.max(PIXW, S * 0.045), around = (n, f) => { for (let k = 0; k < n; k++) { const a = sd + k / n * Math.PI * 2; f(a, Math.cos(a), Math.sin(a), k); } };
    ctx.save();
    ctx.globalAlpha = fade; ctx.lineWidth = lw; ctx.lineJoin = 'round';
    // 地面を走る輪
    ctx.strokeStyle = rgba(col); ovalPath(X, Y, S * 1.25 * out, S * 0.42 * out); ctx.stroke();
    Y -= S * 0.12;
    if (art === 'fire') {
      // 爆発：赤・黄・白のとげとげが重なって広がり、火の粉が飛ぶ
      [[1.05, col], [0.75, sub], [0.42, [255, 255, 255]]].forEach(([r, c], i) => { ctx.fillStyle = rgba(c); const R = S * r * (0.45 + 0.6 * out) * (u > 0.55 ? 1 - (u - 0.55) * (0.8 + i * 0.5) : 1); starPath(X, Y, 11, Math.max(0, R), Math.max(0, R * 0.6), sd + i + u); ctx.fill(); });
      around(9, (a, c, s, k) => { const r = S * (0.5 + 0.95 * out) * (0.8 + 0.2 * (k % 3)), q = S * 0.1 * (1 - u); ctx.fillStyle = rgba(k % 2 ? sub : col); ctx.fillRect(X + c * r - q / 2, Y + s * r * 0.8 - S * 0.25 * out - q / 2, q, q); });
    } else if (art === 'wind') {
      // つむじ風：回りながら広がる三日月
      for (let k = 0; k < 6; k++) { const r = S * (0.3 + 0.16 * k) * (0.5 + 0.7 * out), a = sd + k * 1.3 + u * 7; ctx.strokeStyle = rgba(k % 2 ? sub : col); ctx.lineWidth = lw * (1.8 - k * 0.15); ctx.beginPath(); ctx.ellipse(X, Y, r, r * 0.62, 0, a, a + 1.7); ctx.stroke(); }
    } else if (art === 'bolt') {
      // いなずま：ぎざぎざが四方へ走る
      around(7, (a, c, s, k) => {
        const R = S * (0.35 + 0.95 * out) * (k % 2 ? 0.75 : 1);
        for (const [w, cc] of [[2.4, col], [0.9, sub]]) {
          ctx.strokeStyle = rgba(cc); ctx.lineWidth = lw * w; ctx.beginPath(); ctx.moveTo(X + c * S * 0.12, Y + s * S * 0.12);
          for (let i = 1; i <= 4; i++) { const r = R * i / 4, z = i === 4 ? 0 : (i % 2 ? 1 : -1) * S * 0.09; ctx.lineTo(X + c * r - s * z, Y + s * r * 0.85 + c * z); }
          ctx.stroke();
        }
      });
      ctx.fillStyle = rgba(sub); starPath(X, Y, 4, S * 0.4 * (1 - u), S * 0.1 * (1 - u), sd); ctx.fill();
    } else if (art === 'leaf') {
      // 一刀両断：三日月の切りあとと、舞う葉
      ctx.fillStyle = rgba(sub);
      for (const [r, c, o] of [[1, col, 0], [0.8, [255, 255, 255], 0.06]]) { ctx.fillStyle = rgba(c); const R = S * r * (0.7 + 0.4 * out), th = 0.34 * (1 - u); ctx.beginPath(); ctx.ellipse(X - S * o, Y, R, R * 0.8, -0.5, -1.9, 0.9); ctx.ellipse(X - S * o, Y, R * (1 - th), R * 0.8 * (1 - th), -0.5, 0.9, -1.9, true); ctx.fill(); }
      around(8, (a, c, s, k) => { const r = S * (0.25 + 1.05 * out); ctx.fillStyle = rgba(k % 2 ? sub : col); ovalPath(X + c * r, Y + s * r * 0.7 - S * 0.3 * out + S * 0.35 * u * u, S * 0.13, S * 0.055, a + u * 5); ctx.fill(); });
    } else if (art === 'ice') {
      // 氷の結晶：とがったかけらが放射状に
      around(10, (a, c, s, k) => {
        const r0 = S * (0.15 + 0.5 * out), L = S * (k % 2 ? 0.34 : 0.6) * (1 - u * 0.5), w = S * 0.075;
        ctx.beginPath(); ctx.moveTo(X + c * r0, Y + s * r0); ctx.lineTo(X + c * (r0 + L * 0.4) - s * w, Y + s * (r0 + L * 0.4) + c * w); ctx.lineTo(X + c * (r0 + L), Y + s * (r0 + L)); ctx.lineTo(X + c * (r0 + L * 0.4) + s * w, Y + s * (r0 + L * 0.4) - c * w); ctx.closePath();
        ctx.fillStyle = rgba(k % 2 ? sub : col); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = lw * 0.5; ctx.stroke();
      });
    } else if (art === 'flower') {
      // 花：ひらいて、花びらが舞う
      around(5, (a, c, s) => { const b = a + u * 1.2, r = S * 0.34 * out; ctx.fillStyle = rgba(col); ovalPath(X + Math.cos(b) * r, Y + Math.sin(b) * r, S * 0.3 * out, S * 0.2 * out, b); ctx.fill(); });
      ctx.fillStyle = rgba(sub); ovalPath(X, Y, S * 0.17 * out, S * 0.17 * out); ctx.fill();
      around(9, (a, c, s, k) => { const r = S * (0.4 + 0.85 * out); ctx.fillStyle = rgba(k % 3 ? col : [255, 225, 240]); ovalPath(X + c * r + Math.sin(u * 9 + k) * S * 0.05, Y + s * r * 0.7 - S * 0.35 * out + S * 0.3 * u * u, S * 0.09, S * 0.05, a + u * 4); ctx.fill(); });
    } else if (art === 'star') {
      // きらきら：大小の星がはじける
      ctx.fillStyle = 'rgba(255,255,255,1)'; starPath(X, Y, 4, S * 0.75 * (1 - u), S * 0.12 * (1 - u), Math.PI / 4); ctx.fill();
      around(8, (a, c, s, k) => { const r = S * (0.25 + 0.95 * out) * (k % 2 ? 0.72 : 1), q = S * (k % 2 ? 0.1 : 0.17) * (1 - u * 0.4); ctx.fillStyle = rgba(k % 2 ? sub : col); starPath(X + c * r, Y + s * r * 0.75 - S * 0.25 * out, 5, q, q * 0.45, a + u * 4); ctx.fill(); });
    } else {
      // パター：しずかな波紋
      for (let k = 1; k <= 2; k++) { const v = clamp(out - k * 0.22, 0, 1); ctx.strokeStyle = rgba(sub); ovalPath(X, Y + S * 0.12, S * 1.5 * v, S * 0.5 * v); ctx.stroke(); }
    }
    ctx.restore();
  }
  // ためている間：球のまわりをうずが回り、だんだん縮んで光る。走り出す向きの逆へ芝が飛ぶ
  function drawSpinCharge(X, Y, S) {
    if (!(ball.hold > 0) || !ball.kick) return;
    const u = 1 - ball.hold / SPIN.hold, c = SPIN_COL[ball.sh], a0 = -ball.sh * u * u * 34;
    ctx.save(); ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const r = S * (1.25 - 0.65 * u) * (1 - k * 0.2), a = a0 + k * Math.PI * 2 / 3;
      ctx.strokeStyle = k === 1 ? 'rgba(255,255,255,0.95)' : rgba(c, 0.95); ctx.lineWidth = Math.max(PIXW, S * 0.13);
      ctx.beginPath(); ctx.ellipse(X, Y, r, r * 0.8, 0, a, a + 1.5); ctx.stroke();
    }
    ctx.globalAlpha = 0.25 + 0.5 * u; ctx.fillStyle = rgba(c); ovalPath(X, Y, S * 0.5 * u, S * 0.5 * u); ctx.fill();
    ctx.restore();
  }
  function drawImpactWord(X, Y, S) {
    const F = CLUB_FX[impact.club], t = impact.t, pop = t < 0.1 ? 0.5 + t * 8 : Math.max(1, 1.3 - (t - 0.1) * 3);
    const fs = clamp(S * 0.42, 15, 34);
    ctx.save();
    ctx.font = `${Math.round(fs)}px DotGothic16, monospace`; ctx.textAlign = 'center';
    const w = ctx.measureText(F.word).width / 2 + 8;
    ctx.translate(clamp(X + S * 0.5, w, W - w), Math.max(150, Y - S * 0.95 - t * 24)); ctx.rotate(-0.12); ctx.scale(pop, pop);
    ctx.globalAlpha = clamp((0.75 - t) / 0.2, 0, 1); ctx.lineJoin = 'round';
    ctx.lineWidth = fs * 0.34; ctx.strokeStyle = '#201418'; ctx.strokeText(F.word, 0, 0);
    ctx.lineWidth = fs * 0.12; ctx.strokeStyle = '#ffffff'; ctx.strokeText(F.word, 0, 0);
    ctx.fillStyle = rgba(impact.club === PT ? [60, 120, 190] : F.col.map((v) => v * 0.92)); ctx.fillText(F.word, 0, 0);
    ctx.restore();
  }
  const impactSize = () => clamp(Math.min(W, Hh) * 0.24, 60, 130) * impact.size;
  function drawImpact3d() {
    if (!impact) return;
    const q = P3(impact.x, impact.y, 0);
    if (!q) return;
    drawImpactArt(q.x, q.y, impactSize(), clamp(impact.t / 0.55, 0, 1));
    const c0 = ctx; ctx = mainCtx; impact.at = { x: q.x, y: q.y }; ctx = c0;
  }
  function drawImpact2d() {
    if (!impact) return;
    const x = SX(impact.x), y = SY(impact.y), pw = PIXW; PIXW = 1.5;
    drawImpactArt(x, y, impactSize() * 0.75, clamp(impact.t / 0.55, 0, 1)); PIXW = pw;
    impact.at = { x, y };
  }
  // ふったクラブの残像（ヘッドの通り道）。u：-1 がトップ、0 がインパクト、1 がフィニッシュ
  function swingArc() {
    let u = null, top = 1, fade = 1;
    if (state === 'swing' && swing && swing.phase === 'strike') { top = golferTop(); u = -golferPose().b; }
    else if (state === 'swing' && swing && swing.phase === 'down' && swing.back && swing.g < swing.power) { top = Math.min(swing.power, 1.1); u = -golferPose().b; }
    else if ((state === 'fly' || state === 'msg') && followT < 0.6) { u = golferPose().f; fade = clamp((0.6 - followT) / 0.25, 0, 1); }
    if (u === null) return null;
    const a = Math.max(-top, u - 1.1), n = 16;
    return { fade, u, poses: Array.from({ length: n + 1 }, (_, i) => { const v = a + (u - a) * i / n; return v < 0 ? { b: -v, f: 0 } : { b: 0, f: v }; }) };
  }
  const golferTop = () => (swing.res ? Math.min(swing.top / GT, 1.1) : Math.min(swing.top, 1.1));
  function drawArc(pts, X, Y, k, ci, fade) {
    const c = CLUB_FX[ci].col, n = pts.length - 1;
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 1; i <= n; i++) {
      const v = i / n;
      ctx.strokeStyle = rgba(mixCol(c, [255, 255, 255], v * v * 0.6), v * 0.85 * fade); ctx.lineWidth = Math.max(1, k * (1 + v * (CLUBS[ci].putter ? 1 : 4)));
      ctx.beginPath(); ctx.moveTo(X + pts[i - 1][0] * k, Y + pts[i - 1][1] * k); ctx.lineTo(X + pts[i][0] * k, Y + pts[i][1] * k); ctx.stroke();
    }
    ctx.restore();
  }
  const mixCol = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // 球の軌道：クラブの色。うしろほどうすく。スーパーショットは虹色
  // クラブセットで形も変わる（パワー：太い、スピン：らせん、技巧派：星がならぶ）
  function drawTrail(pts, w) {
    if (SET.trail === 'thick') w *= 2.3;
    const n = pts.length - 1, col = CLUB_FX[shotClub].col, now = performance.now() / 6;
    if (n < 1) return;
    ctx.save(); ctx.lineCap = 'round';
    const hue = (i, al) => (superOn ? `hsla(${((i * 9 - now) % 360 + 360) % 360},100%,62%,${al})` : rgba(col, al));
    // 外側のぼんやりした光、色の帯、球の近くの白い芯
    for (const [k, al, from] of [[3, 0.28, 0], [1.5, 1, 0], [0.6, 1, 0.55]]) for (let i = 1; i <= n; i++) {
      const a = pts[i - 1], b = pts[i], v = i / n;
      if (!a || !b || v < from) continue;
      ctx.strokeStyle = from ? `rgba(255,255,255,${(v - from) / (1 - from)})` : hue(i, al * (0.45 + 0.55 * v));
      ctx.lineWidth = w * k * (0.5 + 0.5 * v); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    if (SET.trail && SET.trail !== 'thick') {
      // 画面の上で同じ間かくになるように、球のほうからたどる
      const coil = SET.trail === 'coil', gap = w * (coil ? 1 : 14), R = w * 3.2;
      let run = 0, next = coil ? 0 : gap, prev = null;
      ctx.lineWidth = Math.max(PIXW, w * 0.8);
      for (let i = n; i > 0 && run < 1500; i--) {
        const a = pts[i], b = pts[i - 1];
        if (!a || !b) { prev = null; continue; }
        const L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / (L || 1), uy = (b.y - a.y) / (L || 1), al = 0.35 + 0.65 * i / n;
        for (; next <= run + L && run < 1500; next += gap) {
          const x = a.x + ux * (next - run), y = a.y + uy * (next - run);
          if (coil) {
            const ph = next / w * 0.42 + now * 0.09, o = Math.sin(ph) * R * Math.min(1, next / (w * 8)), q = { x: x - uy * o, y: y + ux * o };
            if (prev) { ctx.strokeStyle = rgba(Math.cos(ph) > 0 ? [255, 255, 255] : SET.col, Math.cos(ph) > 0 ? al : al * 0.6); ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
            prev = q;
          } else {
            const q = w * (3.6 + 1.2 * Math.sin(now * 0.05 + next));
            ctx.fillStyle = `rgba(255,255,255,${al})`; starPath(x, y, 4, q, q * 0.32); ctx.fill(); ctx.fillStyle = rgba(SET.col, al); starPath(x, y, 4, q * 0.5, q * 0.2); ctx.fill();
          }
        }
        run += L;
      }
    }
    ctx.restore();
  }
  // 飛んでいる球からこぼれる光（クラブの色と、服の色）
  let sparkT = 0;
  function flySparks(dt) {
    sparkT += dt;
    if (ball.putt || ball.hidden || ball.z < 0.5 || sparkT < 0.035) return;
    sparkT = 0;
    particles.push({ x: ball.x, y: ball.y, z: ball.z, vx: (rnd() - 0.5) * 3, vy: (rnd() - 0.5) * 3, vz: rnd() * 2, t: 0, life: 0.5, color: rnd() < 0.5 ? rgba(CLUB_FX[shotClub].col) : `rgb(${OUTFITS[outfit].trail})` });
  }

  // ---- ゴルファー ----
  // スイングの形：b＝バックスイング（0：アドレス、1：トップ）、f＝フォロースルー（0〜1）。ゲージの針に合わせて動く
  function golferPose() {
    if (state === 'swing' && swing) {
      if (swing.phase === 'osc') return { b: Math.min(swing.g / GT, 1.1), f: 0 };
      if (swing.phase === 'up') return { b: swing.g, f: 0 };
      if (swing.phase === 'strike') return { b: swing.top * Math.max(0, 1 - swing.st / strikeDur()), f: 0 };
      if (!swing.back) return { b: swing.power, f: 0 };
      // 針が戻ってくると振り下ろす（針が 0 のところでボールに当たる）
      return { b: clamp(Math.min(swing.g, swing.power), 0, 1.1), f: 0 };
    }
    if (state === 'fly' || state === 'msg') return { b: 0, f: clamp(followT / (CLUBS[shotClub].putter ? 0.4 : 0.45), 0, 1) };
    return { b: 0, f: 0 };
  }
  // どこに立って、どちらを向いているか（右打ち：ボールの左側。後ろから見ると左に立ち、右のボールを向く）
  function golferAt() {
    if (state === 'aim' || state === 'swing' || state === 'intro') return { x: ball.x, y: ball.y, a: aim, club };
    if ((state === 'fly' || state === 'msg') && shotFrom) return { x: shotFrom.x, y: shotFrom.y, a: shotAim, club: shotClub };
    return null;
  }
  // 絵は golfer.js（立体のモデルを、見る向きに合わせてドット絵にする）
  const Art = window.GolferArt;
  const clubKind = (ci) => (CLUBS[ci].putter ? 'putter' : ci <= 1 ? 'wood' : 'iron');
  function wear(i) { outfit = i; }
  // しぐさ：ときどきまばたきして、ねらう先をちらっと見る
  function golferLook(ci) {
    const t = performance.now() / 1000, o = { ...golferPose(), club: clubKind(ci), tint: CLUB_FX[ci].col, shaft: SET.col, t, blink: t % 3.4 < 0.13 };
    if (state === 'aim' || state === 'intro') { const q = t % 6, u = clamp(Math.min(q - 3.6, 5.2 - q) / 0.25, 0, 1); o.look = -0.42 + 1.1 * u; o.up = u; }
    return o;
  }
  // カップインのあと：喜ぶ（パー以内）か、しょんぼり
  function cheerPose() { return { cheer: true, mood: strokes <= H.par ? 'happy' : 'sad', t: performance.now() / 1000 }; }
  function golferFeet(g) {
    return { x: g.x + Math.sin(g.a) * Art.BALL_X, y: g.y - Math.cos(g.a) * Art.BALL_X };
  }
  const ANCHOR = [Art.BALL_X, 0, 0];
  function golferShadow(x, y, s) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y, 0.42 * s, 0.13 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
  // 粗い絵（lo）に、ドットをそろえて置く
  function blitLo(r, x, y) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(r.cv, Math.round(x / PIXW) - r.ox, Math.round(y / PIXW) - r.oy);
    ctx.restore();
  }
  function drawGolfer3d() {
    const small = Math.min(W, Hh) * 0.085;   // 遠くてもこのくらいの大きさには見せる
    if (state === 'holed') {
      // カップの横で、こちらを向く
      const dx = cam3.t[0] - cam3.e[0], dy = cam3.t[1] - cam3.e[1], l = Math.hypot(dx, dy) || 1;
      const q = P3(H.pin.x + dy / l * 0.95 + dx / l * 0.5, H.pin.y - dx / l * 0.95 + dy / l * 0.5, 0);
      if (!q || q.d < 1.2) return;
      const s = Math.max(q.s, small);
      golferShadow(q.x, q.y, s);
      blitLo(Art.render(cheerPose(), OUTFITS[outfit], [-1, -0.25, -0.12], s / PIXW, [0, 0, 0]), q.x, q.y);
      return;
    }
    const g = golferAt();
    if (!g) return;
    const fp = golferFeet(g), qb = P3(g.x, g.y, 0);
    if (!qb || qb.d < 1.2) return;
    const s = Math.max(qb.s, small);
    // カメラから見た向きを、ゴルファーの座標（右・上・ねらう向き）に直す
    const vx = fp.x - cam3.e[0], vy = fp.y - cam3.e[1], vh = gh(fp.x, fp.y) + 1 - cam3.e[2];
    const view = [-Math.sin(g.a) * vx + Math.cos(g.a) * vy, Math.max(vh, -Math.hypot(vx, vy) * 4), Math.cos(g.a) * vx + Math.sin(g.a) * vy];
    const q = P3(fp.x, fp.y, 0) || qb;
    golferShadow(qb.x + (q.x - qb.x) * s / qb.s, qb.y + (q.y - qb.y) * s / qb.s, s);
    const A = swingArc(), r = Art.render(golferLook(g.club), OUTFITS[outfit], view, s / PIXW, ANCHOR, A && A.poses);
    const arc = () => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); drawArc(r.arc, Math.round(qb.x / PIXW), Math.round(qb.y / PIXW), 1, g.club, A.fade); ctx.restore(); };
    if (A && A.u > 0.35) arc();   // ふりぬいたあとは体の向こう側
    blitLo(r, qb.x, qb.y);
    if (A && A.u <= 0.35) arc();
  }
  // 上から見た図でも、ななめ上から見たキャラを置く（遠くから見ても分かるよう大きめに）
  function drawGolfer2d() {
    const holed = state === 'holed', g = holed ? { x: H.pin.x, y: H.pin.y, a: 0, club: PT } : golferAt();
    if (!g) return;
    const s = Math.max(cam.s * 1.1, 20), px = 2, c = 0.64;
    let A = null;
    const r = holed ? Art.render(cheerPose(), OUTFITS[outfit], [-1, -0.4, -0.12], s / px, [0, 0, 1.1])
      : Art.render(golferLook(g.club), OUTFITS[outfit], [-Math.cos(g.a) * c, -0.77, -Math.sin(g.a) * c], s / px, ANCHOR, (A = swingArc()) && A.poses);
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(r.cv, Math.round(SX(g.x)) - r.ox * px, Math.round(SY(g.y)) - r.oy * px, r.cv.width * px, r.cv.height * px);
    ctx.restore();
    if (A) drawArc(r.arc, SX(g.x), SY(g.y), px, g.club, A.fade);
  }
  // 服えらびの見本
  function outfitImg(i) {
    const r = Art.render({ cheer: true, mood: 'happy', t: 0.2 }, OUTFITS[i], [-1, -0.12, -0.3], 19, [0, 0, 0]);
    return `<img src="${r.cv.toDataURL()}" width="${r.cv.width}" height="${r.cv.height}" alt="">`;
  }
  function drawBall() {
    if (ball.hidden) return;
    const x = SX(ball.x), y = SY(ball.y);
    const r = Math.max(2.6, 0.22 * cam.s) * (1 + ball.z / 30);
    // 軌跡
    if (trail.length > 1) {
      const hk = Math.min(cam.s, 4) * 0.6;
      drawTrail(trail.map((p) => ({ x: SX(p.x), y: SY(p.y) - p.z * hk })), superOn ? 5 : 2.5);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x + 1 + ball.z * 0.3, y + 1, Math.max(2.2, 0.22 * cam.s), Math.max(1.6, 0.16 * cam.s), 0, 0, Math.PI * 2); ctx.fill();
    const hy = y - ball.z * Math.min(cam.s, 4) * 0.6;
    { const pw = PIXW; PIXW = 1.5; drawSpinCharge(x, hy, 24); PIXW = pw; }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, hy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
      ctx.fillStyle = p.color;
      const s = Math.max(2, cam.s * 0.25);
      ctx.fillRect(SX(p.x) - s / 2, SY(p.y) - p.z * Math.min(cam.s, 4) * 0.6 - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
  // ---- 3D 表示の描画（地面と木は WebGL、ボール・旗・線は 2D で上に重ねる） ----
  const lo = document.createElement('canvas'), loCtx = lo.getContext('2d');
  let PIXW = 1;
  const P3 = (x, y, z) => R3.project(x, y, gh(x, y) + (z || 0));
  function draw3d() {
    if (r3Hole !== H) { R3.setHole(H, heightAt); r3Hole = H; cam3.init = false; }
    if (!cam3.init) updateCam3(0);
    const sk = shake * shake * 0.22, t9 = performance.now() / 18;   // 強く打ったときのゆれ
    const jolt = (v) => (sk ? [v[0] + Math.sin(t9 * 1.7) * sk, v[1] + Math.cos(t9 * 1.3) * sk, v[2] + Math.sin(t9 * 2.1) * sk] : v);
    R3.setCamera(jolt(cam3.e), jolt(cam3.t), Math.max(0, cam3.e[2] - gh(cam3.e[0], cam3.e[1]) - 10));
    R3.render();
    ctx.clearRect(0, 0, W, Hh);
    // ボール・ピン・線は 3D と同じ粗さのドットで描く（文字や計器はくっきり）
    const k = R3.pix;
    PIXW = k;
    if (lo.width !== canvas3d.width || lo.height !== canvas3d.height) { lo.width = canvas3d.width; lo.height = canvas3d.height; }
    loCtx.setTransform(1 / k, 0, 0, 1 / k, 0, 0);
    loCtx.clearRect(0, 0, W, Hh);
    ctx = loCtx;
    try {
      if (club === PT || dist(cam3.e[0], cam3.e[1], H.gc.x, H.gc.y) < 60) drawSlope3d();
      drawTee3d();
      drawStar3d();
      drawPin3d();
      if (state === 'aim' || state === 'swing') drawAim3d();
      drawGolfer3d();
      drawImpact3d();
      drawBall3d();
      drawParticles3d();
    } finally { ctx = mainCtx; }
    loCtx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lo, 0, 0, W, Hh);   // 3D の絵と同じく画面いっぱいに引き伸ばす
    ctx.imageSmoothingEnabled = true;
    drawHud();
    if (state === 'swing' || state === 'aim') drawGauge();
    drawPopups();
    if (state === 'intro') drawIntro();
    if (bigMsg) drawBigMsg();
  }
  function line3d(pts, close) {
    ctx.beginPath();
    let pen = false;
    for (const q of pts) { if (!q) { pen = false; continue; } pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = true; }
    if (close) ctx.closePath();
  }
  function drawSlope3d() {
    const t = performance.now() / 1000;
    ctx.lineWidth = Math.max(1.5, PIXW);
    const step = 2;
    for (let gy = -H.gr; gy <= H.gr; gy += step) {
      for (let gx = -H.gr; gx <= H.gr; gx += step) {
        const cx = H.gc.x + gx, cy = H.gc.y + gy;
        if (terrainAt(H, cx, cy) !== GREEN) continue;
        const g = gradAt(H, cx, cy), m = Math.hypot(g.x, g.y);
        if (m < 0.004) continue;
        const ux = -g.x / m, uy = -g.y / m;
        const L = 0.3;
        const ph = ((t * (0.4 + m * 25) + (gx * 0.37 + gy * 0.61)) % 1);
        const off = (ph - 0.5) * 0.6;
        const x = cx + ux * off, y = cy + uy * off;
        const a = P3(x - ux * L, y - uy * L, 0.02), b = P3(x + ux * L, y + uy * L, 0.02);
        if (!a || !b || b.d > 40 || b.d < 2) continue;
        // 画面の上で同じくらいの大きさの矢印（急なほど長い）
        let vx = b.x - a.x, vy = b.y - a.y; const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
        const len = clamp(m * 500, 6, 16), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const hx = mx + vx * len / 2, hy = my + vy * len / 2;
        ctx.strokeStyle = `rgba(255,255,255,${0.75 * clamp(1.2 - b.d / 35, 0, 1) * (1 - Math.abs(ph - 0.5) * 1.6)})`;
        ctx.beginPath(); ctx.moveTo(mx - vx * len / 2, my - vy * len / 2); ctx.lineTo(hx, hy);
        ctx.moveTo(hx - vx * 4 - vy * 3, hy - vy * 4 + vx * 3); ctx.lineTo(hx, hy); ctx.lineTo(hx - vx * 4 + vy * 3, hy - vy * 4 - vx * 3); ctx.stroke();
      }
    }
  }
  function drawTee3d() {
    for (const m of H.teeMarks) {
      const q = P3(m.x, m.y, 0.15);
      if (!q || q.d > 150) continue;
      const r = Math.max(1.5, q.s * 0.15);
      ctx.fillStyle = '#d03030'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(q.x - r * 0.3, q.y - r * 0.3, r * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }
  let pinTag = null;   // ピンの距離の札の場所（落ちる所の札と重ねない）
  function drawPin3d() {
    pinTag = null;
    const g = P3(H.pin.x, H.pin.y, 0);
    if (!g) return;
    // カップ
    const cup = [];
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; cup.push(P3(H.pin.x + Math.cos(a) * 0.12, H.pin.y + Math.sin(a) * 0.12, 0.01)); }
    if (cup.every(Boolean)) { ctx.fillStyle = '#10200c'; line3d(cup, true); ctx.fill(); }
    if (state === 'holed' && ball.hidden) return;
    const top = P3(H.pin.x, H.pin.y, 2.4);
    if (!top) return;
    // 遠くても見えるように少し太く・大きく
    const ph = Math.max(14, g.y - top.y);
    const tx = g.x, ty = g.y - ph;
    ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = Math.max(Math.max(1.5, g.s * 0.03), PIXW);
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(tx, ty); ctx.stroke();
    const fl = ph * 0.4, wave = Math.sin(performance.now() / 150) * ph * 0.03;
    ctx.fillStyle = '#e83a3a';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + fl, ty + ph * 0.13 + wave); ctx.lineTo(tx, ty + ph * 0.26); ctx.closePath(); ctx.fill();
    // 遠いときは距離の札
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    if (d > 25 && (state === 'aim' || state === 'swing')) {
      const label = `ピン ${yd(d)}`;
      const c0 = ctx; ctx = mainCtx;
      ctx.font = '12px DotGothic16, monospace'; ctx.textAlign = 'center';
      const lw = ctx.measureText(label).width + 8;
      pinTag = { x: tx, y: ty - 12, w: lw };
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(tx - lw / 2, ty - 20, lw, 16);
      ctx.fillStyle = '#ffffff'; ctx.fillText(label, tx, ty - 8);
      ctx = c0;
    }
  }
  function drawAim3d() {
    const pr = aimTarget();
    ctx.save();
    if (club === PT) {
      const n = 16, pts = [];
      if (simple()) for (const q of pr.pts) pts.push(P3(q.x, q.y, 0.03));
      else for (let i = 0; i <= n; i++) pts.push(P3(ball.x + (pr.x - ball.x) * i / n, ball.y + (pr.y - ball.y) * i / n, 0.03));
      ctx.setLineDash([PIXW * 3, PIXW * 3]); ctx.lineDashOffset = -performance.now() / 40;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(2, PIXW);
      line3d(pts); ctx.stroke(); ctx.setLineDash([]);
      const t = P3(pr.x, pr.y, 0.03);
      if (t) { ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(t.x, t.y, Math.max(3, t.s * 0.12), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      return;
    }
    // 球の通り道（空中）と、地面の上の線
    const air = [], gnd = [];
    let g0 = gh(ball.x, ball.y);
    for (const q of pr.pts) { air.push(P3(q.x, q.y, q.z)); gnd.push(P3(q.x, q.y, 0.05)); }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1.5, PIXW);
    ctx.setLineDash([PIXW * 3, PIXW * 3]); ctx.lineDashOffset = -performance.now() / 40;
    line3d(gnd); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(20,20,40,0.25)'; ctx.lineWidth = Math.max(2, PIXW) * 2; line3d(air); ctx.stroke();
    ctx.strokeStyle = rgba(CLUB_FX[club].col, 0.85); ctx.lineWidth = Math.max(2, PIXW);
    line3d(air); ctx.stroke();
    // 落ちる所の丸
    const L = pr.land, ring = [];
    for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2; ring.push(P3(L.x + Math.cos(a) * 4, L.y + Math.sin(a) * 4, 0.1)); }
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = Math.max(2, PIXW);
    line3d(ring); ctx.stroke();
    const c = P3(L.x, L.y, 0.1);
    if (c) {
      const lt = terrainAt(H, L.x, L.y);
      const label = `${LIE[lt].name} ${yd(dist(ball.x, ball.y, L.x, L.y))}`;
      const c0 = ctx; ctx = mainCtx;
      ctx.font = '13px DotGothic16, monospace'; ctx.textAlign = 'center';
      const lw = ctx.measureText(label).width + 10;
      let ly = c.y - Math.max(10, c.s * 4) - 6;
      if (simple()) ly = c.y + 26;   // ピンやスターにかからないよう下に
      else if (pinTag && Math.abs(pinTag.x - c.x) < (pinTag.w + lw) / 2 && Math.abs(ly - 5 - pinTag.y) < 24) ly = c.y + 26;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(c.x - lw / 2, ly - 14, lw, 18);
      ctx.fillStyle = lt === WATER || lt === OB ? '#ff9a8a' : lt === BUNKER ? '#ffe0a0' : '#ffffff';
      ctx.fillText(label, c.x, ly);
      ctx = c0;
    }
    ctx.restore();
  }
  function drawBall3d() {
    if (trail.length > 1) {
      drawTrail(trail.map((p) => P3(p.x, p.y, p.z)).concat(ball.hidden ? [] : [P3(ball.x, ball.y, ball.z)]), Math.max(3, PIXW) * (superOn ? 1.9 : 1.2));
    }
    if (ball.hidden) return;
    const sh = P3(ball.x, ball.y, 0.01), b = P3(ball.x, ball.y, ball.z + 0.05);
    if (!b) return;
    const r = Math.max(2.5, PIXW * 1.3, b.s * 0.09);
    if (sh) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, Math.max(2, sh.s * 0.06), Math.max(1, sh.s * 0.03), 0, 0, Math.PI * 2); ctx.fill(); }
    drawSpinCharge(b.x, b.y, Math.max(36, b.s * 0.8));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(1, PIXW); ctx.stroke();
    // 遠くの球は目印をつける
    if (r < 3.5 && state === 'fly') { ctx.strokeStyle = 'rgba(255,240,150,0.8)'; ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(7, PIXW * 3), 0, Math.PI * 2); ctx.stroke(); }
  }
  function drawParticles3d() {
    for (const p of particles) {
      const q = P3(p.x, p.y, p.z);
      if (!q) continue;
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
      ctx.fillStyle = p.color;
      const s = clamp(q.s * 0.25, 2, 8);
      ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(8,24,12,0.72)'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  // かんたん：ピンまでの距離と、連続パーフェクトだけ
  function drawHudSimple() {
    if (state === 'aim' || state === 'swing' || state === 'fly' || state === 'msg') {
      const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
      const hard = lie === ROUGH || lie === BUNKER, tip = (state === 'aim' || state === 'swing') && hard ? `${LIE[lie].name}：${SET.tough ? 'へっちゃら!' : '金色がせまい'}` : '';
      ctx.font = '12px DotGothic16, monospace';
      const w = Math.max(116, tip ? ctx.measureText(tip).width + 18 : 0);
      panel(8, 8, w, tip ? 100 : 82);
      ctx.fillStyle = rgba(SET.col); ctx.fillRect(9, 9, 4, (tip ? 100 : 82) - 2);
      ctx.textAlign = 'left'; ctx.fillStyle = '#c8e0c0'; ctx.fillText('ピンまで', 17, 27);
      ctx.fillStyle = '#ffe066'; ctx.font = '22px DotGothic16, monospace'; ctx.fillText(d < 10 ? d.toFixed(1) + 'y' : yd(d), 68, 31);
      // 連続パーフェクト
      const on = superReady() && (performance.now() % 500 < 300);
      for (let i = 0; i < SET.combo; i++) {
        ctx.fillStyle = i < streak ? (on ? '#fff0b0' : '#ff9a30') : 'rgba(255,255,255,0.2)';
        ctx.fillRect(17 + i * 14, 45, 11, 11);
      }
      ctx.font = '12px DotGothic16, monospace'; ctx.fillStyle = superReady() ? '#ffb050' : '#c8e0c0';
      ctx.fillText(superReady() ? 'スーパー!' : '連続', 20 + SET.combo * 14, 55);
      ctx.fillStyle = rgba(SET.col); ctx.fillText(`${SET.name}セット`, 17, 75);
      if (tip) { ctx.fillStyle = lie === BUNKER ? '#ffe0a0' : '#d0e8b0'; ctx.fillText(tip, 17, 94); }
    }
    drawMiniMap();
  }
  function drawHud() {
    if (simple()) { drawHudSimple(); return; }
    // 風
    const R = 26, cx = 10 + R, cy = 10 + R;
    panel(8, 8, R * 2 + 4, R * 2 + 22);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R - 4, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '11px DotGothic16, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#a8d0a0';
    ctx.fillText('風', cx, cy - R + 14);
    if (wind.v > 0) {
      const L = R - 8, ux = Math.cos(wind.a), uy = Math.sin(wind.a);
      ctx.strokeStyle = '#9fe0ff'; ctx.fillStyle = '#9fe0ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx - ux * L, cy - uy * L); ctx.lineTo(cx + ux * (L - 6), cy + uy * (L - 6)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + ux * L, cy + uy * L);
      ctx.lineTo(cx + ux * (L - 9) - uy * 6, cy + uy * (L - 9) + ux * 6);
      ctx.lineTo(cx + ux * (L - 9) + uy * 6, cy + uy * (L - 9) - ux * 6); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffffff'; ctx.font = '14px DotGothic16, monospace';
    ctx.fillText(wind.v > 0 ? `${wind.v} m` : '無風', cx, 8 + R * 2 + 16);
    // ピンまでの距離・ライ
    if (state === 'aim' || state === 'swing') {
      const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
      const lines = [`ピンまで ${d < 10 ? d.toFixed(1) + 'y' : yd(d)}`, `ライ：${LIE[lie].name}`];
      ctx.font = '14px DotGothic16, monospace'; ctx.textAlign = 'left';
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
      panel(R * 2 + 18, 8, w, 46);
      ctx.fillStyle = '#ffe066'; ctx.fillText(lines[0], R * 2 + 26, 26);
      ctx.fillStyle = lie === BUNKER ? '#ffe0a0' : lie === ROUGH ? '#d0e8b0' : '#ffffff'; ctx.fillText(lines[1], R * 2 + 26, 46);
      {
        const dh = heightAt(H, H.pin.x, H.pin.y) - heightAt(H, ball.x, ball.y);
        const lim = club === PT ? 0.05 : 0.5;
        const ud = Math.abs(dh) < lim ? 'ほぼ平ら' : `${dh > 0 ? (club === PT ? '上り' : '打ち上げ') : (club === PT ? '下り' : '打ち下ろし')} ${Math.abs(dh).toFixed(1)}y`;
        const st = `ピンとの高低差：${ud}${club === PT && cam.s > 5 ? '（矢印＝下り）' : ''}`;
        ctx.font = '12px DotGothic16, monospace';
        panel(R * 2 + 18, 58, ctx.measureText(st).width + 16, 22);
        ctx.fillStyle = '#c8e0c0'; ctx.fillText(st, R * 2 + 26, 74);
      }
    }
    drawMiniMap();
  }
  function drawMiniMap() {
    const v = H.view, b = H.bounds;
    const mh = Math.min(140, Hh * 0.32), sc = mh / (v.y1 - v.y0), mw = (v.x1 - v.x0) * sc;
    const x0 = W - mw - 10, y0 = 10;
    panel(x0 - 3, y0 - 3, mw + 6, mh + 6);
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, mw, mh); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(H.img, x0 + (b.x0 - v.x0) * sc, y0 + (b.y0 - v.y0) * sc, (b.x1 - b.x0) * sc, (b.y1 - b.y0) * sc);
    const MX = (x) => x0 + (x - v.x0) * sc, MY = (y) => y0 + (y - v.y0) * sc;
    if (view3d) {
      // カメラの位置と向き
      const ex = MX(cam3.e[0]), ey = MY(cam3.e[1]), a = Math.atan2(cam3.t[1] - cam3.e[1], cam3.t[0] - cam3.e[0]), L = 22, fa = 0.45;
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(a - fa) * L, ey + Math.sin(a - fa) * L); ctx.lineTo(ex + Math.cos(a + fa) * L, ey + Math.sin(a + fa) * L); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      // 見えている範囲
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1;
      ctx.strokeRect(MX(WX(0)), MY(WY(0)), W / cam.s * sc, Hh / cam.s * sc);
    }
    if ((state === 'aim' || state === 'swing') && club !== PT) {
      // ねらっている落とし所
      const t = aimTarget().land;
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(MX(ball.x), MY(ball.y)); ctx.lineTo(MX(t.x), MY(t.y)); ctx.stroke();
      ctx.beginPath(); ctx.arc(MX(t.x), MY(t.y), 3.5, 0, Math.PI * 2); ctx.stroke();
    }
    if (H.star && !H.star.got) { ctx.lineWidth = 1; starShape(MX(H.star.x), MY(H.star.y), 5); }
    ctx.fillStyle = '#e83a3a'; ctx.fillRect(MX(H.pin.x) - 2, MY(H.pin.y) - 2, 4, 4);
    if (!ball.hidden) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(MX(ball.x), MY(ball.y), 2.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  function gaugeGeom() {
    const w = Math.min(W - 24, 440), h = 22;
    return { x: (W - w) / 2, y: Hh - h - 14, w, h, lo: -0.15, hi: 1.1 };
  }
  // かんたん：針を金色で止めるだけのゲージ。ねらいどおりの強さは、いつも同じ場所
  function drawGaugeSimple() {
    const w = Math.min(W - 24, 460), h = 30, x = (W - w) / 2, y = Hh - h - 14, z = zone();
    const X = (v) => x + clamp(v, 0, 1) * w;
    panel(x - 6, y - 26, w + 12, h + 34);
    ctx.fillStyle = '#26402c'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#5a2a22'; ctx.fillRect(X(GT + z.good), y, X(1) - X(GT + z.good), h);
    ctx.fillStyle = '#3f8a48'; ctx.fillRect(X(GT - z.good), y, X(GT + z.good) - X(GT - z.good), h);
    const a = X(GT - z.w), b = X(GT + z.w), blink = performance.now() % 600 < 300;
    ctx.fillStyle = blink ? '#ffd830' : '#ffe880'; ctx.fillRect(a, y - 3, b - a, h + 6);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '12px DotGothic16, monospace';
    ctx.textAlign = 'left'; ctx.fillText('よわい', x + 6, y + 20);
    ctx.textAlign = 'right'; if (X(1) - X(GT + z.good) > 40) ctx.fillText('つよい', x + w - 4, y + 20);
    // 案内
    ctx.font = '14px DotGothic16, monospace'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff';
    ctx.fillText(state === 'aim' ? 'ボタンを押すと針が動く' : swing.phase === 'osc' ? '金色で止める!' : '', x, y - 9);
    if (shotsMade < 4) {
      const m = X(GT), t = y - 8 - Math.abs(Math.sin(performance.now() / 200)) * 5;
      ctx.textAlign = 'center'; ctx.font = '18px DotGothic16, monospace';
      ctx.lineWidth = 4; ctx.strokeStyle = '#10200c'; ctx.strokeText('ここ!', m, t - 10);
      ctx.fillStyle = '#ffe066'; ctx.fillText('ここ!', m, t - 10);
      ctx.beginPath(); ctx.moveTo(m, t + 3); ctx.lineTo(m - 6, t - 5); ctx.lineTo(m + 6, t - 5); ctx.closePath(); ctx.fill();
    }
    if (state === 'swing') {
      const n = X(swing.g);
      ctx.fillStyle = '#000'; ctx.fillRect(n - 4, y - 7, 8, h + 14);
      ctx.fillStyle = '#fff'; ctx.fillRect(n - 2, y - 6, 4, h + 12);
    }
  }
  function drawGauge() {
    if (simple()) { drawGaugeSimple(); return; }
    const g = gaugeGeom();
    const X = (v) => g.x + (v - g.lo) / (g.hi - g.lo) * g.w;
    const timed = club !== PT && !simple();
    panel(g.x - 6, g.y - 22, g.w + 12, g.h + 28);
    // 地
    const grd = ctx.createLinearGradient(X(0), 0, X(1.1), 0);
    grd.addColorStop(0, '#2a6a30'); grd.addColorStop(0.85, '#d8c030'); grd.addColorStop(1, '#e05030');
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.fillStyle = grd; ctx.fillRect(X(0), g.y + 3, X(1.1) - X(0), g.h - 6);
    ctx.fillStyle = 'rgba(230,60,40,0.75)'; ctx.fillRect(X(1), g.y, X(1.1) - X(1), g.h);
    // インパクトの帯
    if (timed) {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(X(-justW()), g.y - 2, X(justW()) - X(-justW()), g.h + 4);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(X(-0.07), g.y, X(0.07) - X(-0.07), g.h);
    }
    // 目もり
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let v = 0.25; v <= 1.001; v += 0.25) ctx.fillRect(X(v) - 0.5, g.y, 1, g.h);
    // ピンまでの目安
    const d = dist(ball.x, ball.y, H.pin.x, H.pin.y);
    const full = club === PT ? putMax : fullDist();
    const ratio = d / full;
    if (ratio < 1.1) {
      const x = X(ratio);
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.moveTo(x, g.y - 1); ctx.lineTo(x - 6, g.y - 10); ctx.lineTo(x + 6, g.y - 10); ctx.closePath(); ctx.fill();
    }
    // 文字
    ctx.font = '12px DotGothic16, monospace'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff';
    let msg;
    if (state === 'aim') msg = club === PT ? 'ショットで強さを決める（▼がカップまで）' : (timed ? 'ショット → パワー → インパクト（白い帯）' : 'ショット → パワーを決める（▼がピンまで）');
    else if (swing.phase === 'up') msg = 'もう一度押してパワー決定';
    else if (swing.phase === 'strike') msg = '';
    else msg = swing.back ? '白い帯で押す！' : '針が戻ってきたら白い帯で押す';
    ctx.fillText(msg, g.x, g.y - 8);
    ctx.textAlign = 'right';
    if (state === 'swing') {
      const p = swing.phase === 'up' ? swing.g : swing.power;
      ctx.fillStyle = p > 1 ? '#ff9a8a' : '#ffe066';
      ctx.fillText(club === PT ? `${(p * putMax).toFixed(1)}y` : `${Math.round(p * 100)}%`, g.x + g.w, g.y - 8);
    }
    // 針
    if (state === 'swing') {
      if (swing.phase === 'down') { ctx.fillStyle = '#ffffff'; ctx.fillRect(X(swing.power) - 1.5, g.y - 3, 3, g.h + 6); }
      const x = X(swing.g);
      ctx.fillStyle = '#000'; ctx.fillRect(x - 3, g.y - 5, 6, g.h + 10);
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 1.5, g.y - 4, 3, g.h + 8);
    }
  }
  function drawPopups() {
    if (impact && impact.at) drawImpactWord(impact.at.x, impact.at.y, impactSize());
    if (flash > 0) { ctx.fillStyle = `rgba(255,236,150,${flash * 0.35})`; ctx.fillRect(0, 0, W, Hh); }
    ctx.textAlign = 'center';
    let y = Hh * (state === 'holed' ? 0.2 : 0.38);
    for (const p of popups) {
      const a = clamp(Math.min(p.t / 0.15, (p.life - p.t) / 0.3), 0, 1);
      ctx.globalAlpha = a;
      ctx.font = `${p.dy ? 16 : 24}px DotGothic16, monospace`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const yy = y + p.dy - (p.t * 8);
      ctx.strokeText(p.text, W / 2, yy); ctx.fillStyle = p.color; ctx.fillText(p.text, W / 2, yy);
      if (!p.dy) y += 30;
    }
    ctx.globalAlpha = 1;
  }
  function drawIntro() {
    const a = clamp(Math.min(introT / 0.3, (introLen() - introT) / 0.4), 0, 1);
    ctx.globalAlpha = a;
    ctx.font = '13px DotGothic16, monospace';
    const noteLines = wrapText(H.note, Math.min(W - 60, 300));
    const w = Math.min(W - 40, 320), h = 92 + noteLines.length * 18 + (noteLines.length ? 6 : 0), x = (W - w) / 2, y = (view3d ? Hh * 0.66 : Hh / 2) - h / 2;
    panel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe066'; ctx.font = '28px DotGothic16, monospace';
    ctx.fillText(`HOLE ${holeIdx + 1}`, W / 2, y + 36);
    ctx.fillStyle = '#ffffff'; ctx.font = '17px DotGothic16, monospace';
    const dh = heightAt(H, H.gc.x, H.gc.y) - heightAt(H, H.tee.x, H.tee.y);
    ctx.fillText(`パー${H.par}   ${Math.round(H.total)} ヤード${Math.abs(dh) >= 6 ? `  ${dh > 0 ? '↑' : '↓'}${Math.round(Math.abs(dh))}y` : ''}`, W / 2, y + 62);
    ctx.fillStyle = '#c8e0c0'; ctx.font = '13px DotGothic16, monospace';
    noteLines.forEach((l, i) => ctx.fillText(l, W / 2, y + 84 + i * 18));
    ctx.fillStyle = '#a8d0a0'; ctx.font = '12px DotGothic16, monospace';
    ctx.fillText('タップで始める', W / 2, y + h - 10);
    ctx.globalAlpha = 1;
  }
  const introLen = () => (H && H.note ? 3.5 : 2);
  function wrapText(t, maxW) {
    if (!t) return [];
    const out = []; let cur = '';
    for (const ch of t) { if (ctx.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; }
    if (cur) out.push(cur);
    return out;
  }
  function drawBigMsg() {
    const m = bigMsg;
    const w = Math.min(W - 40, 340), h = 86, x = (W - w) / 2, y = Hh * 0.35 - h / 2;
    panel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = m.color; ctx.font = '30px DotGothic16, monospace';
    ctx.fillText(m.title, W / 2, y + 40);
    ctx.fillStyle = '#ffffff'; ctx.font = '14px DotGothic16, monospace';
    ctx.fillText(m.sub, W / 2, y + 68);
  }

  // コース上のスターをとる
  function checkStar() {
    const S = H.star;
    if (!S || S.got || ball.hidden || ball.z > 6 || dist(ball.x, ball.y, S.x, S.y) > S.r) return;
    S.got = true; sfx.star(); burst(S.x, S.y, '#ffd830', 20, 8, 2);
    popup('スターゲット!', '#ffd830', 1.4, 56);
  }

  // ---- ループ ----
  let lastT = 0;
  function endIntro() { if (state === 'intro') { state = 'aim'; updateClub(); } }
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0);
    lastT = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  function update(dt) {
    if (state === 'intro') { introT += dt; if (introT > introLen()) endIntro(); }
    updateSwing(dt);
    updateImpact(dt);
    followT += dt; flash = Math.max(0, flash - dt * 4);
    holdRepeat(dt);
    if (state === 'fly') {
      // カップの近くはスローで見せる。押していれば早送り
      const near = ball.putt && dist(ball.x, ball.y, H.pin.x, H.pin.y) < 1.2 && dist(shotFrom.x, shotFrom.y, H.pin.x, H.pin.y) > 2.5;
      if (hitStop > 0) { hitStop -= dt; dt = 0; }   // 当たった瞬間、ほんの少し止める
      flySparks(dt);
      if (ball.hold > 0 && ball.kick && !ff && rnd() < dt * 45) {
        const v = Math.hypot(ball.kick.x, ball.kick.y) || 1, w = 5 + rnd() * 4;
        particles.push({ x: ball.x, y: ball.y, z: 0.1, vx: -ball.kick.x / v * w + (rnd() - 0.5) * 3, vy: -ball.kick.y / v * w + (rnd() - 0.5) * 3, vz: 3 + rnd() * 3, t: 0, life: 0.45, color: rnd() < 0.5 ? '#a8e070' : rgba(SPIN_COL[ball.sh]) });
      }
      physT += dt * 1.15 * (near ? 0.45 : ff ? 3.5 : 1);
      while (physT >= STEP && state === 'fly') { physT -= STEP; stepBall(ball, STEP); checkStar(); }
      if (state === 'fly') {
        if (ball.z > 0 || ball.vz > 0 || ball.spun) { if (trail.length === 0 || dist(trail[trail.length - 1].x, trail[trail.length - 1].y, ball.x, ball.y) > (ball.spun ? 0.4 : 1.5)) trail.push({ x: ball.x, y: ball.y, z: ball.z }); }
        if (!(ball.hold > 0) && ball.z <= 0 && ball.vz <= 0 && Math.hypot(ball.vx, ball.vy) < 0.06) {
          stopT += dt;
          if (stopT > (ff ? 0.1 : 0.3)) ballStopped();
        } else stopT = 0;
      }
    } else if (state === 'msg') {
      msgT -= dt;
      if (msgT <= 0) { state = 'aim'; const f = msgNext; msgNext = null; f && f(); }
    }
    for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vz -= 20 * dt; p.z = Math.max(0, p.z + p.vz * dt); }
    particles = particles.filter((p) => p.t < p.life);
    for (const p of popups) p.t += dt;
    popups = popups.filter((p) => p.t < p.life);
    if (state !== 'fly' && state !== 'msg') trail = trail.length && state === 'aim' ? [] : trail;
    updateCam(dt);
  }

  // ---- 球すじの操作（十字ボタン。1 回押すごとに 1 段、まん中で「ふつう」にもどす） ----
  const $spin = $('spin'), $spinBall = $('spinBall'), $spinLbl = $('spinLbl');
  function spinText() {
    const c = spin.c ? (Math.abs(spin.c) > 0.5 ? '大きく' : '') + (spin.c < 0 ? '左曲げ' : '右曲げ') : '';
    const k = SET.easySpin ? 0.5 : 1, h = spin.h >= k ? (spin.h > k ? '強い' : '') + 'バックスピン' : spin.h <= -k ? (spin.h < -k ? '強い' : '') + 'トップスピン' : spin.h > 0 ? '高い' : spin.h < 0 ? '低い' : '';
    return [c, h].filter(Boolean).join('・') || 'ふつう';
  }
  function drawSpin() {
    const size = 44, d = Math.min(window.devicePixelRatio || 1, 3), px = Math.round(size * d);
    if ($spinBall.width !== px) { $spinBall.width = px; $spinBall.height = px; }
    const c = $spinBall.getContext('2d'), m = size / 2;
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, size, size);
    c.fillStyle = '#f4f4ee'; c.beginPath(); c.arc(m, m, 19, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.22)';
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (!i || !j) { c.beginPath(); c.arc(m + i * 6, m + j * 6, 1.4, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#e83a3a'; c.beginPath(); c.arc(m + spin.c * 12, m - spin.h * 12, 5, 0, Math.PI * 2); c.fill();
    $spinLbl.textContent = spinText();
    $spin.classList.toggle('set', !!(spin.c || spin.h));
    for (const b of $spin.querySelectorAll('button[data-c]')) {
      const dc = +b.dataset.c, dh = +b.dataset.h, v = dc ? spin.c * dc : spin.h * dh;
      b.classList.toggle('on', v > 0); setOff(b, v >= 1);
    }
  }
  $spin.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b || state !== 'aim') return;
    e.preventDefault(); audio();
    if (b.dataset.c) setSpin(spin.c + b.dataset.c * 0.5, spin.h + b.dataset.h * 0.5); else setSpin(0, 0);
  });
  drawSpin();

  // ---- iPhone の拡大を止める ----
  // Safari は user-scalable=no を無視するので、タップの終わりで既定の動き（ダブルタップの拡大）を止め、
  // かわりにボタンの click をここで起こす。リンクと、パネルのスクロールはそのまま
  let tapAt = null;
  document.addEventListener('touchstart', (e) => {
    tapAt = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || !e.cancelable || el.closest('a')) return;
    const t = e.changedTouches[0], moved = !tapAt || Math.hypot(t.clientX - tapAt.x, t.clientY - tapAt.y) > 10;
    if (moved && overlay.contains(el)) return;
    e.preventDefault();
    const b = el.closest('button'), r = b && b.getBoundingClientRect();
    if (tapAt && b && t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) b.click();
  }, { passive: false });
  // 2 本指の拡大
  for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // ---- 入力 ----
  function rotateAim(deg) {
    if (state !== 'aim') return;
    if (simple()) { turnCustom(plan().dir + deg * Math.PI / 180); return; }
    aim += deg * Math.PI / 180;
  }
  // 押しっぱなしで回し続ける
  let hold = null;
  function holdRepeat(dt) {
    if (!hold) return;
    hold.t += dt;
    if (hold.t > 0.25) {
      const sp = (club === PT ? 8 : 12) * Math.min(4, 1 + (hold.t - 0.25) * 2);
      rotateAim(hold.dir * sp * dt);
    }
  }
  function bindHold(el, dir) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); audio();
      if (isOff(el)) return;
      rotateAim(dir * (club === PT ? 0.5 : 1));
      hold = { dir, t: 0 }; el.classList.add('hit');
    });
    const up = () => { hold = null; el.classList.remove('hit'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
  }
  bindHold($('aimL'), -1); bindHold($('aimR'), 1);
  $('clubPrev').addEventListener('click', () => changeClub(-1));
  $('clubNext').addEventListener('click', () => changeClub(1));
  $shot.addEventListener('pointerdown', (e) => { e.preventDefault(); swingPress(); });
  $('menu').addEventListener('click', () => openMenu());
  $('view').addEventListener('click', () => { audio(); toggleView(); });

  // コースをタップ／ドラッグすると、そこへ向ける（スイング中はタップでスイング）
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    if (state === 'intro') { endIntro(); return; }
    if (state === 'swing' || state === 'fly') { swingPress(); return; }
    if (state !== 'aim') return;
    dragging = { x: e.clientX, y: e.clientY, aim0: simple() && plan() && !plan().putt ? plan().dir : aim, lift0: cam3.lift, moved: false, axis: null }; canvas.setPointerCapture(e.pointerId);
    if (!view3d) aimAt(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || state !== 'aim') return;
    if (!view3d) { aimAt(e); return; }
    // 3D：横にドラッグすると向きを回す。縦にドラッグすると視点が上がる（下へ引くと上から見下ろす）
    const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    if (!dragging.axis && Math.hypot(dx, dy) > 8) { dragging.moved = true; dragging.axis = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h'; }
    if (dragging.axis === 'h') {
      const a = dragging.aim0 + dx / W * R3.fov * (W / Hh) * (club === PT ? 0.35 : 0.7);
      if (simple()) turnCustom(a); else aim = a;
    }
    else if (dragging.axis === 'v') cam3.lift = clamp(dragging.lift0 + dy / (Hh * 0.6), 0, 1);
  });
  canvas.addEventListener('pointerup', (e) => {
    // 3D：タップしたところへ向ける
    if (dragging && view3d && !dragging.moved && state === 'aim') aimAt(e);
    dragging = false;
  });
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  // マウスのホイールでも視点の高さを変える
  canvas.addEventListener('wheel', (e) => {
    if (!view3d || state !== 'aim') return;
    e.preventDefault();
    cam3.lift = clamp(cam3.lift + Math.sign(e.deltaY) * 0.15, 0, 1);
  }, { passive: false });
  function pick3d(sx, sy) {
    const { o, d } = R3.ray(sx, sy);
    let t = 0.5, prev = null;
    while (t < 1500) {
      const x = o.x + d.x * t, y = o.y + d.y * t, hh = o.h + d.h * t;
      if (hh <= gh(x, y)) return { x, y };
      prev = t; t += Math.max(0.5, t * 0.02);
    }
    return null;
  }
  function aimAt(e) {
    const r = canvas.getBoundingClientRect();
    if (view3d) {
      const p = pick3d(e.clientX - r.left, e.clientY - r.top);
      if (p && simple()) aimCustom(p.x, p.y);
      else if (p && dist(p.x, p.y, ball.x, ball.y) > 1) aim = Math.atan2(p.y - ball.y, p.x - ball.x);
      return;
    }
    const x = WX(e.clientX - r.left), y = WY(e.clientY - r.top);
    if (dist(x, y, ball.x, ball.y) < 1) return;
    if (simple()) { aimCustom(x, y); return; }
    aim = Math.atan2(y - ball.y, x - ball.x);
  }

  document.addEventListener('keydown', (e) => {
    if (state === 'title' || state === 'card' || state === 'over' || state === 'menu') {
      if ((e.key === 'Enter' || e.key === ' ') && !overlay.classList.contains('hidden')) {
        const go = overlay.querySelector('button.go');
        if (go) { e.preventDefault(); go.click(); }
      } else if (e.key === 'Escape' && state === 'menu') { e.preventDefault(); closeMenu(); }
      return;
    }
    const k = e.key;
    if (k === 'v' || k === 'V') { toggleView(); return; }
    if ((k === 'w' || k === 'W' || k === 's' || k === 'S') && view3d && state === 'aim') { cam3.lift = clamp(cam3.lift + (k === 's' || k === 'S' ? 0.25 : -0.25), 0, 1); return; }
    if (k === ' ' || k === 'Enter') { e.preventDefault(); if (!e.repeat) swingPress(); return; }
    if (k === 'Escape') { e.preventDefault(); if (state === 'swing') cancelSwing(); else openMenu(); return; }
    const fine = e.shiftKey ? 0.2 : 1;
    if (simple()) {
      if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); rotateAim((k === 'ArrowLeft' ? -1 : 1) * fine); }
      else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); if (state === 'aim') turnCustom(plan().dir, (k === 'ArrowUp' ? 5 : -5) * fine); }
      else if (spinKey(k)) return;
      else if (k === 'c' || k === 'C' || k === 'Tab') { e.preventDefault(); $planBtn.click(); }
      return;
    }
    const step = (club === PT ? 0.5 : 1) * fine;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); rotateAim(-step); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); rotateAim(step); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); changeClub(-1); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); changeClub(1); }
    else spinKey(k);
  });
  function spinKey(k) {
    const v = { q: [-0.5, 0], e: [0.5, 0], r: [0, 0.5], f: [0, -0.5] }[k.toLowerCase()];
    if (v) setSpin(spin.c + v[0], spin.h + v[1]);
    return !!v;
  }

  // ---- 画面（タイトル・メニュー） ----
  function showOverlay(html) { overlay.innerHTML = `<div class="panel">${html}</div>`; overlay.classList.remove('hidden'); }
  function hideOverlay() { overlay.classList.add('hidden'); overlay.innerHTML = ''; }
  function optRow(name, label, table) {
    return `<div class="opt"><span class="lbl">${label}</span><div class="row">${
      Object.entries(table).map(([k, v]) => `<button data-opt="${name}" data-val="${k}" class="${opts[name] === k ? 'on' : ''}">${v.name}</button>`).join('')
    }</div></div>`;
  }
  // クラブセットを選ぶ所：目もりと、とくい技
  function setPicker() {
    const bar = (label, v) => `<div>${label}<span>${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span></div>`;
    return `<div class="sets" style="--set:${rgba(SET.col)}">${optRow('set', 'クラブセット', SETS)}
      <div class="setcard"><div class="bars">${['飛距離', '曲げ', 'スピン', simple() ? '金色' : '白い帯'].map((l, i) => bar(l, SET.stat[i])).join('')}</div>
      <p><b>${SET.skill}</b>${simple() ? SET.desc : SET.desc2}</p></div></div>`;
  }
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  function showTitle() {
    state = 'title';
    const save = loadSave(), best = getBest(), total = starTotal(), st = starsOf(opts.course);
    showOverlay(`<h1>ひだまりゴルフ</h1>
      ${simple() ? `<div class="how">
        <div><b>1</b>ボタンを押すと<br>針が動く</div><i>▶</i>
        <div><b>2</b><span class="gold">金色</span>で<br>もう一度押す</div>
      </div>` : '<p class="sub1">じっくりモード（3 回押し）</p>'}
      ${optRow('course', 'コース', COURSES)}
      <p class="bests">${courseDesc()}</p>
      ${setPicker()}
      ${save ? `<button class="go" data-act="continue">▶ つづきから（HOLE ${save.scores.length + 1}・${(SETS[save.set] || SETS.standard).name}）</button><br>` : ''}
      <button class="${save ? 'sub' : 'go'}" data-act="start">${save ? '最初から' : '▶ 9ホールまわる'}</button>
      <p class="bests">ベストスコア <b>${best || '—'}</b>　★ ${starSum(opts.course)}/${st.length * 3}</p>
      <div class="opt"><span class="lbl">1 ホールだけ遊ぶ</span><div class="holes">${st.map((v, i) =>
        `<button data-hole="${i}" aria-label="${i + 1}番ホール"><b>${i + 1}</b><span>${[1, 2, 4].map((q) => `<i class="${v & q ? 'on' : ''}">★</i>`).join('')}</span></button>`).join('')}</div></div>
      <div class="opt"><span class="lbl">服（★ ${total} 個：集めるとふえる）</span><div class="row wear">${OUTFITS.map((o, i) =>
        `<button data-wear="${i}" class="${i === outfit ? 'on' : ''}" ${o.need > total ? 'aria-disabled="true"' : ''} title="${o.name}">${outfitImg(i)}<span>${o.need > total ? '★' + o.need : o.name}</span></button>`).join('')}</div></div>
      <button class="sub" data-act="settings">せってい・遊び方</button>
      <p><a href="../index.html">← ゲーム一覧へ</a></p>`);
  }
  function showSettings() {
    showOverlay(`<h2>せってい・遊び方</h2>
      ${optRow('swing', 'そうさ', SWINGS)}
      <p class="bests">${SWINGS[opts.swing].desc}</p>
      ${setPicker()}
      ${simple() ? '' : optRow('wind', '風', WINDS)}
      <ul class="rules">${(simple() ? [
        '<b>ねらい</b>ボタンで、安全に行くか、攻めるか、★をとりに行くかを選ぶ',
        '遠くへ打つとき・ラフ・バンカー・「せめる」は金色がせまい。早く止めると手前の左、遅いと奥の右へ',
        `<b>パーフェクト ${SET.combo} 連続</b>で、次のショットがよく飛ぶスーパーショットに`,
        `コースを${isTouch ? 'タップ' : 'クリック'}すると好きな所をねらえる。左右にドラッグで向き、上下にドラッグで上から見る`,
        `右下の<b>十字ボタン</b>で、曲げる・高い球・低い球（2 回押すと大きく、まん中でもどす）。▲を ${SET.easySpin ? 1 : 2} 回で<b>バックスピン</b>、▼を ${SET.easySpin ? 1 : 2} 回で<b>トップスピン</b>。ねらいはキャディが合わせる。木がじゃまなときは、よける球もすすめてくれる`,
        '飛んでいる間に押すと早送り。池・OB は 1 打罰',
        ...(isTouch ? [] : ['キー：スペース ショット・C ねらい・←→ 向き・↑↓ 距離・Q/E 曲げる・R/F 高さ・V 3D／上から・Esc メニュー'])] : [
        `コースを${isTouch ? 'タップ' : 'クリック'}するか ↺↻ で向きを決め、◀▶ でクラブを選ぶ`,
        '<b>ショット</b>で針が動き、もう一度で<b>パワー</b>。右はしから戻ってくる針を<b>白い帯</b>で押すと真っすぐ飛ぶ（早いと左、遅いと右）',
        `右下の<b>十字ボタン</b>で、曲げる・高い球・低い球（2 回押すと大きく、まん中でもどす）。▲を ${SET.easySpin ? 1 : 2} 回で<b>バックスピン</b>、▼を ${SET.easySpin ? 1 : 2} 回で<b>トップスピン</b>`,
        '左上の<b>風</b>で球が流される。池・OB は 1 打罰。グリーンの矢印は下り',
        ...(isTouch ? [] : ['キー：←→ 向き（Shift で細かく）・↑↓ クラブ・Q/E 曲げる・R/F 高さ・スペース ショット・V 3D／上から・W/S 視点・Esc メニュー'])]
      ).map((t) => `<li>${t}</li>`).join('')}</ul>
      <button class="go" data-act="title">もどる</button>`);
  }
  function courseDesc() {
    const c = COURSES[opts.course];
    return `${c.desc}（9ホール・パー${c.holes.reduce((a, h) => a + h.par, 0)}）`;
  }
  let menuPrev = null;
  function openMenu() {
    if (state === 'title' || state === 'card' || state === 'menu') return;
    if (state === 'swing') cancelSwing();
    if (state !== 'aim' && state !== 'intro') return; // ボールが動いている間は開かない
    menuPrev = state; state = 'menu'; updateClub();
    showOverlay(`<h2>メニュー</h2>
      <p>HOLE ${holeIdx + 1}（パー${H.par}）・いま ${strokes} 打</p>
      <p class="bests">${COURSES[opts.course].name}・クラブセット：${SET.name}</p>
      ${single ? '' : scoreCard(holeIdx)}
      <button class="go" data-act="close">ゲームにもどる</button><br>
      <button class="sub" data-act="title">${single || !scores.length ? 'タイトルへ' : 'タイトルへ（次はこのホールから）'}</button>`);
  }
  function closeMenu() { hideOverlay(); state = menuPrev || 'aim'; updateClub(); }
  overlay.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    audio();
    if (isOff(b)) return;
    if (b.dataset.opt) {
      opts[b.dataset.opt] = b.dataset.val;
      store.set(b.dataset.opt, b.dataset.val);
      SET = SETS[opts.set];
      const top = overlay.firstChild.scrollTop;
      if (overlay.querySelector('[data-act=start]')) showTitle(); else showSettings();
      overlay.firstChild.scrollTop = top;
      return;
    }
    if (b.dataset.wear) { wear(+b.dataset.wear); store.set('outfit', outfit); const top = overlay.firstChild.scrollTop; showTitle(); overlay.firstChild.scrollTop = top; return; }
    if (b.dataset.hole) { useCourse(opts.course); playHole(+b.dataset.hole); return; }
    const act = b.dataset.act;
    if (act === 'start') { useCourse(opts.course); newRound(null); }
    else if (act === 'continue') { const s = loadSave(); if (s) { opts.swing = s.swing; opts.wind = s.wind; opts.course = s.course || 'hidamari'; useCourse(opts.course); opts.set = SETS[s.set] ? s.set : 'standard'; SET = SETS[opts.set]; } newRound(s); }
    else if (act === 'next') { holeIdx++; startHole(); }
    else if (act === 'retry') playHole(holeIdx);
    else if (act === 'nextone') playHole(holeIdx + 1);
    else if (act === 'settings') showSettings();
    else if (act === 'close') closeMenu();
    else if (act === 'title') showTitle();
  });

  // ---- はじめ ----
  applyView();
  resize();
  H = prepHole(0);
  ball = { x: H.tee.x, y: H.tee.y, z: 0, vx: 0, vy: 0, vz: 0 };
  fitView(H.view, 1.05); cam = { ...camT };
  updateHud(); updateClub();
  showTitle();
  requestAnimationFrame((t) => { lastT = t; frame(t); });
  // テスト用
  window.__golf = { ZONE, update, playHole, get plans() { return plans; }, get planIdx() { return planIdx; }, usePlan, zone, ghost, tryPlan, judge, press: swingPress, get streak() { return streak; }, set streak(v) { streak = v; }, get scores() { return scores; }, set shots(v) { shotsMade = v; }, setOpt(k, v) { opts[k] = v; SET = SETS[opts.set]; useCourse(opts.course); }, GT, needleSpeed, planShots, get state() { return state; }, get ball() { return ball; }, get H() { return H; }, get strokes() { return strokes; }, get club() { return club; }, set club(v) { club = v; updateClub(); }, get aim() { return aim; }, set aim(v) { aim = v; }, shoot, prepHole, terrainAt, carryOf, predict, useCourse, heightAt, get swing() { return swing; }, setSet(k) { opts.set = k; SET = SETS[k]; }, jump(i) { holeIdx = i; startHole(); }, setSpin, get spin() { return spin; }, get putMax() { return putMax; }, get lie() { return lie; }, COURSE, CLUBS, get wind() { return wind; }, set windNone(v) { wind = { x: 0, y: 0, v: 0, a: 0 }; } };
})();
