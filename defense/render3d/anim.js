// Renders looping 3D animations: frames via window.frame(t), encoded to MP4 (H.264) with ffmpeg.
const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = __dirname, OUT = process.argv[2];
const JOBS = process.argv[3].split(',');          // name[@shift]
const W = +(process.argv[4] || 1600), H = Math.round(W * 9 / 16), FPS = 25, SEC = +(process.argv[5] || 8);
fs.mkdirSync(OUT, { recursive: true });
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : f.endsWith('.png') ? 'image/png' : 'text/javascript' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('pageerror:', e.message));
  for (const job of JOBS) {
    const [name, shift] = job.split('@');
    const tag = `${name}${shift ? '_right' : ''}`;
    const dir = path.join(OUT, 'frames_' + tag);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    await page.goto(`http://localhost:${port}/scene.html?s=${name}&w=${W}&h=${H}&pr=1` + (shift ? `&shift=${shift}` : ''));
    await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
    const N = FPS * SEC, t0 = Date.now();
    for (let i = 0; i < N; i++) {
      const url = await page.evaluate(t => window.frame(t), i / N);
      fs.writeFileSync(path.join(dir, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
    const mp4 = path.join(OUT, `3d_${tag}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%04d.jpg'),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', mp4]);
    fs.copyFileSync(path.join(dir, 'f0000.jpg'), path.join(OUT, `3d_${tag}_poster.jpg`));
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`${tag}: ${N} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${mp4} (${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB)`);
  }
  await browser.close(); server.close();
});
