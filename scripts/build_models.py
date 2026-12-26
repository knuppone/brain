#!/usr/bin/env python3
"""Build the brain meshes used by Brain Explorer.

Inputs (downloaded by scripts/fetch_sources.sh into a source directory):
  - FreeSurfer pial surface on the fsaverage mesh (lh.pial, niivue demo images)
  - Desikan-Killiany labels on fsaverage5 and subcortical surfaces (ENIGMA Toolbox)
  - AAL atlas volume (niivue demo images)

Output: public/models/*.glb in "scene space": centimetres, +X = subject's left,
+Y = up, +Z = front (so a camera on +Z looks at the face).

Usage: python3 scripts/build_models.py <source_dir> [out_dir]
"""
import json
import sys
from pathlib import Path

import fast_simplification
import nibabel as nib
import numpy as np
import trimesh
from scipy import ndimage as ndi
from skimage import measure

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "public/models")
OUT.mkdir(parents=True, exist_ok=True)

APARC = [
    "unknown", "bankssts", "caudalanteriorcingulate", "caudalmiddlefrontal", "corpuscallosum",
    "cuneus", "entorhinal", "fusiform", "inferiorparietal", "inferiortemporal", "isthmuscingulate",
    "lateraloccipital", "lateralorbitofrontal", "lingual", "medialorbitofrontal", "middletemporal",
    "parahippocampal", "paracentral", "parsopercularis", "parsorbitalis", "parstriangularis",
    "pericalcarine", "postcentral", "posteriorcingulate", "precentral", "precuneus",
    "rostralanteriorcingulate", "rostralmiddlefrontal", "superiorfrontal", "superiorparietal",
    "superiortemporal", "supramarginal", "frontalpole", "temporalpole", "transversetemporal", "insula",
]
SCTX = ["accumbens", "amygdala", "caudate", "hippocampus", "pallidum", "putamen", "thalamus", "ventricle"]


def to_scene(v_ras_mm):
    v = np.asarray(v_ras_mm, dtype=np.float64)
    return np.stack([-v[:, 0], v[:, 2], v[:, 1]], axis=1) / 10.0


def flip(faces):
    # to_scene is a proper rotation, so winding is preserved; helper kept for mirrored data.
    return faces[:, ::-1]


def smooth_normals(verts, faces):
    m = trimesh.Trimesh(verts, faces, process=False)
    return np.asarray(m.vertex_normals)


def mesh(verts, faces, name, normals=None, colors=None):
    m = trimesh.Trimesh(verts, faces, process=False, vertex_normals=normals)
    if colors is not None:
        m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=colors)
    m.metadata["name"] = name
    return m


def decimate(verts, faces, target_faces):
    if len(faces) <= target_faces:
        return verts, faces
    v, f = fast_simplification.simplify(
        verts.astype(np.float32), faces.astype(np.int32), target_count=int(target_faces)
    )
    return v.astype(np.float64), f


def taubin(verts, faces, iters=10):
    m = trimesh.Trimesh(verts, faces, process=False)
    trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=-0.53, iterations=iters)
    return np.asarray(m.vertices)


def volume_surface(mask_or_field, affine, level, sigma=0.0, target=None, smooth=8):
    field = mask_or_field.astype(np.float32)
    if sigma:
        field = ndi.gaussian_filter(field, sigma)
    v, f, _, _ = measure.marching_cubes(field, level)
    v = nib.affines.apply_affine(affine, v)
    # marching_cubes normals point toward lower values (outward for masks) when
    # the affine is not mirrored; fix globally below.
    if smooth:
        v = taubin(v, f, smooth)
    if target:
        v, f = decimate(v, f, target)
    m = trimesh.Trimesh(v, f, process=True)
    if m.volume < 0:
        m.invert()
    return np.asarray(m.vertices), np.asarray(m.faces)


def export(meshes, filename):
    scene = trimesh.Scene()
    for m in meshes:
        scene.add_geometry(m, node_name=m.metadata["name"], geom_name=m.metadata["name"])
    data = scene.export(file_type="glb")
    (OUT / filename).write_bytes(data)
    print(f"  {filename}: {len(meshes)} meshes, {len(data) / 1e6:.2f} MB")


# ----------------------------------------------------------------- cortex
def fold_depth(v_mm):
    """How far each vertex sits below the hemisphere's outer envelope, in mm.

    The envelope is the morphological closing of the voxelised surface: it bridges the
    sulci, so gyral crowns come out near 0 and sulcal fundi 10-20 mm deep.
    """
    vox = 1.5
    lo = v_mm.min(axis=0) - 24
    ijk = np.round((v_mm - lo) / vox).astype(int)
    shape = ijk.max(axis=0) + 17
    shell = np.zeros(shape, bool)
    shell[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = True
    shell = ndi.binary_dilation(shell, iterations=1)
    solid = ndi.binary_fill_holes(shell)
    hull = ndi.binary_closing(solid, iterations=8)
    hull = ndi.binary_fill_holes(hull)
    inside = ndi.distance_transform_edt(hull) * vox
    c = ((v_mm - lo) / vox).T
    d = ndi.map_coordinates(inside.astype(np.float32), c, order=1, mode="nearest")
    return np.clip(d - vox, 0, None)


def smooth_scalar(values, faces, n, iters):
    """Laplacian smoothing of a per-vertex scalar over the mesh."""
    import scipy.sparse as sp
    i = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2], faces[:, 1], faces[:, 2], faces[:, 0]])
    j = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0], faces[:, 0], faces[:, 1], faces[:, 2]])
    A = sp.coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr()
    A.data[:] = 1
    deg = np.asarray(A.sum(axis=1)).ravel()
    v = values.astype(np.float64)
    for _ in range(iters):
        v = 0.5 * v + 0.5 * (A @ v) / np.maximum(deg, 1)
    return v


def propagate_labels(labels, faces, n):
    """Spread labels known on the first len(labels) vertices to all n vertices along mesh edges.

    A multi-source breadth-first search: every vertex takes the label of the labelled vertex
    that reaches it first, i.e. (approximately) the geodesically nearest one.
    """
    import scipy.sparse as sp
    i = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2]])
    j = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0]])
    A = sp.coo_matrix((np.ones(len(i), bool), (i, j)), shape=(n, n)).tocsr()
    A = (A + A.T).tocsr()
    out = np.full(n, -1, int)
    out[:len(labels)] = labels
    frontier = np.arange(len(labels))
    while len(frontier):
        nxt = []
        for v in frontier:
            nb = A.indices[A.indptr[v]:A.indptr[v + 1]]
            new = nb[out[nb] < 0]
            out[new] = out[v]
            nxt.append(new)
        frontier = np.concatenate(nxt) if nxt else np.array([], int)
    return out


def build_cortex():
    """One mesh per hemisphere from the full-resolution FreeSurfer pial surface.

    Geometry: lh.pial on the fsaverage mesh (163,842 vertices), decimated. Region labels are
    Desikan-Killiany on fsaverage5, whose vertices are the first 10,242 of the full mesh; the
    rest are filled in along the surface. The right hemisphere is the left one mirrored.

    Per-vertex data is packed into the colour attribute for the cortex shader:
      R = region id (0-35) / 255, G = fold depth (0-1 for 0-16 mm), B = curvature (0.5 = flat).
    """
    print("cortex")
    from scipy.spatial import cKDTree
    v_full, f_full = nib.freesurfer.read_geometry(str(SRC / "lh.pial"))
    v_full, f_full = v_full.astype(np.float64), f_full.astype(np.int64)
    lab5 = np.loadtxt(SRC / "aparc_fsa5.csv", delimiter=",").astype(int)[:10242]
    lab_full = propagate_labels(lab5, f_full, len(v_full))
    # the coarse labels leave blocky borders: a few rounds of neighbourhood majority vote round them off
    import scipy.sparse as sp
    ii = np.concatenate([f_full[:, 0], f_full[:, 1], f_full[:, 2], f_full[:, 1], f_full[:, 2], f_full[:, 0]])
    jj = np.concatenate([f_full[:, 1], f_full[:, 2], f_full[:, 0], f_full[:, 0], f_full[:, 1], f_full[:, 2]])
    A = sp.coo_matrix((np.ones(len(ii)), (ii, jj)), shape=(len(v_full), len(v_full))).tocsr()
    A.data[:] = 1
    A = A + sp.identity(len(v_full)) * 1.5
    for _ in range(14):
        votes = A @ np.eye(len(APARC))[lab_full]
        lab_full = votes.argmax(axis=1)
    v_mm, faces = decimate(v_full, f_full, 150000)
    m = trimesh.Trimesh(v_mm, faces, process=True)
    if m.volume < 0:
        m.invert()
    v_mm, faces = np.asarray(m.vertices), np.asarray(m.faces)
    n = len(v_mm)
    lab = lab_full[cKDTree(v_full).query(v_mm)[1]]
    depth = smooth_scalar(fold_depth(v_mm), faces, n, 2)
    lap = np.stack([smooth_scalar(v_mm[:, k], faces, n, 1) for k in range(3)], axis=1) - v_mm
    curv = smooth_scalar(-(lap * np.asarray(m.vertex_normals)).sum(axis=1) * 2.0, faces, n, 1)
    print(f"   {n} vertices, {len(faces)} faces, depth max {depth.max():.1f} mm, curv p1/p99 {np.percentile(curv, 1):.2f}/{np.percentile(curv, 99):.2f}")
    col = np.zeros((n, 4), np.uint8)
    col[:, 0] = lab
    col[:, 1] = np.clip(depth / 16.0, 0, 1) * 255
    col[:, 2] = np.clip(0.5 + curv * 1.6, 0, 1) * 255
    col[:, 3] = 255
    out, centroids = [], {}
    for hemi in ["lh", "rh"]:
        vv, ff = v_mm.copy(), faces
        if hemi == "rh":
            vv[:, 0] *= -1
            ff = faces[:, ::-1]
        verts = to_scene(vv)
        out.append(mesh(verts, ff, f"ctx-{hemi}", smooth_normals(verts, ff), col))
        for li, name in enumerate(APARC):
            sel = lab == li
            if sel.any():
                centroids[f"ctx-{hemi}-{name}"] = verts[sel].mean(axis=0).round(3).tolist()
    export(out, "cortex.glb")
    return centroids


# ------------------------------------------------------------ subcortical
def build_subcortical():
    print("subcortical")
    out, centroids = [], {}
    for hemi in ["lh", "rh"]:
        g = nib.load(SRC / f"sctx_{hemi}.gii")
        v_mm, faces = g.darrays[0].data.astype(np.float64), g.darrays[1].data.astype(np.int64)
        whole = trimesh.Trimesh(v_mm, faces, process=False)
        parts = whole.split(only_watertight=False)
        parts = [p for p in parts if len(p.faces) > 200]
        info = [(p.centroid.round(1).tolist(), len(p.faces), round(float(abs(p.volume)))) for p in parts]
        print("  ", hemi, len(parts), "components", info)
        assert len(parts) == len(SCTX), "unexpected subcortical component count"
        for name, p in zip(SCTX, parts):
            v, f = decimate(np.asarray(p.vertices), np.asarray(p.faces), max(900, len(p.faces) // 4))
            m = trimesh.Trimesh(v, f, process=True)
            if m.volume < 0:
                m.invert()
            verts = to_scene(m.vertices)
            key = f"sub-{hemi}-{name}"
            out.append(mesh(verts, np.asarray(m.faces), key, smooth_normals(verts, np.asarray(m.faces))))
            centroids[key] = verts.mean(axis=0).round(3).tolist()
    export(out, "subcortical.glb")
    return centroids


# ------------------------------------------------------------- cerebellum
def build_cerebellum():
    print("cerebellum")
    img = nib.load(SRC / "aal.nii.gz")
    d = np.asarray(img.dataobj)
    out, centroids = [], {}
    groups = {
        "cb-lh": [91, 93, 95, 97, 99, 101, 103, 105, 107],
        "cb-rh": [92, 94, 96, 98, 100, 102, 104, 106, 108],
        "cb-vermis": list(range(109, 117)),
    }
    whole = np.isin(d, sum(groups.values(), []))
    whole = ndi.binary_closing(whole, iterations=2)
    v_mm, f = volume_surface(whole, img.affine, 0.5, sigma=1.0, target=26000, smooth=6)
    # assign each face to hemisphere / vermis by nearest labelled voxel
    lab_vol = np.zeros(d.shape, dtype=np.uint8)
    for gi, ids in enumerate(groups.values(), start=1):
        lab_vol[np.isin(d, ids)] = gi
    nearest = ndi.distance_transform_edt(lab_vol == 0, return_distances=False, return_indices=True)
    cent = v_mm[f].mean(axis=1)
    ijk = np.round(nib.affines.apply_affine(np.linalg.inv(img.affine), cent)).astype(int)
    ijk = np.clip(ijk, 0, np.array(d.shape) - 1)
    ni = nearest[:, ijk[:, 0], ijk[:, 1], ijk[:, 2]]
    face_lab = lab_vol[ni[0], ni[1], ni[2]]
    verts = to_scene(v_mm)
    normals = smooth_normals(verts, f)
    for gi, key in enumerate(groups.keys(), start=1):
        ff = f[face_lab == gi]
        used, inv = np.unique(ff, return_inverse=True)
        out.append(mesh(verts[used], inv.reshape(-1, 3), key, normals[used]))
        centroids[key] = verts[used].mean(axis=0).round(3).tolist()
    export(out, "cerebellum.glb")
    return centroids


# -------------------------------------------------------------- brainstem
def build_brainstem():
    """Sculpted from published MNI landmarks: no openly licensed brainstem surface
    was available, so the stem is an implicit model (midbrain, pons, medulla)."""
    print("brainstem")
    aff = np.array([[1, 0, 0, -30], [0, 1, 0, -60], [0, 0, 1, -75], [0, 0, 0, 1]], dtype=float)
    shape = (61, 61, 76)
    ii, jj, kk = np.meshgrid(*[np.arange(s) for s in shape], indexing="ij")
    X, Y, Z = ii - 30.0, jj - 60.0, kk - 75.0
    # axis of the stem: from midbrain top to medulla bottom (slopes backward going down)
    top, bot = np.array([0, -20.0, -4.0]), np.array([0, -43.0, -66.0])
    ax = (bot - top) / np.linalg.norm(bot - top)
    L = np.linalg.norm(bot - top)
    P = np.stack([X, Y, Z], -1) - top
    t = (P @ ax)
    radial = P - t[..., None] * ax
    # local frame: lateral (x) and antero-posterior in the plane perpendicular to the axis
    ap_dir = np.cross(ax, np.array([1.0, 0, 0]))
    ap_dir /= np.linalg.norm(ap_dir)
    if ap_dir[1] < 0:
        ap_dir = -ap_dir
    lx, la = radial[..., 0], radial @ ap_dir
    s = np.clip(t / L, -0.2, 1.2)

    def prof(points):
        xs, ys = zip(*points)
        return np.interp(s, xs, ys)

    # half-widths (mm) along the stem: midbrain -> pons bulge -> medulla taper
    rx = prof([(0, 15), (0.14, 15.5), (0.26, 15), (0.42, 17), (0.58, 15), (0.68, 10.5), (0.85, 8), (1, 6.5)])
    ra = prof([(0, 12), (0.14, 12), (0.26, 12.5), (0.42, 15.5), (0.58, 13), (0.68, 8.5), (0.85, 7.5), (1, 6.5)])
    # pons bulges forward: shift the centre anteriorly there
    shift = prof([(0, 0), (0.24, 0.5), (0.42, 4.5), (0.6, 1.5), (0.7, 0), (1, 0)])
    field = 1.0 - np.sqrt((lx / rx) ** 2 + ((la - shift) / ra) ** 2)
    # cerebral peduncles: a shallow groove on the front of the midbrain
    groove = np.exp(-(lx / 3.0) ** 2) * np.clip(1 - s / 0.22, 0, 1) * (la > 0) * 0.28
    field -= groove
    field = np.minimum(field, np.minimum(t / 5.0 + 0.4, (L - t) / 5.0 + 0.4))
    v_mm, f = volume_surface(field, aff, 0.0, sigma=1.0, target=9000, smooth=6)
    verts = to_scene(v_mm)
    normals = smooth_normals(verts, f)
    cent_t = ((v_mm[f].mean(axis=1) - top) @ ax) / L
    names = np.where(cent_t < 0.25, 0, np.where(cent_t < 0.66, 1, 2))
    out, centroids = [], {}
    for gi, key in enumerate(["bs-midbrain", "bs-pons", "bs-medulla"]):
        ff = f[names == gi]
        used, inv = np.unique(ff, return_inverse=True)
        out.append(mesh(verts[used], inv.reshape(-1, 3), key, normals[used]))
        centroids[key] = verts[used].mean(axis=0).round(3).tolist()
    export(out, "brainstem.glb")
    return centroids



if __name__ == "__main__":
    only = set(sys.argv[3:])
    cents = {}
    meta_path = OUT / "centroids.json"
    if meta_path.exists():
        cents = json.loads(meta_path.read_text())
    steps = {
        "cortex": build_cortex, "subcortical": build_subcortical, "cerebellum": build_cerebellum,
        "brainstem": build_brainstem,
    }
    for name, fn in steps.items():
        if only and name not in only:
            continue
        r = fn()
        if r:
            cents.update(r)
    meta_path.write_text(json.dumps(cents, indent=0))
    print("done")
