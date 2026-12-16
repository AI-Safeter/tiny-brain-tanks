// Trains the 250-parameter tank policy with a cross-entropy evolution strategy.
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
  const skill = rand(), playerLike = rand() < 0.6, shThr = 0.45 + rand() * 0.4, shUse = rand() < 0.85;
  const pref = 140 + rand() * 280, dodge = kind === 'turret' ? 0 : rand() * skill;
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
      act.shield = shUse && info.bu > shThr;
      return act;
    }
  };
}

// ---- one episode -----------------------------------------------------------
// sc: {seed, map, swap, kind:'turret'|'script'|'hof', hof:index}
function episode(params, sc, hof) {
  const rand = S.rng(sc.seed);
  const g = S.newGame(sc.map, sc.swap, rand);
  const me = S.makePolicy(params);
  const opp = sc.kind === 'hof' ? S.makePolicy(hof[sc.hof]) : makeScripted(rand, sc.kind);
  const acts = [null, null];
  let aimTicks = 0, moved = 0, n = 0;
  const A = g.tanks[0], B = g.tanks[1];
  while (n < EP_TICKS && A.hp > 0 && B.hp > 0) {
    acts[0] = me.act(g, 0);
    acts[1] = opp.act(g, 1);
    if (me.x[4] > 0 && Math.abs(me.x[2]) < 0.04) aimTicks++;
    S.step(g, acts);
    moved += Math.abs(A.vx) + Math.abs(A.vy) > 40 ? 1 : 0;
    n++;
  }
  let f = (A.hits - B.hits) / C.HP;
  if (B.hp <= 0) f += 0.5 + 0.3 * (1 - n / EP_TICKS);
  else if (A.hp <= 0) f -= 0.5;
  f += 0.15 * aimTicks / n + 0.05 * moved / n;
  // discourage spraying: accuracy term
  if (A.shots > 0) f += 0.1 * A.hits / A.shots;
  return { f, win: B.hp <= 0 ? 1 : 0, lose: A.hp <= 0 ? 1 : 0 };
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
  const GENS = +process.argv[2] || 250, POP = 120, ELITE = 24, EPS = 10, NW = 4;
  const rand = S.rng(20261216);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const workers = Array.from({ length: NW }, () => new Worker(__filename));
  const runAll = (pop, scs, hof) => Promise.all(workers.map((w, wi) => new Promise((res) => {
    const slice = pop.filter((_, i) => i % NW === wi);
    w.once('message', res);
    w.postMessage({ pop: slice, scs, hof });
  }))).then((parts) => pop.map((_, i) => parts[i % NW][Math.floor(i / NW)]));

  const mkScs = (n, hofLen, r) => Array.from({ length: n }, (_, k) => {
    const u = r();
    const kind = u < 0.12 ? 'turret' : (hofLen > 0 && u > 0.6 ? 'hof' : 'script');
    return { seed: Math.floor(r() * 4e9), map: Math.floor(r() * S.MAPS.length), swap: r() < 0.5, kind, hof: Math.floor(r() * hofLen) };
  });
  const benchR = S.rng(777);
  const bench = mkScs(40, 0, benchR);

  (async () => {
    let mean = new Float64Array(C.NP), sigma = new Float64Array(C.NP).fill(0.7);
    const hof = [], ckpts = [], t0 = Date.now();
    for (let gen = 0; gen <= GENS; gen++) {
      const b = (await runAll([Array.from(mean)], bench, []))[0];
      ckpts.push({ gen, f: +b.f.toFixed(4), win: b.win, lose: b.lose, p: Array.from(mean, (v) => +v.toFixed(4)) });
      if (gen % 10 === 0) console.log(`gen ${gen} bench f=${b.f.toFixed(3)} win=${b.win.toFixed(2)} lose=${b.lose.toFixed(2)} sigma=${(sigma.reduce((a, c) => a + c, 0) / C.NP).toFixed(3)} t=${((Date.now() - t0) / 1000).toFixed(0)}s`);
      if (gen === GENS) break;
      if (gen > 0 && gen % 15 === 0) { hof.push(Array.from(mean)); if (hof.length > 8) hof.splice(Math.floor(rand() * 4), 1); }
      const scs = mkScs(EPS, hof.length, rand);
      const pop = [];
      for (let i = 0; i < POP; i++) {
        const p = new Array(C.NP);
        for (let j = 0; j < C.NP; j++) p[j] = mean[j] + sigma[j] * gauss();
        pop.push(p);
      }
      const res = await runAll(pop, scs, hof);
      const idx = res.map((r, i) => i).sort((a, b2) => res[b2].f - res[a].f).slice(0, ELITE);
      const extra = Math.max(0.01, 0.12 - gen * 0.0008);
      for (let j = 0; j < C.NP; j++) {
        let m = 0; for (const i of idx) m += pop[i][j]; m /= ELITE;
        let v = 0; for (const i of idx) v += (pop[i][j] - m) ** 2; v /= ELITE;
        mean[j] = 0.3 * mean[j] + 0.7 * m;
        sigma[j] = 0.3 * sigma[j] + 0.7 * Math.sqrt(v + extra * extra);
      }
    }
    fs.writeFileSync(path.join(__dirname, 'ckpts.json'), JSON.stringify(ckpts));
    console.log('done', ((Date.now() - t0) / 1000).toFixed(0) + 's');
    workers.forEach((w) => w.terminate());
  })();
}
