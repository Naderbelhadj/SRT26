// Renders every 3D scene of scene.html to PNG with headless Chromium (software WebGL).
const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = __dirname, OUT = process.argv[2] || path.join(ROOT, 'out');
const SCENES = (process.argv[3] || 'hero,graph,topology,ordinal,pipeline,evidence,closing,graph@0.2,topology@0.18,ordinal@0.2,pipeline@0.17,evidence@0.2,closing@0.17').split(',');
fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
  page.on('pageerror', e => console.log('pageerror:', e.message));
  for (const s of SCENES) {
    const t0 = Date.now();
    const [name, shift] = s.split('@');
    await page.goto(`http://localhost:${port}/scene.html?s=${name}` + (shift ? `&shift=${shift}` : ''));
    await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
    const png = path.join(OUT, `3d_${name}${shift ? '_right' : ''}.png`);
    await (await page.$('canvas')).screenshot({ path: png });
    console.log(`${s}: ${png} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }
  await browser.close(); server.close();
});
