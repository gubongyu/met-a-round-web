"""프로모 벌집 타일 생성 — start.png / end.png 기반.
   hex_photo   : start.png(완성 렌더 육각형)  → 맨 왼쪽 '실제 방'
   hex_texture : 빈 방(흰 벽 + 우드 바닥, end 팔레트) → 와이어프레임 다음 '텍스처'
   hex_furn    : end.png 내부 육각형(클레이+가구)     → '가구'
   hex_complete: hex_furn 에 빛 추가(따뜻한 조명 그레이드) → '완성'"""
import numpy as np, cv2

W, H = 1000, 1155
OUT = "~/AI-WEB/public/hero"


def px(fx, fy):
    return [fx * W, fy * H]


T = px(.5, 0); UR = px(1, .25); LR = px(1, .75); B = px(.5, 1); LL = px(0, .75); UL = px(0, .25); C = px(.5, .5)
HEX = np.float32([T, UR, LR, B, LL, UL])
rightq = np.float32([C, T, UR, LR]); leftq = np.float32([C, LL, UL, T]); floorq = np.float32([C, LR, B, LL])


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
    """소스를 W×H 타일에 cover 크롭(pad>0 이면 살짝 확대해 모서리 여백 제거)."""
    sh, sw = src.shape[:2]
    sc = max(W / sw, H / sh) * (1 + pad)
    r = cv2.resize(src, (int(sw * sc + .5), int(sh * sc + .5)), interpolation=cv2.INTER_AREA)
    y = (r.shape[0] - H) // 2
    x = (r.shape[1] - W) // 2
    return r[y:y + H, x:x + W]


# ── 1) hex_photo — start.png(흰 배경 위 육각형 렌더) 콘텐츠 bbox 크롭 ──
st = cv2.imread(f"{OUT}/start.png")
g = cv2.cvtColor(st, cv2.COLOR_BGR2GRAY)
ys, xs = np.where(g < 245)  # 흰 배경 제외
crop = st[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
save(cover(crop, 0.11), "hex_photo.png")  # 확대 — start 렌더의 어두운 외곽 림 제거

# ── 2) hex_furn — end.png(Blender 스크린샷) 뷰포트 안 밝은 방 영역 검출·크롭 ──
en = cv2.imread(f"{OUT}/end.png")
eh, ew = en.shape[:2]
vp = en[40:eh - 30, 140:1140]  # UI 패널 제외한 뷰포트
vg = cv2.cvtColor(vp, cv2.COLOR_BGR2GRAY)
bright = (vg > 150).astype(np.uint8)
bright = cv2.morphologyEx(bright, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
ys, xs = np.where(bright > 0)
room = vp[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
furn = cover(room, 0.22)  # 확대해 육각형 코너에 회색 뷰포트가 안 들어오게
# Blender 조명 기즈모(어두운 점 아이콘 + 스템 라인) 인페인팅 제거 — 작은 어두운 성분만
fg = cv2.cvtColor(furn, cv2.COLOR_BGR2GRAY)
dark = (fg < 100).astype(np.uint8)
n, lbl, stats, _ = cv2.connectedComponentsWithStats(dark, 8)
gm = np.zeros_like(dark)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] < 2500:
        gm[lbl == i] = 255
gm = cv2.dilate(gm, np.ones((7, 7), np.uint8))
furn = cv2.inpaint(furn, gm, 6, cv2.INPAINT_TELEA)
save(furn, "hex_furn.png")

# ── 3) hex_complete — hex_furn 에 빛 추가(따뜻한 톤 + 창가 글로우 + 대비) ──
f32 = furn.astype(np.float32)
# 따뜻한 화이트밸런스 + 밝기/대비
lit = f32 * np.array([0.92, 1.0, 1.1])[None, None, :]  # B,G,R — 붉은기 가미
lit = (lit - 128) * 1.12 + 140
# 창(우상단)에서 들어오는 빛 — 방사형 글로우
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
gx, gy = W * 0.78, H * 0.22
d = np.sqrt(((xx - gx) / (W * 0.9)) ** 2 + ((yy - gy) / (H * 0.9)) ** 2)
glow = np.clip(1 - d, 0, 1) ** 2
lit += (glow[:, :, None] * np.array([30, 45, 60])[None, None, :])  # 햇살(웜) 글로우
save(np.clip(lit, 0, 255), "hex_complete.png")

# ── 4) hex_texture — 빈 방(흰 벽 + 우드 바닥) — end 팔레트에 맞춤 ──
tex = np.full((H, W, 3), 255, np.uint8)
cv2.fillConvexPoly(tex, floorq.astype(np.int32), (110, 155, 200), cv2.LINE_AA)  # 우드(BGR)
cv2.fillConvexPoly(tex, leftq.astype(np.int32), (223, 227, 230), cv2.LINE_AA)   # 흰 벽(음영)
cv2.fillConvexPoly(tex, rightq.astype(np.int32), (238, 241, 243), cv2.LINE_AA)  # 흰 벽(밝음)


def quadlines(img, quad, n, color, thick):
    p0, p1, p2, p3 = [np.array(q, np.float32) for q in quad]
    for i in range(1, n):
        cv2.line(img, tuple((p0 + (p1 - p0) * i / n).astype(int)), tuple((p3 + (p2 - p3) * i / n).astype(int)), color, thick, cv2.LINE_AA)
        cv2.line(img, tuple((p0 + (p3 - p0) * i / n).astype(int)), tuple((p1 + (p2 - p1) * i / n).astype(int)), color, thick, cv2.LINE_AA)


quadlines(tex, floorq, 7, (90, 130, 170), 1)   # 바닥 플랭크
quadlines(tex, leftq, 5, (205, 210, 214), 1)
quadlines(tex, rightq, 5, (222, 226, 229), 1)
cv2.polylines(tex, [HEX.astype(np.int32)], True, (200, 205, 210), 2, cv2.LINE_AA)
for v in (T, LR, LL):
    cv2.line(tex, tuple(np.int32(C)), tuple(np.int32(v)), (200, 205, 210), 2, cv2.LINE_AA)
save(tex, "hex_texture.png")
