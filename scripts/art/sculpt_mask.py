"""Sculpt an aristocratic cracked-porcelain opera mask matching vigil.png.

Generates a self-contained glTF 2.0 binary (mask.glb) with Y-up, front +Z,
embedded 768x768 antique porcelain crazing & gilt-ray JPEG texture, vertex
patina colors (COLOR_0), and Vigil.* PBR slots compatible with models.tsx and mask.tsx.
"""
from __future__ import annotations

import io
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "apps" / "client" / "public" / "models" / "mask.glb"


def bell(v: np.ndarray | float) -> np.ndarray | float:
    return np.exp(-(v * v))


def smoothstep(edge0: float, edge1: float, x: np.ndarray | float) -> np.ndarray | float:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mask_bounds_y(u: np.ndarray | float) -> tuple[np.ndarray | float, np.ndarray | float]:
    """Return (y_bottom, y_top) in mm for horizontal parameter u in [-1, 1]."""
    a = np.abs(u)
    # Tapered aristocratic chin (-95mm) sweeping cleanly to jawline
    y_bot = -95.0 + 78.0 * (a ** 1.72) + 12.0 * (a ** 4.0)
    # Iconic flared angular opera brow-crest wings (like vigil.png) dipping gently at center forehead
    wing = 22.0 * bell((a - 0.78) / 0.24)
    y_top = 72.0 - 16.0 * (a ** 2.2) + wing - 14.0 * smoothstep(0.84, 1.0, a)
    return y_bot, y_top


def mask_half_width(y: np.ndarray | float) -> np.ndarray | float:
    """Half-width in mm as a function of height y in [-95, 96]."""
    # Slender aristocratic face: max ~71mm at high cheekbones, slight temple pinch, flaring gently at opera crest
    cheek = 69.5 + 3.5 * bell((y - 2.0) / 30.0)
    temple_pinch = -4.5 * bell((y - 42.0) / 18.0)
    crest_flare = 6.5 * bell((y - 76.0) / 18.0)
    jaw_taper = -24.0 * smoothstep(-28.0, -95.0, y)
    return np.maximum(14.0, cheek + temple_pinch + crest_flare + jaw_taper)


def mask_surface_z(u: np.ndarray | float, y: np.ndarray | float) -> np.ndarray | float:
    """Forward surface relief z (front +Z) in mm."""
    a = np.abs(u)
    w = mask_half_width(y)
    x = u * w
    ax = np.abs(x)

    # Deep oval porcelain wrap around the head so side-angle seats show zero gap
    dome = 59.0 * np.sqrt(np.maximum(0.02, 1.0 - 0.89 * (a ** 2))) - 11.5 * ((y / 96.0) ** 2)

    # Aristocratic brow ridge & temple crest planes
    brow = 4.6 * bell((y - 26.0) / 10.5) * (1.0 - 0.35 * smoothstep(42.0, 72.0, ax))
    crest_sweep = 5.2 * smoothstep(46.0, 88.0, y) * smoothstep(24.0, 68.0, ax)

    # Prominent sculpted high cheekbones catching warm amber underlighting
    cheek = 8.4 * bell((ax - 37.5) / 17.0) * bell((y + 8.0) / 15.5)
    # Subtle aristocratic hollow under cheekbones
    hollow = -3.8 * bell((ax - 34.0) / 14.5) * bell((y + 35.0) / 15.5)

    # Recessed slanted almond eye sockets (angled +14 deg outward, centered at y=+9.0mm for exact blink stability)
    ex = ax - 28.5
    ey = y - 9.0
    ang = math.radians(14.0)
    rx = ex * math.cos(ang) + ey * math.sin(ang)
    ry = -ex * math.sin(ang) + ey * math.cos(ang)
    socket = -11.2 * bell(rx / 14.5) * bell(ry / 6.2)
    upper_lid = 3.0 * bell(rx / 16.0) * bell((ry - 6.8) / 3.3)

    # Slender high nose bridge & delicate tip
    nose_bridge = 11.2 * bell(ax / 7.5) * smoothstep(30.0, 4.0, y) * smoothstep(-35.0, -15.0, y)
    nose_tip = 5.8 * bell(ax / 7.0) * bell((y + 19.0) / 7.5)
    nostril = 2.3 * bell((ax - 8.5) / 4.2) * bell((y + 22.0) / 4.5)

    # Serene closed opera lips & sculpted chin
    philtrum = -1.3 * bell(ax / 4.0) * bell((y + 34.0) / 6.0)
    upper_lip = 3.2 * bell(ax / 13.5) * bell((y + 47.0) / 4.2) * (1.0 - 0.18 * bell(ax / 3.0))
    lip_line = -2.2 * bell(ax / 14.0) * bell((y + 51.5) / 1.7)
    lower_lip = 3.4 * bell(ax / 11.5) * bell((y + 55.5) / 4.4)
    chin = 3.8 * bell(ax / 13.0) * bell((y + 78.0) / 13.0)

    return (
        dome + brow + crest_sweep + cheek + hollow + socket + upper_lid
        + nose_bridge + nose_tip + nostril + philtrum + upper_lip + lip_line + lower_lip + chin
    )


def point_mm(x: float, y: float, lift: float = 0.0) -> np.ndarray:
    w = float(mask_half_width(y))
    u = max(-0.995, min(0.995, x / max(1e-4, w)))
    z = float(mask_surface_z(u, y)) + lift
    return np.array([x, y, z], dtype=np.float32)


def eye_opening_factor(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Normalized squared elliptical distance inside the slanted almond eye cutout (< 1.0 = inside cutout)."""
    ax = np.abs(x)
    ex = ax - 28.5
    ey = y - 9.0
    ang = math.radians(15.0)
    rx = ex * math.cos(ang) + ey * math.sin(ang)
    ry = -ex * math.sin(ang) + ey * math.cos(ang)
    # Sharpen almond corners slightly
    pinch = 1.0 + 0.25 * (rx / 13.5) ** 2
    return (rx / 13.5) ** 2 + ((ry * pinch) / 5.6) ** 2


def render_porcelain_texture(size: int = 768) -> bytes:
    """Paint museum-grade antique cracked bone-porcelain opera mask albedo faithful to vigil.png."""
    rng = np.random.default_rng(1912)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    mx = (xx / (size - 1) - 0.5) * 160.0
    my = (0.5 - yy / (size - 1)) * 200.0
    amx = np.abs(mx)

    # 1. Painterly antique ivory-porcelain chiaroscuro (warm cream highlights, umber edge patina)
    radial = np.sqrt((mx / 76.0) ** 2 + ((my - 2.0) / 102.0) ** 2)
    edge_age = np.clip((radial - 0.48) / 0.58, 0.0, 1.0) ** 1.35

    # Soft multi-octave painterly mottled kiln glaze
    def octave_noise(grid_n: int, amp: float) -> np.ndarray:
        g = rng.normal(0.0, 1.0, (grid_n, grid_n)).astype(np.float32)
        im = Image.fromarray(np.clip(g * 45.0 + 128.0, 0, 255).astype(np.uint8)).resize(
            (size, size), Image.Resampling.BICUBIC
        )
        return ((np.asarray(im, dtype=np.float32) - 128.0) / 128.0) * amp

    mottle = octave_noise(12, 11.0) + octave_noise(32, 6.0) + octave_noise(96, 3.0)
    fine_grain = rng.normal(0.0, 2.2, (size, size)).astype(np.float32)

    # Sculptural porcelain shading (pure soft painterly modeling, zero hard MS-Paint lines!)
    ex = amx - 28.5
    ey = my - 9.0
    ang = math.radians(15.0)
    rx = ex * math.cos(ang) + ey * math.sin(ang)
    ry = -ex * math.sin(ang) + ey * math.cos(ang)
    eye_hollow = bell(rx / 19.0) * bell(ry / 10.5)
    brow_highlight = bell((my - 23.0) / 9.5) * bell((amx - 28.0) / 22.0)
    cheek_highlight = bell((amx - 36.0) / 16.0) * bell((my + 9.0) / 15.0)
    cheek_hollow = bell((amx - 36.0) / 18.0) * bell((my + 36.0) / 19.0)
    # Soft sculptural nose bridge light + side shadows + delicate underside shadow
    nose_light = bell(amx / 6.2) * bell((my + 4.0) / 22.0)
    nose_sides = bell((amx - 9.5) / 5.5) * bell((my + 6.0) / 20.0)
    nose_under = bell(amx / 8.5) * bell((my + 25.0) / 4.2)
    chin_light = bell(amx / 13.0) * bell((my + 74.0) / 12.0)
    chin_under_lip = bell(amx / 11.0) * bell((my + 60.5) / 4.5)

    r = (
        228.0 - edge_age * 52.0 + mottle + fine_grain
        - eye_hollow * 44.0 - cheek_hollow * 20.0 - nose_sides * 18.0 - nose_under * 26.0 - chin_under_lip * 16.0
        + brow_highlight * 11.0 + cheek_highlight * 12.0 + nose_light * 16.0 + chin_light * 10.0
    )
    g = (
        211.0 - edge_age * 57.0 + mottle * 0.92 + fine_grain
        - eye_hollow * 48.0 - cheek_hollow * 23.0 - nose_sides * 21.0 - nose_under * 30.0 - chin_under_lip * 19.0
        + brow_highlight * 10.0 + cheek_highlight * 10.5 + nose_light * 14.0 + chin_light * 9.0
    )
    b = (
        182.0 - edge_age * 58.0 + mottle * 0.78 + fine_grain
        - eye_hollow * 50.0 - cheek_hollow * 24.0 - nose_sides * 22.0 - nose_under * 31.0 - chin_under_lip * 20.0
        + brow_highlight * 8.0 + cheek_highlight * 8.0 + nose_light * 11.0 + chin_light * 7.0
    )

    # 2. Authentic Song-ware kiln crazing (delicate hairline Voronoi crackle, zero folded blobs)
    pts_x = rng.uniform(-88.0, 88.0, 290).astype(np.float32)
    pts_y = rng.uniform(-108.0, 108.0, 290).astype(np.float32)
    wx = mx + octave_noise(16, 1.7)
    wy = my + octave_noise(16, 1.7)
    d1 = np.full((size, size), 1e9, dtype=np.float32)
    d2 = np.full((size, size), 1e9, dtype=np.float32)
    for k in range(0, len(pts_x), 29):
        dx = wx[:, :, None] - pts_x[k : k + 29][None, None, :]
        dy = wy[:, :, None] - pts_y[k : k + 29][None, None, :]
        dist = np.sqrt(dx * dx + dy * dy)
        both = np.concatenate([d1[:, :, None], d2[:, :, None], dist], axis=-1)
        part = np.partition(both, 1, axis=-1)
        d1 = part[:, :, 0]
        d2 = part[:, :, 1]
    border = d2 - d1
    # Richer crazing near forehead crest & temples, clean luminous porcelain on nose & lower cheeks
    crackle_zone = np.clip(0.24 + 0.54 * smoothstep(0.25, 0.85, radial) + 0.34 * smoothstep(18.0, 72.0, my), 0.0, 1.0)
    crackle_zone *= 1.0 - 0.72 * bell(mx / 16.0) * bell((my + 52.0) / 16.0)
    crack_mask = np.exp(-((border / 0.27) ** 2)) * crackle_zone
    stain_mask = np.exp(-((border / 0.95) ** 2)) * crackle_zone * 0.14
    r = r * (1.0 - crack_mask * 0.32 - stain_mask * 0.12)
    g = g * (1.0 - crack_mask * 0.36 - stain_mask * 0.15)
    b = b * (1.0 - crack_mask * 0.40 - stain_mask * 0.17)

    # 3. Delicate tapered sunburst gilt-inlay rays (faithful to vigil.png — fading smoothly!)
    ray_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ray_layer, "RGBA")

    def to_px(x_mm: float, y_mm: float) -> tuple[float, float]:
        return ((x_mm / 160.0 + 0.5) * (size - 1), (0.5 - y_mm / 200.0) * (size - 1))

    def draw_fading_ray(x0: float, y0: float, x1: float, y1: float, peak_alpha: int = 195, max_w: int = 2) -> None:
        segs = 14
        for s in range(segs):
            t0, t1 = s / segs, (s + 1) / segs
            tm = 0.5 * (t0 + t1)
            # Fade gently from start, peak early, taper delicately to transparent tip
            fade = math.sin(min(1.0, tm * 1.15) * math.pi * 0.5) * ((1.0 - tm) ** 1.35)
            a = int(peak_alpha * max(0.0, min(1.0, fade * 1.85)))
            if a < 8:
                continue
            p0 = to_px(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0)
            p1 = to_px(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)
            w = max(1, round(max_w * (1.0 - 0.65 * tm)))
            # Delicate warm antique gold etching with subtle dark engraved groove
            rdraw.line([(p0[0], p0[1] + 1.0), (p1[0], p1[1] + 1.0)], fill=(48, 32, 18, int(a * 0.52)), width=w)
            rdraw.line([p0, p1], fill=(196, 146, 72, a), width=w)

    for sign in (-1.0, 1.0):
        # Lower cheek sunburst fanning delicately from the outer-lower eye rim
        cheek_rays = [
            ((38, 6), (69, 14), 220, 2),
            ((39, 3), (71, 2), 205, 2),
            ((37, 0), (70, -10), 235, 2),
            ((34, -2), (66, -24), 230, 2),
            ((30, -4), (58, -36), 215, 2),
            ((26, -5), (46, -44), 185, 1),
            ((22, -5), (34, -39), 150, 1),
        ]
        # Upper temple & forehead wing sunburst sweeping upward into the crown crest
        brow_rays = [
            ((14, 21), (26, 67), 205, 2),
            ((20, 22), (39, 74), 225, 2),
            ((27, 21), (54, 76), 235, 2),
            ((33, 19), (66, 66), 220, 2),
            ((39, 16), (70, 48), 205, 2),
            ((42, 13), (71, 31), 190, 1),
        ]
        for (x0, y0), (x1, y1), alpha, w in cheek_rays + brow_rays:
            draw_fading_ray(sign * x0, y0, sign * x1, y1, alpha, w)

        # Smooth curved gilt-trimmed opera brow sweep
        brow_pts = [
            to_px(sign * (11.0 + 54.0 * t), 21.0 + 5.0 * math.sin(t * 2.2) + 24.0 * (t ** 2.3))
            for t in np.linspace(0.0, 1.0, 20)
        ]
        rdraw.line(brow_pts, fill=(84, 58, 32, 135), width=3)
        rdraw.line([(p[0], p[1] - 1.5) for p in brow_pts], fill=(198, 150, 76, 185), width=2)

    rgb = np.stack([np.clip(r, 0, 255), np.clip(g, 0, 255), np.clip(b, 0, 255)], axis=-1).astype(np.uint8)
    img = Image.fromarray(rgb, mode="RGB").convert("RGBA")
    img = Image.alpha_composite(img, ray_layer.filter(ImageFilter.GaussianBlur(radius=0.35)))

    # 4. Soft painterly vermilion-terracotta opera lips (feathered edges, subtle porcelain sheen)
    lip_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(lip_layer, "RGBA")
    upper_lip = [
        to_px(x, y) for x, y in [
            (-14.0, -51.5), (-7.5, -48.6), (-3.2, -47.4), (0.0, -48.9),
            (3.2, -47.4), (7.5, -48.6), (14.0, -51.5), (5.5, -51.8), (0.0, -52.2), (-5.5, -51.8)
        ]
    ]
    lower_lip = [
        to_px(x, y) for x, y in [
            (-12.5, -51.5), (-5.5, -52.0), (0.0, -52.3), (5.5, -52.0), (12.5, -51.5),
            (7.8, -55.8), (0.0, -57.0), (-7.8, -55.8)
        ]
    ]
    ldraw.polygon(upper_lip, fill=(134, 52, 38, 210))
    ldraw.polygon(lower_lip, fill=(154, 64, 46, 200))
    lip_layer = lip_layer.filter(ImageFilter.GaussianBlur(radius=1.4))
    img = Image.alpha_composite(img, lip_layer)

    # Crisp serene closed lip parting line + delicate porcelain highlight on lower lip
    detail_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ddraw = ImageDraw.Draw(detail_layer, "RGBA")
    part = [to_px(x, y) for x, y in [(-14.2, -51.3), (-6.5, -52.0), (0.0, -52.3), (6.5, -52.0), (14.2, -51.3)]]
    ddraw.line(part, fill=(44, 20, 14, 215), width=2)
    sheen = [to_px(x, y) for x, y in [(-4.5, -54.4), (0.0, -54.8), (4.5, -54.4)]]
    ddraw.line(sheen, fill=(234, 188, 160, 95), width=2)
    img = Image.alpha_composite(img, detail_layer.filter(ImageFilter.GaussianBlur(radius=0.5)))

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=92, optimize=True)
    return buf.getvalue()


class MeshBuilder:
    def __init__(self) -> None:
        self.parts: dict[str, dict[str, list]] = {}

    def _slot(self, mat: str) -> dict[str, list]:
        if mat not in self.parts:
            self.parts[mat] = {"pos": [], "uv": [], "col": [], "idx": []}
        return self.parts[mat]

    def add_grid(
        self,
        pts: np.ndarray,
        uvs: np.ndarray,
        cols: np.ndarray,
        mat: str,
        face_mask: np.ndarray | None = None,
        flip: bool = False,
    ) -> None:
        """Add structured (H+1, W+1, 3) grid in meters."""
        h1, w1, _ = pts.shape
        slot = self._slot(mat)
        base = len(slot["pos"])
        slot["pos"].extend(pts.reshape(-1, 3).tolist())
        slot["uv"].extend(uvs.reshape(-1, 2).tolist())
        slot["col"].extend(cols.reshape(-1, 4).tolist())
        for j in range(h1 - 1):
            for i in range(w1 - 1):
                if face_mask is not None and not face_mask[j, i]:
                    continue
                a = base + j * w1 + i
                b = a + 1
                c = a + w1 + 1
                d = a + w1
                if flip:
                    slot["idx"].extend([a, c, b, a, d, c])
                else:
                    slot["idx"].extend([a, b, c, a, c, d])

    def add_tube(self, path_mm: list[np.ndarray], radius_mm: float | list[float], mat: str, sides: int = 8, closed: bool = False) -> None:
        pts = [np.asarray(p, dtype=np.float32) for p in path_mm]
        n = len(pts)
        if n < 2:
            return
        rings = np.zeros((n, sides + 1, 3), dtype=np.float32)
        u_prev = None
        for idx in range(n):
            p_prev = pts[(idx - 1) % n] if closed or idx > 0 else pts[idx]
            p_next = pts[(idx + 1) % n] if closed or idx < n - 1 else pts[idx]
            t = p_next - p_prev
            tn = float(np.linalg.norm(t))
            t = t / tn if tn > 1e-6 else np.array([0.0, 1.0, 0.0], dtype=np.float32)
            if u_prev is None:
                ref = np.array([0.0, 0.0, 1.0], dtype=np.float32)
                if abs(float(np.dot(t, ref))) > 0.92:
                    ref = np.array([1.0, 0.0, 0.0], dtype=np.float32)
                u_vec = np.cross(t, ref)
                u_vec /= max(1e-6, float(np.linalg.norm(u_vec)))
            else:
                u_vec = u_prev - t * float(np.dot(u_prev, t))
                un = float(np.linalg.norm(u_vec))
                u_vec = u_vec / un if un > 1e-6 else u_prev
            v_vec = np.cross(t, u_vec)
            u_prev = u_vec
            r = radius_mm[idx] if isinstance(radius_mm, list) else radius_mm
            for s in range(sides + 1):
                ang = math.tau * s / sides
                rings[idx, s] = (pts[idx] + r * (math.cos(ang) * u_vec + math.sin(ang) * v_vec)) * 0.001
        if closed:
            rings = np.concatenate([rings, rings[:1]], axis=0)
        h1, w1, _ = rings.shape
        uvs = np.zeros((h1, w1, 2), dtype=np.float32)
        uvs[:, :, 0] = np.linspace(0, 1, w1)[None, :]
        uvs[:, :, 1] = np.linspace(0, 1, h1)[:, None]
        cols = np.ones((h1, w1, 4), dtype=np.float32)
        self.add_grid(rings, uvs, cols, mat)

    def add_ellipsoid(self, center_mm: np.ndarray, scale_mm: tuple[float, float, float], mat: str, col_rgba=(1.0, 1.0, 1.0, 1.0), seg_u: int = 18, seg_v: int = 10) -> None:
        vv, uu = np.mgrid[0 : seg_v + 1, 0 : seg_u + 1]
        phi = math.pi * (vv / seg_v - 0.5) * 0.996
        theta = math.tau * (uu / seg_u)
        cx, cy, cz = center_mm
        sx, sy, sz = scale_mm
        pts = np.stack([
            (cx + np.cos(phi) * np.sin(theta) * sx) * 0.001,
            (cy + np.sin(phi) * sy) * 0.001,
            (cz + np.cos(phi) * np.cos(theta) * sz) * 0.001,
        ], axis=-1).astype(np.float32)
        uvs = np.stack([uu / seg_u, vv / seg_v], axis=-1).astype(np.float32)
        cols = np.broadcast_to(np.array(col_rgba, dtype=np.float32), (seg_v + 1, seg_u + 1, 4)).copy()
        self.add_grid(pts, uvs, cols, mat)


def compute_normals(pos: np.ndarray, idx: np.ndarray) -> np.ndarray:
    normals = np.zeros_like(pos, dtype=np.float32)
    tris = idx.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    np.add.at(normals, tris[:, 0], fn)
    np.add.at(normals, tris[:, 1], fn)
    np.add.at(normals, tris[:, 2], fn)
    lens = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.where(lens > 1e-8, normals / np.maximum(lens, 1e-8), np.array([0.0, 0.0, 1.0], dtype=np.float32))
    return normals.astype(np.float32)


def build_mask() -> tuple[MeshBuilder, bytes]:
    b = MeshBuilder()

    # 1. Main porcelain opera-mask shell (76 x 64 smooth grid with crisp almond eye cutouts)
    nu, nv = 76, 64
    jj, ii = np.mgrid[0 : nv + 1, 0 : nu + 1].astype(np.float32)
    u = 2.0 * ii / nu - 1.0
    v = jj / nv
    y_bot, y_top = mask_bounds_y(u)
    y = y_bot + (y_top - y_bot) * v
    w = mask_half_width(y)
    x = u * w
    z = mask_surface_z(u, y)

    pts = np.stack([x, y, z], axis=-1).astype(np.float32) * 0.001
    uvs = np.stack([x / 160.0 + 0.5, 0.5 - y / 200.0], axis=-1).astype(np.float32)

    # Subtle neutral vertex patina (1.0 base so mask.tsx underglaze() cleanly tints all 6 seats)
    patina = (
        0.96
        + 0.025 * np.sin(x * 0.14 + y * 0.21)
        - 0.06 * smoothstep(0.68, 1.0, np.abs(u))
    ).astype(np.float32)
    cols = np.stack([patina, patina * 0.99, patina * 0.97, np.ones_like(patina)], axis=-1)

    # Cut out the slanted almond eye apertures cleanly
    xc = 0.25 * (x[:-1, :-1] + x[:-1, 1:] + x[1:, :-1] + x[1:, 1:])
    yc = 0.25 * (y[:-1, :-1] + y[:-1, 1:] + y[1:, :-1] + y[1:, 1:])
    face_mask = eye_opening_factor(xc, yc) >= 0.92
    b.add_grid(pts, uvs, cols, "Vigil.Porcelain", face_mask=face_mask)

    # 2. Ceramic back-bevel rim thickness (4.0mm) so the mask feels solid & hand-cast
    border_pts: list[np.ndarray] = []
    for i in range(nu):
        border_pts.append(pts[0, i] * 1000.0)
    for j in range(nv):
        border_pts.append(pts[j, nu] * 1000.0)
    for i in range(nu, 0, -1):
        border_pts.append(pts[nv, i] * 1000.0)
    for j in range(nv, 0, -1):
        border_pts.append(pts[j, 0] * 1000.0)

    bn = len(border_pts)
    front_ring = np.array(border_pts, dtype=np.float32)
    back_ring = front_ring.copy()
    back_ring[:, 2] -= 4.0
    rim_grid = np.stack([front_ring, back_ring], axis=0) * 0.001
    rim_grid = np.concatenate([rim_grid, rim_grid[:, :1, :]], axis=1)
    rim_uv = np.zeros((2, bn + 1, 2), dtype=np.float32)
    rim_col = np.ones((2, bn + 1, 4), dtype=np.float32) * np.array([0.82, 0.78, 0.72, 1.0], dtype=np.float32)
    b.add_grid(rim_grid, rim_uv, rim_col, "Vigil.Glaze")

    # 3. Raised oxidized-gold outer trim wire & delicate inlaid cheek rays
    b.add_tube(border_pts[::2], 1.0, "Vigil.Chased", sides=5, closed=True)

    # Raised 3D oxidized-gold rim around each almond eye opening (smooth porcelain cheeks keep delicate gilt etching in texture)
    for sign in (-1.0, 1.0):
        ang = math.radians(15.0)
        eye_loop: list[np.ndarray] = []
        for k in range(28):
            th = math.tau * k / 28
            lx = 13.7 * math.cos(th)
            ly = 5.6 * math.sin(th) / (1.0 + 0.22 * (math.cos(th) ** 2))
            rx = lx * math.cos(ang) - ly * math.sin(ang) + 28.5
            ry = lx * math.sin(ang) + ly * math.cos(ang) + 9.0
            eye_loop.append(point_mm(sign * rx, ry, lift=0.85))
        b.add_tube(eye_loop, 0.86, "Vigil.Chased", sides=5, closed=True)

    # 4. Iconic petite curved crimson-lacquer V forehead seal matching vigil.png (Vigil.Lacquer, seat-tinted by mask.tsx)
    v_seal_left = [point_mm(x, y, lift=1.0) for x, y in [(0, 35.5), (-3.8, 42.0), (-9.8, 50.5), (-5.5, 49.0), (0, 42.0)]]
    v_seal_right = [point_mm(x, y, lift=1.0) for x, y in [(0, 35.5), (3.8, 42.0), (9.8, 50.5), (5.5, 49.0), (0, 42.0)]]
    for path in (v_seal_left, v_seal_right):
        b.add_tube(path, [1.2, 1.8, 0.9, 1.2, 1.0], "Vigil.Lacquer", sides=5, closed=False)

    # 5. Deep matte obsidian recessed eye sockets behind cutouts
    for sign in (-1.0, 1.0):
        c_sock = point_mm(sign * 28.5, 9.0, lift=-2.6)
        b.add_ellipsoid(c_sock, (15.8, 8.4, 5.2), "Vigil.Black", col_rgba=(0.03, 0.025, 0.025, 1.0), seg_u=14, seg_v=8)

    # 6. Vigil.Gaze: Twin enigmatic warm-gold pinpoint irises inside dark almond sockets!
    # Centered at y = +8.3mm so 0.0083 * 0.94 = 0.007802 matches table_metrics blinkLift=0.0078 with zero vertical drift!
    for sign in (-1.0, 1.0):
        c_eye = point_mm(sign * 27.6, 8.3, lift=-1.0)
        b.add_ellipsoid(c_eye, (4.7, 4.4, 2.0), "Vigil.Gaze", col_rgba=(0.26, 0.17, 0.08, 1.0), seg_u=14, seg_v=8)
        b.add_ellipsoid(c_eye + np.array([0.0, 0.3, 1.4], dtype=np.float32), (2.4, 2.2, 1.1), "Vigil.Gaze", col_rgba=(0.98, 0.76, 0.36, 1.0), seg_u=12, seg_v=8)

    tex_jpg = render_porcelain_texture(768)
    return b, tex_jpg


def pack_glb(builder: MeshBuilder, tex_png: bytes, out_path: Path) -> None:
    mat_defs = {
        "Vigil.Porcelain": {
            "name": "Vigil.Porcelain",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.03,
                "roughnessFactor": 0.56,
            },
            "doubleSided": True,
        },
        "Vigil.Glaze": {
            "name": "Vigil.Glaze",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.46, 0.40, 0.33, 1.0],
                "metallicFactor": 0.04,
                "roughnessFactor": 0.62,
            },
            "doubleSided": True,
        },
        "Vigil.Chased": {
            "name": "Vigil.Chased",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.76, 0.57, 0.28, 1.0],
                "metallicFactor": 0.82,
                "roughnessFactor": 0.34,
            },
        },
        "Vigil.Brass": {
            "name": "Vigil.Brass",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.64, 0.46, 0.22, 1.0],
                "metallicFactor": 0.78,
                "roughnessFactor": 0.42,
            },
        },
        "Vigil.Lacquer": {
            "name": "Vigil.Lacquer",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.58, 0.13, 0.10, 1.0],
                "metallicFactor": 0.08,
                "roughnessFactor": 0.40,
            },
        },
        "Vigil.Black": {
            "name": "Vigil.Black",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.025, 0.02, 0.02, 1.0],
                "metallicFactor": 0.05,
                "roughnessFactor": 0.85,
            },
        },
        "Vigil.Gaze": {
            "name": "Vigil.Gaze",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.96, 0.78, 0.44, 1.0],
                "metallicFactor": 0.35,
                "roughnessFactor": 0.20,
            },
            "emissiveFactor": [0.54, 0.35, 0.12],
        },
    }

    bin_chunks: list[bytes] = []
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    materials: list[dict] = []
    nodes: list[dict] = []
    meshes: list[dict] = []

    def append_bin(data: bytes, target: int | None = None) -> int:
        offset = sum(len(c) for c in bin_chunks)
        pad = (4 - len(data) % 4) % 4
        bin_chunks.append(data + b"\x00" * pad)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    # Embed porcelain texture PNG
    img_bv = append_bin(tex_png)

    for mat_name, slot in builder.parts.items():
        pos = np.asarray(slot["pos"], dtype=np.float32)
        uv = np.asarray(slot["uv"], dtype=np.float32)
        col = np.asarray(slot["col"], dtype=np.float32)
        idx_u32 = np.asarray(slot["idx"], dtype=np.uint32)
        if len(idx_u32) == 0:
            continue
        norm = compute_normals(pos, idx_u32)
        use_u16 = len(pos) < 65535
        idx = idx_u32.astype(np.uint16) if use_u16 else idx_u32

        bv_pos = append_bin(pos.tobytes(), 34962)
        bv_norm = append_bin(norm.tobytes(), 34962)
        bv_uv = append_bin(uv.tobytes(), 34962)
        bv_col = append_bin(col.tobytes(), 34962)
        bv_idx = append_bin(idx.tobytes(), 34963)

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos, "componentType": 5126, "count": len(pos), "type": "VEC3",
            "min": pos.min(axis=0).tolist(), "max": pos.max(axis=0).tolist(),
        })
        acc_norm = len(accessors)
        accessors.append({"bufferView": bv_norm, "componentType": 5126, "count": len(norm), "type": "VEC3"})
        acc_uv = len(accessors)
        accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
        acc_col = len(accessors)
        accessors.append({"bufferView": bv_col, "componentType": 5126, "count": len(col), "type": "VEC4"})
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": 5123 if use_u16 else 5125,
            "count": len(idx),
            "type": "SCALAR",
        })

        mat_idx = len(materials)
        materials.append(mat_defs[mat_name])

        mesh_idx = len(meshes)
        meshes.append({
            "name": mat_name,
            "primitives": [{
                "attributes": {
                    "POSITION": acc_pos,
                    "NORMAL": acc_norm,
                    "TEXCOORD_0": acc_uv,
                    "COLOR_0": acc_col,
                },
                "indices": acc_idx,
                "material": mat_idx,
            }],
        })
        nodes.append({"name": mat_name, "mesh": mesh_idx})

    binary = b"".join(bin_chunks)
    doc = {
        "asset": {"version": "2.0", "generator": "拨灯见鬼 · TURN THE WICK · Opera Mask Sculptor"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": img_bv, "mimeType": "image/jpeg", "name": "OperaPorcelain"}],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(binary)}],
    }
    json_bytes = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - len(json_bytes) % 4) % 4
    json_chunk = json_bytes + b" " * json_pad
    total_len = 12 + 8 + len(json_chunk) + 8 + len(binary)
    header = struct.pack("<3I", 0x46546C67, 2, total_len)
    chunk0 = struct.pack("<2I", len(json_chunk), 0x4E4F534A)
    chunk1 = struct.pack("<2I", len(binary), 0x004E4942)
    out_path.write_bytes(header + chunk0 + json_chunk + chunk1 + binary)
    print(f"Forged aristocratic opera mask -> {out_path} ({out_path.stat().st_size:,} bytes, {len(meshes)} submeshes)")


if __name__ == "__main__":
    builder, tex = build_mask()
    pack_glb(builder, tex, OUT)
