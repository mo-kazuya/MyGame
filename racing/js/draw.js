'use strict';
// 画面の描画。小さなキャンバスに 1 行ずつ道を描き、CSS で拡大してドットの見た目にする。
const RaceDraw = (function () {
  const { SEG, ROAD } = RaceCourse;
  const AHEAD = 260;            // 何セグメント先まで描くか
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mod = (a, n) => ((a % n) + n) % n;

  // ground/rumble/road は手前から奥へ交互に使う 2 色
  const THEMES = {
    coast: {
      sky: ['#3a2a68', '#5c3478', '#8a4080', '#bc5078', '#e26a68', '#f48c58', '#fcb45c', '#ffd87c'],
      haze: '#f4b070', ground: ['#c89a5c', '#bd8f54'], rumble: ['#f4f0e0', '#d8483c'], road: ['#6c6478', '#675f73'], line: '#f8ecc8',
      sea: ['#2c6c98', '#347aa4'], foam: '#ffe6b8', far: '#e8a878',
    },
    pass: {
      sky: ['#4c94cc', '#60a4d4', '#78b4dc', '#90c4e4', '#a8d2e8', '#c0deec', '#d6e8ec', '#e8f0ea'],
      haze: '#c8d8d4', ground: ['#8c9440', '#818a3a'], rumble: ['#f4f4f4', '#c83c30'], road: ['#6e7074', '#686a6e'], line: '#f0f0f0', far: '#b8c8c0',
    },
    city: {
      sky: ['#070818', '#0a0c22', '#0e102e', '#14143a', '#1c1846', '#281e54', '#382660', '#4c306c'],
      haze: '#30244e', ground: ['#1c2034', '#191d30'], rumble: ['#e8c83c', '#2c2c38'], road: ['#3a3c4c', '#363848'], line: '#c8d0f0', far: '#30244e',
    },
  };

  const make = (w, h, f) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); f(c.getContext('2d'), c.width, c.height); return c; };
  function random(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function shade(hex, k) {      // k<0 で暗く、k>0 で明るく
    const n = parseInt(hex.slice(1), 16), t = k < 0 ? 0 : 255, a = Math.abs(k);
    return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (t - v) * a)).join(',') + ')';
  }
  const poly = (g, color, pts) => { g.fillStyle = color; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); };
  const disc = (g, color, x, y, rx, ry) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry === undefined ? rx : ry, 0, 0, 7); g.fill(); };

  // ---- 車（うしろ姿）。48×30 のます目で描く。turn は -2〜2 ----
  function drawCar(g, w, color, turn, brake, turbo) {
    const k = w / 48, t = Math.abs(turn);
    const R = (c, x, y, ww, hh) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); };
    const dark = shade(color, -0.45), mid = shade(color, -0.2), lite = shade(color, 0.35);
    g.save();
    g.scale(k, k);
    if (turn < 0) { g.translate(48, 0); g.scale(-1, 1); }
    disc(g, 'rgba(0,0,0,0.35)', 24, 27.5, 24, 2.5);
    const L = 2 + t * 0.3, E = 46 - t * 2.2;    // うしろの面の左右のはし
    // 曲がるときに見える側面と前輪
    if (t) {
      R('#101014', 43 - t, 16, 3 + t, 9);
      poly(g, dark, [[E - 2, 12], [46.5, 12.5], [47, 21], [E - 2, 23]]);
    }
    R('#121216', L + 0.5, 17, 9, 11); R('#121216', E - 9.5, 17, 9, 11);
    R('#34343c', L + 2, 25, 6, 1.2); R('#34343c', E - 8, 25, 6, 1.2);
    // 屋根と窓
    const s = t * 1.7;
    poly(g, mid, [[13 + s, 2], [34 + s, 2], [40 + s * 0.5, 11], [8 + s * 0.3, 11]]);
    poly(g, lite, [[14 + s, 1.6], [33 + s, 1.6], [34 + s, 3], [13 + s, 3]]);
    poly(g, '#1c2638', [[14.5 + s, 4], [32.5 + s, 4], [36.5 + s * 0.6, 10], [11.5 + s * 0.4, 10]]);
    poly(g, '#54708c', [[16 + s, 4.6], [21 + s, 4.6], [17.5 + s * 0.5, 9.4], [13.5 + s * 0.5, 9.4]]);
    // 車体
    poly(g, color, [[L + 2, 11], [E - 2, 11], [E, 14], [E, 22], [L, 22], [L, 14]]);
    poly(g, lite, [[L + 2, 11], [E - 2, 11], [E - 1, 12.6], [L + 1, 12.6]]);
    R(dark, L, 20.5, E - L, 3.5);
    R('#18181e', L + 9, 22, E - L - 18, 3.4);
    // 羽根
    R(dark, L + 7 + s * 0.3, 8.6, 2, 3); R(dark, E - 9 + s * 0.3, 8.6, 2, 3);
    R(mid, L + 1 + s * 0.3, 7, E - L - 2, 2.2); R(lite, L + 1 + s * 0.3, 7, E - L - 2, 0.7);
    // ランプ・ナンバー・排気管
    const lamp = brake ? '#ff4a3a' : '#b01820';
    R('#26101a', L + 2, 14.6, E - L - 4, 4);
    R(lamp, L + 3, 15.2, 9, 2.8); R(lamp, E - 12, 15.2, 9, 2.8);
    if (brake) { R('#ffd0b0', L + 4.5, 15.9, 5, 1.3); R('#ffd0b0', E - 10.5, 15.9, 5, 1.3); }
    const m = (L + E) / 2;
    R('#f0ecd8', m - 4.5, 15, 9, 3.6); R('#50505c', m - 3, 16.3, 6, 1);
    R('#a8a8b4', m - 9, 22.8, 3, 2); R('#a8a8b4', m + 6, 22.8, 3, 2);
    if (turbo) for (const x of [m - 7.5, m + 7.5]) { disc(g, '#4aa8ff', x, 24.5, 3.4, 4.4); disc(g, '#e8fbff', x, 24, 1.7, 2.6); }
    g.restore();
  }

  // ---- 道ばたの物。w・h はコース上の大きさ ----
  const PX = 13;                // 1 ドットが表す長さ
  function makeProps(night) {
    const props = {};
    const add = (kind, w, h, f, ox = 0) => { props[kind] = { w, h, ox, img: make(w / PX, h / PX, f) }; };
    add('palm', 2000, 2900, (g, w, h) => {
      for (let i = 0; i < 40; i++) { const t = i / 40; g.fillStyle = i % 3 ? '#6a4630' : '#4c3026'; g.fillRect(w * (0.5 + 0.08 * Math.sin(t * 2.4)) - 4 + t * 1.5, h * (1 - t * 0.74) - h * 0.02, 8 - t * 3, h * 0.022); }
      const cx = w * 0.555, cy = h * 0.27;
      [[-1, -0.1], [-0.85, 0.45], [-0.6, -0.6], [0.05, -0.85], [0.7, -0.55], [1, -0.05], [0.85, 0.45], [-0.3, 0.6], [0.35, 0.62]].forEach(([dx, dy], i) => {
        const ex = cx + dx * w * 0.43, ey = cy + dy * h * 0.24, mx = (cx + ex) / 2, my = (cy + ey) / 2 - h * 0.07;
        g.fillStyle = ['#1c4c3c', '#2a6a44', '#3a8448'][i % 3];
        g.beginPath(); g.moveTo(cx, cy - 4); g.quadraticCurveTo(mx, my - 8, ex, ey); g.quadraticCurveTo(mx, my + 12, cx, cy + 5); g.fill();
      });
      disc(g, '#7a4a28', cx - 4, cy + 7, 4); disc(g, '#8c5a30', cx + 5, cy + 8, 4);
    });
    add('bush', 1000, 520, (g, w, h) => {
      disc(g, '#24583c', w * 0.3, h * 0.7, w * 0.28, h * 0.34); disc(g, '#24583c', w * 0.7, h * 0.72, w * 0.28, h * 0.3);
      disc(g, '#347848', w * 0.5, h * 0.5, w * 0.32, h * 0.44); disc(g, '#f07898', w * 0.4, h * 0.4, 3); disc(g, '#f07898', w * 0.62, h * 0.55, 3); disc(g, '#f07898', w * 0.25, h * 0.68, 3);
    });
    const rnd = random(5);
    add('maple', 1900, 2300, (g, w, h) => {
      g.fillStyle = '#4c3428'; g.fillRect(w * 0.46, h * 0.55, w * 0.09, h * 0.45);
      for (const [c, n, r] of [['#8c2c20', 26, 17], ['#c44824', 24, 13], ['#e87830', 16, 9], ['#f8ac44', 9, 5]]) for (let i = 0; i < n; i++) {
        const a = rnd() * 7, d = Math.sqrt(rnd()); disc(g, c, w * 0.5 + Math.cos(a) * d * w * 0.34, h * 0.36 + Math.sin(a) * d * h * 0.25 - (17 - r) * 0.6, r);
      }
    });
    add('pine', 1400, 2700, (g, w, h) => {
      g.fillStyle = '#4a3426'; g.fillRect(w * 0.45, h * 0.8, w * 0.1, h * 0.2);
      for (let i = 4; i >= 0; i--) { const y = h * (0.02 + i * 0.165), r = w * (0.2 + i * 0.07); poly(g, '#1c4836', [[w / 2, y], [w / 2 + r, y + h * 0.24], [w / 2 - r, y + h * 0.24]]); poly(g, '#2c6444', [[w / 2, y], [w / 2 + r * 0.1, y + h * 0.2], [w / 2 - r * 0.85, y + h * 0.22]]); }
    });
    add('rock', 760, 460, (g, w, h) => {
      poly(g, '#68686c', [[0, h], [w * 0.12, h * 0.4], [w * 0.4, 0], [w * 0.75, h * 0.15], [w, h]]); poly(g, '#94949a', [[w * 0.12, h * 0.4], [w * 0.4, 0], [w * 0.55, h * 0.4], [w * 0.3, h * 0.75]]);
    });
    add('hut', 1700, 1300, (g, w, h) => {
      g.fillStyle = '#e8dcc0'; g.fillRect(w * 0.1, h * 0.36, w * 0.8, h * 0.64); g.fillStyle = '#3c5c78'; g.fillRect(w * 0.18, h * 0.48, w * 0.4, h * 0.26); g.fillStyle = '#8a5a3c'; g.fillRect(w * 0.66, h * 0.5, w * 0.16, h * 0.5);
      for (let i = 0; i < 8; i++) poly(g, i % 2 ? '#f4f0e4' : '#d8503c', [[w * (0.12 + i * 0.095), h * 0.08], [w * (0.215 + i * 0.095), h * 0.08], [w * (i + 1) / 8, h * 0.4], [w * i / 8, h * 0.4]]);
    });
    add('board', 1500, 1150, (g, w, h) => {
      g.fillStyle = '#5c4438'; g.fillRect(w * 0.15, h * 0.5, 6, h * 0.5); g.fillRect(w * 0.82, h * 0.5, 6, h * 0.5);
      g.fillStyle = '#f8f0dc'; g.fillRect(0, 0, w, h * 0.66); g.fillStyle = '#284c80'; g.fillRect(3, 3, w - 6, h * 0.66 - 6);
      disc(g, '#ffb84c', w * 0.5, h * 0.36, h * 0.2); g.fillStyle = '#3a78ac'; g.fillRect(3, h * 0.38, w - 6, h * 0.28 - 3); g.fillStyle = '#ffd890'; g.fillRect(w * 0.4, h * 0.43, w * 0.2, 2); g.fillRect(w * 0.44, h * 0.5, w * 0.12, 2);
    });
    const arrow = flip => (g, w, h) => {
      g.fillStyle = '#50505c'; g.fillRect(w * 0.2, h * 0.5, 4, h * 0.5); g.fillRect(w * 0.75, h * 0.5, 4, h * 0.5);
      if (flip) { g.translate(w, 0); g.scale(-1, 1); }
      g.fillStyle = '#f4f0e4'; g.fillRect(0, 0, w, h * 0.68); g.fillStyle = '#c8302c'; g.fillRect(2, 2, w - 4, h * 0.68 - 4);
      for (const x of [0.14, 0.5]) poly(g, '#fff4d8', [[w * x, h * 0.1], [w * (x + 0.14), h * 0.1], [w * (x + 0.34), h * 0.34], [w * (x + 0.14), h * 0.58], [w * x, h * 0.58], [w * (x + 0.2), h * 0.34]]);
    };
    add('arrowR', 820, 720, arrow(false)); add('arrowL', 820, 720, arrow(true));
    const lamp = flip => (g, w, h) => {
      if (flip) { g.translate(w, 0); g.scale(-1, 1); }
      const gr = g.createRadialGradient(w * 0.78, h * 0.08, 1, w * 0.78, h * 0.08, w * 0.34);
      gr.addColorStop(0, 'rgba(255,220,140,0.6)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.3);
      g.fillStyle = '#6c7088'; g.fillRect(w * 0.1, h * 0.05, 4, h * 0.95); g.fillRect(w * 0.1, h * 0.05, w * 0.66, 3); g.fillStyle = '#fff0b8'; g.fillRect(w * 0.64, h * 0.065, w * 0.24, 5);
    };
    add('lampL', 1200, 2700, lamp(false), 480); add('lampR', 1200, 2700, lamp(true), -480);
    [['#242a4c', 2100, 5200, '#ffd878'], ['#3a2850', 1700, 4300, '#7ce0f0'], ['#1e3448', 2500, 3600, '#ffb0c8']].forEach(([c, ww, hh, lit], i) => add('tower' + i, ww, hh, (g, w, h) => {
      g.fillStyle = c; g.fillRect(0, h * 0.03, w, h); g.fillStyle = shade(c, 0.15); g.fillRect(0, h * 0.03, 5, h); g.fillRect(0, h * 0.03, w, 4); g.fillStyle = '#ff4048'; g.fillRect(w / 2 - 2, 0, 4, 5);
      for (let y = h * 0.03 + 14; y < h - 20; y += 17) for (let x = 14; x < w - 14; x += 17) { g.fillStyle = rnd() < 0.5 ? lit : '#141830'; g.globalAlpha = rnd() < 0.5 ? 0.6 : 0.95; g.fillRect(x, y, 9, 8); }
      g.globalAlpha = 1;
    }));
    add('neon', 1300, 1900, (g, w, h) => {
      g.fillStyle = '#3c4058'; g.fillRect(w * 0.46, h * 0.5, 8, h * 0.5); g.fillStyle = '#100c24'; g.fillRect(4, 4, w - 8, h * 0.64);
      g.lineWidth = 3; g.strokeStyle = '#ff5cb8'; g.strokeRect(6, 6, w - 12, h * 0.64 - 4); g.strokeStyle = '#54e8f4'; g.beginPath(); g.arc(w / 2, h * 0.26, h * 0.13, 0.9, 5.4); g.stroke();
      g.fillStyle = '#ffe070'; for (const [x, y] of [[0.68, 0.16], [0.76, 0.3], [0.3, 0.52], [0.5, 0.56], [0.7, 0.52]]) g.fillRect(w * x, h * y, 5, 5);
    });
    add('clip', 420, 1000, (g, w, h) => {
      g.fillStyle = '#f4f4f4'; g.fillRect(w * 0.44, 0, 4, h); poly(g, '#0c5c78', [[w * 0.5, 0], [w, h * 0.17], [w * 0.5, h * 0.36]]); poly(g, '#4ae4ff', [[w * 0.5, 3], [w - 5, h * 0.17], [w * 0.5, h * 0.33]]);
    });
    for (const [c, color] of [['R', '#e83428'], ['Y', '#f8c020']]) for (let m = 1; m <= 3; m++) add('pole' + c + m, 250, 1150, (g, w, h) => {
      g.fillStyle = '#14101c'; g.fillRect(w * 0.1, 0, w * 0.8, h); g.fillStyle = '#f8f4ec'; g.fillRect(w * 0.2, 2, w * 0.6, h - 2);
      g.fillStyle = color; g.fillRect(w * 0.2, h * 0.8, w * 0.6, h * 0.2); for (let i = 0; i < m; i++) g.fillRect(w * 0.2, h * (0.07 + i * 0.23), w * 0.6, h * 0.15);
    });
    add('warn', 760, 1150, (g, w, h) => {
      g.fillStyle = '#50505c'; g.fillRect(w * 0.46, h * 0.5, 5, h * 0.5); poly(g, '#14101c', [[w / 2, 0], [w, h * 0.6], [0, h * 0.6]]); poly(g, '#f8c020', [[w / 2, 6], [w - 6, h * 0.57], [6, h * 0.57]]);
      g.fillStyle = '#14101c'; g.fillRect(w * 0.45, h * 0.2, w * 0.1, h * 0.2); g.fillRect(w * 0.45, h * 0.44, w * 0.1, h * 0.06);
    });
    add('cliff', 1500, 2300, (g, w, h) => {
      poly(g, '#5c4c44', [[0, h], [w * 0.04, h * 0.3], [w * 0.2, h * 0.08], [w * 0.55, 0], [w * 0.88, h * 0.1], [w, h * 0.35], [w, h]]);
      for (let i = 0; i < 26; i++) { const x = w * (0.06 + rnd() * 0.76), y = h * (0.18 + rnd() * 0.74), q = 6 + rnd() * 14; poly(g, i % 2 ? '#7c685a' : '#4a3c38', [[x, y], [x + q, y - 4], [x + q * 1.2, y + q * 0.5], [x + 3, y + q * 0.6]]); }
      for (const [x, y, r] of [[0.2, 0.1, 13], [0.42, 0.05, 15], [0.68, 0.06, 15], [0.88, 0.14, 11]]) { disc(g, '#8c3820', w * x, h * y + 4, r, r * 0.7); disc(g, '#d86c2c', w * x - 2, h * y + 1, r * 0.75, r * 0.5); }
    });
    add('wall', 1500, 1900, (g, w, h) => {
      g.fillStyle = '#20243c'; g.fillRect(0, 0, w, h); g.fillStyle = '#343a5c'; g.fillRect(0, 0, w, h * 0.06); for (let x = 0; x < w; x += 19) { g.fillStyle = '#2a3050'; g.fillRect(x + 2, h * 0.1, 15, h * 0.86); g.fillStyle = '#3c4470'; g.fillRect(x + 2, h * 0.1, 2, h * 0.86); }
      g.fillStyle = '#ffb840'; g.fillRect(0, h * 0.72, w, 5);
    });
    add('gate', 5200, 2200, (g, w, h) => {
      g.fillStyle = night ? '#70748c' : '#d8d8e0'; g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h); g.fillStyle = '#1c1c28'; g.fillRect(0, 8, w, h * 0.3);
      const q = 10; for (let y = 0; y < 4; y++) for (let x = 0; x * q < w; x++) { g.fillStyle = (x + y) % 2 ? '#f4f4f4' : '#20202c'; g.fillRect(x * q, 12 + y * q, q, q); }
      g.fillStyle = '#d83c30'; g.fillRect(w * 0.3, 6, w * 0.4, h * 0.32); g.fillStyle = '#fff'; g.font = `bold ${Math.round(h * 0.24)}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('START', w / 2, h * 0.175);
    });
    return props;
  }

  // ---- 遠景（横につながる 1 枚の絵） ----
  const BW = 960, BH = 130;
  function makeBack(theme) {
    return make(BW, BH, g => {
      const rnd = random(77);
      const ridge = (color, base, amp, seed, step) => {
        g.fillStyle = color;
        for (let x = 0; x < BW; x += step) {
          const a = x / BW * Math.PI * 2;
          const y = base + amp * (Math.sin(a * 3 + seed) * 0.5 + Math.sin(a * 7 + seed * 2) * 0.3 + Math.sin(a * 17 + seed * 3) * 0.14);
          g.fillRect(x, Math.round(BH - y), step, BH);
        }
      };
      if (theme === 'coast') {
        g.fillStyle = '#ffd488'; for (let i = 0; i < 16; i++) { const y = 10 + rnd() * 60, x = rnd() * BW, w = 40 + rnd() * 90; for (const o of [-BW, 0]) { g.fillRect(x + o, y, w, 2); g.fillRect(x + o + 14, y + 3, w * 0.6, 2); } }
        disc(g, '#ffe8a0', 300, BH - 24, 34); disc(g, '#fff8dc', 300, BH - 24, 27);
        g.fillStyle = '#4a80a0'; g.fillRect(0, BH - 14, BW, 14);
        g.fillStyle = '#ffdc98'; for (let i = 0; i < 46; i++) { const d = rnd(); g.fillRect(300 - 34 + rnd() * 50, BH - 13 + d * 13, 6 + rnd() * 16, 1); }
        g.fillStyle = '#7c4c74'; for (let x = 520; x < 900; x += 2) { const y = 14 + 26 * Math.sin((x - 520) / 380 * Math.PI) * (0.75 + 0.25 * Math.sin(x / 17)); g.fillRect(x, BH - y, 2, y); }
      } else if (theme === 'pass') {
        g.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 9; i++) { const x = 60 + i * 100 + rnd() * 30, y = 14 + rnd() * 26; for (let j = 0; j < 4; j++) disc(g, 'rgba(255,255,255,0.75)', x + j * 13 - 20, y - (j % 2) * 4, 13, 6); }
        poly(g, '#8ca4c4', [[330, BH], [470, 18], [500, 18], [640, BH]]); poly(g, '#f4f8fc', [[438, 46], [470, 18], [500, 18], [532, 46], [515, 41], [500, 52], [484, 40], [466, 52], [452, 42]]);
        ridge('#7c98a8', 46, 22, 1, 2); ridge('#8c7c58', 30, 20, 3, 2); ridge('#a8603c', 18, 12, 5, 3);
      } else {
        g.fillStyle = '#fff'; for (let i = 0; i < 130; i++) { g.globalAlpha = 0.3 + rnd() * 0.7; g.fillRect(Math.floor(rnd() * BW), Math.floor(rnd() * 90), 1, 1); } g.globalAlpha = 1;
        disc(g, '#f8f0d0', 200, 30, 15); disc(g, '#0e102e', 207, 26, 13);
        for (const [c, lo, hi, lit] of [['#2c2458', 34, 84, '#8870b0'], ['#181838', 16, 56, '#ffd070']]) for (let x = 0; x < BW;) {
          const w = Math.min(BW - x, 14 + Math.floor(rnd() * 24)), h = lo + rnd() * (hi - lo); g.fillStyle = c; g.fillRect(x, BH - h, w, h); g.fillStyle = lit;
          for (let yy = BH - h + 4; yy < BH - 3; yy += 5) for (let xx = x + 3; xx < x + w - 3; xx += 4) if (rnd() < 0.34) g.fillRect(xx, yy, 2, 2);
          x += w;
        }
      }
    });
  }

  function create(canvas) {
    const g = canvas.getContext('2d');
    const backs = {}, props = {}, carCache = {};
    let W = 480, H = 270, hor, px, dist, foc, camH;
    const puffs = [];           // 土けむり・タイヤのけむり・火花

    function resize(cw, ch) {
      const wide = cw > ch;
      const s = (wide ? 280 : 300) / Math.min(cw, ch);
      W = Math.round(Math.min(720, cw * s)); H = Math.round(ch * s);
      canvas.width = W; canvas.height = H;
      g.imageSmoothingEnabled = false;
      const half = wide ? Math.min(W * 0.52, 260) : W * 0.8;    // 自分の車のところでの道の幅の半分（画面上）
      hor = Math.round(H * (wide ? 0.42 : 0.46));
      foc = wide ? W * 0.6 : W * 0.95;
      dist = ROAD * foc / half;
      camH = (H * (wide ? 0.9 : 0.8) - hor) * ROAD / half;
      px = half;
    }

    let yaw = 0;                // ドリフト中の車の向き（-1〜1。なめらかに変える）
    const turnOf = c => Math.round(clamp(c.steer * 2.2, -2, 2));
    function carImage(color, turn, brake, turbo, w) {
      const key = [color, turn, brake, turbo, w].join();
      return carCache[key] || (carCache[key] = make(w, w * 0.64, cg => drawCar(cg, w, color, turn, brake, turbo)));
    }

    const LX = [], LY = [], LZ = [], LCLIP = [], CX = [];
    function render(S, time, shake) {
      const course = S.course, n = course.n, th = THEMES[course.def.theme], me = S.me, night = course.def.theme === 'city';
      const back = backs[course.def.theme] || (backs[course.def.theme] = makeBack(course.def.theme));
      const prop = props[night] || (props[night] = makeProps(night));
      yaw += (S.drift - yaw) * 0.16;
      const bump = shake ? Math.round((Math.random() - 0.5) * shake) : 0;

      // 空と遠景。進む向きに合わせて横へ流す
      const mePos = mod(me.dist, course.length), mi = Math.floor(mePos / SEG) % n, mf = mePos / SEG - Math.floor(mePos / SEG);
      const band = Math.ceil(hor / th.sky.length);
      th.sky.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * band, W, band + 1); });
      g.fillStyle = th.haze; g.fillRect(0, hor, W, H - hor);
      const turn = course.heading[mi] + course.curve[mi] * mf;
      let bx = -mod(turn / course.heading[n] * BW * 3 + 300 - W / 2, BW);
      for (; bx < W; bx += BW) g.drawImage(back, Math.round(bx), hor - BH + 1);

      // カメラは自分の車のうしろ。道の曲がりは車の位置を基準に計る
      const cam = me.dist - dist, b0 = Math.floor(cam / SEG), frac = cam / SEG - b0;
      const yAt = i => course.y[mod(i, n)];
      const camY = (yAt(mi) + (yAt(mi + 1) - yAt(mi)) * mf) + camH;
      const camX = me.x * ROAD * 0.86;
      let x = 0, dx = 0;
      for (let i = 0; i <= AHEAD; i++) { CX[i] = x; x += dx; dx += course.curve[mod(b0 + i, n)]; }
      const mp = dist / SEG + frac, m0 = Math.floor(mp), slope = CX[m0 + 1] - CX[m0], xm = CX[m0] + slope * (mp - m0);
      for (let i = 0; i <= AHEAD; i++) {
        const z = LZ[i] = Math.max(60, (i - frac) * SEG), k = foc / z;
        LX[i] = W / 2 + (CX[i] - xm - slope * (i - mp) - camX) * k;
        LY[i] = hor - (yAt(b0 + i) - camY) * k + bump;
      }

      // 道：手前から奥へ、まだ描いていない行だけを塗る
      let top = H;
      for (let i = 0; i < AHEAD; i++) {
        LCLIP[i] = top;
        const y1 = LY[i], y2 = LY[i + 1], yy = Math.max(0, Math.ceil(y2));
        if (yy >= top || y2 >= y1) continue;
        const idx = mod(b0 + i, n), q = Math.floor(idx / 3) % 2, k1 = foc / LZ[i], k2 = foc / LZ[i + 1];
        const ck = course.corners[course.cornerAt[idx]], clip = ck && Math.abs(idx - ck.apex) <= RaceCourse.CLIP_LEN ? ck : null,
          fog = clamp((i - 90) / (AHEAD - 95), 0, 1) ** 1.5, start = idx < 2;
        for (let y = yy; y < top; y++) {
          const t = clamp((y - y2) / (y1 - y2), 0, 1), cx = LX[i + 1] + (LX[i] - LX[i + 1]) * t, r = ROAD * (k2 + (k1 - k2) * t);
          g.fillStyle = th.ground[q]; g.fillRect(0, y, W, 1);
          if (th.sea) {
            const sx = Math.round(cx - r * 2.1);
            if (sx > 0) { g.fillStyle = th.sea[(Math.floor(idx / 2) + Math.floor(time * 2)) % 2]; g.fillRect(0, y, sx, 1); g.fillStyle = th.foam; g.fillRect(sx - r * 0.05 * (1.5 + Math.sin(time * 2 + idx * 0.3)), y, Math.max(1, r * 0.06), 1); }
          }
          const L = Math.round(cx - r), R = Math.round(cx + r), e = Math.max(1, Math.round(r * 0.07));
          g.fillStyle = th.rumble[q]; g.fillRect(L - e, y, R - L + e * 2, 1);
          g.fillStyle = th.road[q]; g.fillRect(L, y, R - L, 1);
          if (clip) {          // クリップポイントの目印（コーナーの内側）
            g.fillStyle = (idx - clip.apex) % 2 ? '#1ca8d0' : '#4ae4ff';
            g.fillRect(Math.round(cx + r * (clip.side > 0 ? 0.68 : -1)), y, Math.max(1, Math.round(r * 0.32)), 1);
          }
          if (start) { const c = r / 8; for (let j = 0; j < 16; j++) { g.fillStyle = (j + idx + (t > 0.5 ? 1 : 0)) % 2 ? '#f4f4f4' : '#1c1c24'; g.fillRect(Math.round(L + j * c), y, Math.ceil(c), 1); } }
          else if (r > 14) {
            g.fillStyle = th.line; const lw = Math.max(1, Math.round(r * 0.018));
            g.fillRect(Math.round(L + r * 0.045), y, lw, 1); g.fillRect(Math.round(R - r * 0.045) - lw, y, lw, 1);
            if (q) { g.fillRect(Math.round(cx - r / 3), y, lw, 1); g.fillRect(Math.round(cx + r / 3), y, lw, 1); }
          }
        }
        if (fog > 0) { g.globalAlpha = fog; g.fillStyle = th.far; g.fillRect(0, yy, W, top - yy); g.globalAlpha = 1; }
        top = yy;
      }

      // 物と車：奥から手前へ
      const inSeg = {};
      for (const c of S.cars) { const i = Math.floor(c.dist / SEG) - b0; if (i > 0 && i < AHEAD - 1) (inSeg[i] = inSeg[i] || []).push(c); }
      const blit = (img, sx, sy, w, h, clip) => {
        const y = sy - h, cut = Math.max(0, sy - clip);
        if (w < 1 || h < 1 || cut >= h || sx > W || sx + w < 0 || y > H) return;
        const f = 1 - cut / h;
        g.drawImage(img, 0, 0, img.width, Math.max(1, img.height * f), Math.round(sx), Math.round(y), Math.round(w), Math.max(1, Math.round(h * f)));
      };
      for (let i = AHEAD - 2; i > 0; i--) {
        const k = foc / LZ[i];
        if (LZ[i] > 400) for (const o of course.sprites[mod(b0 + i, n)]) {
          const p = prop[o.kind];
          // 車のすぐうしろまで来た大きな物は、じゃまにならないよう消す
          if (!p || LZ[i] < dist * 0.55) continue;
          const w = p.w * k, sx = LX[i] + (o.x * ROAD + p.ox) * k;
          blit(p.img, sx - w / 2, LY[i], w, p.h * k, LCLIP[i]);
        }
        const list = inSeg[i];
        if (list) for (const c of list.sort((a, b) => b.dist - a.dist)) {
          const t = c.dist / SEG - Math.floor(c.dist / SEG), z = (i + t - frac) * SEG;
          if (z < 500) continue;
          const kk = foc / z, cx = W / 2 + (((LX[i] - W / 2) / k) * (1 - t) + ((LX[i + 1] - W / 2) * LZ[i + 1] / foc) * t + c.x * ROAD) * kk;
          const sy = hor - ((yAt(b0 + i) * (1 - t) + yAt(b0 + i + 1) * t) - camY) * kk + bump;
          const w = RaceSim.CAR_W * 1.02 * ROAD * kk, mine = c === me;
          if (mine && S.crash > 0.7 && Math.floor(time * 14) % 2) continue;
          const jit = mine && c.v > 1500 && (S.offroad || Math.floor(time * 20) % 5 === 0) ? 1 : 0;
          const iw = mine ? Math.round(w) : 96;
          blit(carImage(c.color, mine && Math.abs(yaw) > 0.15 ? Math.round(clamp(c.steer * 1.2 + yaw * 4, -5, 5)) : turnOf(c), c.braking, c.turbo || (mine && S.boost > 0), iw), cx - w / 2, sy + jit, w, w * 0.64, mine ? H : LCLIP[i]);
          if (mine) emit(S, cx, sy, w, th);
        }
      }
      drawPuffs();
      if (me.turbo || S.boost) speedLines(time);
    }

    function emit(S, x, y, w, th) {
      const v = S.me.v / RaceSim.TOP, side = Math.random() < 0.5 ? -1 : 1;
      if (S.paused) return;
      if (S.drift) for (const d of [-1, 1]) {      // ドリフトの煙。加速がつくと色が変わる
        puffs.push({ x: x + d * w * 0.34 - S.drift * w * 0.06, y: y - 1, vx: -S.drift * (30 + Math.random() * 50), vy: -14 - Math.random() * 16, r: w * 0.06, life: 0.5, c: '#e4e4ec' });
        if (S.driftLevel) puffs.push({ x: x + d * w * 0.34, y: y - 2, vx: (Math.random() - 0.5) * 150 - S.drift * 40, vy: -70 * Math.random(), r: 1.4, life: 0.25, c: S.driftLevel > 1 ? '#ff9c30' : '#50c8ff' });
      }
      else if (S.offroad && v > 0.08) puffs.push({ x: x + side * w * 0.36, y, vx: side * 12 * Math.random(), vy: -25 * Math.random(), r: w * 0.05, life: 0.5, c: th.ground[0] });
      else if (S.squeal > 0.15) puffs.push({ x: x + side * w * 0.36, y, vx: -S.me.steer * 25, vy: -10, r: w * 0.05, life: 0.35, c: '#dcdce4' });
      if (S.spark) { S.spark = false; for (let i = 0; i < 14; i++) puffs.push({ x, y: y - w * 0.25, vx: (Math.random() - 0.5) * 220, vy: -120 * Math.random(), r: 1.5, life: 0.4, c: i % 2 ? '#ffe070' : '#ff8c3c' }); }
    }
    function drawPuffs() {
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i], dt = 1 / 60;
        p.life -= dt; if (p.life <= 0) { puffs.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; if (p.r > 2) p.r += 14 * dt;
        g.globalAlpha = Math.min(0.75, p.life * 2); g.fillStyle = p.c; g.fillRect(Math.round(p.x - p.r), Math.round(p.y - p.r), Math.ceil(p.r * 2), Math.ceil(p.r * 2));
      }
      g.globalAlpha = 1;
    }
    function speedLines(time) {
      const rnd = random(1 + Math.floor(time * 30));
      rnd(); g.fillStyle = 'rgba(220,244,255,0.5)';
      for (let i = 0; i < 16; i++) {
        const a = rnd() * Math.PI * 2, d = 0.6 + rnd() * 0.3;
        for (let j = 0; j < 9; j++) g.fillRect(Math.round(W / 2 + Math.cos(a) * W * (d + j * 0.012) * 0.62), Math.round(hor + Math.sin(a) * H * (d + j * 0.012) * 0.8), 2, 1);
      }
    }
    return { resize, render, clear() { puffs.length = 0; } };
  }

  // 地図。size はキャンバスの 1 辺
  function drawMap(g, size, S) {
    const pts = S.course.map, pad = size * 0.09, at = p => [pad + p[0] * (size - pad * 2), pad + p[1] * (size - pad * 2)];
    g.clearRect(0, 0, size, size);
    g.lineJoin = 'round';
    for (const [c, w] of [['rgba(10,8,24,0.8)', 0.085], ['#f4ecd8', 0.04]]) {
      g.strokeStyle = c; g.lineWidth = size * w; g.beginPath();
      for (let i = 0; i < pts.length; i += 6) { const [x, y] = at(pts[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.stroke();
    }
    const [x0, y0] = at(pts[0]); g.fillStyle = '#e8402c'; g.fillRect(x0 - size * 0.045, y0 - size * 0.015, size * 0.09, size * 0.03);
    for (const c of S.cars) {
      const [x, y] = at(pts[Math.floor(mod(c.dist, S.course.length) / SEG) % S.course.n]);
      disc(g, '#14101c', x, y, size * (c.player ? 0.06 : 0.042)); disc(g, c.color, x, y, size * (c.player ? 0.045 : 0.03));
    }
  }
  function carIcon(canvas, color) { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); drawCar(g, canvas.width, color, 1, false, false); }

  return { create, drawMap, carIcon };
})();
