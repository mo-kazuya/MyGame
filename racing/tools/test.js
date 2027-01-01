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
  let crash = 0, bump = 0;
  for (let i = 0; i < 60 * 600 && !s.me.finish; i++) {
    s.step(drive ? drive(s) : {}, DT);
    for (const e of s.events.splice(0)) { if (e.type === 'crash') crash++; if (e.type === 'bump') bump++; }
    for (const c of s.cars) assert(Number.isFinite(c.dist + c.x + c.v) && c.v >= 0, '車の状態がおかしい');
  }
  return { s, crash, bump };
}

for (const def of C.COURSES) {
  const course = C.build(def);
  assert.strictEqual(def.parts.reduce((a, p) => a + p[2], 0), 0, `${def.name}: 高低差の合計が 0 でない`);
  console.log(`${def.name}  ${course.n} セグメント`);
  for (const car of Object.keys(Sim.CARS)) {
    const t = race({ course, car, mode: 'time', auto: true });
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
    console.log(`  ${car.padEnd(8)} ${t.s.me.finish.toFixed(1)}秒  ベストラップ ${Math.min(...t.s.lapTimes).toFixed(1)}  衝突${t.crash}  ${pos.join('  ')}`);
  }
  // ブレーキを使わず中央をねらって全開で走る人・すこし雑にブレーキを踏む人
  const keys = (s, goal = 0) => ({ gas: true, left: s.me.x > goal + 0.12, right: s.me.x < goal - 0.12 });
  const wild = race({ course, mode: 'race', level: 'normal' }, s => keys(s));
  const plain = race({ course, mode: 'race', level: 'normal' }, s => {
    const i = Math.floor(((s.me.dist + s.me.v * 0.5) % course.length + course.length) % course.length / C.SEG) % course.n;
    return Object.assign(keys(s, course.curve[i] * 0.08), { brake: (s.me.v / Sim.TOP) ** 2 > 2.9 / Math.abs(course.curve[i] || 0.1), turbo: Math.abs(course.curve[i]) < 1 && s.gauge > 0.5 });
  });
  for (const [n, r] of [['全開', wild], ['ふつうの人', plain]]) console.log(`  ${n}: normal ${r.s.rank()}位 ${r.s.me.finish.toFixed(1)}秒 衝突${r.crash} 接触${r.bump}`);
}
console.log('OK');
