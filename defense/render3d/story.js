// Renders click-driven 3D stories from story.html.
//   node story.js preview <story> <outdir>         -> one still per step (end of each transition) + mid-transition stills
//   node story.js video <story> <outdir> [W] [idleSec]
// Video mode writes, for each step k, <story>_<k>_tr.mp4 (transition, plays once) and <story>_<k>_idle.mp4
// (seamless loop that waits for the next click); the last frame of a transition equals the first idle frame.
const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const [MODE, NAME, OUT] = process.argv.slice(2);
const W = +(process.argv[5] || 1600), H = Math.round(W * 9 / 16), FPS = 25, IDLE = +(process.argv[6] || 6);
const ROOT = __dirname;
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
  await page.goto(`http://localhost:${server.address().port}/story.html?s=${NAME}&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
  const durs = await page.evaluate(() => window.steps);
  const save = (url, f) => fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
  const manifest = [];
  for (let k = 0; k < durs.length; k++) {
    if (MODE === 'preview') {
      save(await page.evaluate(([k]) => window.render(k, 0.5, 0), [k]), path.join(OUT, `${NAME}_${k}_mid.jpg`));
      save(await page.evaluate(([k]) => window.render(k, 1, 0.25), [k]), path.join(OUT, `${NAME}_${k}.jpg`));
      continue;
    }
    for (const [kind, n, f] of [['tr', Math.round(durs[k] * FPS), i => [i / (Math.round(durs[k] * FPS) - 1), 0]],
                                ['idle', IDLE * FPS, i => [1, i / (IDLE * FPS)]]]) {
      const dir = path.join(OUT, `frames_${NAME}_${k}_${kind}`);
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
      for (let i = 0; i < n; i++) {
        const [u, phi] = f(i);
        save(await page.evaluate(([k, u, phi]) => window.render(k, u, phi), [k, u, phi]), path.join(dir, `f${String(i).padStart(4, '0')}.jpg`));
      }
      const mp4 = path.join(OUT, `${NAME}_${k}_${kind}.mp4`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%04d.jpg'),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', kind === 'tr' ? '20' : '22', '-movflags', '+faststart', mp4]);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(dir, 'f0000.jpg'), '-vf', 'scale=1280:720', path.join(OUT, `${NAME}_${k}_${kind}_poster.png`)]);
      fs.rmSync(dir, { recursive: true, force: true });
      manifest.push({ step: k, kind, file: path.basename(mp4), ms: Math.round(n / FPS * 1000) });
      console.log(`${NAME} step ${k} ${kind}: ${n} frames -> ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
    }
  }
  if (MODE !== 'preview') fs.writeFileSync(path.join(OUT, `${NAME}_manifest.json`), JSON.stringify(manifest, null, 1));
  await browser.close(); server.close();
});
