'use strict';
// コースのデータ。区間 [長さ, 曲がり, 高低差, 'blind'] を並べて 1 周を作る。
//   長さ   … セグメント数（1 セグメント = SEG）
//   曲がり … + が右、- が左。3 をこえると全開では曲がりきれない
//   高低差 … その区間で上がる（+）・下がる（-）高さ。1 周の合計は 0 にする
//   'blind' … 内側に崖や壁が立ち、先が見えないコーナー（省略できる）
//              上り坂の直後に下りながら曲がる区間を置くと、頂上の先が隠れる
const RaceCourse = (function () {
  const SEG = 200;              // 1 セグメントの長さ
  const ROAD = 2000;            // 道の幅の半分。車の横位置 x は -1（左はし）〜 1（右はし）

  const COURSES = [
    {
      id: 'coast', name: '夕凪コースト', level: 'かんたん', theme: 'coast',
      desc: 'ゆるいカーブとなだらかな丘が続く、夕日の海岸線',
      parts: [
        [170, 0, 0], [170, 2, 400], [50, 0, -400], [60, 0, 1000], [140, 3, -1000], [60, 0, 0], [60, 0, 500], [60, 0, -500],
        [150, -2, 0], [120, 3.6, 900], [80, 0, -900], [80, 0, 700], [70, 0, -700], [170, 2.4, 500], [110, -3, -500],
        [140, 4, 0], [70, 0, 1300], [75, 0, -1300], [75, 0, 400], [150, 2, -400], [110, 0, 0],
      ],
    },
    {
      id: 'pass', name: 'もみじ峠', level: 'ふつう', theme: 'pass',
      desc: '上り下りのはげしい山道。頂上の先や崖のかげに、見えないカーブ',
      parts: [
        [150, 0, 0], [120, 3.4, 900], [90, -3, 900], [110, 4.4, 700], [70, 0, -900], [60, 0, 1300], [90, -4, -1700, 'blind'],
        [90, 4, -700], [110, 0, 1100], [130, 4.6, 0, 'blind'], [60, 0, 900], [90, 0, -1900], [100, -4.4, -900],
        [55, 0, 1600], [110, 4.2, -1500, 'blind'], [90, -2.5, 900], [130, 5, -800, 'blind'], [70, 0, -700],
        [50, 0, 1300], [120, 3.2, -1300], [110, 0, 800],
      ],
    },
    {
      id: 'city', name: '星降るシティ', level: 'むずかしい', theme: 'city',
      desc: '夜の街をぬける高架道路。坂と壁に隠れた、きついカーブ',
      parts: [
        [200, 0, 0], [90, 5.6, 0], [60, 0, 1500], [80, 5.4, -1500, 'blind'], [70, -5.6, 0], [70, 5, -300], [70, 0, 0],
        [60, 0, 1500], [60, 0, -1500], [70, 0, 600], [100, 6, -300, 'blind'], [90, -4.5, 700], [90, -3, 0], [55, 0, 900],
        [95, 0, -1600], [90, 6, 0, 'blind'], [60, 0, 1400], [80, -5, -1400, 'blind'], [90, 5.5, 0], [70, 0, 900],
        [60, 0, -900], [70, 0, 0], [110, 4.2, 0], [120, 0, 0],
      ],
    },
  ];

  const smooth = t => t * t * (3 - 2 * t);

  // 区間データ → 1 セグメントごとの曲がり・高さ・道ばたの物・地図
  function build(def) {
    const curve = [], y = [];
    let h = 0;
    for (const [len, c, dy] of def.parts) {
      for (let i = 0; i < len; i++) {
        const t = (i + 0.5) / len;
        curve.push(c * (t < 0.25 ? smooth(t * 4) : t > 0.75 ? smooth((1 - t) * 4) : 1));
        y.push(h + dy * smooth(i / len));
      }
      h += dy;
    }
    const n = curve.length;
    const course = { def, n, length: n * SEG, curve, y, sprites: Array.from({ length: n }, () => []) };
    course.heading = [0];
    for (let i = 0; i < n; i++) course.heading.push(course.heading[i] + curve[i]);
    findCorners(course);
    decorate(course);
    course.map = makeMap(course);
    return course;
  }

  // コーナーと、その内側のクリップポイント。同じ向きに続く区間は 1 つのコーナーとみなす
  const CLIP_X = 0.84;          // クリップポイントの横位置（内側）
  const CLIP_LEN = 4;           // 目印の長さ（前後それぞれのセグメント数）
  const POLE_GAP = 20;          // 手前のポールの間隔（セグメント数）
  function findCorners(c) {
    c.corners = []; c.cornerAt = new Array(c.n).fill(-1);
    let pos = 0, last = null;
    for (const [len, curve, , blind] of c.def.parts) {
      const side = Math.sign(curve);
      if (Math.abs(curve) < 2) last = null;
      else {
        if (last && last.side === side) last.end = pos + len;
        else c.corners.push(last = { side, start: pos, end: pos + len, curve: 0 });
        if (Math.abs(curve) > last.curve) { last.curve = Math.abs(curve); last.apex = Math.round(pos + len / 2); }
        if (blind) last.blind = true;   // いちばんきつい所をねらわせる
      }
      pos += len;
    }
    c.corners.forEach((k, i) => {
      k.x = k.side * CLIP_X;
      c.cornerAt.fill(i, k.start, k.end);
    });
  }

  // 道ばたの物。毎回同じ並びになるよう、乱数の種を固定する
  function decorate(c) {
    let s = 7919 + c.n;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const put = (i, kind, x) => c.sprites[(i + c.n) % c.n].push({ kind, x });
    const theme = c.def.theme;
    for (let i = 8; i < c.n; i++) {
      // きついカーブの外側に矢印の看板
      if (Math.abs(c.curve[i]) > 2.9 && i % 10 === 0) { put(i, c.curve[i] > 0 ? 'arrowR' : 'arrowL', c.curve[i] > 0 ? -1.3 : 1.3); continue; }
      if (theme === 'coast') {
        if (i % 12 === 0) put(i, 'palm', -1.5 - rnd() * 0.15);
        if (i % 9 === 4) put(i, rnd() < 0.6 ? 'palm' : 'bush', 1.5 + rnd() * 2.5);
        if (i % 130 === 60) put(i, 'hut', 2.3);
        if (i % 170 === 90) put(i, 'board', 1.8);
      } else if (theme === 'pass') {
        if (i % 4 === 0) put(i, rnd() < 0.6 ? 'maple' : 'pine', -1.55 - rnd() * 2.6);
        if (i % 4 === 2) put(i, rnd() < 0.5 ? 'maple' : 'pine', 1.55 + rnd() * 2.6);
        if (i % 37 === 11) put(i, 'rock', (rnd() < 0.5 ? -1 : 1) * 1.45);
      } else {
        if (i % 16 === 0) { put(i, 'lampL', -1.25); put(i, 'lampR', 1.25); }
        if (i % 11 === 5) put(i, 'tower' + Math.floor(rnd() * 3), -2.6 - rnd() * 1.6);
        if (i % 11 === 9) put(i, 'tower' + Math.floor(rnd() * 3), 2.6 + rnd() * 1.6);
        if (i % 120 === 70) put(i, 'neon', rnd() < 0.5 ? -1.9 : 1.9);
      }
    }
    c.corners.forEach((k, j) => {
      put(k.apex, 'clip', k.side * 1.2);
      // コーナーまでの残りを示すポール（3 本線 → 2 本線 → 1 本線）。赤はブレーキが必要なコーナー
      const before = j ? c.corners[j - 1].apex + 12 : 4, color = k.curve > 3.3 ? 'R' : 'Y';
      for (let m = 3; m > 0; m--) {
        const i = k.start - m * POLE_GAP + 8;
        if (i > before) for (const x of [-1.14, 1.14]) put(i, 'pole' + color + m, x);
      }
      if (!k.blind) return;
      // 見通しの悪いコーナー：内側をふさぎ、手前に注意の看板
      const wall = theme === 'city' ? 'wall' : 'cliff';
      for (let i = k.start - 6; i < k.end - 6; i++) {
        c.sprites[i] = c.sprites[i].filter(o => Math.sign(o.x) !== k.side || o.kind === 'clip' || o.kind.startsWith('pole'));
        if (i % 3 === 0) put(i, wall, k.side * 1.78);
      }
      put(Math.max(before, k.start - 3 * POLE_GAP - 6), 'warn', -k.side * 1.35);
    });
    c.sprites[0] = [{ kind: 'gate', x: 0 }];
  }

  // 右上の地図。曲がりを足し合わせて 1 周の形にし、つなぎ目のずれは全体にならす
  function makeMap(c) {
    const k = Math.PI * 2 / c.heading[c.n];
    const pts = [[0, 0]];
    for (let i = 0; i < c.n; i++) {
      const a = c.heading[i] * k - Math.PI / 2, p = pts[i];
      pts.push([p[0] + Math.cos(a), p[1] + Math.sin(a)]);
    }
    const [ex, ey] = pts[c.n];
    const out = pts.map((p, i) => [p[0] - ex * i / c.n, p[1] - ey * i / c.n]);
    const xs = out.map(p => p[0]), ys = out.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, m = Math.max(w, h);
    return out.map(p => [(p[0] - x0 + (m - w) / 2) / m, (p[1] - y0 + (m - h) / 2) / m]);   // 0〜1 の正方形に収める
  }

  return { SEG, ROAD, CLIP_LEN, COURSES, build };
})();
if (typeof module !== 'undefined') module.exports = RaceCourse;
