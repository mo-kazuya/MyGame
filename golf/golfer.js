'use strict';
// ひだまりゴルフのゴルファー。頭の大きい 2 頭身のキャラを球や楕円で立体に組み、見る向きに合わせてドット絵にする。
// モデルの座標（ヤード）：原点は足もと。+X が顔の向き（ボールのほう）、+Y が上、+Z がねらう向き（右打ち）
window.GolferArt = (function () {
  const BALL_X = 0.95;     // 足もとからボールまで
  const HEIGHT = 2.25;     // 身長（ぼんぼんまで）
  const V = (x, y, z) => [x, y, z];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  // 向き（yaw：+Z のほうへ回る、pitch：下を向く）→ 前・上・左の 3 つの軸
  function frame(yaw, pitch, roll = 0) {
    const f = [Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)], l0 = [-Math.sin(yaw), 0, Math.cos(yaw)], u0 = cross(l0, f);
    const c = Math.cos(roll), s = Math.sin(roll);
    return [f, add(mul(u0, c), mul(l0, s)), add(mul(l0, c), mul(u0, -s))];
  }
  const at = (o, F, p) => add(o, add(mul(F[0], p[0]), add(mul(F[1], p[1]), mul(F[2], p[2]))));

  const SKIN = [255, 212, 170], CHEEK = [255, 158, 140], EYE = [44, 32, 40], WHITE = [255, 255, 255], HAIR = [122, 74, 40];
  const SHAFT = [214, 220, 228], IRON = [168, 178, 192], WOOD = [70, 60, 76], OUT = [48, 34, 40];

  // 顔：q は頭の中での位置（-1〜1。x 前、y 上、z 左）
  function faceColor(mood, blink) {
    return (q) => {
      const [x, y, z] = q, az = Math.abs(z);
      if (x < 0.02 + 0.18 * Math.max(0, y) || (y > 0.3 && x < 0.93)) {
        if (az > 0.86 && x > -0.22 && y < 0.08 && y > -0.28) return SKIN;   // 耳のあたり
        return y < -0.62 && x > -0.3 ? SKIN : HAIR;
      }
      const ez = (az - 0.4) / 0.13, ey = (y + 0.08) / 0.21;
      if (mood === 'happy') { if (Math.abs(ez) < 1.25 && Math.abs(y - (0.06 - 0.16 * ez * ez)) < 0.07) return EYE; }
      else if (mood === 'sad' || blink) { if (Math.abs(ez) < 1.2 && Math.abs(y + 0.12 + (mood === 'sad' ? 0.08 * ez : 0)) < 0.06) return EYE; }
      else if (ez * ez + ey * ey < 1) return (az - 0.36) ** 2 / 0.0035 + (y - 0.02) ** 2 / 0.006 < 1 ? WHITE : EYE;
      if (((az - 0.66) / 0.17) ** 2 + ((y + 0.36) / 0.12) ** 2 < 1) return CHEEK;
      if (mood === 'happy') { if (az < 0.17 && y < -0.32 && y > -0.56 + az * 0.9) return [214, 74, 70]; }
      else if (mood === 'sad') { if (az < 0.13 && Math.abs(y + 0.47 + z * z * 5) < 0.045) return [170, 84, 70]; }
      else if (az < 0.12 && Math.abs(y + 0.42 - z * z * 5) < 0.045) return [190, 96, 80];
      return SKIN;
    };
  }

  // ポーズから部品（楕円）を並べる
  function build(o, c) {
    const parts = [];
    const ell = (p, r, col, F) => parts.push({ p, r, col, F: F || frame(0, 0) });
    const limb = (a, b, r0, r1, col) => { const n = Math.max(2, Math.ceil(Math.hypot(...sub(b, a)) / (Math.min(r0, r1) * 0.45))); for (let i = 0; i <= n; i++) { const r = r0 + (r1 - r0) * i / n; ell(mix(a, b, i / n), [r, r, r], col); } };
    const b = clamp(o.b || 0, 0, 1.1), f = clamp(o.f || 0, 0, 1), putt = o.club === 'putter', cheer = o.mood && o.cheer;
    const t = o.t || 0, breathe = Math.sin(t * 2.4) * 0.012;
    const hop = cheer && o.mood === 'happy' ? Math.abs(Math.sin(t * 7)) * 0.3 : 0, squash = cheer && o.mood === 'happy' ? 1 - 0.1 * Math.max(0, 1 - hop / 0.08) : 1;
    const k = putt ? 0.12 : 1;
    const back = ease(0, 1, b) * k, fol = ease(0, 1, f) * k, fin = ease(0.45, 1, f) * k;
    const lean = cheer ? 0 : 0.3 * (1 - fin * 0.9);                     // 前かがみ。フィニッシュで起きる
    const yaw = cheer ? 0 : -1.05 * back + 1.35 * fol;                  // 胸の向き
    const hipYaw = cheer ? 0 : -0.45 * back + 1.15 * fol;
    const sway = cheer ? 0 : -0.05 * back + 0.13 * fol;                 // 体重の移動
    const hip = V(-0.02, 0.5 * squash + hop, sway), HF = frame(hipYaw, 0), BF = frame(yaw, lean, cheer && o.mood === 'happy' ? Math.sin(t * 7) * 0.08 : 0);
    const chest = add(hip, add(V(lean * 0.35, 0.36 * squash + breathe, 0), V(0, 0, 0)));

    // 足（ねらうほうへ体重がのると、うしろの足はつま先立ち）
    for (const s of [-1, 1]) {
      const heel = s < 0 && !cheer ? fin * 0.16 : 0, ft = V(0.03, 0.07 + heel + hop, s * 0.23), j = at(hip, HF, V(0, -0.04, s * 0.17));
      limb(j, mix(j, ft, 0.45), 0.17, 0.15, c.pants);
      limb(mix(j, ft, 0.5), add(ft, V(0, 0.05, 0)), 0.1, 0.1, SKIN);
      ell(add(ft, V(0, 0.07, 0)), [0.115, 0.06, 0.115], WHITE);
      ell(add(ft, V(0.06, 0, 0)), [0.19, 0.1, 0.13], c.shoe, frame(hipYaw * (s < 0 ? 0.7 : 0.25), heel * 3));
    }
    // 体
    ell(hip, [0.25, 0.2, 0.29], c.pants, HF);
    ell(chest, [0.27, 0.34 * squash, 0.32], (q) => (q[1] > 0.76 ? WHITE : q[1] < -0.05 && q[1] > -0.3 ? WHITE : c.shirt), BF);

    // 頭：構えではボールを見て、フィニッシュで球の行方を見る
    const neck = at(chest, BF, V(0.0, 0.3, 0));
    const hy = cheer ? (o.mood === 'sad' ? 0 : Math.sin(t * 7) * 0.12) : (o.look == null ? -0.42 : o.look) - 0.2 * back + 1.45 * fin + (putt ? 0.7 * ease(0.3, 1, f) : 0);
    const hp = cheer ? (o.mood === 'sad' ? 0.2 : -0.12) : 0.2 * (1 - ease(0.2, 0.9, f)) * (1 - (o.up || 0)) - 0.06 * ease(0.5, 1, f);
    const HD = frame(hy, hp, cheer && o.mood === 'sad' ? 0.12 : 0), head = add(neck, V(0.05 * (1 - fin), 0.4, 0));
    ell(head, [0.49, 0.47, 0.52], faceColor(o.mood, o.blink), HD);
    // うしろ髪・帽子・つば・ぼんぼん
    ell(at(head, HD, V(-0.1, -0.12, 0)), [0.44, 0.42, 0.53], (q) => (q[0] < -0.05 && q[1] > -0.72 ? HAIR : null), HD);
    ell(at(head, HD, V(-0.02, 0.07, 0)), [0.52, 0.47, 0.55], (q) => (q[1] < 0.3 ? null : q[1] < 0.45 ? c.band : c.cap), HD);
    ell(at(head, HD, V(0.42, 0.25, 0)), [0.24, 0.05, 0.36], c.band, HD);
    ell(at(head, HD, V(-0.04, 0.58, 0)), [0.13, 0.13, 0.13], c.pom, HD);

    // 腕とクラブ
    const S = [-1, 1].map((s) => at(chest, BF, V(0.03, 0.13, s * 0.28)));
    const glove = (p, col) => ell(p, [0.105, 0.105, 0.105], col);
    const arm = (a, h) => { const m = mix(a, h, 0.48); limb(a, m, 0.13, 0.12, c.shirt); limb(m, h, 0.085, 0.08, SKIN); };
    if (cheer) {
      const up = o.mood === 'happy';
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, h = up ? add(S[i], V(0.05, 0.42 + Math.sin(t * 14 + i) * 0.05, s * 0.42)) : add(S[i], V(0.12, -0.4, s * 0.05));
        arm(S[i], h); glove(h, i ? WHITE : SKIN);
      }
      return parts;
    }
    // 肩のまん中を軸に、ボールを通る斜めの面の上でふる（うしろ＝-Z へ上げ、+Z へふりぬく）
    const piv = at(chest, BF, V(0.04, 0.14, 0));
    const piv0 = V(0.15, 0.98, 0), e1 = norm(sub(V(BALL_X - 0.08, 0.05, 0), piv0)), e2 = V(0, 0, -1);
    const dir = (a) => add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a)));
    const ha = putt ? 0.42 * b - 0.5 * ease(0, 1, f) : 2.15 * ease(0, 1, b) - 2.35 * ease(0, 1, f);
    const cock = putt ? 0 : 0.95 * ease(0.1, 0.9, b) - 0.9 * ease(0.3, 1, f);
    const L = Math.hypot(...sub(V(BALL_X - 0.08, 0.05, 0), piv0)), R = 0.52;
    const hand = add(add(mix(piv0, piv, putt ? 0.3 : ease(0, 0.4, Math.max(b, f))), mul(dir(ha), R)), V(0.1 * back + 0.1 * fin, 0, 0));
    // ふりぬいたあとは、クラブを肩ごしに背中のほうへ
    const cd = norm(mix(dir(ha + cock), V(-0.85, 0.3, -0.75), putt ? 0 : ease(0.6, 1, f))), tip = add(hand, mul(cd, (L - R) * (1 + 0.3 * Math.max(back, fin) * (putt ? 0 : 1))));
    arm(S[0], hand); arm(S[1], add(hand, mul(cd, -0.07)));
    glove(hand, SKIN); glove(add(hand, mul(cd, -0.08)), WHITE);
    limb(add(hand, mul(cd, -0.16)), tip, 0.024, 0.02, o.shaft ? mix(SHAFT, o.shaft, 0.75) : SHAFT);
    // ヘッド：ドライバーは丸く大きく、アイアンはうすく、パターは横長
    const n = cross(e2, e1), toe = norm(add(mul(cd, e1[0]), mul(n, n[0]))), CF = [toe, norm(cross(e2, toe)), e2];
    parts.tip = add(tip, mul(toe, 0.05));
    const tint = (c, t) => (o.tint ? mix(c, o.tint, t) : c);
    if (o.club === 'wood') ell(add(tip, mul(toe, 0.05)), [0.15, 0.085, 0.13], tint(WOOD, 0.85), CF);
    else if (putt) ell(add(tip, V(0.03, 0, 0)), [0.13, 0.05, 0.05], tint(IRON, 0.5));
    else ell(add(tip, mul(toe, 0.06)), [0.12, 0.075, 0.045], tint(IRON, 0.7), CF);
    return parts;
  }

  // 部品を、奥行きを比べながらドットにする。view：見る向き（モデルの座標）、s：1 ヤードが何ドットか
  // 返り値の ox, oy は、anchor（モデルの点）が絵のどこに来るか
  const cv = document.createElement('canvas');
  // arc：ポーズ {b, f} の列をわたすと、それぞれのクラブの先の場所（anchor から何ドットか）を返す
  function render(o, colors, view, s, anchor, arc) {
    const parts = build(o, colors);
    const d = norm(view), r = norm(cross([0, 1, 0], d)), u = cross(d, r);
    const P = (p) => [dot(p, r) * s, -dot(p, u) * s, dot(p, d)];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const e of parts) {
      e.c = P(e.p); const m = Math.max(...e.r, 0.55 / s); e.R = m * s;
      if (m > Math.max(...e.r)) e.r = [m, m, m];                         // 細いものも 1 ドットは残す
      x0 = Math.min(x0, e.c[0] - e.R); x1 = Math.max(x1, e.c[0] + e.R); y0 = Math.min(y0, e.c[1] - e.R); y1 = Math.max(y1, e.c[1] + e.R);
    }
    const a = P(anchor);
    // 基準の点がちょうどドットの境目に来るようにそろえる（動いてもちらつかない）
    const bx = Math.round(a[0]) - a[0], by = Math.round(a[1]) - a[1];
    const X0 = Math.floor(x0 + bx) - 2, Y0 = Math.floor(y0 + by) - 2, W = Math.ceil(x1 + bx) + 2 - X0, H = Math.ceil(y1 + by) + 2 - Y0;
    const Z = new Float32Array(W * H).fill(1e9), C = new Uint8ClampedArray(W * H * 4);
    const light = norm(add(add(mul(r, -0.45), mul(u, 0.75)), mul(d, -0.6)));
    for (const e of parts) {
      const F = e.F, inv = e.r.map((q) => 1 / q);
      const D = F.map((ax, i) => dot(ax, d) * inv[i]), RX = F.map((ax, i) => dot(ax, r) * inv[i]), UX = F.map((ax, i) => dot(ax, u) * inv[i]);
      const A = dot(D, D), cx = e.c[0] + bx - X0, cy = e.c[1] + by - Y0;
      for (let y = Math.max(0, Math.floor(cy - e.R)); y <= Math.min(H - 1, cy + e.R); y++) for (let x = Math.max(0, Math.floor(cx - e.R)); x <= Math.min(W - 1, cx + e.R); x++) {
        const px = (x + 0.5 - cx) / s, py = -(y + 0.5 - cy) / s;
        const q0 = [RX[0] * px + UX[0] * py, RX[1] * px + UX[1] * py, RX[2] * px + UX[2] * py];
        const B = dot(q0, D), disc = B * B - A * (dot(q0, q0) - 1);
        if (disc < 0) continue;
        const t = (-B - Math.sqrt(disc)) / A, z = e.c[2] + t, k = y * W + x;
        if (z >= Z[k]) continue;
        const q = add(q0, mul(D, t)), col = typeof e.col === 'function' ? e.col(q) : e.col;
        if (!col) continue;
        const n = norm(add(add(mul(F[0], q[0] * inv[0]), mul(F[1], q[1] * inv[1])), mul(F[2], q[2] * inv[2])));
        const l = dot(n, light), m = col === EYE || col === CHEEK ? 1 : l > 0.78 ? 1.08 : l > 0.12 ? 1 : l > -0.3 ? 0.84 : 0.72;
        Z[k] = z; C[k * 4] = col[0] * m; C[k * 4 + 1] = col[1] * (m < 1 ? m * 0.97 : m); C[k * 4 + 2] = col[2] * (m < 1 ? m * 1.04 : m); C[k * 4 + 3] = 255;
      }
    }
    // ふちどり：外側は 1 ドット足す。体の中は、手前の部品との段差に影をつける
    const src = new Uint8ClampedArray(C);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x;
      let near = 1e9;
      if (x > 0) near = Math.min(near, Z[k - 1]); if (x < W - 1) near = Math.min(near, Z[k + 1]);
      if (y > 0) near = Math.min(near, Z[k - W]); if (y < H - 1) near = Math.min(near, Z[k + W]);
      if (!src[k * 4 + 3]) { if (near < 1e8) { C[k * 4] = OUT[0]; C[k * 4 + 1] = OUT[1]; C[k * 4 + 2] = OUT[2]; C[k * 4 + 3] = 255; } }
      else if (s > 18 && Z[k] - near > 0.16) for (let i = 0; i < 3; i++) C[k * 4 + i] = src[k * 4 + i] * 0.62;
    }
    cv.width = W; cv.height = H;
    cv.getContext('2d').putImageData(new ImageData(C, W, H), 0, 0);
    const pts = arc && arc.map((q) => { const p = P(build({ ...o, ...q }, colors).tip); return [p[0] - a[0], p[1] - a[1]]; });
    return { cv, ox: Math.round(a[0]) - X0, oy: Math.round(a[1]) - Y0, arc: pts };
  }
  return { render, BALL_X, HEIGHT };
})();
