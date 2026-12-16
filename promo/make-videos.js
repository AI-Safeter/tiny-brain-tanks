// Records gameplay preview videos (landscape 1920x1080 and portrait 1080x1620) from index.html.
// A trained bot drives the player's tank. Run: node promo/make-videos.js   (needs ffmpeg)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
// `node promo/make-videos.js match` instead records docs/match.mp4 + docs/match.gif: the three strongest bots in a free-for-all.
const MATCH = process.argv[2] === 'match', SECS = MATCH ? 20 : 18, root = path.join(__dirname, '..');
(async () => {
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const a = "if (state === 'title') a0 = pols[0].act(g, 0);\n  else {";
  if (!html.includes(a)) throw new Error('capture hook not found');
  const hud = "text(names[0], 14, 26, '600 13px '+MONO, COL.you);";
  if (!html.includes(hud)) throw new Error('hud hook not found');
  html = html.replace(hud, "text(window.__match ? '1K' : names[0], 14, 26, '600 13px '+MONO, COL.you);");
  html = html.replace(a, "if (state === 'title') a0 = pols[0].act(g, 0);\n  else if (window.__cap) { a0 = (window.__capP || (window.__capP = SIM.makePolicy(LEVELS[LEVELS.length-1].p))).act(g, 0); if (window.__match) { names[0] = genName(LEVELS[LEVELS.length-1]); P.rl = C.RELOAD / 1.2; } }\n  else {")
             .replace('https://sdk.crazygames.com/crazygames-sdk-v3.js', 'about:blank');
  const tmp = path.join(__dirname, '.capture.html'); fs.writeFileSync(tmp, html);
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await p.addInitScript((m) => { window.__cap = true; window.__match = m; localStorage.setItem('tinybraintanks', JSON.stringify({ level: 1, level3: m ? 3 : 1, mode: 3, mute: true })); }, MATCH);
  await p.goto('file://' + tmp); await p.waitForTimeout(1200);
  await p.keyboard.press('Digit2');
  await p.waitForFunction(() => __game.state === 'play');
  const out = await p.evaluate(async (SECS) => {
    const cv = document.getElementById('cv'), k = cv.width / 1240;
    const pc = document.createElement('canvas'); pc.width = 800; pc.height = 1200; const px = pc.getContext('2d');
    let cam = 200, on = true;
    (function loop(){
      if (!on) return;
      const g = __game.g, P = g.tanks[0]; let best = 1e9, mid = P.x;
      for (let i = 1; i < g.tanks.length; i++) { const t = g.tanks[i]; if (t.hp <= 0) continue; const d = Math.hypot(t.x - P.x, t.y - P.y); if (d < best) { best = d; mid = (t.x + P.x) / 2; } }
      const tgt = Math.max(200, Math.min(760, Math.max(P.x - 140, Math.min(P.x + 140, mid))));
      cam += (tgt - cam) * 0.06;
      px.drawImage(cv, (cam - 200) * k, 40 * k, 400 * k, 600 * k, 0, 0, 800, 1200);
      requestAnimationFrame(loop);
    })();
    const adv = setInterval(() => { if (__game.state === 'won' || __game.state === 'lost' || __game.state === 'final') __game.advance(); }, 900);
    const rec = (c) => new Promise((res) => {
      const r = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 14e6 }), chunks = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => { const buf = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); res(btoa(s)); };
      r.start(); setTimeout(() => r.stop(), (SECS + 1) * 1000);
    });
    const [land, port] = await Promise.all([rec(cv), rec(pc)]);
    on = false; clearInterval(adv);
    return { land, port, w: cv.width, h: cv.height };
  }, SECS);
  await b.close(); fs.unlinkSync(tmp);
  const wl = path.join(__dirname, '.land.webm'), wp = path.join(__dirname, '.port.webm');
  fs.writeFileSync(wl, Buffer.from(out.land, 'base64')); fs.writeFileSync(wp, Buffer.from(out.port, 'base64'));
  const enc = ['-an', '-r', '30', '-t', String(SECS), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'slow', '-movflags', '+faststart'];
  if (MATCH) {
    const d = path.join(root, 'docs'); fs.mkdirSync(d, { recursive: true });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wl, '-vf', 'scale=1280:-2:flags=lanczos', ...enc.slice(0, 9), '-crf', '23', '-preset', 'slow', '-movflags', '+faststart', path.join(d, 'match.mp4')]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', '14', '-i', wl, '-vf', 'fps=12,scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=48[p];[b][p]paletteuse=dither=none', path.join(d, 'match.gif')]);
    fs.unlinkSync(wl); fs.unlinkSync(wp); console.log('match recorded'); return;
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wl, '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xD9E1E8', ...enc, path.join(__dirname, 'preview-landscape.mp4')]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wp, '-vf', 'scale=1080:1620:flags=lanczos', ...enc, path.join(__dirname, 'preview-portrait.mp4')]);
  fs.unlinkSync(wl); fs.unlinkSync(wp);
  console.log('canvas', out.w, out.h);
})();
