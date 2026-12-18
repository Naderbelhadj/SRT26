// Explainer stories (CNN, GNN/GraphSAGE, persistent homology, CORAL) for story.html.
// Each story returns { init, steps, apply, overlay?, idle?, labels, bloom }; see the engine in story.html.
export function explainers(E) {
  const { THREE, RoundedBoxGeometry, scene, camera, ctx, W, H, K, FONT, TAU, clamp, lerp, ease, bump, hump, rnd, mat, glow, tex, roundRect } = E;
  const GCOL = ['#4fb3ff', '#5fd49a', '#f2c14e', '#f08a3c', '#e2463b'];
  const S = {};

  // ---------------------------------------------------------------- shared helpers
  const texPlane = (map, size, o = {}) => new THREE.Mesh(new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial(Object.assign({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false }, o)));
  const frame = (size, color) => new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(size, size)),
    new THREE.LineBasicMaterial({ color, transparent: true }));
  const panel = (x0, y0, w, h, a, title, sub, col = 'rgba(127,224,176,0.6)') => {
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(6,14,28,0.86)'; roundRect(x0, y0, w, h, 14 * K); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1.4 * K; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = `600 ${24 * K}px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.fillText(title, x0 + 26 * K, y0 + 36 * K);
    if (sub) { ctx.fillStyle = '#c9dbf2'; ctx.font = `${16 * K}px ${FONT}`; ctx.fillText(sub, x0 + 26 * K, y0 + 63 * K); }
  };
  const text = (s, x, y, size, color = '#ffffff', weight = 400, align = 'left') => {
    ctx.fillStyle = color; ctx.font = `${weight} ${size * K}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y); ctx.textAlign = 'left';
  };
  const cylBetween = (mesh, a, b, grow = 1, r = 1) => {   // unit cylinder (height 1, along y) from a towards b
    const d = new THREE.Vector3().subVectors(b, a), len = d.length() * grow;
    mesh.position.copy(a).addScaledVector(d.normalize(), len / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    mesh.scale.set(r, Math.max(len, 1e-4), r);
  };

  // ---------------------------------------------------------------- CNN
  S.cnn = async () => {
    const TH = 0.5;    // every plane faces the camera at the front right
    const L1 = [], LAY = [];
    const mk = async (name, size, x, z) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = TH; scene.add(g);
      const p = texPlane(await tex(`img/cnn/${name}.png`), size); g.add(p);
      const f = frame(size, 0x7fd4ff); g.add(f);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: 0x06101e, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      back.position.z = -0.005; g.add(back);
      return { g, p, f, back, size };
    };
    const inp = new THREE.Group(); inp.position.set(-6.2, 0, 0); inp.rotation.y = TH; scene.add(inp);
    const ENH = await tex('img/retina_enh.png');
    const inPlane = texPlane(ENH, 3.4); inp.add(inPlane);
    const inFrame = frame(3.4, 0xf2c14e); inp.add(inFrame);
    for (let i = 0; i < 6; i++) L1.push(await mk(`l1_${i}`, 2.7, -2.9, 0));
    const deep = [[2, 8, 1.8, 0.2], [3, 12, 1.15, 2.4], [4, 16, 0.72, 4.0]];
    for (const [l, n, size, x] of deep) { const arr = []; for (let j = 0; j < n; j++) arr.push(await mk(`l${l}_${j}`, size, x, 0)); LAY.push(arr); }
    // kernel window with its receptive-field frustum
    const ker = new THREE.Group(); inp.add(ker);
    const kg = []; for (let i = 0; i <= 3; i++) { const t = -0.27 + i * 0.18; kg.push(-0.27, t, 0.02, 0.27, t, 0.02, t, -0.27, 0.02, t, 0.27, 0.02); }
    const kgeo = new THREE.BufferGeometry(); kgeo.setAttribute('position', new THREE.Float32BufferAttribute(kg, 3));
    const kline = new THREE.LineSegments(kgeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true })); ker.add(kline);
    const kfill = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.25, depthWrite: false })); kfill.position.z = 0.015; ker.add(kfill);
    const fr = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2c14e, transparent: true })); scene.add(fr);
    const outCell = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })); scene.add(outCell);
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10);
    L1[0].p.material.clippingPlanes = [clip];
    // embedding vector and softmax bars
    const vec = []; const vg = new THREE.Group(); vg.position.set(5.6, 0, 0); vg.rotation.y = TH; scene.add(vg);
    for (let i = 0; i < 22; i++) {
      const v = rnd(); const c = new THREE.Color().setHSL(0.55 - 0.1 * v, 0.7, 0.35 + 0.35 * v);
      const m = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.16, 0.16, 2, 0.03), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.15 + 0.35 * v }));
      m.position.y = -2.0 + i * 0.19; vg.add(m); vec.push(m);
    }
    const bars = []; const bg = new THREE.Group(); bg.position.set(7.4, -1.6, 0); bg.rotation.y = TH; scene.add(bg);
    const PROB = [0.04, 0.07, 0.19, 0.58, 0.12];     // an example output, not a result
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(0.38, 1, 0.3, 2, 0.05), glow(new THREE.Color(GCOL[k]).getHex(), 0.6));
      m.position.x = (k - 2) * 0.5; bg.add(m); bars.push(m);
    }
    const flow = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), glow(0x7fd4ff, 1.5)); scene.add(flow);
    // isolated pipelines for the limitation step
    const TEXG = await Promise.all([0, 1, 2, 3, 4].map(g => tex(`img/f${g}.png`)));
    const ghosts = [[1, 4.6], [4, -4.6]].map(([gr, y]) => {
      const g = new THREE.Group(); g.position.set(-6.2, y, -2); g.rotation.y = TH; scene.add(g);
      const p = texPlane(TEXG[gr], 2.4); g.add(p);
      const f = frame(2.4, 0xf2c14e); g.add(f);
      return { g, p, f };
    });
    const LBL = {
      inp: { anchor: () => inp.localToWorld(new THREE.Vector3(-1.2, 1.5, 0)), title: 'Input: one fundus image', sub: 'contrast-enhanced', color: '#f2c14e' },
      ker: { anchor: () => ker.localToWorld(new THREE.Vector3(0, 0.27, 0.02)), title: 'Convolution filter', sub: 'small learned weights slide over the image', color: '#ffffff' },
      fm: { anchor: () => L1[5].g.localToWorld(new THREE.Vector3(0, 1.35, 0)), title: 'Feature maps', sub: 'edges, dark vessels, bright spots', color: '#7fd4ff' },
      deep: { anchor: () => LAY[1][11].g.localToWorld(new THREE.Vector3(0, 0.58, 0)), title: 'Deeper layers', sub: 'smaller maps, more channels', color: '#9cc4ff' },
      vec: { anchor: () => vg.localToWorld(new THREE.Vector3(0, 2.15, 0)), title: 'Visual embedding', sub: '1,536 numbers (EfficientNet-B3)', color: '#7fe0b0' },
      out: { anchor: () => bg.localToWorld(new THREE.Vector3(0.5, 1.0, 0)), title: 'Softmax head', sub: 'five grade probabilities (example)', color: '#f08a3c' },
      iso: { anchor: () => new THREE.Vector3(-6.0, 2.3, -1), title: 'No link between patients', sub: 'limitation L1: each image is graded alone', color: '#ff5a4e' },
    };
    const off = [0, 0, -1, -1];
    const OV = { cam: [3.0, 1.4, 15.5], tgt: [1.0, 0.2, 0] };
    const init = { inA: 0, inY: -5, kern: 0, sweep: 0, l1: 0, fan: 0, d1: 0, d2: 0, d3: 0, vecA: 0, outA: 0, ghost: 0, orbit: 0, cam: [-3, 1.2, 9], tgt: [-5.5, 0, 0] };
    const steps = [
      { chip: 'Input · one fundus image', dur: 3.2, s: { inA: 1, inY: 0, orbit: 0.06, cam: [-3.2, 1.0, 10.5], tgt: [-5.2, 0, 0] }, l: { inp: [1, 0, 0.62, 0.22] } },
      { chip: 'Convolution · a small filter slides over the image', dur: 4.4, s: { kern: 1, sweep: 1, l1: 1, cam: [-1.0, 1.6, 12.5], tgt: [-4.4, 0, 0], orbit: 0.06 },
        l: { inp: off, ker: [1, 0, 0.52, 0.2] } },
      { chip: 'Feature maps · one map per filter', dur: 3.4, s: { kern: 0, fan: 1, cam: [0.2, 2.0, 13.0], tgt: [-2.6, 0, 0] },
        l: { inp: off, ker: off, fm: [1, 0, 0.42, 0.2] } },
      { chip: 'Deeper layers · smaller maps, more abstract patterns', dur: 3.8, s: { d1: 1, d2: 1, d3: 1, ...OV, orbit: 0.06 },
        l: { fm: [1, 1, 0.3, 0.2], deep: [1, 0, 0.55, 0.2] } },
      { chip: 'Global pooling · a vector of 1,536 numbers', dur: 3.2, s: { vecA: 1, ...OV },
        l: { deep: [1, 1, 0.55, 0.2], vec: [1, 0, 0.74, 0.24] } },
      { chip: 'Classification · five grade probabilities', dur: 3.2, s: { outA: 1, cam: [3.6, 1.6, 15.5], tgt: [1.6, 0.2, 0], orbit: 0.06 },
        l: { vec: [1, 1, 0.74, 0.24], out: [1, 0, 0.7, 0.42] } },
      { chip: 'Each image is graded alone · limitation L1', dur: 3.8, s: { ghost: 1, cam: [3.0, 2.2, 21], tgt: [0.9, 0, 0], orbit: 0.05 },
        l: { fm: off, deep: off, vec: off, out: off, iso: [1, 0, 0.36, 0.2] } },
    ];
    const apply = (st, info) => {
      inp.position.y = st.inY; inPlane.material.opacity = st.inA; inFrame.material.opacity = st.inA;
      scene.updateMatrixWorld(true);
      // kernel raster sweep and progressive reveal of the first feature map
      const sw = st.sweep, rows = 5, rowF = sw * rows, row = Math.min(rows - 1, Math.floor(rowF)), fx = rowF - row;
      const kx = (row % 2 ? 1 - fx : fx) * 2.6 - 1.3, ky = 1.3 - (row + fx * 0.999) / rows * 2.6;
      ker.position.set(kx, sw >= 0.999 ? -1.3 : ky, 0); kline.material.opacity = st.kern; kfill.material.opacity = 0.25 * st.kern;
      const m0 = L1[0];
      const yW = m0.g.localToWorld(new THREE.Vector3(0, sw >= 0.999 ? -5 : (ky / 1.3) * 1.35 - 0.12, 0)).y;
      clip.set(new THREE.Vector3(0, 1, 0), -yW);
      // frustum from the kernel corners to the output cell
      const cW = m0.g.localToWorld(new THREE.Vector3(kx / 1.3 * 1.35, ky / 1.3 * 1.35, 0.02));
      const cs = [[-0.27, -0.27], [0.27, -0.27], [0.27, 0.27], [-0.27, 0.27]].map(([a, b]) => ker.localToWorld(new THREE.Vector3(a, b, 0.02)));
      const fp = []; cs.forEach(c => fp.push(c.x, c.y, c.z, cW.x, cW.y, cW.z));
      fr.geometry.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fr.material.opacity = st.kern * 0.9;
      outCell.position.copy(cW); outCell.quaternion.copy(m0.g.quaternion); outCell.material.opacity = st.kern;
      L1.forEach((m, i) => {
        const a = i === 0 ? st.l1 : clamp(st.fan * 1.3 - i * 0.12) * 0.95 + (1 - st.fan) * st.l1 * 0.25 * (i > 0);
        m.g.position.set(-2.9 + i * 0.55 * st.fan, 0, -i * 0.25 * st.fan);
        m.p.material.opacity = a; m.f.material.opacity = 0.8 * a; m.back.material.opacity = 0.85 * a;
      });
      LAY.forEach((arr, l) => {
        const a = [st.d1, st.d2, st.d3][l], sp = [0.16, 0.11, 0.08][l];
        arr.forEach((m, j) => {
          const aj = ease(clamp(a * 1.4 - j / arr.length * 0.4));
          m.g.position.set(deep[l][3] + j * sp, 0, -j * sp * 0.4);
          m.g.scale.setScalar(0.6 + 0.4 * aj);
          m.p.material.opacity = aj; m.f.material.opacity = 0.8 * aj; m.back.material.opacity = 0.85 * aj;
        });
      });
      vec.forEach((m, i) => { const s = ease(clamp(st.vecA * 1.5 - (i / vec.length) * 0.5)); m.scale.setScalar(Math.max(1e-3, s)); });
      bars.forEach((m, k) => { const h = Math.max(1e-3, PROB[k] * 4.2 * ease(clamp(st.outA * 1.4 - k * 0.08))); m.scale.y = h; m.position.y = h / 2; m.visible = st.outA > 0.01; });
      cylBetween(flow, new THREE.Vector3(4.9, 0, 0), new THREE.Vector3(6.9, -0.6, 0), Math.max(st.vecA, 1e-3) * (0.3 + 0.7 * st.outA), 1);
      flow.visible = st.vecA > 0.01;
      ghosts.forEach(g => { g.p.material.opacity = st.ghost; g.f.material.opacity = st.ghost; g.g.visible = st.ghost > 0.01; });
    };
    const overlay = (st) => {
      if (st.ghost <= 0.01) return;
      // red "no link" marks between the three isolated images
      ctx.save(); ctx.globalAlpha = st.ghost;
      const P = [new THREE.Vector3(-6.2, 4.6, -2), new THREE.Vector3(-6.2, 0, 0), new THREE.Vector3(-6.2, -4.6, -2)].map(v => {
        const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H }; });
      ctx.strokeStyle = '#ff5a4e'; ctx.lineWidth = 2.4 * K; ctx.setLineDash([8 * K, 7 * K]);
      for (const [a, b] of [[0, 1], [1, 2]]) {
        const ya = P[a].y + (P[b].y - P[a].y) * 0.28, yb = P[a].y + (P[b].y - P[a].y) * 0.72;
        ctx.beginPath(); ctx.moveTo(P[a].x, ya); ctx.lineTo(P[b].x, yb); ctx.stroke();
        const mx = (P[a].x + P[b].x) / 2, my = (ya + yb) / 2, r = 12 * K;
        ctx.setLineDash([]); ctx.lineWidth = 4 * K;
        ctx.beginPath(); ctx.moveTo(mx - r, my - r); ctx.lineTo(mx + r, my + r); ctx.moveTo(mx + r, my - r); ctx.lineTo(mx - r, my + r); ctx.stroke();
        ctx.setLineDash([8 * K, 7 * K]); ctx.lineWidth = 2.4 * K;
      }
      ctx.restore();
    };
    return { init, steps, apply, overlay, labels: LBL, bloom: [0.3, 0.35, 0.85] };
  };

  // ---------------------------------------------------------------- GNN / GraphSAGE
  S.gnn = async () => {
    const TEXG = await Promise.all([0, 1, 2, 3, 4].map(g => tex(`img/f${g}.png`)));
    const ringTex = (color) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
      g.strokeStyle = color; g.lineWidth = 16; g.shadowColor = color; g.shadowBlur = 20;
      g.beginPath(); g.arc(128, 128, 102, 0, TAU); g.stroke();
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const RT = GCOL.map(ringTex), RW = ringTex('#ffffff'), RGOLD = ringTex('#f2c14e'), RCY = ringTex('#7fd4ff');
    const counts = [10, 7, 7, 6, 4], nodes = [];
    counts.forEach((n, g) => {
      const t = g / 4 * Math.PI * 1.05 - 0.55;
      for (let i = 0; i < n; i++) {
        const p = new THREE.Vector3(Math.cos(t) * 4.6 + (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 3.0, Math.sin(t) * 2.8 + (rnd() - 0.5) * 2.2);
        nodes.push({ p, g });
      }
    });
    // the new patient (Grade 3) joins near the Grade 3 cluster
    const newP = nodes.filter(n => n.g === 3).reduce((a, n) => a.add(n.p), new THREE.Vector3()).multiplyScalar(1 / 6).add(new THREE.Vector3(0.2, 2.0, 1.4));
    const CEN = nodes.reduce((a, n) => a.add(n.p), new THREE.Vector3()).multiplyScalar(1 / nodes.length);
    const sprites = nodes.map(n => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEXG[n.g], transparent: true, depthWrite: false })); s.position.copy(n.p); scene.add(s);
      const r = new THREE.Sprite(new THREE.SpriteMaterial({ map: RT[n.g], transparent: true, depthWrite: false })); r.position.copy(n.p); scene.add(r);
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: RW, transparent: true, depthWrite: false, opacity: 0 })); h.position.copy(n.p); scene.add(h);
      return { s, r, h };
    });
    const knn = (p, k, skip = -1) => nodes.map((n, j) => [n.p.distanceTo(p), j]).filter(([, j]) => j !== skip).sort((a, b) => a[0] - b[0]).slice(0, k).map(([, j]) => j);
    const E = new Map();
    nodes.forEach((n, i) => knn(n.p, 3, i).forEach(j => E.set(i < j ? `${i}-${j}` : `${j}-${i}`, [Math.min(i, j), Math.max(i, j)])));
    const edges = [...E.values()].map(([i, j], k) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 6), new THREE.MeshBasicMaterial({ color: 0x9cc4ff, transparent: true, opacity: 0.55 }));
      scene.add(m); return { i, j, m, d: rnd() };
    });
    const adj = nodes.map(() => new Set()); edges.forEach(({ i, j }) => { adj[i].add(j); adj[j].add(i); });
    // focus node: highest degree near the middle
    const v = nodes.map((n, i) => i).sort((a, b) => (adj[b].size - nodes[b].p.length() * 0.3) - (adj[a].size - nodes[a].p.length() * 0.3))[0];
    const hop1 = [...adj[v]], hop2 = [...new Set(hop1.flatMap(u => [...adj[u]]))].filter(u => u !== v && !adj[v].has(u));
    const msgs = hop1.map(u => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10), glow(0xf2c14e, 2.4)); scene.add(m); return { u, m, o: rnd() }; });
    const agg = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 12, 80), glow(0xf2c14e, 1.6)); agg.position.copy(nodes[v].p); scene.add(agg);
    // new patient
    const ns = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEXG[3], transparent: true, depthWrite: false })); scene.add(ns);
    const nr = new THREE.Sprite(new THREE.SpriteMaterial({ map: RT[3], transparent: true, depthWrite: false })); scene.add(nr);
    const nw = new THREE.Sprite(new THREE.SpriteMaterial({ map: RW, transparent: true, depthWrite: false })); scene.add(nw);
    const nnb = knn(newP, 3);
    const nEdges = nnb.map(j => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })); scene.add(m); return { j, m }; });
    const nMsgs = nnb.map(j => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10), glow(0xffffff, 2.4)); scene.add(m); return { j, m }; });
    const vp = nodes[v].p;
    const LBL = {
      node: { anchor: () => vp.clone().add(new THREE.Vector3(0, 0.45, 0)), title: 'Node = one fundus image', sub: 'its features: CNN embedding (+ topology)', color: '#ffffff' },
      edge: { anchor: () => nodes[edges[0].i].p.clone().lerp(nodes[edges[0].j].p, 0.5), title: 'Edge = similar images', sub: 'population graph', color: '#9cc4ff' },
      msg: { anchor: () => nodes[hop1[0]].p.clone().lerp(vp, 0.5), title: 'Messages from the neighbours', sub: 'graph neural network (GNN)', color: '#f2c14e' },
      agg: { anchor: () => vp.clone().add(new THREE.Vector3(0.62, 0, 0)), title: 'GraphSAGE update', sub: 'mean of all neighbours + the node itself', color: '#f2c14e' },
      h1: { anchor: () => nodes[hop1[1 % hop1.length]].p, title: '1 hop: layer 1', sub: 'direct neighbours', color: '#f2c14e' },
      h2: { anchor: () => nodes[hop2[0]].p, title: '2 hops: layer 2', sub: 'neighbours of neighbours', color: '#7fd4ff' },
      newp: { anchor: () => newP.clone().add(new THREE.Vector3(0, 0.45, 0)), title: 'New patient', sub: 'linked to the graph, graded in one pass', color: '#ffffff' },
    };
    const off = [0, 0, -1, -1];
    const OV = { cam: [CEN.x + 0.4, CEN.y + 4.0, CEN.z + 13.5], tgt: [CEN.x, CEN.y - 0.2, CEN.z] };
    const FOC = { cam: [vp.x + 2.8, vp.y + 1.8, vp.z + 9.5], tgt: [vp.x + 2.2, vp.y - 0.1, vp.z] };
    const init = { nodeA: 0, nodeS: 0.2, edge: 0, edgeA: 0.55, foc: 0, msg: 0, agg: 0, hop: 0, nw: 0, nwE: 0, nwG: 0, panel: 0, dimOthers: 0, orbit: 0, ...OV, cam: [CEN.x + 0.4, CEN.y + 7, CEN.z + 20] };
    const steps = [
      { chip: 'Each image becomes a node', dur: 3.4, s: { nodeA: 1, nodeS: 1, ...OV, orbit: 0.1 }, l: { node: [1, 0, 0.62, 0.16] } },
      { chip: 'Edges link similar images · a population graph', dur: 3.4, s: { edge: 1 }, l: { node: [1, 1, 0.62, 0.16], edge: [1, 0, 0.2, 0.82] } },
      { chip: 'GNN · each node receives messages from its neighbours', dur: 3.8, s: { foc: 1, msg: 1, dimOthers: 1, ...FOC, orbit: 0.06 },
        l: { node: off, edge: off, msg: [1, 0, 0.32, 0.22] } },
      { chip: 'GraphSAGE · average the neighbours, combine with the node', dur: 3.8, s: { agg: 1, panel: 1 },
        l: { msg: off, agg: [1, 0, 0.32, 0.82] } },
      { chip: 'Two layers · information from two hops away', dur: 3.6, s: { hop: 1, panel: 0, agg: 0.4, cam: [vp.x + 1.5, vp.y + 3.5, vp.z + 13], tgt: [vp.x, vp.y - 0.2, vp.z] },
        l: { msg: off, agg: off, h1: [1, 0, 0.3, 0.22], h2: [1, 0, 0.72, 0.8] } },
      { chip: 'Inductive · a new patient is graded without retraining', dur: 4.2, s: { hop: 0, foc: 0, msg: 0, agg: 0, dimOthers: 0, nw: 1, nwE: 1, nwG: 1, ...OV, orbit: 0.08 },
        l: { h1: off, h2: off, newp: [1, 0, 0.7, 0.2] } },
      { chip: 'GraphSAGE · the relational engine of TOPORET and DGTS', dur: 3.2, s: { orbit: 0.12, cam: [CEN.x + 0.4, CEN.y + 3.2, CEN.z + 13] },
        l: { newp: [1, 1, 0.7, 0.2] } },
    ];
    const apply = (st, info) => {
      const ph = info.phi;
      const dim = 1 - 0.65 * st.dimOthers;
      nodes.forEach((n, i) => {
        const near = i === v || adj[v].has(i);
        const a = st.nodeA * (near ? 1 : dim), s = 0.62 * st.nodeS;
        const sp = sprites[i]; sp.s.scale.set(s, s, 1); sp.r.scale.set(s * 1.22, s * 1.22, 1);
        sp.s.material.opacity = a; sp.r.material.opacity = a;
        let hl = 0, map = RW;
        if (i === v) hl = Math.max(st.foc, st.hop);
        else if (st.hop > 0 && adj[v].has(i)) { hl = st.hop; map = RGOLD; }
        else if (st.hop > 0 && hop2.includes(i)) { hl = st.hop; map = RCY; }
        sp.h.material.map = map; sp.h.material.opacity = hl * (0.75 + 0.25 * hump((ph * 2) % 1));
        const hs = s * (1.45 + 0.12 * hump((ph * 2) % 1)); sp.h.scale.set(hs, hs, 1);
      });
      edges.forEach(e => {
        const g = ease(clamp(st.edge * 1.5 - e.d * 0.5));
        cylBetween(e.m, nodes[e.i].p, nodes[e.j].p, g, 1);
        const near = e.i === v || e.j === v, two = st.hop > 0 && (adj[v].has(e.i) || adj[v].has(e.j));
        e.m.material.opacity = g * (near ? 0.9 : (two ? lerp(0.55 * dim, 0.75, st.hop) : 0.55 * dim));
        e.m.material.color.set(near && st.foc > 0.5 ? 0xf2c14e : 0x9cc4ff);
        e.m.visible = g > 0.005;
      });
      // messages travel from the neighbours to the focus node
      msgs.forEach(({ u, m, o }) => {
        let t, a;
        if (info.tr && st.msg < 0.999) { t = clamp(st.msg * 1.3 - o * 0.3); a = bump(t) * st.msg; }
        else { t = (ph * 2 + o) % 1; a = st.msg * Math.min(1, 4 * ph, 4 * (1 - ph)) * bump(t) * (1 - 0.6 * st.hop); }
        m.position.copy(nodes[u].p).lerp(vp, t); m.material.opacity = a; m.visible = a > 0.01; m.material.transparent = true;
        m.scale.setScalar(Math.max(0.01, a));
      });
      agg.material.emissiveIntensity = 1.6; agg.scale.setScalar(Math.max(1e-3, st.agg));
      agg.rotation.set(Math.PI / 2 + 0.3, TAU * ph, 0); agg.visible = st.agg > 0.01;
      // new patient flies in, connects, receives messages, gets its grade ring
      const fly = ease(clamp(st.nw * 1.6));
      const from = new THREE.Vector3(9, 4, 6);
      const np = from.clone().lerp(newP, fly);
      [ns, nr, nw].forEach(s => s.position.copy(np));
      ns.scale.set(0.8, 0.8, 1); ns.material.opacity = clamp(st.nw * 3);
      nw.scale.set(1.0, 1.0, 1); nw.material.opacity = clamp(st.nw * 3) * (1 - st.nwG);
      nr.scale.set(1.0, 1.0, 1); nr.material.opacity = st.nwG > 0 ? ease(clamp(st.nwG * 2.5 - 1.5)) : 0;
      nEdges.forEach(({ j, m }, k) => { const g = ease(clamp(st.nwE * 2.2 - 0.6 - k * 0.1)); cylBetween(m, newP, nodes[j].p, g, 1); m.visible = g > 0.005; });
      nMsgs.forEach(({ j, m }, k) => {
        const t = info.tr ? clamp(st.nwE * 2.4 - 1.25 - k * 0.05) : (ph * 1.5 + k / 3) % 1;
        m.position.copy(nodes[j].p).lerp(newP, t);
        const a = info.tr ? bump(t) : st.nwE * Math.min(1, 4 * ph, 4 * (1 - ph)) * bump(t);
        m.scale.setScalar(Math.max(0.01, a)); m.visible = a > 0.01;
      });
    };
    let curPanel = 0;
    const overlay = (st) => {
      if (st.panel <= 0.01) return;
      ctx.save();
      const x0 = W * 0.56, y0 = H * 0.14, w = W * 0.4, h = H * 0.4;
      panel(x0, y0, w, h, st.panel, 'GraphSAGE layer', 'for every node v, in parallel', 'rgba(242,193,78,0.7)');
      const y = y0 + 118 * K;
      text("h'(v)  =  ReLU( W · [ h(v)  ‖  m(v) ] )", x0 + 30 * K, y, 25, '#ffffff', 600);
      text('m(v)  =  mean of h(u) over all neighbours u of v', x0 + 30 * K, y + 38 * K, 19, '#f2c14e', 600);
      const ls = ['the node keeps its own features h(v)', 'and adds the average of its neighbours', 'two layers, hidden size 256 (TOPORET)', 'learns a function: works for unseen nodes'];
      ls.forEach((s, i) => text('•  ' + s, x0 + 30 * K, y + (88 + i * 32) * K, 18, '#c9dbf2'));
      ctx.restore();
    };
    return { init, steps, apply, overlay, labels: LBL, bloom: [0.35, 0.4, 0.82] };
  };

  // ---------------------------------------------------------------- persistent homology
  S.ph = async () => {
    const D = await (await fetch('img/ph_demo.json')).json();
    const SZ = 6.4, pts = D.points, N = pts.length;
    const plate = new THREE.Mesh(new RoundedBoxGeometry(SZ + 0.8, 0.12, SZ + 0.8, 4, 0.05), mat(0x10243c, { metalness: 0.4, roughness: 0.35 }));
    plate.position.y = -0.08; scene.add(plate);
    const pedge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SZ + 0.8, 0.12, SZ + 0.8)), new THREE.LineBasicMaterial({ color: 0x3d8bd9 }));
    pedge.position.y = -0.08; scene.add(pedge);
    const P3 = pts.map(([u, v]) => new THREE.Vector3((u - 0.5) * SZ, 0.06, (v - 0.5) * SZ));
    const Dm = pts.map(a => pts.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])));
    const nodes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 16, 10), glow(0xffffff, 1.4), N); scene.add(nodes);
    const balls = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: 0x2fbf7f, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), N);
    scene.add(balls);
    const MAXE = N * (N - 1) / 2;
    const eMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), new THREE.MeshBasicMaterial({ color: 0xf2c14e }), MAXE); scene.add(eMesh);
    const triGeo = new THREE.BufferGeometry();
    const tris = new THREE.Mesh(triGeo, new THREE.MeshBasicMaterial({ color: 0x2fbf7f, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); scene.add(tris);
    const ringIdx = D.ring;
    const loopT = ringIdx.map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 10), glow(0xffd640, 2.2)); scene.add(m); return m; });
    const popR = pts.map(() => rnd());
    const ringC = P3[ringIdx[0]].clone().set(ringIdx.reduce((s, i) => s + P3[i].x, 0) / ringIdx.length, 0.06, ringIdx.reduce((s, i) => s + P3[i].z, 0) / ringIdx.length);
    const LBL = {
      pts: { anchor: () => P3[ringIdx.length + 2], title: 'A point cloud', sub: 'e.g. branch points of the vessels', color: '#ffffff' },
      ball: { anchor: () => P3[ringIdx.length + 12], title: 'Ball of radius ε/2', sub: 'grows with the scale ε', color: '#7fe0b0' },
      merge: { anchor: () => P3[ringIdx.length + 4], title: 'Components merge', sub: 'an H0 bar ends', color: '#7fe0b0' },
      loop: { anchor: () => P3[ringIdx[3]], title: 'A loop is born', sub: 'an H1 bar starts', color: '#ffd640' },
      fill: { anchor: () => ringC, title: 'The hole fills in', sub: 'the H1 bar ends', color: '#ffd640' },
    };
    const off = [0, 0, -1, -1];
    const CAM = { cam: [-0.4, 9.4, 9.0], tgt: [2.0, -0.4, 0.3] };
    const init = { pop: 0, eps: 0, panel: 0, loop: 0, longHi: 0, desc: 0, breath: 0, orbit: 0, cam: [-0.6, 12, 12], tgt: [1.9, -0.4, 0.2] };
    const steps = [
      { chip: 'A point cloud · e.g. the branch points of the vessels', dur: 3.2, s: { pop: 1, ...CAM, orbit: 0.05 }, l: { pts: [1, 0, 0.3, 0.22] } },
      { chip: 'Grow a ball around each point · scale ε', dur: 3.6, s: { eps: 0.045, panel: 1, breath: 1 }, l: { pts: off, ball: [1, 0, 0.3, 0.84] } },
      { chip: 'Balls touch: edges appear, components merge (H0)', dur: 3.6, s: { eps: 0.095 }, l: { ball: off, merge: [1, 0, 0.3, 0.22] } },
      { chip: 'A loop appears · an H1 bar starts', dur: 3.6, s: { eps: 0.16, loop: 1 }, l: { merge: off, loop: [1, 0, 0.46, 0.2] } },
      { chip: 'The hole fills in · the H1 bar ends', dur: 4.0, s: { eps: 0.4, loop: 0 }, l: { loop: off, fill: [1, 0, 0.3, 0.86] } },
      { chip: 'Long bars = structure, short bars = noise', dur: 3.2, s: { longHi: 1, breath: 0 }, l: { fill: off } },
      { chip: 'Six descriptors per image (GUDHI)', dur: 3.4, s: { desc: 1, longHi: 0 }, l: {} },
    ];
    let cur = {};
    const idle = (st, phi) => { st.eps = st.eps + 0.012 * st.breath * hump(phi); };
    const apply = (st, info) => {
      cur = st;
      const M = new THREE.Matrix4();
      for (let i = 0; i < N; i++) { const s = Math.max(1e-4, ease(clamp(st.pop * 1.6 - popR[i] * 0.6))); nodes.setMatrixAt(i, M.makeScale(s, s, s).setPosition(P3[i])); }
      nodes.instanceMatrix.needsUpdate = true;
      const r = Math.max(1e-4, st.eps / 2 * SZ);
      const rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      for (let i = 0; i < N; i++) balls.setMatrixAt(i, new THREE.Matrix4().makeTranslation(P3[i].x, 0.02, P3[i].z).multiply(rot).multiply(new THREE.Matrix4().makeScale(r, r, 1)));
      balls.instanceMatrix.needsUpdate = true; balls.visible = st.eps > 0.002;
      let c = 0; const tv = []; const dummy = new THREE.Object3D();
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (Dm[i][j] <= st.eps) {
        cylBetween(dummy, P3[i], P3[j], 1, 1); dummy.updateMatrix(); eMesh.setMatrixAt(c++, dummy.matrix);
        for (let k = j + 1; k < N; k++) if (Dm[i][k] <= st.eps && Dm[j][k] <= st.eps) tv.push(P3[i].x, 0.04, P3[i].z, P3[j].x, 0.04, P3[j].z, P3[k].x, 0.04, P3[k].z);
      }
      eMesh.count = c; eMesh.instanceMatrix.needsUpdate = true;
      triGeo.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3));
      tris.material.opacity = 0.22;
      loopT.forEach((m, k) => {
        const a = P3[ringIdx[k]], b = P3[ringIdx[(k + 1) % ringIdx.length]];
        cylBetween(m, a.clone().setY(0.1), b.clone().setY(0.1), 1, 1); m.visible = st.loop > 0.01;
        m.material.emissiveIntensity = 2.2 * st.loop * (0.8 + 0.2 * hump((info.phi * 2) % 1)); m.scale.x = m.scale.z = Math.max(1e-3, st.loop);
      });
    };
    const overlay = () => {
      const st = cur; if (st.panel <= 0.01) return;
      ctx.save();
      const x0 = W * 0.6, y0 = H * 0.12, w = W * 0.36, h = H * 0.74, EM = D.max_edge;
      const bA = st.panel * (1 - st.desc);
      if (bA > 0.01) {
        panel(x0, y0, w, h, bA, 'Persistence barcode', 'computed with GUDHI on this point cloud');
        const ax0 = x0 + 64 * K, ax1 = x0 + w - 30 * K, sx = e => ax0 + (ax1 - ax0) * e / EM;
        const longest = Math.max(...D.H0.filter(b => b[1] < EM).map(b => b[1] - b[0]), ...D.H1.map(b => b[1] - b[0]));
        let y = y0 + 98 * K; const bh = 7 * K, gap = 3.2 * K;
        const live = (bars) => bars.filter(([b, d]) => st.eps >= b && st.eps < d).length;
        const group = (bars, col, name) => {
          text(name, x0 + 22 * K, y + 4 * K, 16, col, 700);
          bars.forEach(([b, d]) => {
            const isLong = (d - b) > 0.05 * longest;
            const dimF = st.longHi > 0 && !isLong ? 1 - 0.75 * st.longHi : 1;
            ctx.globalAlpha = bA * 0.12; ctx.fillStyle = '#ffffff'; ctx.fillRect(sx(b), y, Math.max(1, sx(d) - sx(b)), bh);
            if (st.eps > b) { ctx.globalAlpha = bA * dimF; ctx.fillStyle = col; ctx.fillRect(sx(b), y, Math.max(1.5 * K, sx(Math.min(d, st.eps)) - sx(b)), bh); }
            ctx.globalAlpha = bA; y += bh + gap;
          });
          y += 12 * K;
        };
        group(D.H1, '#ffd640', 'H1'); group(D.H0, '#7fe0b0', 'H0');
        const yb = y0 + h - 70 * K;
        ctx.strokeStyle = 'rgba(201,219,242,0.6)'; ctx.lineWidth = 1.2 * K; ctx.beginPath(); ctx.moveTo(ax0, yb); ctx.lineTo(ax1, yb); ctx.stroke();
        text('scale ε  →', ax1 - 80 * K, yb + 18 * K, 15, '#c9dbf2'); text('0', ax0 - 4 * K, yb + 18 * K, 15, '#c9dbf2');
        const cx = sx(st.eps);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * K; ctx.setLineDash([6 * K, 5 * K]);
        ctx.beginPath(); ctx.moveTo(cx, y0 + 86 * K); ctx.lineTo(cx, yb); ctx.stroke(); ctx.setLineDash([]);
        text('ε', cx - 5 * K, y0 + 80 * K, 18, '#ffffff', 700);
        // live counts
        text(`H0 components: ${live(D.H0)}`, x0 + 26 * K, yb + 46 * K, 19, '#7fe0b0', 600);
        text(`H1 loops: ${live(D.H1)}`, x0 + 260 * K, yb + 46 * K, 19, '#ffd640', 600);
        if (st.longHi > 0.01) {
          ctx.globalAlpha = bA * st.longHi;
          text('bright = long-lived (> 5% of the longest bar)', x0 + 26 * K, y0 + h - 108 * K, 15, '#ffffff', 600);
        }
      }
      if (st.desc > 0.01) {
        panel(x0, y0, w, h, st.desc, 'Six descriptors per image', 'computed for H0 and for H1', 'rgba(255,214,64,0.7)');
        const rows = [['Total persistence', 'Π = Σ (death − birth)'], ['Persistence entropy', 'E = − Σ p log p,   p = (d − b) / Π'], ['Long-lived bars', 'count of bars > 5% of the longest']];
        rows.forEach(([a, b], i) => {
          const y = y0 + (128 + i * 92) * K;
          text(a, x0 + 30 * K, y, 22, '#ffffff', 600); text(b, x0 + 30 * K, y + 32 * K, 18, '#c9dbf2');
          text('× H0', x0 + w - 150 * K, y, 18, '#7fe0b0', 700); text('× H1', x0 + w - 80 * K, y, 18, '#ffd640', 700);
        });
        text('= 6 numbers   (thesis: GUDHI, Vietoris–Rips,', x0 + 30 * K, y0 + h - 96 * K, 17, '#ffffff', 600);
        text('max edge 100 px, finite bars only)', x0 + 30 * K, y0 + h - 66 * K, 17, '#ffffff', 600);
      }
      ctx.restore();
    };
    return { init, steps, apply, overlay, idle, labels: LBL, bloom: [0.32, 0.35, 0.82] };
  };

  // ---------------------------------------------------------------- CORAL
  S.coral = async () => {
    const TEXG = await Promise.all([0, 1, 2, 3, 4].map(g => tex(`img/f${g}.png`)));
    const boxes = TEXG.map((t, g) => {
      const grp = new THREE.Group(); scene.add(grp);
      const b = new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.25, 0.5, 4, 0.1), mat(new THREE.Color(GCOL[g]).getHex(), { roughness: 0.35, transparent: true })); grp.add(b);
      const f = texPlane(t, 1.0); f.position.z = 0.26; grp.add(f);
      return { grp, b, f };
    });
    const SCAT = [[-3.8, 1.6, -1.2], [2.6, -1.4, 0.6], [-1.2, -1.9, 1.0], [3.6, 1.8, -0.8], [0.4, 1.2, -2.0]];
    const STAIR = [0, 1, 2, 3, 4].map(g => [(g - 2) * 1.7, -1.6 + g * 0.75, 0]);
    const SIDE = [0, 1, 2, 3, 4].map(g => [-5.4, -2.3 + g * 1.15, -1.0]);
    const RX = -1.0;
    const T = [-1.6, -0.5, 0.6, 1.7];                // thresholds along the score axis (illustrative)
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.2, 16), glow(0xc9dbf2, 0.6)); rod.position.set(RX, 0, 0); scene.add(rod);
    const planes = T.map((t, k) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.03, 64), new THREE.MeshStandardMaterial({ color: 0x9b6bd1, emissive: 0x9b6bd1, emissiveIntensity: 0.4, transparent: true, opacity: 0.35, depthWrite: false }));
      m.position.set(RX, t, 0); scene.add(m);
      const e = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.025, 8, 96), glow(0xb38ae6, 1.0)); e.rotation.x = Math.PI / 2; e.position.copy(m.position); scene.add(e);
      return { m, e };
    });
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 16), glow(0xffffff, 2.4)); scene.add(marker);
    const vec = []; for (let i = 0; i < 10; i++) {
      const v = rnd(); const c = new THREE.Color().setHSL(0.55 - 0.1 * v, 0.7, 0.35 + 0.35 * v);
      const m = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.2, 0.2, 2, 0.04), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5 + v }));
      m.position.set(-3.4, -1.1 + i * 0.25, 0); scene.add(m); vec.push(m);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 10), glow(0xf2c14e, 2.0)); scene.add(beam);
    const sig = x => 1 / (1 + Math.exp(-x));
    const prob = s => T.map(t => sig((s - t) * 1.5));
    const LBL = {
      soft: { anchor: () => boxes[2].grp.localToWorld(new THREE.Vector3(0, 0.62, 0)), title: 'Standard softmax', sub: 'five classes with no order', color: '#ffffff' },
      ord: { anchor: () => boxes[4].grp.localToWorld(new THREE.Vector3(0, 0.62, 0)), title: 'Grades are ordered', sub: '0 < 1 < 2 < 3 < 4', color: '#f2c14e' },
      vec: { anchor: () => vec[9].position.clone().add(new THREE.Vector3(0, 0.15, 0)), title: 'Image features h', sub: 'from the CNN', color: '#7fe0b0' },
      score: { anchor: () => marker.position.clone(), title: 'One score: wᵀh', sub: 'the same weights w for all questions', color: '#f2c14e' },
      ...Object.fromEntries(T.map((t, k) => [`q${k + 1}`, { anchor: () => new THREE.Vector3(RX + 1.25, t, 0), title: `Grade ≥ ${k + 1} ?`, sub: `threshold b${k + 1}`, color: '#b38ae6' }])),
    };
    const off = [0, 0, -1, -1];
    const init = { arr: 0, side: 0, boxA: 0, rodA: 0, vecA: 0, s: -2.8, sA: 0, panel: 0, sw: 0, orbit: 0, cam: [0.5, 1.6, 16], tgt: [0, 0, 0] };
    const qs = (v, d = 0) => Object.fromEntries([1, 2, 3, 4].map(k => [`q${k}`, [v, d, 0.3, 0]]));
    const steps = [
      { chip: 'A standard classifier · five unordered classes', dur: 3.2, s: { boxA: 1, cam: [0.5, 1.4, 13.5], orbit: 0.08 }, l: { soft: [1, 0, 0.42, 0.2] } },
      { chip: 'But the grades are ordered', dur: 3.4, s: { arr: 1 }, l: { soft: off, ord: [1, 0, 0.72, 0.2] } },
      { chip: 'CORAL · four yes/no questions on the same axis', dur: 3.8, s: { side: 1, rodA: 1, cam: [0.6, 1.0, 13.5], tgt: [1.2, 0, 0], orbit: 0.06 },
        l: { ord: off, q1: [1, 0, 0.26, 0.7], q2: [1, 0, 0.26, 0.57], q3: [1, 0, 0.26, 0.44], q4: [1, 0, 0.26, 0.31] } },
      { chip: 'One shared weight vector, one bias per question', dur: 3.6, s: { vecA: 1, sA: 1, s: -2.6, panel: 1 },
        l: { q1: [1, 1, 0.26, 0.7], q2: [1, 1, 0.26, 0.57], q3: [1, 1, 0.26, 0.44], q4: [1, 1, 0.26, 0.31], vec: [1, 0, 0.2, 0.22], score: [1, 0, 0.3, 0.88] } },
      { chip: 'Decoding · count the "yes" answers → Grade 3', dur: 4.0, s: { s: 1.15 },
        l: { vec: [1, 1, 0.2, 0.22], score: [1, 1, 0.3, 0.88], q1: [1, 0, 0.26, 0.7], q2: [1, 0, 0.26, 0.57], q3: [1, 0, 0.26, 0.44], q4: [1, 1, 0.26, 0.31] } },
      { chip: 'Ordered thresholds · the probabilities never cross', dur: 3.2, s: { sw: 1, orbit: 0.08 }, l: {} },
    ];
    // the positions of the question labels follow their thresholds in screen space
    const qpos = (k) => { const p = new THREE.Vector3(RX + 1.25, T[k - 1], 0).project(camera); return [(p.x + 1) / 2 + 0.025, (1 - p.y) / 2]; };
    let cur = {};
    const idle = (st, phi) => { if (st.sw > 0.5) st.s = 1.15 - 2.2 * hump(phi); };
    const apply = (st, info) => {
      cur = st;
      boxes.forEach(({ grp, b, f }, g) => {
        const p0 = SCAT[g], p1 = STAIR[g], p2 = SIDE[g];
        const a = ease(clamp(st.arr)), sd = ease(clamp(st.side));
        grp.position.set(lerp(lerp(p0[0], p1[0], a), p2[0], sd), lerp(lerp(p0[1], p1[1], a), p2[1], sd), lerp(lerp(p0[2], p1[2], a), p2[2], sd));
        grp.rotation.set(0.25 * (1 - a) * Math.sin(g * 2.1), (1 - a) * 0.6 * Math.cos(g * 1.7) + sd * 0.35, 0);
        grp.scale.setScalar(Math.max(1e-3, ease(clamp(st.boxA * 1.5 - g * 0.1)) * (1 - 0.45 * sd)));
        const pr = prob(st.s), grade = pr.filter(p => p > 0.5).length;
        const lit = st.sA > 0.5 && grade === g ? 1 : 0;
        b.material.emissive = new THREE.Color(GCOL[g]); b.material.emissiveIntensity = 0.15 + 1.1 * lit * st.sA;
      });
      rod.scale.y = Math.max(1e-3, st.rodA); rod.material.opacity = st.rodA;
      const pr = prob(st.s);
      planes.forEach(({ m, e }, k) => {
        const s = Math.max(1e-3, ease(clamp(st.rodA * 1.5 - k * 0.15)));
        m.scale.set(s, 1, s); e.scale.set(s, s, s);
        const yes = st.sA * pr[k];
        m.material.color.setRGB(lerp(0.61, 0.18, yes), lerp(0.42, 0.75, yes), lerp(0.82, 0.5, yes));
        m.material.emissive.copy(m.material.color); m.material.emissiveIntensity = 0.3 + 0.7 * yes;
        e.material.color.copy(m.material.color); e.material.emissive.copy(m.material.color);
      });
      vec.forEach((m, i) => m.scale.setScalar(Math.max(1e-3, ease(clamp(st.vecA * 1.5 - i * 0.05)))));
      marker.position.set(RX, st.s, 0); marker.scale.setScalar(Math.max(1e-3, st.sA));
      cylBetween(beam, new THREE.Vector3(-3.2, 0.1, 0), marker.position, Math.max(1e-3, st.sA), 1); beam.visible = st.sA > 0.01;
      // move question labels with the camera
      for (let k = 1; k <= 4; k++) { const [x, y] = qpos(k); LBL[`q${k}`].pos = [x, y]; }
    };
    const overlay = () => {
      const st = cur; if (st.panel <= 0.01) return;
      ctx.save();
      const x0 = W * 0.63, y0 = H * 0.12, w = W * 0.33, h = H * 0.7;
      panel(x0, y0, w, h, st.panel, 'P(Y ≥ k) = σ(wᵀh + b_k)', 'shared w, ordered biases b1 ≥ b2 ≥ b3 ≥ b4', 'rgba(179,138,230,0.8)');
      const pr = prob(st.s), grade = pr.filter(p => p > 0.5).length;
      const bx = x0 + 40 * K, bw = w - 150 * K;
      pr.forEach((p, k) => {
        const y = y0 + (120 + k * 62) * K;
        text(`Grade ≥ ${k + 1}`, bx, y - 16 * K, 17, '#ffffff', 600);
        ctx.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(bx, y, bw, 18 * K, 9 * K); ctx.fill();
        ctx.fillStyle = p > 0.5 ? '#2fbf7f' : '#b38ae6'; roundRect(bx, y, Math.max(4, bw * p), 18 * K, 9 * K); ctx.fill();
        text(p.toFixed(2), bx + bw + 14 * K, y + 9 * K, 17, '#ffffff', 600);
        text(p > 0.5 ? 'yes' : 'no', bx + bw + 64 * K, y + 9 * K, 17, p > 0.5 ? '#2fbf7f' : '#b38ae6', 700);
      });
      const yy = y0 + 390 * K;
      ctx.strokeStyle = 'rgba(201,219,242,0.4)'; ctx.lineWidth = 1 * K; ctx.beginPath(); ctx.moveTo(bx, yy - 22 * K); ctx.lineTo(x0 + w - 30 * K, yy - 22 * K); ctx.stroke();
      text('predicted grade = number of "yes"', bx, yy + 6 * K, 18, '#c9dbf2');
      text(`Grade ${grade}`, bx, yy + 52 * K, 34, GCOL[grade], 700);
      text('example values, for illustration', bx, y0 + h - 30 * K, 14, '#8fa6c4');
      ctx.restore();
    };
    return { init, steps, apply, overlay, idle, labels: LBL, bloom: [0.32, 0.35, 0.82] };
  };
  return S;
}
