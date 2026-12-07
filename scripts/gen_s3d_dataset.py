#!/usr/bin/env python3
"""
S3D(Structured3D) 크롭 GT → 웹 시뮬레이션 데이터셋(public/s3d/scene.json) 생성.

원본: ~/cv-to-3d-reconstruction/data/outputs/08_datasets/structured3d_crops/
  scene_XXXXX_ROOM_yawYYY.{png,json} — 파노라마(1024×512) GT 코너의 crop 투영.

파노라마 컨벤션 (structured3d_loader.py):
  lon = (pano_x/W - 0.5)·2π,  lat = (0.5 - pano_y/H)·π
  방향(y-up) d = (cos·sin(lon), sin(lat), cos(lat)·cos(lon))
  crop 카메라(yaw θ): u = xc/zc·fx + W/2, v = -yc/zc·fy + H/2
  fx = 320/tan(45°) = 320, fy = 240/tan(50°) ≈ 201.38  (gt 프리셋 90°/100°)

3D 복원: 카메라(파노 중심)를 (0,0,h) 로 두고, BC(바닥 코너) 레이 ∩ 바닥(y=0)으로
수평거리 r 을 얻고, 같은 lon 의 TC 로 천장 높이를 얻는다. h 는 전역 스케일이라
투영에 불변 — S3D 표준 1.6m 사용.

좌표 출력은 서버 계약과 같은 z-up: (x, y_depth, z_up) = (x_e, z_e, y_up).
"""
import json
import math
import sys
from pathlib import Path

SRC = Path.home() / "cv-to-3d-reconstruction/data/outputs/08_datasets/structured3d_crops"
OUT = Path(__file__).resolve().parents[1] / "public/s3d"

PANO_W, PANO_H = 1024, 512
OUT_W, OUT_H = 640, 480
FX = (OUT_W / 2) / math.tan(math.radians(90 / 2))  # 320.0
FY = (OUT_H / 2) / math.tan(math.radians(100 / 2))  # ≈201.38
CAM_H = 1.6

SCENE = sys.argv[1] if len(sys.argv) > 1 else "scene_00001_906322"
YAWS = [0, 90, 180, 270]


def lonlat(px, py):
    return (px / PANO_W - 0.5) * 2 * math.pi, (0.5 - py / PANO_H) * math.pi


def load_views():
    views = []
    for yaw in YAWS:
        j = json.loads((SRC / f"{SCENE}_yaw{yaw:03d}.json").read_text())
        views.append({"yaw": yaw, "corners": j["gt_corners"]})
    return views


def cluster_junctions(views):
    """
    벽 junction 클러스터링.
    각 뷰 JSON 에서 TC/BC 는 같은 pano_x 의 인접 쌍으로 나온다 → 뷰 안에서 먼저
    (pano_x, tc_y, bc_y) 쌍을 만들고, 뷰 간에는 x·y 모두 가까운 쌍끼리 묶는다.
    (같은 pano_x 에 깊이가 다른 두 junction 이 겹칠 수 있어 x 만으로는 병합 오류.)
    """
    pairs = []  # (pano_x, tc_y, bc_y)
    for v in views:
        cs = v["corners"]
        used = set()
        for i, c in enumerate(cs):
            if i in used or c["type"] != "wall-ceiling":
                continue
            # 같은 pano_x(±2)의 wall-floor 파트너를 찾는다 (인접 우선)
            partner = None
            for j, d in enumerate(cs):
                if j in used or j == i or d["type"] != "wall-floor":
                    continue
                if abs(d["pano_x"] - c["pano_x"]) <= 2:
                    partner = j
                    break
            if partner is None:
                continue  # TC 단독 (BC 가림/프레임 밖) — junction 제외
            used.add(i)
            used.add(partner)
            pairs.append((c["pano_x"], c["pano_y"], cs[partner]["pano_y"]))

    clusters = []
    for x, tc, bc in sorted(set(pairs)):
        hit = None
        for cl in clusters:
            if abs(cl["x"] - x) <= 4 and abs(cl["tc"] - tc) <= 6 and abs(cl["bc"] - bc) <= 6:
                hit = cl
                break
        if hit is None:
            clusters.append({"x": x, "tc": tc, "bc": bc, "n": 1})
            continue
        for k, val in (("x", x), ("tc", tc), ("bc", bc)):
            hit[k] = (hit[k] * hit["n"] + val) / (hit["n"] + 1)
        hit["n"] += 1
    clusters.sort(key=lambda c: c["x"])  # 방위각 순 = 벽 순회 순서
    return clusters


def junction_3d(cl):
    """클러스터 → (바닥점, 천장점) z-up 좌표."""
    lon, lat_bc = lonlat(cl["x"], cl["bc"])
    _, lat_tc = lonlat(cl["x"], cl["tc"])
    if lat_bc >= 0:
        raise ValueError("BC가 수평선 위")
    r = CAM_H / math.tan(-lat_bc)  # 수평 거리
    x_e = r * math.sin(lon)
    z_e = r * math.cos(lon)
    ceil_y = CAM_H + r * math.tan(lat_tc)
    # y-up (x_e, y, z_e) → z-up (x_e, z_e, y)
    return (x_e, z_e, 0.0), (x_e, z_e, ceil_y)


def project(yaw_deg, p_zup):
    """z-up 3D → crop 픽셀 (u,v). 카메라 (0,0,CAM_H), yawR 구조."""
    th = math.radians(yaw_deg)
    x, y, z = p_zup[0], p_zup[1], p_zup[2] - CAM_H
    xc = math.cos(th) * x - math.sin(th) * y
    yc = -z
    zc = math.sin(th) * x + math.cos(th) * y
    if zc <= 1e-9:
        return None
    return xc / zc * FX + OUT_W / 2, yc / zc * FY + OUT_H / 2


def main():
    views = load_views()
    juncs = cluster_junctions(views)
    print(f"{SCENE}: junction {len(juncs)}개")

    floors, ceils = [], []
    for cl in juncs:
        f, c = junction_3d(cl)
        floors.append(f)
        ceils.append(c)

    # 재투영 검증: 각 뷰 GT px/py 와 비교
    errs = []
    for v in views:
        for c in v["corners"]:
            # 이 GT 가 속한 junction 찾기 (x + 해당 타입 y 모두 근접)
            key = "tc" if c["type"] == "wall-ceiling" else "bc"
            best = min(
                range(len(juncs)),
                key=lambda i: abs(juncs[i]["x"] - c["pano_x"]) + abs(juncs[i][key] - c["pano_y"]),
            )
            if abs(juncs[best]["x"] - c["pano_x"]) > 4 or abs(juncs[best][key] - c["pano_y"]) > 8:
                continue
            p3 = ceils[best] if c["type"] == "wall-ceiling" else floors[best]
            uv = project(v["yaw"], p3)
            if uv is None:
                continue
            errs.append(math.hypot(uv[0] - c["px"], uv[1] - c["py"]))
    errs.sort()
    print(f"재투영 오차: mean={sum(errs)/len(errs):.2f}px, max={errs[-1]:.2f}px, n={len(errs)}")

    # 데이터셋 JSON
    n = len(juncs)
    vertices = []
    for i, (f, c) in enumerate(zip(floors, ceils)):
        vertices.append({"id": f"s3d-bc-{i}", "x": f[0], "y": f[1], "z": f[2]})
        vertices.append({"id": f"s3d-tc-{i}", "x": c[0], "y": c[1], "z": c[2]})
    edges = []
    for i in range(n):
        j = (i + 1) % n
        edges.append([f"s3d-bc-{i}", f"s3d-bc-{j}"])  # 바닥 아웃라인
        edges.append([f"s3d-tc-{i}", f"s3d-tc-{j}"])  # 천장 아웃라인
        edges.append([f"s3d-bc-{i}", f"s3d-tc-{i}"])  # 수직 모서리
    ceil_h = sum(c[2] for c in ceils) / n

    dataset = {
        "name": SCENE,
        "camCenter": [0.0, 0.0, CAM_H],
        "intrinsics": {"fx": FX, "fy": FY, "cx": OUT_W / 2, "cy": OUT_H / 2},
        "procHW": [OUT_H, OUT_W],
        "ceilHeight": round(ceil_h, 4),
        "views": [
            {"yawDeg": y, "image": f"/s3d/{SCENE}_yaw{y:03d}.png"} for y in YAWS
        ],
        "vertices": [
            {k: (round(v, 4) if isinstance(v, float) else v) for k, v in vv.items()}
            for vv in vertices
        ],
        "edges": edges,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "scene.json").write_text(json.dumps(dataset, ensure_ascii=False, indent=1))
    # 이미지: 원본 PNG 는 2×2 디버그 몽타주(RGB/깊이/세그/GT) — 좌상단 640×480 이 실제 RGB 크롭
    from PIL import Image
    for y in YAWS:
        im = Image.open(SRC / f"{SCENE}_yaw{y:03d}.png")
        rgb = im.crop((0, 0, OUT_W, OUT_H))
        rgb.save(OUT / f"{SCENE}_yaw{y:03d}.png", optimize=True)
    print(f"작성: {OUT}/scene.json + 이미지 {len(YAWS)}장, 천장높이 {ceil_h:.2f}m")


if __name__ == "__main__":
    main()
