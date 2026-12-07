"""
scripts/gen_room_scan.py — room6 실측 스캔 → lib/roomScan.ts

입력: assets-src/real_room6_da3.npz (DA3 멀티뷰 캐시 — depth·conf·intr·extr)
출력: lib/roomScan.ts (사진 4장 + 뷰별 코너/엣지 2D 추정 + 방 3D 박스, 미터 단위)

다른 gen_*.py 와 달리 연구 저장소 환경(모델/poetry)이 필요 없다. 표준 라이브러리만
쓰며(numpy 조차 쓰지 않는다) npz 를 직접 읽는다:

  python3 scripts/gen_room_scan.py

복원 절차
  1. up = 카메라 down 축(extr 1행)의 평균을 뒤집은 방향. 4장 모두 수평으로 들고 찍어
     서로 0.1° 이내로 일치한다.
  2. depth+intr+extr 로 포인트클라우드를 만들고 (e1, e2, up) 좌표로 옮긴다.
  3. 바닥/천장 높이는 높이 분포의 2%/98% 분위, 벽은 수평 히스토그램의 최빈 구간에서
     잡는다 (문 너머로 새어나간 점들이 분위값을 부풀리므로 최빈값을 쓴다).
  4. 천장고를 2.64 m(파이프라인 metrics.bin 실측)로 맞추는 배율로 전체를 미터화한다.
  5. 방 박스 8코너를 각 사진에 재투영해 2D 코너/엣지 추정 오버레이를 굽는다.
"""
import ast, json, math, struct, zipfile
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NPZ = ROOT / "assets-src/real_room6_da3.npz"
OUT = ROOT / "lib/roomScan.ts"
IMAGES = [
    "/real_rooms/room6/20260811_202548.jpg",
    "/real_rooms/room6/20260811_202554.jpg",
    "/real_rooms/room6/20260811_202559.jpg",
    "/real_rooms/room6/20260811_202605.jpg",
]
CEIL_HEIGHT_M = 2.64  # public/pipeline/story/metrics.bin (Depth Pro metric scale)
STEP = 3              # 포인트클라우드 픽셀 서브샘플

# 창문(블라인드) — 사진에서 읽은 정규화 픽셀 사각형. 카메라 포즈를 알고 있으므로
# 네 모서리로 광선을 쏴 벽면과 만나는 지점을 구하면 3D 창 위치가 나온다.
# depth 는 블라인드/유리에서 신뢰할 수 없어 광선-평면 교차로 푼다.
# widthM 을 주면 실측 폭 대신 그 폭으로 넓힌다 (데모에서 볕이 더 잘 보이게).
# anchor 는 어느 쪽 모서리를 실측값 그대로 붙잡을지 — "max" 면 코너 쪽 모서리를 고정하고
# 반대쪽으로 넓힌다. 폭을 주지 않으면 사진에서 잰 값을 그대로 쓴다.
WINDOWS = [
    {
        "id": "win-0",
        "view": 3,                                    # 사진 4 (블라인드가 정면에 가깝게 보인다)
        "rect": (0.291, 0.283, 0.399, 0.722),         # 블라인드 네 모서리(정규화 픽셀)
        "widthM": 2.2,
        "anchor": "max",
    },
]

# ── numpy 없이 .npz 읽기 ────────────────────────────────────────────────
FMT = {"<f4": "f", "<f8": "d", "<i4": "i", "<i8": "q", "<u1": "B"}

def read_npy(buf):
    assert buf[:6] == b"\x93NUMPY"
    if buf[6] == 1:
        hlen, off = struct.unpack("<H", buf[8:10])[0], 10
    else:
        hlen, off = struct.unpack("<I", buf[8:12])[0], 12
    head = ast.literal_eval(buf[off:off + hlen].decode("latin1").strip())
    a = array(FMT[head["descr"]])
    a.frombytes(buf[off + hlen:])
    return a, head["shape"]

def load_npz(path):
    z = zipfile.ZipFile(path)
    return {n[:-4]: read_npy(z.read(n)) for n in z.namelist()}

# ── 기하 헬퍼 ───────────────────────────────────────────────────────────
def norm(v):
    n = math.sqrt(sum(c * c for c in v))
    return [c / n for c in v]

def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def pct(sorted_vals, q):
    return sorted_vals[max(0, min(len(sorted_vals) - 1, int(q * (len(sorted_vals) - 1))))]

def mode_edge(vals, lo, hi, bins=140, half=0.03):
    """[lo,hi] 구간에서 가장 점이 몰린 위치 — 벽면 추정. half 는 정밀화 반경(raw 단위)."""
    inside = [v for v in vals if lo <= v <= hi]
    if not inside:
        return (lo + hi) / 2
    step = (hi - lo) / bins
    hist = [0] * bins
    for v in inside:
        hist[min(bins - 1, int((v - lo) / step))] += 1
    center = lo + (hist.index(max(hist)) + 0.5) * step
    near = [v for v in inside if abs(v - center) < half]
    return sum(near) / len(near) if near else center

# ── 1. 카메라 + 포인트클라우드 ──────────────────────────────────────────
D = load_npz(NPZ)
depth, (N, H, W) = D["depth"]
conf, _ = D["conf"]
extr, _ = D["extr"]
intr, _ = D["intr"]

def K(i):
    b = i * 9
    return intr[b], intr[b + 4], intr[b + 2], intr[b + 5]  # fx, fy, cx, cy

def E(i):
    b = i * 12
    R = [[extr[b + 0], extr[b + 1], extr[b + 2]],
         [extr[b + 4], extr[b + 5], extr[b + 6]],
         [extr[b + 8], extr[b + 9], extr[b + 10]]]
    return R, [extr[b + 3], extr[b + 7], extr[b + 11]]

up = norm([-sum(E(i)[0][1][j] for i in range(N)) for j in range(3)])
ref = [1.0, 0.0, 0.0] if abs(up[0]) < 0.9 else [0.0, 1.0, 0.0]
e1 = norm([ref[j] - dot(ref, up) * up[j] for j in range(3)])
e2 = cross(up, e1)

pts = []
for i in range(N):
    fx, fy, cx, cy = K(i)
    R, t = E(i)
    base = i * H * W
    for v in range(0, H, STEP):
        row = base + v * W
        for u in range(0, W, STEP):
            k = row + u
            z = depth[k]
            if not (z > 1e-3) or z != z or conf[k] < 1.0:
                continue
            d = [(u - cx) / fx * z - t[0], (v - cy) / fy * z - t[1], z - t[2]]
            xw = [sum(R[r][c] * d[r] for r in range(3)) for c in range(3)]  # R^T d
            pts.append((dot(xw, e1), dot(xw, e2), dot(xw, up)))

# ── 2. 바닥/천장 + 벽면(yaw 정렬 후 최빈 위치) ──────────────────────────
heights = sorted(p[2] for p in pts)
floor_h, ceil_h = pct(heights, 0.02), pct(heights, 0.98)
band = [(a, b) for a, b, h in pts
        if floor_h + 0.18 * (ceil_h - floor_h) < h < ceil_h - 0.12 * (ceil_h - floor_h)]

def rotated(yaw):
    c, s = math.cos(yaw), math.sin(yaw)
    return [a * c + b * s for a, b in band], [-a * s + b * c for a, b in band]

best = None
for k in range(900):  # 0.1° 스텝, 직사각 가정(90° 주기)
    yaw = math.radians(k * 0.1)
    xs, ys = rotated(yaw)
    xs.sort(); ys.sort()
    area = (pct(xs, 0.99) - pct(xs, 0.01)) * (pct(ys, 0.99) - pct(ys, 0.01))
    if best is None or area < best[0]:
        best = (area, yaw)
yaw = best[1]
xs, ys = rotated(yaw)
sx, sy = sorted(xs), sorted(ys)
# 각 변의 바깥 25% 안에서 최빈 위치 = 벽면 (문/창 너머로 샌 점은 분위값만 흔든다)
x0 = mode_edge(xs, pct(sx, 0.005), pct(sx, 0.25))
x1 = mode_edge(xs, pct(sx, 0.75), pct(sx, 0.995))
y0 = mode_edge(ys, pct(sy, 0.005), pct(sy, 0.25))
y1 = mode_edge(ys, pct(sy, 0.75), pct(sy, 0.995))

S = CEIL_HEIGHT_M / (ceil_h - floor_h)  # raw → meter
width, depth_m = (x1 - x0) * S, (y1 - y0) * S
print(f"[fit] yaw {math.degrees(yaw):.1f}°  방 {width:.2f} × {depth_m:.2f} × {CEIL_HEIGHT_M:.2f} m"
      f"  (points {len(pts)}, band {len(band)})")

# ── 3. 방 박스 8코너 (미터·z-up·바닥 중심 원점) + 각 사진으로 재투영 ────
cx_r, cy_r = (x0 + x1) / 2, (y0 + y1) / 2
corners = []  # (id, room[x,y,z] meter, raw world xyz)
for idx, (rx, ry) in enumerate([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]):
    for tag, h in (("bc", floor_h), ("tc", ceil_h)):
        c, s = math.cos(yaw), math.sin(yaw)
        a, b = rx * c - ry * s, rx * s + ry * c           # yaw 역회전 → (e1,e2)
        raw = [a * e1[j] + b * e2[j] + h * up[j] for j in range(3)]
        room = [(rx - cx_r) * S, (ry - cy_r) * S, (h - floor_h) * S]
        corners.append((f"{tag}-{idx}", room, raw))

# ── 3.5 창문 — 사진 픽셀 사각형에서 광선을 쏴 벽면과 교차 ────────────────
half_w, half_d = width / 2, depth_m / 2

def ray_room(view_idx, u, v):
    """사진의 정규화 픽셀 → (방 좌표 카메라 원점, 방향)."""
    fx, fy, cx, cy = K(view_idx)
    R, t = E(view_idx)
    d_cam = [(u * W - cx) / fx, (v * H - cy) / fy, 1.0]
    d_world = [sum(R[r][c] * d_cam[r] for r in range(3)) for c in range(3)]  # R^T d
    c, s_ = math.cos(yaw), math.sin(yaw)
    def to_room_dir(vec):
        a, b = dot(vec, e1), dot(vec, e2)
        return [(a * c + b * s_) * S, (-a * s_ + b * c) * S, dot(vec, up) * S]
    C = [-sum(R[r][j] * t[r] for r in range(3)) for j in range(3)]
    a, b = dot(C, e1), dot(C, e2)
    origin = [((a * c + b * s_) - cx_r) * S, ((-a * s_ + b * c) - cy_r) * S, (dot(C, up) - floor_h) * S]
    return origin, to_room_dir(d_world)

def hit_wall(origin, direction):
    """네 벽면 중 가장 먼저 맞는 지점 → (axis, sign, point)."""
    best = None
    for axis, sign, plane in ((0, -1, -half_w), (0, 1, half_w), (1, -1, -half_d), (1, 1, half_d)):
        if abs(direction[axis]) < 1e-9:
            continue
        t_hit = (plane - origin[axis]) / direction[axis]
        if t_hit <= 0.01:
            continue
        p = [origin[j] + t_hit * direction[j] for j in range(3)]
        other = 1 - axis
        limit = half_d if other == 1 else half_w
        if abs(p[other]) > limit + 0.05 or not (-0.05 <= p[2] <= CEIL_HEIGHT_M + 0.05):
            continue
        if best is None or t_hit < best[0]:
            best = (t_hit, axis, sign, p)
    if best is None:
        raise SystemExit("창문 광선이 어느 벽에도 닿지 않았다 — WINDOWS 의 rect 를 확인할 것")
    return best[1], best[2], best[3]

windows = []
for spec in WINDOWS:
    u0, v0, u1, v1 = spec["rect"]
    hits = []
    for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1)):
        origin, direction = ray_room(spec["view"], u, v)
        hits.append(hit_wall(origin, direction))
    axes = {(a, sg) for a, sg, _ in hits}
    if len(axes) != 1:
        raise SystemExit(f"{spec['id']}: 네 모서리가 서로 다른 벽에 맞았다 {axes}")
    axis, sign = hits[0][0], hits[0][1]
    other = 1 - axis
    along = [p[other] for _, _, p in hits]
    zs = [p[2] for _, _, p in hits]
    lo, hi = min(along), max(along)
    measured = {"along": (lo + hi) / 2, "width": hi - lo}
    win_w = hi - lo
    if spec.get("widthM"):
        # 한쪽 모서리를 고정하고 넓힌 뒤, 벽 밖으로 나가지 않게 안쪽으로 민다.
        wall_half = half_d if other == 1 else half_w
        want = spec["widthM"]
        if spec.get("anchor") == "max":
            lo, hi = hi - want, hi
        elif spec.get("anchor") == "min":
            lo, hi = lo, lo + want
        else:
            mid = (lo + hi) / 2
            lo, hi = mid - want / 2, mid + want / 2
        margin = 0.15
        if hi > wall_half - margin:
            lo, hi = lo - (hi - (wall_half - margin)), wall_half - margin
        if lo < -wall_half + margin:
            hi, lo = hi + ((-wall_half + margin) - lo), -wall_half + margin
        win_w = hi - lo
    c_along = (lo + hi) / 2
    center = [0.0, 0.0, (min(zs) + max(zs)) / 2]
    center[axis] = (half_w if axis == 0 else half_d) * sign
    center[other] = c_along
    m_center = list(center)
    m_center[other] = measured["along"]
    windows.append({
        "id": spec["id"], "axis": "x" if axis == 0 else "y", "sign": sign,
        "center": center, "width": win_w, "height": max(zs) - min(zs),
        # 사진에서 실제로 읽은 창 (오버레이는 이쪽을 그린다 — 추정 단계는 측정값만 보여준다)
        "measured": {"center": m_center, "width": measured["width"], "height": max(zs) - min(zs)},
    })
    print(f"[win] {spec['id']} → {'x' if axis == 0 else 'y'}{'+' if sign > 0 else '-'} 벽, "
          f"중심 ({center[0]:.2f}, {center[1]:.2f}, {center[2]:.2f}) "
          f"{windows[-1]['width']:.2f} × {windows[-1]['height']:.2f} m "
          f"(사진에서 잰 폭 {measured['width']:.2f} m)")

# 창이 난 벽의 바깥 법선을 남쪽으로 고정한다 (실제 촬영 방위는 사진에 없다).
south = (0.0, 1.0)
if windows:
    w0 = windows[0]
    south = (float(w0["sign"]), 0.0) if w0["axis"] == "x" else (0.0, float(w0["sign"]))

def room_to_raw(p):
    """방 좌표(m) → DA3 world 좌표 (재투영용)."""
    rx, ry, h = p[0] / S + cx_r, p[1] / S + cy_r, p[2] / S + floor_h
    c, s_ = math.cos(yaw), math.sin(yaw)
    a, b = rx * c - ry * s_, rx * s_ + ry * c
    return [a * e1[j] + b * e2[j] + h * up[j] for j in range(3)]

def window_corners(w_):
    """창 사각형의 네 모서리 (방 좌표). 벽을 따라가는 축 + z 로 펼친다."""
    ax = 0 if w_["axis"] == "x" else 1
    other = 1 - ax
    hw, hh = w_["width"] / 2, w_["height"] / 2
    out = []
    for du, dv in ((-hw, +hh), (+hw, +hh), (+hw, -hh), (-hw, -hh)):
        p = list(w_["center"])
        p[other] += du
        p[2] += dv
        out.append(p)
    return out

index = {cid: i for i, (cid, _, _) in enumerate(corners)}
edges = []
for i in range(4):
    j = (i + 1) % 4
    edges.append((index[f"bc-{i}"], index[f"bc-{j}"]))   # 바닥 둘레
    edges.append((index[f"tc-{i}"], index[f"tc-{j}"]))   # 천장 둘레
    edges.append((index[f"bc-{i}"], index[f"tc-{i}"]))   # 수직 코너
views = []
for i in range(N):
    fx, fy, cx, cy = K(i)
    R, t = E(i)
    proj = []
    for _, _, raw in corners:
        cam = [dot(R[r], raw) + t[r] for r in range(3)]
        if cam[2] <= 0.05:                                # 카메라 뒤 → 그리지 않음
            proj.append(None)
            continue
        proj.append([(fx * cam[0] / cam[2] + cx) / W, (fy * cam[1] / cam[2] + cy) / H])
    win_proj = []
    for w_ in windows:
        quad = []
        for p in window_corners({**w_, **w_["measured"]}):
            raw = room_to_raw(p)
            cam = [dot(R[r], raw) + t[r] for r in range(3)]
            quad.append(None if cam[2] <= 0.05
                        else [(fx * cam[0] / cam[2] + cx) / W, (fy * cam[1] / cam[2] + cy) / H])
        win_proj.append(None if any(q is None for q in quad) else quad)
    C = [-sum(R[r][j] * t[r] for r in range(3)) for j in range(3)]  # -R^T t
    cam_room = [((dot(C, e1) * math.cos(yaw) + dot(C, e2) * math.sin(yaw)) - cx_r) * S,
                ((-dot(C, e1) * math.sin(yaw) + dot(C, e2) * math.cos(yaw)) - cy_r) * S,
                (dot(C, up) - floor_h) * S]
    views.append({"image": IMAGES[i], "points": proj, "windows": win_proj,
                  "camera": [round(v, 3) for v in cam_room]})

# ── 4. lib/roomScan.ts ──────────────────────────────────────────────────
def fmt(v, n=4):
    return f"{round(v, n):g}"

lines = [
    "// 자동 생성 — scripts/gen_room_scan.py (수정하지 말 것)",
    "// room6 실측 스캔: 사진 4장 + 뷰별 코너·엣지 2D 추정 + 방 3D 박스(미터).",
    'import type { EdgeDTO, VertexDTO } from "@/lib/types";',
    "",
    "/** 방 실측 치수 (m). */",
    f"export const ROOM_DIMS = {{ width: {fmt(width,2)}, depth: {fmt(depth_m,2)}, height: {fmt(CEIL_HEIGHT_M,2)} }};",
    "",
    "/** 방 3D 구조 — z-up, 바닥 중심이 원점. */",
    "export const ROOM_VERTICES: VertexDTO[] = [",
]
for cid, room, _ in corners:
    lines.append(f'  {{ id: "{cid}", x: {fmt(room[0])}, y: {fmt(room[1])}, z: {fmt(room[2])},'
                 f" imageIndex: null, sourceVertexId: null }},")
lines += ["];", "", "export const ROOM_EDGES: EdgeDTO[] = ["]
for n, (a, b) in enumerate(edges):
    lines.append(f'  {{ id: "e{n}", startVertexId: "{corners[a][0]}", endVertexId: "{corners[b][0]}" }},')
lines += [
    "];", "",
    "/** 한 사진에서 추정된 코너 — u·v 는 이미지 크기로 정규화(0~1). 카메라 뒤면 null. */",
    "export type ScanPoint = { id: string; u: number; v: number } | null;",
    "",
    "export type ScanView = {",
    "  image: string;",
    "  points: ScanPoint[];          // ROOM_VERTICES 와 같은 순서",
    "  windows: ({ u: number; v: number }[] | null)[]; // ROOM_WINDOWS 와 같은 순서, 4모서리",
    "  camera: [number, number, number]; // 촬영 위치 (방 좌표, m)",
    "};",
    "",
    "/** 코너·엣지 추정 결과 — 방 박스 8코너를 각 사진으로 재투영한 것. */",
    "export const SCAN_VIEWS: ScanView[] = [",
]
for v in views:
    lines.append("  {")
    lines.append(f'    image: "{v["image"]}",')
    lines.append("    points: [")
    for (cid, _, _), p in zip(corners, v["points"]):
        lines.append("      null," if p is None
                     else f'      {{ id: "{cid}", u: {fmt(p[0])}, v: {fmt(p[1])} }},')
    lines.append("    ],")
    lines.append("    windows: [")
    for quad in v["windows"]:
        if quad is None:
            lines.append("      null,")
        else:
            inner = ", ".join(f"{{ u: {fmt(q[0])}, v: {fmt(q[1])} }}" for q in quad)
            lines.append(f"      [{inner}],")
    lines.append("    ],")
    lines.append(f"    camera: [{', '.join(fmt(c, 3) for c in v['camera'])}],")
    lines.append("  },")
lines += [
    "];", "",
    "/** 벽에 난 창 — 사진 속 블라인드 모서리로 광선을 쏴 벽면과 교차시킨 값. */",
    "export type RoomWindow = {",
    '  id: string;',
    '  axis: "x" | "y";                  // 창이 난 벽의 법선 축',
    "  sign: 1 | -1;                     // 그 축의 + / - 쪽 벽",
    "  center: [number, number, number]; // 방 좌표(z-up, m)",
    "  width: number;                    // 벽을 따라가는 폭 (m)",
    "  height: number;                   // 높이 (m)",
    "};",
    "",
    "export const ROOM_WINDOWS: RoomWindow[] = [",
]
for w_ in windows:
    lines.append(f'  {{ id: "{w_["id"]}", axis: "{w_["axis"]}", sign: {w_["sign"]},'
                 f' center: [{", ".join(fmt(c) for c in w_["center"])}],'
                 f' width: {fmt(w_["width"])}, height: {fmt(w_["height"])} }},')
lines += [
    "];", "",
    "/**",
    " * 남쪽 방향 (방 좌표 xy 단위벡터).",
    " * 실제 촬영 방위는 사진에 남아 있지 않아 **창문이 난 벽을 남향으로 고정**했다.",
    " * 햇빛 시뮬레이션의 방위는 전부 이 벡터에서 파생된다.",
    " */",
    f"export const ROOM_SOUTH: [number, number] = [{south[0]:g}, {south[1]:g}];",
    "",
    "/** 엣지를 (코너 인덱스 쌍)으로 — 오버레이 선 그리기용. */",
    "export const SCAN_EDGE_PAIRS: [number, number][] = [",
    "  " + ", ".join(f"[{a}, {b}]" for a, b in edges),
    "];", "",
]
OUT.write_text("\n".join(lines), encoding="utf-8")
print(f"[out] {OUT.relative_to(ROOT)}  corners={len(corners)} edges={len(edges)} views={len(views)}")
