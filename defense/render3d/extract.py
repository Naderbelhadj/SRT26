"""Enhances a real fundus image (circular crop) and extracts, with classical methods,
the layers explained on the slides: vessels, bright lesions (exudates), red lesions
(haemorrhages / microaneurysms), skeleton and branch points, optic disc and fovea."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
from skimage import exposure, morphology, measure, color
from skimage.filters import threshold_otsu, frangi

SRC, OUT, S = sys.argv[1], sys.argv[2], 896
im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(int).sum(2) > 40
ys, xs = np.nonzero(a)
im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)).resize((S, S), Image.LANCZOS)
yy, xx = np.mgrid[:S, :S]
r = np.hypot(yy - S / 2, xx - S / 2)
disk = r < S / 2 - 4
inner = r < S / 2 - 30

# enhancement: CLAHE on the value channel, mild saturation boost, unsharp masking
rgb = np.asarray(im).astype(float) / 255
hsv = color.rgb2hsv(rgb)
hsv[..., 2] = exposure.equalize_adapthist(hsv[..., 2], clip_limit=0.008, kernel_size=S // 6)
hsv[..., 1] = np.clip(hsv[..., 1] * 1.05, 0, 1)
enh = color.hsv2rgb(hsv)
enh_img = Image.fromarray((enh * 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(radius=3, percent=80, threshold=2))
enh = np.asarray(enh_img).astype(float) / 255
alpha = (ndi.gaussian_filter(disk.astype(float), 1.5) * 255).astype(np.uint8)

def rgba(mask_or_rgb, col=None, a=None):
    if col is None:
        out = np.dstack([(mask_or_rgb * 255).astype(np.uint8), alpha])
    else:
        m = mask_or_rgb.astype(float) if a is None else a
        out = np.zeros((S, S, 4), np.uint8)
        out[..., :3] = col
        out[..., 3] = (np.clip(m, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')

rgba(enh).save(f'{OUT}/retina_enh.png')
rgba(np.asarray(im).astype(float) / 255).save(f'{OUT}/retina_raw.png')

g = enh[..., 1]
gc = exposure.equalize_adapthist(g, clip_limit=0.02)
# optic disc: brightest smoothed region; fovea: darkest smoothed region at the expected distance
bl = ndi.gaussian_filter(enh.mean(2), S / 30)
bl[~inner] = 0
od = np.unravel_index(np.argmax(bl), bl.shape)
bd = ndi.gaussian_filter(enh.mean(2), S / 25)
dist = np.hypot(yy - od[0], xx - od[1])
search = inner & (dist > 0.22 * S) & (dist < 0.42 * S) & (abs(yy - od[0]) < 0.15 * S)
bd2 = np.where(search, bd, 9)
fov = np.unravel_index(np.argmin(bd2), bd2.shape)
od_r = 0.075 * S
od_zone = dist < od_r * 1.6

# bright lesions: white top-hat, yellow hue, outside the optic disc
wt = morphology.white_tophat(gc, morphology.disk(21))
hue = color.rgb2hsv(enh)[..., 0]
ex = (wt > np.percentile(wt[inner], 97.5)) & inner & ~od_zone & (hue > 0.06) & (hue < 0.2)
ex = morphology.remove_small_objects(ex, max_size=20)
# vessels: Frangi vesselness on the contrast-enhanced green channel (dark tubular structures),
# away from bright lesions whose borders also look like dark ridges
fr = frangi(gc, sigmas=range(3, 12, 2), black_ridges=True)
fr[~inner] = 0
near_ex = morphology.dilation(ex, morphology.disk(9))
v = (fr > np.percentile(fr[inner], 80)) & ~(dist < od_r * 0.5) & ~near_ex
v = morphology.remove_small_objects(v, max_size=700)
# red lesions: small dark compact blobs that are not vessels
bt = morphology.black_tophat(gc, morphology.disk(7))
rl = (bt > np.percentile(bt[inner], 99.4)) & inner & ~morphology.dilation(v, morphology.disk(4)) & ~od_zone
lab = measure.label(rl)
keep = np.zeros_like(rl)
for p in measure.regionprops(lab):
    if 12 <= p.area <= 400 and p.eccentricity < 0.9:
        keep[lab == p.label] = True
rl = morphology.dilation(keep, morphology.disk(2))
# skeleton and branch points
sk = morphology.skeletonize(v)
sk = morphology.remove_small_objects(sk, max_size=40, connectivity=2)
nb = ndi.convolve(sk.astype(int), np.ones((3, 3), int), mode='constant') - sk
bp = sk & (nb >= 3)
bpl = measure.label(morphology.dilation(bp, morphology.disk(2)))
branch = [tuple(int(c) for c in p.centroid) for p in measure.regionprops(bpl)]

rgba(v, (240, 248, 255)).save(f'{OUT}/layer_vessels.png')
rgba(ex, (255, 214, 64)).save(f'{OUT}/layer_exudates.png')
rgba(rl, (255, 70, 60)).save(f'{OUT}/layer_redlesions.png')
skel = morphology.dilation(sk, morphology.disk(1))
nodes = np.zeros((S, S), bool)
for y, x in branch:
    nodes |= np.hypot(yy - y, xx - x) < 6
L = np.zeros((S, S, 4), np.uint8)
L[skel] = (90, 230, 160, 255)
L[nodes] = (255, 255, 255, 255)
Image.fromarray(L, 'RGBA').save(f'{OUT}/layer_skeleton.png')

def centroid_of(mask, rmax=0.36):
    """Centroid of the largest component lying well inside the field of view."""
    lab = measure.label(mask)
    props = [p for p in measure.regionprops(lab) if np.hypot(p.centroid[0] - S / 2, p.centroid[1] - S / 2) < rmax * S]
    props = sorted(props, key=lambda p: -p.area)
    return [round(props[0].centroid[1] / S, 4), round(props[0].centroid[0] / S, 4)] if props else None

# a vessel point on a main arcade: thick vessel pixel about 0.2 S from the disc
vt = ndi.distance_transform_edt(v)
cand = np.where(v & (dist > 0.16 * S) & (dist < 0.24 * S), vt, 0)
vp = np.unravel_index(np.argmax(cand), cand.shape)
bsel = min(branch, key=lambda b: abs(np.hypot(b[0] - od[0], b[1] - od[1]) - 0.3 * S) + 0.5 * abs(b[0] - 0.3 * S))
ex_pt = centroid_of(ex)
cands = [p.centroid for p in measure.regionprops(measure.label(rl))
         if np.hypot(p.centroid[0] - S / 2, p.centroid[1] - S / 2) < 0.38 * S]
best = max(cands, key=lambda c: np.hypot(c[1] / S - ex_pt[0], c[0] / S - ex_pt[1])
           - 2 * abs(np.hypot(c[1] / S - 0.5, c[0] / S - 0.5) - 0.25))
red_pick = [round(best[1] / S, 4), round(best[0] / S, 4)]
info = {
    'optic_disc': [round(od[1] / S, 4), round(od[0] / S, 4)],
    'fovea': [round(fov[1] / S, 4), round(fov[0] / S, 4)],
    'vessel': [round(vp[1] / S, 4), round(vp[0] / S, 4)],
    'exudate': centroid_of(ex),
    'red_lesion': red_pick,
    'branch_point': [round(bsel[1] / S, 4), round(bsel[0] / S, 4)],
    'counts': {'vessel_px': int(v.sum()), 'exudate_px': int(ex.sum()), 'red_lesion_blobs': int(measure.label(keep).max()),
               'branch_points': len(branch)},
}
json.dump(info, open(f'{OUT}/landmarks.json', 'w'), indent=1)
print(json.dumps(info))

# branch points (normalised) and the Vietoris-Rips persistence of this point cloud, for the topology animation
import gudhi
Lsk = np.zeros((S, S, 4), np.uint8); Lsk[skel] = (90, 230, 160, 255)
Image.fromarray(Lsk, 'RGBA').save(f'{OUT}/layer_skeleton_only.png')
pts = np.array([[x / S, y / S] for y, x in branch])
st = gudhi.RipsComplex(points=pts, max_edge_length=0.2).create_simplex_tree(max_dimension=2)
st.compute_persistence()
bars = {d: sorted([[float(b), float(min(e, 0.2))] for b, e in st.persistence_intervals_in_dimension(d)],
                  key=lambda be: -(be[1] - be[0])) for d in (0, 1)}
json.dump({'points': pts.round(4).tolist(), 'H0': bars[0], 'H1': bars[1], 'max_edge': 0.2},
          open(f'{OUT}/topology.json', 'w'))
print('branch points', len(pts), 'H0 bars', len(bars[0]), 'H1 bars', len(bars[1]))
