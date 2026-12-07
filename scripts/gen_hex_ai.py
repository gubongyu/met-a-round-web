"""벌집 타일: start.png 기준 Seg/Depth(실제 모델 추론) + 치수 표기 타일.
   hex_seg   : Mask2Former(ADE20K) 세그 오버레이 — 벽 파랑/바닥 초록/천장 핑크/가구 회색
   hex_depth : DepthPro 깊이 turbo 컬러맵
   hex_dims  : hex_wire 에 실측 치수(가로/세로/높이) 디지털 라벨 표기"""
import sys, numpy as np, cv2
from pathlib import Path

PROJECT = Path("~/cv-to-3d-reconstruction")
sys.path.insert(0, str(PROJECT / "experiment/02_single_view/04_occlusion_chain"))
sys.path.insert(0, str(PROJECT / "experiment/03_multiview_3d/02_reconstruction"))
sys.path.insert(0, str(PROJECT / "experiment"))

W, H = 1000, 1155
OUT = "~/AI-WEB/public/hero"


def px(fx, fy):
    return [fx * W, fy * H]


T = px(.5, 0); UR = px(1, .25); LR = px(1, .75); B = px(.5, 1); LL = px(0, .75); UL = px(0, .25); C = px(.5, .5)
HEX = np.float32([T, UR, LR, B, LL, UL])


def hexmask():
    m = np.zeros((H, W), np.uint8)
    cv2.fillConvexPoly(m, HEX.astype(np.int32), 255)
    return m


def save(bgr, name):
    bgra = cv2.cvtColor(bgr.astype(np.uint8), cv2.COLOR_BGR2BGRA)
    bgra[:, :, 3] = hexmask()
    cv2.imwrite(f"{OUT}/{name}", bgra)
    print(name)


def cover(src, pad=0.0):
    sh, sw = src.shape[:2]
    sc = max(W / sw, H / sh) * (1 + pad)
    r = cv2.resize(src, (int(sw * sc + .5), int(sh * sc + .5)), interpolation=cv2.INTER_AREA)
    y = (r.shape[0] - H) // 2
    x = (r.shape[1] - W) // 2
    return r[y:y + H, x:x + W]


# ── start.png 콘텐츠 크롭(hex_photo 와 동일 bbox) ──
st = cv2.imread(f"{OUT}/start.png")
g = cv2.cvtColor(st, cv2.COLOR_BGR2GRAY)
ys, xs = np.where(g < 245)
crop = st[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
small = cv2.resize(crop, (1024, int(crop.shape[0] * 1024 / crop.shape[1])))  # 추론용 축소

# ── 1) Seg — Mask2Former(ADE20K, 로컬 체크포인트) ──
import torch
from PIL import Image
from transformers import AutoImageProcessor, Mask2FormerForUniversalSegmentation

dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
proc = AutoImageProcessor.from_pretrained(str(PROJECT / "models/mask2former"))
m2f = Mask2FormerForUniversalSegmentation.from_pretrained(str(PROJECT / "models/mask2former")).to(dev).eval()
pil = Image.fromarray(cv2.cvtColor(small, cv2.COLOR_BGR2RGB))
with torch.no_grad():
    inp = proc(images=pil, return_tensors="pt").to(dev)
    segm = proc.post_process_semantic_segmentation(m2f(**inp), target_sizes=[pil.size[::-1]])[0].cpu().numpy()
ADE_WALL, ADE_FLOOR, ADE_CEIL = 0, 3, 5
# 팔레트(gen_story_bins segcol, RGB→BGR)
segc = np.full((*segm.shape, 3), (160, 153, 150), np.uint8)  # 가구/기타 회색
segc[segm == ADE_WALL] = (235, 120, 70)   # 벽 파랑(BGR)
segc[segm == ADE_FLOOR] = (120, 200, 90)  # 바닥 초록
segc[segm == ADE_CEIL] = (140, 140, 245)  # 천장 핑크
blend = (0.35 * small + 0.65 * segc).astype(np.uint8)
save(cover(blend, 0.11), "hex_seg.png")  # 확대 — start 외곽 림 제거
del m2f
torch.cuda.empty_cache()

# ── 2) Depth — DepthPro turbo ──
from depth_backends import get_backend

dp = get_backend("depthpro")
d = dp.infer(small).depth
mask = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY) < 245  # 흰 배경 제외하고 정규화
lo, hi = np.percentile(d[mask], 2), np.percentile(d[mask], 98)
dn = np.clip((d - lo) / (hi - lo + 1e-9), 0, 1)
turbo = cv2.applyColorMap((dn * 255).astype(np.uint8), cv2.COLORMAP_TURBO)
save(cover(turbo, 0.11), "hex_depth.png")  # 확대 — start 외곽 림 제거

# ── 3) hex_point — depth 와 동일한 turbo 색상 점 구름(투명 배경) ──
sh2, sw2 = small.shape[:2]
sc2 = max(W / sw2, H / sh2) * 1.11
ox, oy = (sw2 * sc2 - W) / 2, (sh2 * sc2 - H) / 2
pm = np.zeros((H, W, 4), np.uint8)
hm = hexmask()
cand = np.column_stack(np.where(mask))  # (y,x) 콘텐츠 픽셀
rng = np.random.RandomState(7)
pick = cand[rng.permutation(len(cand))[:9000]]
tvals = (dn * 255).astype(np.uint8)
lut = cv2.applyColorMap(np.arange(256, dtype=np.uint8).reshape(-1, 1), cv2.COLORMAP_TURBO).reshape(-1, 3)
jit = rng.rand(len(pick)) * 0.3 + 0.85  # 밝기 지터
for k, (yy, xx) in enumerate(pick):
    tx, ty = int(xx * sc2 - ox), int(yy * sc2 - oy)
    if 0 <= tx < W and 0 <= ty < H and hm[ty, tx]:
        b, gr, r = (lut[tvals[yy, xx]].astype(np.float32) * jit[k]).clip(0, 255).astype(int)
        cv2.circle(pm, (tx, ty), 4, (int(b), int(gr), int(r), 255), -1, cv2.LINE_AA)
cv2.imwrite(f"{OUT}/hex_point.png", pm)
print("hex_point.png")

# hex_dims / hex_wire 는 gen_hex_point_wire.py 에서 생성(회색 와이어 + xyz 축 치수).
