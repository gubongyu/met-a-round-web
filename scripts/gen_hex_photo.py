"""프로모 벌집 '실제 방' 타일(hex_photo) 전용 생성.
   3면 warp 합성이 아니라 room6 방을 코너(쿼터뷰)에서 찍은 실사진을 육각형에 담는다.
   나머지 hex_* 타일은 건드리지 않음(seg/depth 오염 방지)."""
import numpy as np, cv2

W, H = 1000, 1155
OUT = "~/AI-WEB/public/hero"
# 코너뷰(두 벽이 만나는 모서리가 보이는) room6 뷰
SRC = "~/cv-to-3d-reconstruction/data/real_rooms/room6/20260811_202605.jpg"


def px(fx, fy):
    return [fx * W, fy * H]


T = px(.5, 0); UR = px(1, .25); LR = px(1, .75); B = px(.5, 1); LL = px(0, .75); UL = px(0, .25); C = px(.5, .5)
HEX = np.float32([T, UR, LR, B, LL, UL])


def hexmask():
    m = np.zeros((H, W), np.uint8)
    cv2.fillConvexPoly(m, HEX.astype(np.int32), 255)
    return m


def cover(src):
    """육각형 bbox(W×H)를 덮도록 스케일 후 중앙 크롭."""
    sh, sw = src.shape[:2]
    sc = max(W / sw, H / sh)
    r = cv2.resize(src, (int(sw * sc + 0.5), int(sh * sc + 0.5)), interpolation=cv2.INTER_AREA)
    y = (r.shape[0] - H) // 2
    x = (r.shape[1] - W) // 2
    return r[y:y + H, x:x + W]


img = cover(cv2.imread(SRC))
# 육각형 외곽 + 코너에서 뻗는 3개 모서리선(다른 타일과 동일한 큐브 실루엣)을 은은하게
cv2.polylines(img, [HEX.astype(np.int32)], True, (60, 55, 50), 2, cv2.LINE_AA)
for v in (T, LR, LL):
    cv2.line(img, tuple(np.int32(C)), tuple(np.int32(v)), (70, 65, 60), 1, cv2.LINE_AA)
bgra = cv2.cvtColor(img.astype(np.uint8), cv2.COLOR_BGR2BGRA)
bgra[:, :, 3] = hexmask()
cv2.imwrite(f"{OUT}/hex_photo.png", bgra)
print("hex_photo.png (room6 corner-view real image)")
