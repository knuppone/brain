#!/usr/bin/env python3
"""Build the brain meshes used by Brain to Synapse.

Inputs (downloaded by scripts/fetch_sources.sh into a source directory):
  - FreeSurfer pial surface on the fsaverage mesh (lh.pial, niivue demo images)
  - Desikan-Killiany labels on fsaverage5 and subcortical surfaces (ENIGMA Toolbox)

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


def ball_closing(mask, r):
    grown = ndi.distance_transform_edt(~mask) <= r
    return ndi.distance_transform_edt(grown) > r


def cortex_envelope(v_mm, faces):
    """Smooth outer envelope of a hemisphere: bridges the sulci, keeps the lobes apart."""
    vox = 1.0
    lo = v_mm.min(axis=0) - 20
    shape = np.round((v_mm - lo) / vox).astype(int).max(axis=0) + 21
    shell = np.zeros(shape, bool)
    for pts in (v_mm, v_mm[faces].mean(axis=1)):
        q = np.round((pts - lo) / vox).astype(int)
        shell[q[:, 0], q[:, 1], q[:, 2]] = True
    solid = ndi.binary_fill_holes(ndi.binary_dilation(shell, iterations=1))
    hull = ndi.binary_fill_holes(ball_closing(solid, 6))
    sd = ndi.distance_transform_edt(hull) - ndi.distance_transform_edt(~hull)
    sd = ndi.gaussian_filter(sd.astype(np.float32), 1.8)
    hv, hf, _, _ = measure.marching_cubes(sd, 0.2)
    hv = taubin(hv * vox + lo, hf, 14)
    m = trimesh.Trimesh(hv, hf, process=True)
    if m.volume < 0:
        m.invert()
    return max(m.split(only_watertight=False), key=lambda p: len(p.faces))


def grow_folds(m, groove, seed, wavelength=12.5, steps=90):
    """Swift-Hohenberg pattern on the mesh: evenly spaced, labyrinthine folds.

    The measured sulci (`groove`, 0-1) bias the pattern, so the major grooves stay where
    anatomy puts them; the pattern only decides the small folds in between.
    """
    import scipy.sparse as sp
    import scipy.sparse.linalg as sla
    n = len(m.vertices)
    e = m.edges_unique
    i, j = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]
    A = sp.coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr()
    P = sp.diags(1 / np.asarray(A.sum(axis=1)).ravel()) @ A
    I = sp.identity(n)
    h2 = (m.edges_unique_length ** 2).mean()
    Q = I + (P - I) * (4 / h2) * (wavelength / (2 * np.pi)) ** 2
    dt, eps = 0.4, 0.55
    lu = sla.splu((I / dt + Q @ Q).tocsc(), permc_spec="MMD_AT_PLUS_A", options=dict(SymmetricMode=True))
    u = 0.27 - 0.96 * groove + np.random.default_rng(seed).normal(0, 0.15, n)
    for _ in range(steps):
        u = lu.solve(u / dt + eps * u + 0.35 * u * u - u ** 3 + 0.05 - 0.55 * groove)
    return u


# order matters: src/content/functions.ts lists the same areas in the same order
FUNCTIONAL = ["none", "m1", "premotor", "sma", "s1", "v1", "v2", "v3", "v4", "mt", "lo", "ffa", "auditory",
              "wernicke", "broca", "pfc", "ofc", "ppc"]


def functional_areas(V, lab, calcarine):
    """Areas by job, for the left hemisphere (MNI mm).

    M1, S1 and the language areas follow the anatomical atlas. The early visual areas are laid
    out by rule: V1 lines the calcarine sulcus, V2 and V3 are bands around it. V4, MT, the
    object and face areas are patches at typical published positions. Typical, not exact.
    """
    from scipy.spatial import cKDTree
    x, y, z = -V[:, 0], V[:, 1], V[:, 2]  # x = distance from the midline
    f = np.zeros(len(V), int)
    ids = {n: i for i, n in enumerate(FUNCTIONAL)}
    is_ = lambda *names: np.isin(lab, [APARC.index(n) for n in names])

    def put(name, where):
        f[where] = ids[name]

    def near(px, py, pz, r):
        return np.sqrt((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2) < r

    sf = is_("superiorfrontal")
    put("pfc", is_("rostralmiddlefrontal", "frontalpole") | (sf & (y > 14)))
    put("ofc", is_("lateralorbitofrontal", "medialorbitofrontal", "parsorbitalis"))
    put("premotor", is_("caudalmiddlefrontal") | (sf & (y <= 14) & (x > 13)))
    put("sma", sf & (y <= 14) & (x <= 13))
    put("m1", is_("precentral") | (is_("paracentral") & (y > -32)))
    put("s1", is_("postcentral") | (is_("paracentral") & (y <= -32)))
    put("broca", is_("parsopercularis", "parstriangularis"))
    put("ppc", is_("superiorparietal"))
    st = is_("superiortemporal", "transversetemporal", "bankssts")
    put("auditory", st & (y > -32) & (y < -4) & (z > -4))
    put("wernicke", (st | is_("supramarginal")) & (y <= -32) & (z < 24))
    occ = is_("pericalcarine", "cuneus", "lingual", "lateraloccipital", "fusiform", "precuneus", "superiorparietal")
    put("lo", is_("lateraloccipital", "inferiortemporal", "inferiorparietal", "middletemporal") & near(44, -78, -4, 15))
    put("ffa", is_("fusiform", "inferiortemporal") & near(39, -52, -21, 13))
    put("v4", occ & (z < 2) & near(28, -74, -13, 13))
    d = cKDTree(calcarine).query(V)[0]
    back = occ & (y < -52)
    put("v3", back & (d < 20) & (f != ids["v4"]))
    put("v2", back & (d < 13.5))
    put("v1", back & (d < 6.5))
    put("mt", near(47, -69, 5, 10))
    f[np.isin(lab, [0, 4])] = 0
    return f


def build_cortex():
    """One mesh per hemisphere, re-sculpted from the FreeSurfer pial surface.

    fsaverage is an average of 40 brains, so its sulci are wide and shallow. Here its outer
    envelope is folded again: measured sulci keep their place, a pattern model adds the small
    folds, and the profile between two grooves is a rounded crown with a tight crease.
    The secondary folds are therefore illustrative; lobes, areas and main sulci are not.

    Per-vertex data is packed into the colour attribute for the cortex shader:
      R = region id (0-35) / 255, G = groove depth (0-1), B = crown height (0-1),
      A = functional area (index into FUNCTIONAL, 0 = none).
    """
    BURIED = 250  # vertices left on the envelope (about 1.6 cm2)
    print("cortex")
    from scipy.spatial import cKDTree
    v_full, f_full = nib.freesurfer.read_geometry(str(SRC / "lh.pial"))
    v_full, f_full = v_full.astype(np.float64), f_full.astype(np.int64)
    lab5 = np.loadtxt(SRC / "aparc_fsa5.csv", delimiter=",").astype(int)[:10242]
    lab_full = propagate_labels(lab5, f_full, len(v_full))
    env = cortex_envelope(v_full, f_full)
    V, F = np.asarray(env.vertices), np.asarray(env.faces)
    N, n = np.asarray(env.vertex_normals), len(V)
    dist, near = cKDTree(v_full).query(V)
    lab = lab_full[near]
    # round off region borders with a neighbourhood majority vote
    import scipy.sparse as sp
    e = env.edges_unique
    i, j = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]
    A = sp.coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr() + sp.identity(n) * 1.5
    for _ in range(22):
        lab = (A @ np.eye(len(APARC))[lab]).argmax(axis=1)
    # the atlas lumps the whole inner wall together: keep the arch under the cingulate gyrus as
    # corpus callosum, and mark the rest 0 (the app leaves it open to show the deep structures)
    wall = np.isin(lab, [0, 4])
    cingulate = V[np.isin(lab, [2, 10, 23, 26])]
    arch = (cKDTree(cingulate).query(V)[0] < 8.5) & (V[:, 2] > -4)
    lab[wall] = np.where(arch[wall], 4, 0)
    area = np.bincount(lab, minlength=len(APARC))
    func = functional_areas(V, lab, v_full[lab_full == 21])
    for _ in range(14):
        func = (A @ np.eye(len(FUNCTIONAL))[func]).argmax(axis=1)
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    p = func[e]
    v1, v2 = FUNCTIONAL.index("v1"), FUNCTIONAL.index("v2")
    beside = set(np.unique(p[(p == v1).any(axis=1)])) - {v1}
    assert v2 in beside and beside <= {0, v2}, "V1 must be bordered by V2 only"
    print("   functional areas (vertices):", dict(zip(FUNCTIONAL, np.bincount(func, minlength=len(FUNCTIONAL)).tolist())))
    groove = np.clip((smooth_scalar(dist, F, n, 3) - 1.2) / 3.0, 0, 1)
    medial = np.clip(smooth_scalar(np.isin(lab, [0, 4]).astype(float), F, n, 14) * 1.4, 0, 1)
    out, centroids = [], {}
    for hemi, seed in [("lh", 3), ("rh", 11)]:
        u = grow_folds(env, groove, seed)
        crown = np.clip((u + 0.95) / 1.95, 0, 1) ** 0.42
        depth = (1 - crown) * (3.8 + 4.4 * groove) * (1 - medial)
        D = V + N * (1.1 - depth)[:, None]
        dv, df = decimate(D, F, 150000)
        k = cKDTree(D).query(dv)[1]
        col = np.zeros((len(dv), 4), np.uint8)
        col[:, 0] = lab[k]
        col[:, 1] = np.clip(depth[k] / 7.0, 0, 1) * 255
        col[:, 2] = np.where(medial[k] > 0.5, 0.75, crown[k]) * 255
        col[:, 3] = func[k]
        flip_x = hemi == "rh"
        if flip_x:
            dv = dv * [-1, 1, 1]
            df = df[:, ::-1]
        verts = to_scene(dv)
        m = trimesh.Trimesh(verts, df, process=False)
        if m.volume < 0:
            df = df[:, ::-1]
        out.append(mesh(verts, df, f"ctx-{hemi}", smooth_normals(verts, df), col))
        # areas folded out of sight (insula, Heschl's gyrus): their real pial patch, underneath
        for li in range(1, len(APARC)):
            if li == 4 or area[li] >= BURIED:
                continue
            ff = f_full[(lab_full[f_full] == li).sum(axis=1) >= 2]
            used, inv = np.unique(ff, return_inverse=True)
            pv, pf = decimate(v_full[used], inv.reshape(-1, 3), 4000)
            if flip_x:
                pv, pf = pv * [-1, 1, 1], pf[:, ::-1]
            pv = to_scene(pv)
            out.append(mesh(pv, pf, f"bur-{hemi}-{APARC[li]}", smooth_normals(pv, pf)))
        for li, name in enumerate(APARC):
            sel = col[:, 0] == li
            if sel.any():
                centroids[f"ctx-{hemi}-{name}"] = verts[sel].mean(axis=0).round(3).tolist()
    print("   buried:", [APARC[k] for k in range(1, 36) if k != 4 and area[k] < BURIED], "smallest:",
          sorted((int(area[k]), APARC[k]) for k in range(36))[:6])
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
    """Sculpted from textbook proportions (about 10.5 cm wide, 5.5 cm deep, 4.5 cm tall):
    two hemispheres joined by a narrower vermis, with a notch at the back and a hollow in front
    where the brainstem sits. The leaflets are drawn by the app's shader."""
    print("cerebellum")
    lo, shape = np.array([-64.0, -106.0, -70.0]), (129, 84, 76)
    x, y, z = np.meshgrid(*[np.arange(n) + o for n, o in zip(shape, lo)], indexing="ij")

    def blob(cx, cy, cz, rx, ry, rz, tilt=0.0):
        dy, dz = y - cy, z - cz
        c, s_ = np.cos(tilt), np.sin(tilt)
        return 1 - np.sqrt(((x - cx) / rx) ** 2 + ((c * dy + s_ * dz) / ry) ** 2 + ((-s_ * dy + c * dz) / rz) ** 2)

    def union(*fields, k=0.09):
        return k * np.log(sum(np.exp(f / k) for f in fields))

    halves = [f for sx in (-1, 1) for f in (
        blob(sx * 25, -66, -35, 28, 27, 19, 0.25), blob(sx * 17, -60, -44, 17, 19, 15), blob(sx * 14, -60, -24, 17, 22, 13, 0.35))]
    field = union(*halves, blob(0, -62, -28, 12, 21, 19), k=0.07)
    field -= 0.55 * np.exp(-(x / 6.0) ** 2 - ((y + 95) / 12.0) ** 2)  # notch at the back
    field -= 0.9 * np.exp(-(x / 13.0) ** 2 - ((y + 36) / 9.0) ** 2)  # room for the brainstem
    aff = np.eye(4)
    aff[:3, 3] = lo
    v_mm, f = volume_surface(field, aff, 0.0, sigma=1.2, target=26000, smooth=6)
    cx = v_mm[f].mean(axis=1)[:, 0]
    face_lab = np.where(np.abs(cx) < 6, 2, np.where(cx < 0, 0, 1))
    verts = to_scene(v_mm)
    normals = smooth_normals(verts, f)
    out, centroids = [], {}
    for gi, key in enumerate(["cb-lh", "cb-rh", "cb-vermis"]):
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
    aff = np.array([[1, 0, 0, -30], [0, 1, 0, -60], [0, 0, 1, -105], [0, 0, 0, 1]], dtype=float)
    shape = (61, 66, 106)
    ii, jj, kk = np.meshgrid(*[np.arange(s) for s in shape], indexing="ij")
    X, Y, Z = ii - 30.0, jj - 60.0, kk - 105.0
    # axis of the stem: from midbrain top to medulla bottom (slopes backward going down)
    top, bot = np.array([0, -20.0, -4.0]), np.array([0, -43.0, -66.0])
    ax = (bot - top) / np.linalg.norm(bot - top)
    L = np.linalg.norm(bot - top)
    END = 1.42  # the medulla runs on into a stub of spinal cord
    P = np.stack([X, Y, Z], -1) - top
    t = (P @ ax)
    radial = P - t[..., None] * ax
    # local frame: lateral (x) and antero-posterior in the plane perpendicular to the axis
    ap_dir = np.cross(ax, np.array([1.0, 0, 0]))
    ap_dir /= np.linalg.norm(ap_dir)
    if ap_dir[1] < 0:
        ap_dir = -ap_dir
    lx, la = radial[..., 0], radial @ ap_dir
    s = np.clip(t / L, -0.2, 1.5)

    def prof(points):
        xs, ys = zip(*points)
        return np.interp(s, xs, ys)

    # half-widths (mm) along the stem: midbrain -> pons bulge -> medulla taper
    rx = prof([(0, 15), (0.14, 15.5), (0.26, 15), (0.42, 17), (0.58, 15), (0.68, 10.5), (0.85, 8.6), (1, 7), (1.42, 5)])
    ra = prof([(0, 12), (0.14, 12), (0.26, 12.5), (0.42, 15.5), (0.58, 13), (0.68, 8.8), (0.85, 7.8), (1, 6.5), (1.42, 4.6)])
    # pons bulges forward: shift the centre anteriorly there
    shift = prof([(0, 0), (0.24, 0.5), (0.42, 4.5), (0.6, 1.5), (0.7, 0), (1, 0)])
    field = 1.0 - np.sqrt((lx / rx) ** 2 + ((la - shift) / ra) ** 2)
    # cerebral peduncles: a shallow groove on the front of the midbrain
    groove = np.exp(-(lx / 3.0) ** 2) * np.clip(1 - s / 0.22, 0, 1) * (la > 0) * 0.28
    field -= groove
    field = np.minimum(field, np.minimum(t / 5.0 + 0.4, (L * END - t) / 1.5 + 0.2))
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
    print("done; compress with: npx @gltf-transform/cli draco in.glb out.glb --quantize-position 14")
