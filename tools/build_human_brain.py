"""Build the human brain data used by the Brain Anatomy space (brains/human/).

Inputs (MNI152 space, 1 mm):
  * Harvard-Oxford cortical and subcortical max-probability atlases, 25% threshold (FSL;
    copies from github.com/neurodata/neuroparc, atlases/label/Human/).
  * Diedrichsen et al. 2009 probabilistic cerebellar atlas, most-probable labels
    (github.com/DiedrichsenLab/cerebellar_atlases, Diedrichsen_2009/atl-Anatom_space-MNI_dseg.nii).
Label names follow FSL's HarvardOxford-Cortical/Subcortical .xml order. (The neuroparc CSVs mislabel a few:
cortical 7 is the precentral gyrus and subcortical 1-11 are the LEFT side; both checked from label centroids.)

Output: one combined label volume at 2 mm (majority vote of each 2x2x2 block), cropped to the brain, gzipped
and base64-encoded as text (labels-2mm.b64), plus labels.json (grid, origin and the meaning of every label).
The page turns each label into a smooth 3D surface in the browser (brains/mesher.js).
  labels 1-48  : Harvard-Oxford cortical areas (both sides; the page splits left/right by x)
  labels 49-63 : Harvard-Oxford subcortical structures kept (thalamus ... accumbens, brainstem)
  label 64     : cerebellum (all lobules and nuclei, Diedrichsen 2009)

Usage: python3 tools/build_human_brain.py <HO cort .nii.gz> <HO sub .nii.gz> <cerebellum dseg .nii> <out dir>
"""
import base64, gzip, json, sys
import numpy as np, nibabel as nib
from scipy.ndimage import affine_transform

CORT = ['Frontal Pole', 'Insular Cortex', 'Superior Frontal Gyrus', 'Middle Frontal Gyrus',
        'Inferior Frontal Gyrus, pars triangularis', 'Inferior Frontal Gyrus, pars opercularis', 'Precentral Gyrus',
        'Temporal Pole', 'Superior Temporal Gyrus, anterior division', 'Superior Temporal Gyrus, posterior division',
        'Middle Temporal Gyrus, anterior division', 'Middle Temporal Gyrus, posterior division',
        'Middle Temporal Gyrus, temporooccipital part', 'Inferior Temporal Gyrus, anterior division',
        'Inferior Temporal Gyrus, posterior division', 'Inferior Temporal Gyrus, temporooccipital part',
        'Postcentral Gyrus', 'Superior Parietal Lobule', 'Supramarginal Gyrus, anterior division',
        'Supramarginal Gyrus, posterior division', 'Angular Gyrus', 'Lateral Occipital Cortex, superior division',
        'Lateral Occipital Cortex, inferior division', 'Intracalcarine Cortex', 'Frontal Medial Cortex',
        'Juxtapositional Lobule Cortex (supplementary motor cortex)', 'Subcallosal Cortex', 'Paracingulate Gyrus',
        'Cingulate Gyrus, anterior division', 'Cingulate Gyrus, posterior division', 'Precuneous Cortex', 'Cuneal Cortex',
        'Frontal Orbital Cortex', 'Parahippocampal Gyrus, anterior division', 'Parahippocampal Gyrus, posterior division',
        'Lingual Gyrus', 'Temporal Fusiform Cortex, anterior division', 'Temporal Fusiform Cortex, posterior division',
        'Temporal Occipital Fusiform Cortex', 'Occipital Fusiform Gyrus', 'Frontal Operculum Cortex',
        'Central Opercular Cortex', 'Parietal Operculum Cortex', 'Planum Polare', "Heschl's Gyrus",
        'Planum Temporale', 'Supracalcarine Cortex', 'Occipital Pole']
LOBE = {}
for i in [1, 3, 4, 5, 6, 7, 25, 26, 33, 41]: LOBE[i] = 'frontal'
for i in [17, 18, 19, 20, 21, 31, 42, 43]: LOBE[i] = 'parietal'
for i in [8, 9, 10, 11, 12, 13, 14, 15, 16, 37, 38, 44, 45, 46]: LOBE[i] = 'temporal'
for i in [22, 23, 24, 32, 36, 39, 40, 47, 48]: LOBE[i] = 'occipital'
for i in [2]: LOBE[i] = 'insula'
for i in [27, 28, 29, 30, 34, 35]: LOBE[i] = 'limbic'
assert sorted(LOBE) == list(range(1, 49))
# FSL subcortical order: 1-11 left, 12-21 right; cortex, white matter and ventricles are not kept
SUB = {4: ('thalamus', 'L'), 5: ('caudate', 'L'), 6: ('putamen', 'L'), 7: ('pallidum', 'L'), 8: ('brainstem', 'M'),
       9: ('hippocampus', 'L'), 10: ('amygdala', 'L'), 11: ('accumbens', 'L'), 15: ('thalamus', 'R'), 16: ('caudate', 'R'),
       17: ('putamen', 'R'), 18: ('pallidum', 'R'), 19: ('hippocampus', 'R'), 20: ('amygdala', 'R'), 21: ('accumbens', 'R')}
PART = {'caudate': 'basal', 'putamen': 'basal', 'pallidum': 'basal'}


def main(cort_p, sub_p, cb_p, out):
    cort, sub, cb = nib.load(cort_p), nib.load(sub_p), nib.load(cb_p)
    C = np.asarray(cort.dataobj).round().astype(np.uint8)
    S = np.asarray(sub.dataobj).round().astype(np.uint8)
    M = np.linalg.inv(cb.affine) @ cort.affine                       # cerebellum resampled onto the HO grid
    Bc = affine_transform(np.asarray(cb.dataobj).astype(np.uint8), M[:3, :3], M[:3, 3], output_shape=C.shape, order=0)
    L = np.zeros(C.shape, np.uint8); L[C > 0] = C[C > 0]
    labels = {i: dict(name=CORT[i - 1], part=LOBE[i], kind='cortex') for i in range(1, 49)}
    for n, (k, (key, hemi)) in enumerate(SUB.items()):
        L[S == k] = 49 + n
        labels[49 + n] = dict(name=key, part=PART.get(key, key), kind='deep' if key != 'brainstem' else 'hindbrain', hemi=hemi)
    L[(Bc > 0) & (L == 0)] = 64
    labels[64] = dict(name='cerebellum', part='cerebellum', kind='hindbrain')
    # 2 mm: majority label of each 2x2x2 block (background only wins if the block is mostly empty)
    sh = (np.array(L.shape) // 2) * 2
    blocks = L[:sh[0], :sh[1], :sh[2]].reshape(sh[0] // 2, 2, sh[1] // 2, 2, sh[2] // 2, 2).transpose(0, 2, 4, 1, 3, 5).reshape(-1, 8)
    out2 = np.zeros(len(blocks), np.uint8); best = np.zeros(len(blocks), np.int16)
    for lab in range(1, 65):
        cnt = (blocks == lab).sum(1).astype(np.int16)
        win = (cnt > best) & (cnt >= 3)
        out2[win] = lab; best = np.maximum(best, cnt)
    L2 = out2.reshape(sh // 2)
    nz = np.argwhere(L2 > 0); lo, hi = nz.min(0), nz.max(0) + 1
    V = np.ascontiguousarray(L2[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]])
    # world (MNI mm) of voxel (i,j,k) in V: x = 90 - 2*(i+lo0) - 0.5, y = -126 + 2*(j+lo1) + 0.5, z = -72 + 2*(k+lo2) + 0.5
    A = cort.affine
    origin = (A @ np.array([2 * lo[0] + 0.5, 2 * lo[1] + 0.5, 2 * lo[2] + 0.5, 1]))[:3]
    open(f'{out}/labels-2mm.b64', 'w').write(base64.b64encode(gzip.compress(V.tobytes(order='F'), 9, mtime=0)).decode())
    json.dump(dict(shape=list(map(int, V.shape)), order='x fastest (Fortran order)', voxel_mm=2,
                   origin_mm=[round(float(x), 2) for x in origin], step_mm=[float(A[0, 0]) * 2, float(A[1, 1]) * 2, float(A[2, 2]) * 2],
                   space='MNI152 (x right, y front, z up)', labels={str(k): v for k, v in labels.items()},
                   sources=['Harvard-Oxford cortical and subcortical atlases (FSL), max-probability maps, 25% threshold',
                            'Diedrichsen et al. 2009 probabilistic atlas of the human cerebellum, most probable labels']),
              open(f'{out}/labels.json', 'w'), indent=1)
    print('grid', V.shape, 'labels present', len(np.unique(V)) - 1)


if __name__ == '__main__':
    main(*sys.argv[1:5])
