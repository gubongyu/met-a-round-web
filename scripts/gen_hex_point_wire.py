"""벌집 타일: start.png 기준 Point Map + 회색 Wireframe + xyz 축 치수 표기.
   hex_point : start.png 픽셀을 점 구름처럼 샘플링(사진 색 그대로, 다크 배경, 테두리 없음)
   hex_wire  : 회색 와이어프레임(투명 배경)
   hex_dims  : 회색 와이어 + 정육각형 xyz 축(C→T/C→LL/C→LR)에 실측 치수 디지털 라벨"""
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


def quadlines(img, quad, n, color, thick):
    p0, p1, p2, p3 = [np.array(q, np.float32) for q in quad]
    for i in range(1, n):
        cv2.line(img, tuple((p0 + (p1 - p0) * i / n).astype(int)), tuple((p3 + (p2 - p3) * i / n).astype(int)), color, thick, cv2.LINE_AA)
        cv2.line(img, tuple((p0 + (p3 - p0) * i / n).astype(int)), tuple((p1 + (p2 - p1) * i / n).astype(int)), color, thick, cv2.LINE_AA)


# hex_point 는 gen_hex_ai.py 에서 depth(turbo) 동일 색상 점 구름으로 생성 — 여기서 만들지 않음

# ── 2) hex_wire — 회색 와이어프레임(투명 배경) ──
GRID = (185, 185, 185, 80)
EDGE = (150, 146, 142, 255)  # 중립 회색 #8e9296
wire = np.zeros((H, W, 4), np.uint8)
for q in (floorq, leftq, rightq):
    quadlines(wire, q, 6, GRID, 2)
cv2.polylines(wire, [HEX.astype(np.int32)], True, EDGE, 5, cv2.LINE_AA)
for v in (T, LR, LL):
    cv2.line(wire, tuple(np.int32(C)), tuple(np.int32(v)), EDGE, 5, cv2.LINE_AA)
cv2.imwrite(f"{OUT}/hex_wire.png", wire)
print("hex_wire.png")

# ── 3) hex_dims — xyz 축(C→T 높이 / C→LL 가로 / C→LR 세로)에 치수 ──
CYC = (255, 224, 34)   # #22e0ff
TXT = (255, 243, 95)   # #5ff3ff
BGD = (27, 18, 4)      # #04121b
dims = wire.copy()


def axisdim(img, a, b, off_dir, off, text, tshift):
    """축 a→b 와 평행한 치수선(수직 off_dir 로 off 픽셀 평행이동) + 끝 틱 + 라벨."""
    a = np.array(a, np.float32); b = np.array(b, np.float32)
    d = b - a; L = np.linalg.norm(d); d /= L
    nrm = np.array(off_dir, np.float32); nrm /= np.linalg.norm(nrm)
    A, Bp = a + nrm * off + d * L * 0.06, b + nrm * off - d * L * 0.06
    cv2.line(img, tuple(A.astype(int)), tuple(Bp.astype(int)), (*CYC, 255), 5, cv2.LINE_AA)
    for P in (A, Bp):
        t0, t1 = P - nrm * 16, P + nrm * 16
        cv2.line(img, tuple(t0.astype(int)), tuple(t1.astype(int)), (*CYC, 255), 5, cv2.LINE_AA)
    ctr = ((A + Bp) / 2 + np.array(tshift, np.float32)).astype(int)
    fs, th = 2.0, 5
    (tw, tth), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, fs, th)
    x, y = int(ctr[0] - tw / 2), int(ctr[1] + tth / 2)
    pad = 15
    cv2.rectangle(img, (x - pad, y - tth - pad), (x + tw + pad, y + pad), (*BGD, 235), -1)
    cv2.rectangle(img, (x - pad, y - tth - pad), (x + tw + pad, y + pad), (*CYC, 255), 3)
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_DUPLEX, fs, (*TXT, 255), th, cv2.LINE_AA)


axisdim(dims, C, T, (1, 0), 60, "2.6m", (150, 0))     # 높이 — 세로축 오른쪽
axisdim(dims, C, LL, (0.5, 0.87), 60, "4.0m", (0, 90))   # 가로 — 왼쪽 바닥축 아래
axisdim(dims, C, LR, (-0.5, 0.87), 60, "4.3m", (0, 90))  # 세로 — 오른쪽 바닥축 아래
cv2.imwrite(f"{OUT}/hex_dims.png", dims)
print("hex_dims.png")
