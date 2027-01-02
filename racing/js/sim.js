'use strict';
// レースの計算（車の動き・ライバル・接触・順位）。画面や音には触らないので、Node でも動かせる（tools/test.js）。
const RaceSim = (function () {
  const C = typeof RaceCourse !== 'undefined' ? RaceCourse : require('./course.js');
  const { SEG } = C;
  const TOP = 12000;            // 基準の最高速度（1 秒に進む距離）
  const KMH = 280 / TOP;        // 表示用の時速にする係数
  const CAR_W = 0.32, CAR_L = 620;   // 車の幅（道の半分を 1 とする）と長さ
  const DRIFT = 0.36;           // カーブで外へ流される強さ
  const BRAKE = TOP / 1.2;
  const EDGE = 1.75;            // これより外へは出られない

  const CARS = {
    balance: { name: 'バランス', desc: 'くせがなく、あつかいやすい', top: 1, acc: 1, grip: 1, color: '#e8402c' },
    speed: { name: 'スピード', desc: '最高速度が高いが、カーブで流されやすい', top: 1.055, acc: 0.95, grip: 0.955, color: '#2f6fe0' },
    grip: { name: 'グリップ', desc: 'カーブと立ち上がりに強いが、直線はおそめ', top: 0.965, acc: 1.15, grip: 1.05, color: '#f0b41e' },
  };
  // top: ライバルの最高速度  corner: カーブの速さ  band: 差が開いたときに速さを加減する大きさ
  const LEVELS = {
    easy: { name: 'やさしい', top: 0.86, corner: 0.84, band: 0.05 },
    normal: { name: 'ふつう', top: 0.935, corner: 0.93, band: 0.04 },
    hard: { name: 'むずかしい', top: 0.98, corner: 0.98, band: 0.025 },
  };
  const RIVALS = [
    { name: 'ハヤテ', color: '#f2f2f2', skill: 1.02 },
    { name: 'ミナト', color: '#22b0a8', skill: 1.01 },
    { name: 'カエデ', color: '#e07818', skill: 1 },
    { name: 'ライト', color: '#8a4ad0', skill: 0.985 },
    { name: 'スバル', color: '#3aa040', skill: 0.97 },
    { name: 'アオイ', color: '#e070b0', skill: 0.955 },
    { name: 'ツムギ', color: '#7a8494', skill: 0.94 },
  ];
  const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

  // よい走りでたまるターボの量（ゲージ全体を 1 とする）
  // ドリフト。曲がりながらブレーキをちょんと押すと始まり、ハンドルを戻すと終わる
  //   tap: この秒数より短く押したときだけ始まる
  //   top: 滑っているあいだの最高速度  slide: 外へ流される強さ（小さいほど曲がれる）  gauge: 1 秒にたまるターボ
  //   steps: この秒数をこえて滑ると boost 秒の加速がつく
  const SKID = { tap: 0.28, top: 0.82, slide: 0.76, gauge: 0.13, steps: [0.5, 1.1], boost: [0.45, 0.9] };
  const SOFT = /^(gate|clip|pole)/;     // ぶつかっても止まらない物
  const BONUS = { perfect: 0.2, clip: 0.12, corner: 0.08, combo: 0.03, comboMax: 4 };

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mod = (a, n) => ((a % n) + n) % n;
  const toward = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);

  // そのカーブを曲がりきれる速さ（TOP に対する割合）をもとに、手前からのブレーキも考えた速さの目安
  function speedPlan(course, grip) {
    const n = course.n;
    const v = course.curve.map(c => Math.min(TOP * 1.3, TOP * Math.sqrt(grip * 0.9 / (DRIFT * Math.max(0.01, Math.abs(c))))));
    for (let i = 2 * n - 1; i >= 0; i--) {
      const next = v[(i + 1) % n];
      v[i % n] = Math.min(v[i % n], Math.sqrt(next * next + 2 * BRAKE * 0.6 * SEG));
    }
    return v;
  }

  // mode: 'race' | 'time'（タイムアタックはライバルなし）
  function create({ course, laps = 3, car = 'balance', level = 'normal', mode = 'race', auto = false }) {
    const spec = CARS[car], lv = LEVELS[level];
    const plan = speedPlan(course, 1), myPlan = speedPlan(course, spec.grip);
    const cars = [];
    const add = (o, slot) => cars.push(Object.assign({
      dist: -(slot + 1) * 700 - 200, x: slot % 2 ? 0.45 : -0.45, v: 0, steer: 0, lane: 0,
      braking: false, turbo: false, finish: 0, lap: 0, lapStart: 0,
    }, o));
    if (mode === 'race') RIVALS.forEach((r, i) => add({ id: i + 1, name: r.name, color: r.color, skill: r.skill, lane: (i % 3 - 1) * 0.55 }, i));
    add({ id: 0, name: 'あなた', color: spec.color, player: true }, mode === 'race' ? RIVALS.length : 0);
    const me = cars[cars.length - 1];
    const S = {
      course, laps, mode, cars, me, auto, time: 0, gauge: mode === 'time' ? 1 : 0.5,
      draft: false, squeal: 0, offroad: false, crash: 0, touched: 0, combo: 0, clips: 0, drift: 0, driftTime: 0, driftLevel: 0, boost: 0, lapTimes: [], events: [],
    };
    const goal = laps * course.length;
    const ev = (type, data) => S.events.push(Object.assign({ type }, data));
    const at = d => Math.floor(mod(d, course.length) / SEG) % course.n;

    // 坂：上りはおそく、下りは速くなる（最高速度にかける割合）
    const hill = i => 1 - clamp((course.y[(i + 2) % course.n] - course.y[i]) / (2 * SEG), -0.25, 0.25) * 0.3;

    let slack = 0, held = 0;
    function endDrift(good) {
      if (!S.drift) return;
      if (good && S.driftLevel) { S.boost = SKID.boost[S.driftLevel - 1]; ev('drift', { level: S.driftLevel, time: S.driftTime }); }
      S.drift = 0; S.driftTime = 0; S.driftLevel = 0;
    }
    function updateDrift(input, curve, dt) {
      // ブレーキを短く押して離すとドリフト。長く押したときは、ふつうの減速
      const tapped = !input.brake && held > 0 && held < SKID.tap && !input.noDrift;
      held = input.brake ? held + dt : 0;
      S.boost = Math.max(0, S.boost - dt);
      if (!S.drift) {
        if (tapped && Math.abs(me.steer) > 0.4 && me.v > TOP * 0.45 && !S.offroad && !S.crash) { S.drift = Math.sign(me.steer); slack = 0; ev('slide'); }
        return;
      }
      slack = me.steer * S.drift < 0.1 ? slack + dt : 0;       // 少しのあいだなら、逆に切って向きを整えられる
      if (S.offroad || S.crash || me.v < TOP * 0.3 || held > 0.45) endDrift(false);   // 踏みつづけたら、ふつうのブレーキに戻る
      else if (slack > 0.22) endDrift(true);
      else if (curve * S.drift > 1.2) {                        // まっすぐな道で滑っても、ごほうびはない
        S.driftTime += dt; S.gauge = Math.min(1, S.gauge + SKID.gauge * dt);
        S.driftLevel = SKID.steps.filter(t => S.driftTime > t).length;
      }
    }

    function drivePlayer(input, dt) {
      const c = me, i = at(c.dist), curve = course.curve[i];
      if (S.auto || c.finish) input = autopilot();
      const top = TOP * spec.top;

      // 前の車のすぐ後ろ（スリップストリーム）ではターボがたまり、少し速くなる
      S.draft = false;
      if (c.v > TOP * 0.5) for (const o of cars) {
        const d = o.dist - c.dist;
        if (o !== c && d > CAR_L * 0.8 && d < 3600 && Math.abs(o.x - c.x) < 0.26) S.draft = true;
      }
      S.gauge = clamp(S.gauge + dt * (S.draft ? 0.3 : 0.035), 0, 1);
      if (input.turbo && !c.turbo && S.gauge > 0.12 && !S.crash) { c.turbo = true; ev('turbo'); }
      if (c.turbo) {
        S.gauge -= dt * 0.4;
        if (S.gauge <= 0 || !input.turbo || input.brake) { c.turbo = false; S.gauge = Math.max(0, S.gauge); }
      }

      // 速さ
      S.offroad = Math.abs(c.x) > 1.02;
      let max = top * hill(i) * (c.turbo ? 1.14 : 1) * (S.draft ? 1.03 : 1);
      if (S.boost) max *= 1.1;
      if (S.drift) max = Math.min(max, TOP * SKID.top * hill(i) * (c.turbo ? 1.06 : 1));
      if (S.offroad) max *= 0.22;
      c.braking = !!input.brake;
      if (input.brake) c.v -= BRAKE * (S.drift ? 0.6 : 1) * dt;
      else if (c.v > max) c.v = Math.max(max, c.v - (S.offroad ? TOP * 1.1 : S.drift ? TOP * 0.3 : TOP * 0.12) * dt);
      else if (input.gas && S.crash < 0.7) c.v = Math.min(max, c.v + TOP / 2.3 * spec.acc * (c.turbo || S.boost ? 1.5 : 1) * Math.max(0.06, 1.05 - c.v / max) * dt);
      else c.v -= TOP / 6 * dt;
      c.v = Math.max(0, c.v);

      // 横の動き。速いほどカーブの外へ流される
      const s = c.v / TOP;
      c.steer = toward(c.steer, (input.right ? 1 : 0) - (input.left ? 1 : 0), dt * 7);
      if (input.aim !== undefined) c.steer = input.aim;
      updateDrift(input, curve, dt);
      const pull = s * s * curve * DRIFT / spec.grip;
      // ドリフト中は内側へ巻きこむ。ハンドルは滑る向きの調整になる（切ると小回り、戻すと大回り）
      if (S.drift) c.x += dt * 2 * s * (S.drift * 0.55 + c.steer * 0.55 - pull * SKID.slide);
      else c.x += dt * 2 * s * (c.steer - pull);
      const load = Math.abs(pull) * (c.steer * curve > 0 ? 1 : 0.4);
      S.squeal = S.offroad || s < 0.25 ? 0 : clamp((load - 0.8) * 3, 0, 1) || (input.brake && s > 0.5 ? 0.5 : 0);
      if (S.drift) S.squeal = 1;
      else if (load > 0.9 && !S.offroad) c.v -= TOP * 0.1 * (load - 0.9) * dt * 4;   // すべると少し失速
      if (Math.abs(c.x) > EDGE) { c.x = clamp(c.x, -EDGE, EDGE); c.v -= c.v * dt; }
      S.crash = Math.max(0, S.crash - dt);
    }

    // よい走りの判定。クリップポイントを通る・速くきれいに曲がりきると、ターボがたまる
    let turn = { k: -1 };
    function bonus(kind, gain) { S.gauge = clamp(S.gauge + gain, 0, 1); ev('bonus', { kind, gain, combo: S.combo }); }
    function judge() {
      const i = at(me.dist), k = course.cornerAt[i], v = me.v / TOP;
      if (k !== turn.k) {
        if (turn.k >= 0 && turn.clean && course.corners[turn.k].curve > 2.9 && turn.sum > turn.want * 0.93) bonus('corner', BONUS.corner);
        turn = { k, clean: true, sum: 0, want: 0, near: 9, done: false };
      }
      if (k < 0) return;
      const c = course.corners[k];
      if (S.offroad || S.crash) turn.clean = false;
      turn.sum += me.v; turn.want += Math.min(TOP * spec.top, myPlan[i]);
      if (Math.abs(i - c.apex) <= C.CLIP_LEN && !S.offroad && v > 0.45) turn.near = Math.min(turn.near, Math.abs(me.x - c.x));
      if (i > c.apex + C.CLIP_LEN && !turn.done) {
        turn.done = true;
        if (turn.near > 0.22) { S.combo = 0; return; }
        S.combo++; S.clips++;
        const perfect = turn.near < 0.09;
        bonus(perfect ? 'perfect' : 'clip', (perfect ? BONUS.perfect : BONUS.clip) + BONUS.combo * Math.min(BONUS.comboMax, S.combo - 1));
      }
    }

    // 自動運転（タイトル画面のデモ、ゴールのあと、動作テスト）
    function autopilot() {
      const i = at(me.dist), curve = course.curve[i];
      let goalX = clamp(curve * 0.12, -0.5, 0.5);
      const ck = course.corners[course.cornerAt[(i + Math.floor(me.v / SEG * 0.5)) % course.n]];
      if (ck) goalX = i <= ck.apex + C.CLIP_LEN ? ck.x : ck.side * 0.2;   // クリップをねらう
      for (const o of cars) {   // 前のおそい車をよける
        const d = o.dist - me.dist;
        if (o !== me && d > 0 && d < 3500 && o.v < me.v + 300 && Math.abs(o.x - goalX) < 0.42) goalX = o.x > 0 ? o.x - 0.5 : o.x + 0.5;
      }
      const s = me.v / TOP, want = Math.min(me.finish ? TOP * 0.7 : 1e9, myPlan[i]);
      const aim = clamp((goalX - me.x) * 3 + s * s * curve * DRIFT / spec.grip, -1, 1);
      return { noDrift: true, gas: me.v < want, brake: me.v > want * 1.03, aim, turbo: !me.finish && Math.abs(curve) < 1 && S.gauge > (me.turbo ? 0 : 0.6) };
    }

    function driveRival(c, dt) {
      const i = at(c.dist), curve = course.curve[i];
      const gap = clamp((c.dist - me.dist) / (SEG * 250), -1, 1);
      const k = c.skill * (1 - gap * lv.band);
      let want = Math.min(TOP * lv.top * k * hill(i), plan[i] * lv.corner / 0.95 * k);
      let goalX = clamp(c.lane + curve * 0.08, -0.72, 0.72);
      if (c.finish) want = Math.min(want, TOP * 0.6);
      for (const o of cars) {
        if (o === c) continue;
        const d = o.dist - c.dist;
        // 真横に並んだ車のほうへは寄らない
        if (Math.abs(d) < CAR_L * 1.4 && Math.abs(o.x - c.x) < 0.46 && (goalX - c.x) * (o.x - c.x) > 0) { goalX = c.x - Math.sign(o.x - c.x) * 0.1; continue; }
        if (d <= 0 || d > 2600) continue;
        if (Math.abs(o.x - c.x) < 0.4 && o.v < c.v + 200) {
          goalX = o.x > 0 ? o.x - 0.5 : o.x + 0.5;                // 空いている側へ
          if (d < 1300) want = Math.min(want, o.v * 0.985);       // 近すぎたら合わせる
        }
      }
      goalX = clamp(goalX, -0.8, 0.8);                            // 道からは出ない
      c.braking = c.v > want + 250;
      c.v = c.braking ? Math.max(want, c.v - BRAKE * 0.8 * dt) : Math.min(Math.max(want, c.v - 800 * dt), c.v + TOP / 2.5 * Math.max(0.08, 1.05 - c.v / TOP) * dt);
      const px = c.x;
      c.x = toward(c.x, goalX, dt * 0.7 * Math.min(1, c.v / 5000));
      c.steer = toward(c.steer, clamp((c.x - px) / dt * 1.2 + curve * 0.16, -1, 1), dt * 5);
    }

    // 車どうしの接触
    function contacts() {
      for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
        let f = cars[a], r = cars[b];
        if (f.dist < r.dist) [f, r] = [r, f];
        const d = f.dist - r.dist, dx = f.x - r.x;
        if (d >= CAR_L || Math.abs(dx) >= CAR_W) continue;
        const mine = f === me || r === me;
        if (mine) { turn.clean = false; endDrift(false); }
        if (d > CAR_L * 0.55) {             // 追突
          const hit = r.v - f.v;
          if (hit > 0) {
            f.v += hit * 0.3; r.v = f.v * 0.9;
            if (mine && hit > 400) ev('bump', { power: clamp(hit / 4000, 0.2, 1) });
            if (r === me) me.turbo = false;
          }
          r.dist = f.dist - CAR_L;
        } else {                            // 横からの接触
          const push = (CAR_W - Math.abs(dx)) / 2 + 0.005, dir = dx >= 0 ? 1 : -1;
          f.x += dir * push; r.x -= dir * push;
          if (mine && S.time > S.touched) { ev('bump', { power: 0.25 }); me.v *= 0.97; S.touched = S.time + 0.4; }
        }
      }
    }

    // 道ばたの物への衝突
    function hitRoadside(from, to) {
      if (S.crash || Math.abs(me.x) < 1) return;
      for (let i = Math.floor(from / SEG); i <= Math.floor(to / SEG); i++) {
        for (const o of course.sprites[mod(i, course.n)]) {
          if (SOFT.test(o.kind) || Math.abs(o.x - me.x) > 0.3) continue;
          ev('crash');
          me.v = Math.min(me.v, TOP * 0.05); me.turbo = false; S.crash = 1.6;
          endDrift(false); S.boost = 0;
          me.x = Math.sign(me.x) * 0.95;
          return;
        }
      }
    }

    S.order = () => cars.slice().sort((p, q) => (p.finish || 1e9) - (q.finish || 1e9) || q.dist - p.dist);
    S.rank = () => S.order().indexOf(me) + 1;
    S.step = (input, dt) => {
      S.time += dt;
      const before = cars.map(c => c.dist);
      for (const c of cars) c.player ? drivePlayer(input, dt) : driveRival(c, dt);
      for (const c of cars) c.dist += c.v * dt;
      if (!me.finish) hitRoadside(before[cars.length - 1], me.dist);
      contacts();
      if (!me.finish) judge();
      cars.forEach((c, i) => {
        const lap = Math.floor(c.dist / course.length) + 1;      // スタート前は 0
        if (lap <= c.lap || c.finish) return;
        // 線を越えた瞬間の時刻（1 コマの中の位置まで計算する）
        const line = (lap - 1) * course.length;
        const t = S.time - dt * clamp((c.dist - line) / Math.max(1, c.dist - before[i]), 0, 1);
        if (c === me && lap > 1) { S.lapTimes.push(t - c.lapStart); }
        c.lap = lap; c.lapStart = lap === 1 ? 0 : t;             // 1 周目はスタートの合図から計る
        if (c.dist >= goal) { c.finish = t; c.lap = laps; }
        if (c === me && c.finish) { endDrift(false); S.boost = 0; }
        if (c === me) ev(c.finish ? 'goal' : 'lap', { lap: c.lap, time: S.lapTimes[S.lapTimes.length - 1] });
      });
    };
    // 結果。まだ走っている車のタイムは、残りの距離から見積もる
    S.result = () => S.order().map((c, i) => ({
      id: c.id, name: c.name, color: c.color, player: !!c.player, pos: i + 1, points: POINTS[i],
      time: c.finish || S.time + (goal - c.dist) / (TOP * lv.top * 0.88),
    }));
    return S;
  }
  return { TOP, KMH, DRIFT, SKID, CAR_W, CARS, LEVELS, RIVALS, POINTS, create };
})();
if (typeof module !== 'undefined') module.exports = RaceSim;
