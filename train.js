// Trains the 100/250/500-parameter tank policy with a cross-entropy evolution strategy.
// Opponents: scripted human-like bots with random skill + past champions (self-play).
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const S = require('./sim.js');
const C = S.C;
const EP_TICKS = 25 * 60;

// ---- scripted opponent -----------------------------------------------------
function makeScripted(rand, kind) {
  const x = new Float64Array(C.NI), info = {}, act = { thr: 0, turn: 0, aim: 0, fire: false, shield: false };
  const rusher = kind === 'rusher', expert = kind === 'expert' || rusher, skill = expert ? 1 : 1 - Math.pow(rand(), 2), playerLike = expert || rand() < 0.8, shThr = 0.45 + rand() * 0.4, shUse = expert || rand() < 0.9;
  const pref = rusher ? 70 : 140 + rand() * 280, dodge = kind === 'turret' ? 0 : playerLike ? skill : rand() * skill;
  const noiseAmp = playerLike ? 0 : 0.02 + (1 - skill) * 0.16, fireErr = playerLike ? 0.12 : 0.08 + rand() * 0.12;
  let strafe = rand() < 0.5 ? 1 : -1, strafeT = 0, noise = 0, noiseT = 0, detour = 0, detourT = 0;
  return {
    act(g, i) {
      const t = g.tanks[i];
      S.observe(g, i, x, info);
      strafeT -= C.DT; noiseT -= C.DT; detourT -= C.DT;
      if (strafeT <= 0) { strafe = -strafe; strafeT = 0.5 + rand() * 2; }
      if (noiseT <= 0) { noise = (rand() - 0.5) * 2 * noiseAmp; noiseT = 0.25; }
      let want = null;
      if (kind !== 'turret') {
        if (info.bu > 0.25 && rand() < dodge + 0.5 * dodge) want = info.ba + (info.bside > 0 ? 1 : -1) * Math.PI / 2;
        else if (!info.see) {
          if (detourT <= 0 && x[8] > 0.5) { detour = (x[9] > x[10] ? -1 : 1) * 1.3; detourT = 0.7; }
          want = info.bear + (detourT > 0 ? detour : 0);
        } else if (info.dist > pref + 60) want = info.bear + strafe * 0.6;
        else if (info.dist < pref - 60) want = info.bear + Math.PI - strafe * 0.6;
        else want = info.bear + strafe * Math.PI / 2;
        if (x[8] > 0.7 && detourT <= 0 && info.see) { strafe = -strafe; strafeT = 1; }
      }
      if (want === null) { act.thr = 0; act.turn = 0; } else S.driveToward(t, want, act);
      S.aimToward(t, info.aimAng + noise, act);
      act.fire = info.see && Math.abs(info.aimErr + noise) < fireErr;
      act.shield = shUse && (info.bu > shThr || (rusher && info.dist < 260 && x[12] < 0));
      return act;
    }
  };
}

// ---- one episode -----------------------------------------------------------
// sc: {seed, map, slots:[spawn per tank], opp:[{kind:'turret'|'script'|'hof', hof:index}]}. Tank 0 is the learner.
function episode(params, sc, hof) {
  const rand = S.rng(sc.seed);
  const g = S.newGame(sc.map, sc.slots, rand);
  const me = S.makePolicy(params);
  const opps = sc.opp.map((o) => o.kind === 'hof' ? S.makePolicy(hof[o.hof]) : makeScripted(rand, o.kind));
  const acts = new Array(g.tanks.length);
  let aimTicks = 0, moved = 0, n = 0;
  const A = g.tanks[0];
  while (n < EP_TICKS && A.hp > 0 && S.alive(g) > 1) {
    acts[0] = me.act(g, 0);
    for (let k = 0; k < opps.length; k++) acts[k + 1] = opps[k].act(g, k + 1);
    if (me.x[4] > 0 && Math.abs(me.x[2]) < 0.04) aimTicks++;
    S.step(g, acts);
    moved += Math.abs(A.vx) + Math.abs(A.vy) > 40 ? 1 : 0;
    n++;
  }
  const won = A.hp > 0 && S.alive(g) === 1;
  let f = (A.hits - (C.HP - A.hp)) / C.HP;
  if (won) f += 0.5 + 0.3 * (1 - n / EP_TICKS);
  else if (A.hp <= 0) f -= 0.5;
  f += 0.15 * aimTicks / n + 0.05 * moved / n;
  // discourage spraying: accuracy term
  if (A.shots > 0) f += 0.1 * A.hits / A.shots;
  return { f, win: won ? 1 : 0, lose: A.hp <= 0 ? 1 : 0 };
}
function evaluate(params, scs, hof) {
  let f = 0, w = 0, l = 0;
  for (const sc of scs) { const r = episode(params, sc, hof); f += r.f; w += r.win; l += r.lose; }
  return { f: f / scs.length, win: w / scs.length, lose: l / scs.length };
}

if (!isMainThread) {
  parentPort.on('message', (m) => {
    const out = m.pop.map((p) => evaluate(p, m.scs, m.hof));
    parentPort.postMessage(out);
  });
} else {
  const GENS = +process.argv[2] || 250, H = +process.argv[3] || 20, NP = 25 * H, WARM = process.argv[4] && process.argv[4] !== '-' ? process.argv[4] : null, OUT = process.argv[5] || 'ckpts.json', POP = 120, ELITE = 24, EPS = 12, NW = 4;
  const rand = S.rng(20261216);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const workers = Array.from({ length: NW }, () => new Worker(__filename));
  const runAll = (pop, scs, hof) => Promise.all(workers.map((w, wi) => new Promise((res) => {
    const slice = pop.filter((_, i) => i % NW === wi);
    w.once('message', res);
    w.postMessage({ pop: slice, scs, hof });
  }))).then((parts) => pop.map((_, i) => parts[i % NW][Math.floor(i / NW)]));

  const mkScs = (n, hofLen, r, allow3) => Array.from({ length: n }, () => {
    const three = allow3 && r() < 0.35;
    const mkOpp = () => { const u = r(); return { kind: u < 0.05 ? 'turret' : u < 0.25 ? 'expert' : u < 0.42 ? 'rusher' : (hofLen > 0 && u > (H >= 40 ? 0.45 : 0.6) ? 'hof' : 'script'), hof: Math.floor(r() * hofLen) }; };
    let slots;
    if (three) { slots = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; } }
    else { const u = r(); slots = u < 0.35 ? [0, 1] : u < 0.7 ? [1, 0] : [[0, 2], [2, 0], [1, 2], [2, 1]][Math.floor(r() * 4)]; if (!allow3) slots = u < 0.5 ? [0, 1] : [1, 0]; }
    return { seed: Math.floor(r() * 4e9), map: Math.floor(r() * S.MAPS.length), slots, opp: three ? [mkOpp(), mkOpp()] : [mkOpp()] };
  });
  const benchR = S.rng(777);
  const bench = mkScs(40, 0, benchR, false);

  (async () => {
    // usage: node train.js GENS HIDDEN [WARM_FILE|-] [OUT_FILE]. A warm file's best late snapshot is widened to HIDDEN neurons.
    let mean = new Float64Array(NP), GEN0 = 0;
    const hof = [];
    if (WARM) {
      const old = JSON.parse(fs.readFileSync(path.join(__dirname, WARM))), last = old[old.length - 1], span = last.gen - old[0].gen;
      const ob = old.reduce((a, c) => (c.gen - old[0].gen > span * 0.8 && c.f > a.f ? c : a), last);
      GEN0 = last.gen; mean = Float64Array.from(S.widen(ob.p, H)); hof.push(Array.from(mean));
    }
    let sigma = new Float64Array(NP).fill(WARM ? 0.1 : 0.7);
    const ckpts = [], t0 = Date.now();
    for (let gen = 0; gen <= GENS; gen++) {
      const b = (await runAll([Array.from(mean)], bench, []))[0];
      ckpts.push({ gen: GEN0 + gen, f: +b.f.toFixed(4), win: b.win, lose: b.lose, p: Array.from(mean, (v) => +v.toFixed(4)) });
      if (gen % 10 === 0) console.log(`gen ${gen} bench f=${b.f.toFixed(3)} win=${b.win.toFixed(2)} lose=${b.lose.toFixed(2)} sigma=${(sigma.reduce((a, c) => a + c, 0) / NP).toFixed(3)} t=${((Date.now() - t0) / 1000).toFixed(0)}s`);
      if (gen === GENS) break;
      if (gen > 0 && gen % 15 === 0) { hof.push(Array.from(mean)); if (hof.length > 8) hof.splice((WARM ? 1 : 0) + Math.floor(rand() * 4), 1); }
      const scs = mkScs(EPS, hof.length, rand, true);
      const pop = [];
      for (let i = 0; i < POP; i++) {
        const p = new Array(NP);
        for (let j = 0; j < NP; j++) p[j] = mean[j] + sigma[j] * gauss();
        pop.push(p);
      }
      const res = await runAll(pop, scs, hof);
      const idx = res.map((r, i) => i).sort((a, b2) => res[b2].f - res[a].f).slice(0, ELITE);
      const extra = (WARM ? Math.max(0.01, 0.03 - gen * 0.0001) : Math.max(0.01, 0.12 - gen * 0.0008));
      for (let j = 0; j < NP; j++) {
        let m = 0; for (const i of idx) m += pop[i][j]; m /= ELITE;
        let v = 0; for (const i of idx) v += (pop[i][j] - m) ** 2; v /= ELITE;
        mean[j] = 0.3 * mean[j] + 0.7 * m;
        sigma[j] = 0.3 * sigma[j] + 0.7 * Math.sqrt(v + extra * extra);
      }
    }
    fs.writeFileSync(path.join(__dirname, OUT), JSON.stringify(ckpts));
    console.log('done', ((Date.now() - t0) / 1000).toFixed(0) + 's');
    workers.forEach((w) => w.terminate());
  })();
}
