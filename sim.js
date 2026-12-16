// Deterministic tank battle simulation (2 or 3 tanks, free-for-all) + policy network (100, 250 or 500 parameters).
// Shared by the trainer (Node) and the game (browser).
(function (root) {
  'use strict';
  var C = {
    W: 960, H: 600, R: 17, SPEED: 150, TURN: 3.4, TURRET: 7, BSPEED: 430,
    RELOAD: 0.5, BLIFE: 2.4, BOUNCE: 1, HP: 5, DT: 1 / 60, MAXB: 5,
    NI: 19, NH: 20, NO: 5, NP: 500, RAY: 160, SHIELD: 2, SHCD: 10, CRATE: 2
  };
  // w: solid walls [x,y,w,h]. c: crates [x,y] (40x40, break after 2 hits).
  var MAPS = [
    { w: [[440, 260, 80, 80]], c: [[300, 280], [620, 280], [460, 150], [460, 410]] },
    { w: [[240, 150, 60, 60], [660, 150, 60, 60], [240, 390, 60, 60], [660, 390, 60, 60]], c: [[460, 280]] },
    { w: [[300, 180, 30, 240], [630, 180, 30, 240]], c: [[460, 200], [460, 360]] },
    { w: [[380, 285, 200, 30], [200, 120, 50, 50], [710, 430, 50, 50], [200, 430, 50, 50], [710, 120, 50, 50]], c: [] },
    { w: [[465, 100, 30, 140], [465, 360, 30, 140], [200, 285, 120, 30], [640, 285, 120, 30]], c: [[340, 160], [580, 400]] },
    { w: [[455, 130, 50, 50], [455, 420, 50, 50], [300, 275, 50, 50], [610, 275, 50, 50]], c: [[460, 280]] },
    { w: [[250, 190, 460, 24], [250, 386, 460, 24]], c: [[400, 280], [520, 280]] },
    { w: [[330, 0, 26, 240], [604, 360, 26, 240], [467, 240, 26, 120]], c: [[330, 250], [596, 310]] },
    { w: [[220, 120, 40, 40], [460, 120, 40, 40], [700, 120, 40, 40], [220, 440, 40, 40], [460, 440, 40, 40], [700, 440, 40, 40]], c: [[340, 280], [580, 280]] },
    { w: [[380, 200, 24, 200], [556, 200, 24, 200], [404, 288, 152, 24]], c: [[240, 280], [680, 280]] },
    { w: [[180, 130, 120, 22], [180, 130, 22, 100], [660, 448, 120, 22], [758, 370, 22, 100], [660, 130, 120, 22], [758, 130, 22, 100], [180, 448, 120, 22], [180, 370, 22, 100]], c: [[460, 280]] },
    { w: [], c: [[300, 180], [620, 180], [300, 380], [620, 380], [460, 280]] },
    { w: [[400, 220, 30, 30], [530, 220, 30, 30], [400, 350, 30, 30], [530, 350, 30, 30]], c: [[460, 215], [460, 345], [395, 280], [525, 280]] },
    { w: [[300, 140, 24, 170], [636, 290, 24, 170], [420, 150, 170, 24], [370, 426, 170, 24]], c: [[460, 280]] },
    { w: [[200, 150, 180, 22], [580, 150, 180, 22], [390, 289, 180, 22], [200, 428, 180, 22], [580, 428, 180, 22]], c: [] },
    { w: [], c: [[460, 130], [460, 190], [460, 250], [460, 310], [460, 370], [460, 430], [460, 490]] }
  ];
  var PI = Math.PI, TAU = PI * 2;
  function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function circHit(walls, x, y, r) {
    if (x < r || y < r || x > C.W - r || y > C.H - r) return true;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      var dx = x - clamp(x, w[0], w[0] + w[2]), dy = y - clamp(y, w[1], w[1] + w[3]);
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }
  // -2: nothing, -1: arena edge, >=0: index of the wall hit
  function hitIdx(walls, x, y) {
    if (x < 0 || y < 0 || x > C.W || y > C.H) return -1;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (x >= w[0] && x <= w[0] + w[2] && y >= w[1] && y <= w[1] + w[3]) return i;
    }
    return -2;
  }
  function pointHit(walls, x, y) { return hitIdx(walls, x, y) !== -2; }
  // Segment vs axis-aligned rect (slab test).
  function segRect(x0, y0, x1, y1, w) {
    var dx = x1 - x0, dy = y1 - y0, t0 = 0, t1 = 1, a, b, t;
    if (dx === 0) { if (x0 < w[0] || x0 > w[0] + w[2]) return false; }
    else {
      a = (w[0] - x0) / dx; b = (w[0] + w[2] - x0) / dx;
      if (a > b) { t = a; a = b; b = t; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false;
    }
    if (dy === 0) { if (y0 < w[1] || y0 > w[1] + w[3]) return false; }
    else {
      a = (w[1] - y0) / dy; b = (w[1] + w[3] - y0) / dy;
      if (a > b) { t = a; a = b; b = t; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false;
    }
    return true;
  }
  function los(walls, x0, y0, x1, y1) {
    for (var i = 0; i < walls.length; i++) if (segRect(x0, y0, x1, y1, walls[i])) return false;
    return true;
  }
  function ray(walls, x, y, ang) {
    var cx = Math.cos(ang), cy = Math.sin(ang);
    for (var d = C.R; d < C.RAY; d += 8) if (pointHit(walls, x + cx * d, y + cy * d)) return d;
    return C.RAY;
  }

  function newTank(x, y, a) {
    return { x: x, y: y, a: a, t: a, vx: 0, vy: 0, hp: C.HP, cd: 0.4, nb: 0, shots: 0, hits: 0, flash: 0, sh: 0, shcd: 0 };
  }
  // slots[i] = spawn point of tank i: 0 left, 1 right, 2 top. rand jitters the spawns.
  function newGame(mapIdx, slots, rand) {
    var m = MAPS[mapIdx], walls = [], i, tanks = [];
    for (i = 0; i < m.w.length; i++) walls.push(m.w[i]);
    for (i = 0; i < m.c.length; i++) walls.push([m.c[i][0], m.c[i][1], 40, 40, C.CRATE]);
    for (i = 0; i < slots.length; i++) {
      var j = rand ? rand() - 0.5 : 0;
      tanks.push(slots[i] === 0 ? newTank(80, 300 + j * 300, 0) : slots[i] === 1 ? newTank(880, 300 + j * 300, PI) : newTank(480 + j * 200, 55, PI / 2));
    }
    return { map: mapIdx, walls: walls, tanks: tanks, bullets: [], time: 0, events: null };
  }
  function alive(g) { var n = 0; for (var i = 0; i < g.tanks.length; i++) if (g.tanks[i].hp > 0) n++; return n; }

  // A shell struck wall idx. Returns true if that wall is a crate (the shell is spent).
  function hitWall(g, b, idx) {
    var w = idx >= 0 ? g.walls[idx] : null;
    if (w && w[4]) {
      w[4]--;
      if (w[4] <= 0) { g.walls.splice(idx, 1); if (g.events) g.events.push({ k: 'crate', x: w[0] + 20, y: w[1] + 20 }); }
      else if (g.events) g.events.push({ k: 'bounce', x: b.x, y: b.y });
      return true;
    }
    return false;
  }

  function step(g, acts) {
    var DT = C.DT, walls = g.walls, T = g.tanks, n = T.length, i, j, t, a, nx, ny, dx, dy;
    for (i = 0; i < n; i++) {
      t = T[i]; a = acts[i];
      if (t.hp <= 0) continue;
      var thr = clamp(a.thr, -1, 1), turn = clamp(a.turn, -1, 1), aim = clamp(a.aim, -1, 1);
      t.a = wrap(t.a + turn * C.TURN * DT);
      var sp = thr * C.SPEED * DT, ox = t.x, oy = t.y;
      nx = t.x + Math.cos(t.a) * sp; ny = t.y + Math.sin(t.a) * sp;
      if (!circHit(walls, nx, t.y, C.R)) t.x = nx;
      if (!circHit(walls, t.x, ny, C.R)) t.y = ny;
      t.vx = (t.x - ox) / DT; t.vy = (t.y - oy) / DT;
      t.t = wrap(t.t + aim * C.TURRET * DT);
      t.cd -= DT;
      if (t.sh > 0) t.sh -= DT;
      if (t.shcd > 0) t.shcd -= DT;
      if (a.shield && t.shcd <= 0) { t.sh = C.SHIELD; t.shcd = C.SHCD; if (g.events) g.events.push({ k: 'shield', x: t.x, y: t.y, o: i }); }
      if (a.fire && t.cd <= 0 && t.nb < C.MAXB && t.sh <= 0) { // no firing from behind a shield
        t.cd = t.rl || C.RELOAD; t.shots++; // t.rl: optional per-tank reload time
        var mx = t.x + Math.cos(t.t) * (C.R + 3), my = t.y + Math.sin(t.t) * (C.R + 3);
        if (!pointHit(walls, mx, my)) {
          g.bullets.push({ x: mx, y: my, vx: Math.cos(t.t) * C.BSPEED, vy: Math.sin(t.t) * C.BSPEED, o: i, life: C.BLIFE, bn: C.BOUNCE });
          t.nb++;
        }
        if (g.events) g.events.push({ k: 'shot', x: mx, y: my, a: t.t, o: i });
      }
    }
    // keep tanks apart
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      var A = T[i], B = T[j];
      if (A.hp <= 0 || B.hp <= 0) continue;
      dx = B.x - A.x; dy = B.y - A.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < C.R * 2 && d > 0.001) {
        var push = (C.R * 2 - d) / 2, ux = dx / d, uy = dy / d;
        if (!circHit(walls, A.x - ux * push, A.y - uy * push, C.R)) { A.x -= ux * push; A.y -= uy * push; }
        if (!circHit(walls, B.x + ux * push, B.y + uy * push, C.R)) { B.x += ux * push; B.y += uy * push; }
      }
    }
    var bs = g.bullets, hr = C.R + 4, sr = hr + 9, h;
    for (i = bs.length - 1; i >= 0; i--) {
      var b = bs[i], dead = false;
      nx = b.x + b.vx * DT;
      h = hitIdx(walls, nx, b.y);
      if (h !== -2) {
        if (hitWall(g, b, h)) dead = true;
        else if (b.bn > 0) { b.bn--; b.vx = -b.vx; if (g.events) g.events.push({ k: 'bounce', x: b.x, y: b.y }); } else dead = true;
      } else b.x = nx;
      if (!dead) {
        ny = b.y + b.vy * DT;
        h = hitIdx(walls, b.x, ny);
        if (h !== -2) {
          if (hitWall(g, b, h)) dead = true;
          else if (b.bn > 0) { b.bn--; b.vy = -b.vy; if (g.events) g.events.push({ k: 'bounce', x: b.x, y: b.y }); } else dead = true;
        } else b.y = ny;
      }
      b.life -= DT;
      if (b.life <= 0) dead = true;
      if (dead) { if (g.events) g.events.push({ k: 'fizz', x: b.x, y: b.y }); }
      else for (j = 0; j < n; j++) {
        var e = T[j];
        if (j === b.o || e.hp <= 0) continue;
        dx = e.x - b.x; dy = e.y - b.y;
        var dd = dx * dx + dy * dy;
        if (e.sh > 0 && dd < sr * sr) {
          dead = true;
          if (g.events) g.events.push({ k: 'block', x: b.x, y: b.y, o: b.o });
          break;
        } else if (dd < hr * hr) {
          e.hp--; e.flash = 0.25; T[b.o].hits++; dead = true;
          if (g.events) g.events.push({ k: e.hp > 0 ? 'hit' : 'kill', x: b.x, y: b.y, o: b.o, v: j, a: Math.atan2(b.vy, b.vx) });
          break;
        }
      }
      if (dead) { T[b.o].nb--; bs[i] = bs[bs.length - 1]; bs.pop(); }
    }
    g.time += DT;
  }

  // 19 observations for tank i, about its nearest living enemy. Also returns raw helpers in `info`.
  function observe(g, i, out, info) {
    var t = g.tanks[i], walls = g.walls, e = null, best = 1e18, k, dx, dy;
    for (k = 0; k < g.tanks.length; k++) {
      var c = g.tanks[k];
      if (k === i || c.hp <= 0) continue;
      dx = c.x - t.x; dy = c.y - t.y;
      if (dx * dx + dy * dy < best) { best = dx * dx + dy * dy; e = c; }
    }
    if (!e) {
      for (k = 0; k < C.NI; k++) out[k] = 0;
      if (info) { info.dist = 0; info.bear = t.a; info.aimErr = 0; info.aimAng = t.t; info.see = false; info.bu = 0; info.ba = 0; info.bside = 0; }
      return out;
    }
    dx = e.x - t.x; dy = e.y - t.y;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var bear = Math.atan2(dy, dx), rb = bear - t.a;
    var lead = dist / C.BSPEED;
    var aimAng = Math.atan2(dy + e.vy * lead, dx + e.vx * lead);
    var aimErr = wrap(aimAng - t.t);
    var see = los(walls, t.x, t.y, e.x, e.y);
    out[0] = Math.sin(rb); out[1] = Math.cos(rb);
    out[2] = aimErr / PI;
    out[3] = clamp(dist / 450 - 1, -1, 1);
    out[4] = see ? 1 : -1;
    // most urgent incoming bullet
    var bu = 0, bbx = 0, bby = 0, bside = 0, bs = g.bullets;
    for (k = 0; k < bs.length; k++) {
      var b = bs[k];
      if (b.o === i) continue;
      var px = b.x - t.x, py = b.y - t.y, pv = px * b.vx + py * b.vy;
      if (pv >= 0) continue;
      var tca = -pv / (C.BSPEED * C.BSPEED);
      if (tca > 1.2) continue;
      var mx = px + b.vx * tca, my = py + b.vy * tca, miss = Math.sqrt(mx * mx + my * my);
      if (miss > 55) continue;
      var u = 1 - tca / 1.2;
      if (u > bu) { bu = u; bbx = px; bby = py; bside = (px * b.vy - py * b.vx > 0 ? 1 : -1) * (1 - miss / 55); }
    }
    if (bu > 0) {
      var ba = Math.atan2(bby, bbx) - t.a;
      out[5] = bu * Math.sin(ba); out[6] = bu * Math.cos(ba); out[7] = bu * bside;
    } else { out[5] = 0; out[6] = 0; out[7] = 0; }
    out[8] = 1 - ray(walls, t.x, t.y, t.a) / C.RAY;
    out[9] = 1 - ray(walls, t.x, t.y, t.a + 0.7) / C.RAY;
    out[10] = 1 - ray(walls, t.x, t.y, t.a - 0.7) / C.RAY;
    out[11] = t.shcd <= 0 ? 1 : 1 - 2 * t.shcd / C.SHCD;
    out[12] = e.sh > 0 ? 1 : -1;
    out[13] = t.cd <= 0 ? 1 : -1;
    out[14] = clamp((dx * e.vy - dy * e.vx) / (dist * C.SPEED), -1, 1);
    out[15] = Math.cos(e.t - bear - PI);
    out[16] = 1 - ray(walls, t.x, t.y, t.a + PI) / C.RAY;
    out[17] = 1 - ray(walls, t.x, t.y, t.a + PI / 2) / C.RAY;
    out[18] = 1 - ray(walls, t.x, t.y, t.a - PI / 2) / C.RAY;
    if (info) { info.dist = dist; info.bear = bear; info.aimErr = aimErr; info.aimAng = aimAng; info.see = see; info.bu = bu; info.ba = bu > 0 ? Math.atan2(bby, bbx) : 0; info.bside = bside; }
    return out;
  }

  // p: 25*H params = W1[Hx19] b1[H] W2[5xH], H = hid.length (4, 10 or 20 hidden neurons = 100, 250 or 500 params).
  function forward(p, x, hid, outv) {
    var NI = C.NI, NH = hid.length, NO = C.NO, k = 0, i, j, s;
    for (i = 0; i < NH; i++) { s = 0; for (j = 0; j < NI; j++) s += p[k++] * x[j]; hid[i] = s; }
    for (i = 0; i < NH; i++) hid[i] = Math.tanh(hid[i] + p[k++]);
    for (i = 0; i < NO; i++) { s = 0; for (j = 0; j < NH; j++) s += p[k++] * hid[j]; outv[i] = Math.tanh(s); }
  }
  function makePolicy(p) {
    var x = new Float64Array(C.NI), h = new Float64Array(p.length / 25), o = new Float64Array(C.NO);
    var act = { thr: 0, turn: 0, aim: 0, fire: false, shield: false };
    return {
      x: x, h: h, o: o, p: p,
      act: function (g, i) {
        observe(g, i, x, null);
        forward(p, x, h, o);
        act.thr = o[0]; act.turn = o[1]; act.aim = o[2]; act.fire = o[3] > 0; act.shield = o[4] > 0;
        return act;
      }
    };
  }
  // Convert "I want to travel in world direction ang" into throttle/turn.
  // The hull is symmetric, so it backs up when that is the shorter turn.
  function driveToward(t, ang, act) {
    var d = wrap(ang - t.a), dir = 1;
    if (d > PI / 2) { d -= PI; dir = -1; } else if (d < -PI / 2) { d += PI; dir = -1; }
    act.turn = clamp(d * 5, -1, 1);
    var ad = Math.abs(d);
    act.thr = dir * (ad < 0.5 ? 1 : ad < 1.1 ? 0.55 : 0.15);
  }
  function aimToward(t, ang, act) {
    act.aim = clamp(wrap(ang - t.t) / (C.TURRET * C.DT), -1, 1);
  }

  // Widen a policy to H2 hidden neurons. The new neurons start silent, so it plays identically.
  function widen(p, H2) {
    var H1 = p.length / 25, q = [], i, j;
    for (i = 0; i < H2 * 19; i++) q.push(i < H1 * 19 ? p[i] : 0);
    for (i = 0; i < H2; i++) q.push(i < H1 ? p[H1 * 19 + i] : 0);
    for (i = 0; i < 5; i++) for (j = 0; j < H2; j++) q.push(j < H1 ? p[H1 * 20 + i * H1 + j] : 0);
    return q;
  }

  var api = { widen: widen, C: C, MAPS: MAPS, wrap: wrap, clamp: clamp, rng: rng, newGame: newGame, alive: alive, step: step, observe: observe, forward: forward, makePolicy: makePolicy, driveToward: driveToward, aimToward: aimToward, los: los, ray: ray, circHit: circHit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SIM = api;
})(typeof self !== 'undefined' ? self : this);
