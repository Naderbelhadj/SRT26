"""Data for the explainer stories: feature maps of the real fundus image (first layer: classical
filters; deeper layers: random 3x3 convolutions + ReLU + max-pooling, i.e. an untrained CNN, for
illustration), and a point cloud with its Vietoris-Rips barcode computed with GUDHI."""
import json, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage import morphology
import gudhi

OUT = sys.argv[1]
im = np.asarray(Image.open(f'{OUT}/retina_enh.png').convert('RGBA').resize((256, 256), Image.LANCZOS)).astype(float) / 255
alpha = im[..., 3]
g = im[..., 1]
def norm(a, m=None):
    m = (alpha > 0.5) if m is None else m
    a = a - np.percentile(a[m], 1); a = a / (np.percentile(a[m], 99.5) + 1e-9)
    return np.clip(a, 0, 1)
def save(a, name, al=None):
    a = norm(a, None if al is None else al > 0.5)
    # cool-to-warm palette: dark navy -> cyan -> white
    c = np.stack([np.clip(2 * a - 1, 0, 1), np.clip(1.6 * a, 0, 1) * 0.9 + 0.05, 0.25 + 0.75 * np.clip(1.3 * a, 0, 1)], -1)
    A = alpha if al is None else al
    Image.fromarray((np.dstack([c, A]) * 255).astype(np.uint8), 'RGBA').save(f'{OUT}/cnn/{name}.png')
l1 = [np.abs(ndi.sobel(g, 1)), np.abs(ndi.sobel(g, 0)), np.abs(ndi.laplace(ndi.gaussian_filter(g, 1.5))),
      morphology.black_tophat(g, morphology.disk(5)), morphology.white_tophat(g, morphology.disk(7)), ndi.gaussian_filter(g, 3)]
for i, a in enumerate(l1): save(a * (alpha > 0.5), f'l1_{i}')
rng = np.random.default_rng(42)
prev, al = [norm(a) for a in l1], alpha
for L, n in [(2, 8), (3, 12), (4, 16)]:
    maps = []
    for j in range(n):
        acc = sum(ndi.convolve(p, rng.normal(size=(3, 3))) for p in prev)
        acc = np.maximum(acc, 0)
        acc = acc[:acc.shape[0] // 2 * 2, :acc.shape[1] // 2 * 2]
        acc = acc.reshape(acc.shape[0] // 2, 2, acc.shape[1] // 2, 2).max((1, 3))
        maps.append(acc)
    al = al.reshape(al.shape[0] // 2, 2, al.shape[1] // 2, 2).min((1, 3))
    for j, a in enumerate(maps):
        big = np.kron(norm(a, al > 0.5), np.ones((2 ** (L - 1), 2 ** (L - 1))))
        save(big, f'l{L}_{j}', np.kron(al, np.ones((2 ** (L - 1), 2 ** (L - 1)))))
    prev = [norm(a, al > 0.5) for a in maps]

# point cloud for persistent homology: two clusters, a ring (one loop) and a few isolated points
r = np.random.default_rng(7)
ring = [[0.62 + 0.2 * np.cos(t), 0.5 + 0.2 * np.sin(t)] for t in np.linspace(0, 2 * np.pi, 13, endpoint=False)]
c1 = (r.normal(size=(9, 2)) * 0.035 + [0.2, 0.3]).tolist()
c2 = (r.normal(size=(7, 2)) * 0.03 + [0.25, 0.75]).tolist()
iso = [[0.08, 0.55], [0.95, 0.15], [0.45, 0.08]]
pts = np.array(ring + c1 + c2 + iso)
pts += r.normal(size=pts.shape) * 0.006
st = gudhi.RipsComplex(points=pts, max_edge_length=0.6).create_simplex_tree(max_dimension=2)
st.compute_persistence()
bars = {d: sorted([[float(b), float(e) if np.isfinite(e) else 0.6] for b, e in st.persistence_intervals_in_dimension(d)],
                  key=lambda x: -(x[1] - x[0])) for d in (0, 1)}
json.dump({'points': pts.round(4).tolist(), 'H0': bars[0], 'H1': bars[1], 'max_edge': 0.6, 'ring': list(range(13))},
          open(f'{OUT}/ph_demo.json', 'w'))
print('H1', bars[1]); print('H0 top', bars[0][:6], 'n', len(bars[0]))
