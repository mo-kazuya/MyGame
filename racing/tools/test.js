#!/usr/bin/env node
// 画面なしでレースを最後まで走らせ、こわれていないか・難しさがちょうどよいかを調べる。
//   node racing/tools/test.js
'use strict';
const assert = require('assert');
const C = require('../js/course.js');
const Sim = require('../js/sim.js');

const DT = 1 / 60;
function race(opt, drive) {
  const s = Sim.create(opt);
  let crash = 0, bump = 0, slide = 0, boost = 0; const bonus = { perfect: 0, clip: 0, corner: 0 };
  for (let i = 0; i < 60 * 600 && !s.me.finish; i++) {
    s.step(drive ? drive(s) : {}, DT);
    for (const e of s.events.splice(0)) { if (e.type === 'crash') crash++; if (e.type === 'bump') bump++; if (e.type === 'slide') slide++; if (e.type === 'drift') boost++; if (e.type === 'bonus') bonus[e.kind]++; }
    assert(s.gauge >= 0 && s.gauge <= 1, 'ターボの量がおかしい');
    for (const c of s.cars) assert(Number.isFinite(c.dist + c.x + c.v) && c.v >= 0, '車の状態がおかしい');
  }
  return { s, crash, bump, slide, boost, bonus };
}

for (const def of C.COURSES) {
  const course = C.build(def);
  assert.strictEqual(def.parts.reduce((a, p) => a + p[2], 0), 0, `${def.name}: 高低差の合計が 0 でない`);
  console.log(`${def.name}  ${course.n} セグメント  コーナー ${course.corners.length}`);
  assert(course.corners.every(k => k.start < k.apex && k.apex < k.end && course.curve[k.apex] * k.side > 1.9), 'クリップの位置がおかしい');
  for (const car of Object.keys(Sim.CARS)) {
    const t = race({ course, car, mode: 'time', auto: true });
    assert(t.s.clips > course.corners.length * 1.5, `${def.name}: クリップを通れていない`);
    assert(t.s.me.finish, `${def.name}: 完走できない`);
    assert.strictEqual(t.s.lapTimes.length, 3);
    assert(Math.abs(t.s.lapTimes.reduce((a, b) => a + b) - t.s.me.finish) < 0.001, 'ラップの合計がゴールタイムと合わない');
    const pos = Object.keys(Sim.LEVELS).map(level => {
      const r = race({ course, car, level, auto: true });
      const res = r.s.result();
      assert(r.s.me.finish && res.length === 8 && res.every((a, i) => !i || a.time >= res[i - 1].time), '結果の順番がおかしい');
      const best = res.filter(a => !a.player).map(a => a.time);
      return `${level} ${r.s.rank()}位(ライバル ${best[0].toFixed(0)}〜${best[6].toFixed(0)}秒 接触${r.bump})`;
    });
    console.log(`  ${car.padEnd(8)} ${t.s.me.finish.toFixed(1)}秒  ベストラップ ${Math.min(...t.s.lapTimes).toFixed(1)}  衝突${t.crash} 良い走り${Object.values(t.bonus).join('/')}  ${pos.join('  ')}`);
  }
  // ブレーキを使わず中央をねらって全開で走る人・すこし雑にブレーキを踏む人
  const keys = (s, goal = 0) => ({ gas: true, left: s.me.x > goal + 0.12, right: s.me.x < goal - 0.12 });
  const wild = race({ course, mode: 'race', level: 'normal' }, s => keys(s));
  const plain = race({ course, mode: 'race', level: 'normal' }, s => {
    const i = Math.floor(((s.me.dist + s.me.v * 0.5) % course.length + course.length) % course.length / C.SEG) % course.n;
    return Object.assign(keys(s, course.curve[i] * 0.08), { brake: (s.me.v / Sim.TOP) ** 2 > 2.9 / Math.abs(course.curve[i] || 0.1), turbo: Math.abs(course.curve[i]) < 1 && s.gauge > 0.5 });
  });
  // 印をねらって走る人が、きついカーブ（4 以上）・全部のカーブでドリフトしたとき、しないとき
  const ace = min => { let last = -9; return s => {
    const i = Math.floor(((s.me.dist % course.length) + course.length) % course.length / C.SEG) % course.n, v = s.me.v / Sim.TOP, curve = course.curve[i];
    const ahead = course.cornerAt[(i + Math.floor(v * 30)) % course.n], k = course.corners[ahead], pull = v * v * curve * Sim.DRIFT;
    const use = k && k.curve >= min, goal = k ? k.x * (i > k.apex ? 0.2 : 0.8) : 0;
    let aim = (goal - s.me.x) * 3 + pull;
    if (s.drift) aim = ((goal - s.me.x) * 3 + pull * Sim.SKID.slide - s.drift * 0.55) / 0.55;
    if (s.drift && (!k || i > k.end - 22)) aim = 0;
    let limit = 9;                         // これから先のカーブを曲がれる速さ
    for (let j = 0; j < 26; j++) limit = Math.min(limit, Math.sqrt((use ? 1.2 : 0.92) / (Sim.DRIFT * Math.max(0.05, Math.abs(course.curve[(i + j) % course.n])))) + j * 0.012);
    const tap = use && !s.drift && i < k.end - 40 && Math.abs(curve) > 2 && Math.abs(s.me.steer) > 0.45 && s.time - last > 0.5 && !!(last = s.time);
    return { gas: true, aim: Math.max(-1, Math.min(1, aim)), brake: tap || (v > limit && !s.drift && Math.abs(curve) < 2) || (!use && v > limit), noDrift: !use };
  }; };
  const tries = [99, 4, 2].map(m => race({ course, mode: 'time' }, ace(m)));
  console.log(`  ドリフト: なし ${tries.map(r => `${r.s.me.finish.toFixed(1)}秒(${r.slide}回 加速${r.boost} 衝突${r.crash})`).join('  きつい所だけ ').replace(/きつい所だけ ([^ ]+ [^ ]+ [^ ]+)$/, '全部 $1')}`);
  assert(tries[1].boost >= 3, 'ドリフトの加速がつかない');
  for (const [n, r] of [['全開', wild], ['ふつうの人', plain]]) console.log(`  ${n}: normal ${r.s.rank()}位 ${r.s.me.finish.toFixed(1)}秒 衝突${r.crash} 接触${r.bump} 良い走り${Object.values(r.bonus).join('/')}`);
}
console.log('OK');
