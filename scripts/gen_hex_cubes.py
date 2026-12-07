import numpy as np, cv2
W, H = 1000, 1155
OUT = "~/AI-WEB/public/hero"; PIPE = "~/AI-WEB/public/pipeline"
def px(fx, fy): return [fx * W, fy * H]
T = px(.5, 0); UR = px(1, .25); LR = px(1, .75); B = px(.5, 1); LL = px(0, .75); UL = px(0, .25); C = px(.5, .5)
HEX = np.float32([T, UR, LR, B, LL, UL])
rightq = np.float32([C, T, UR, LR]); leftq = np.float32([C, LL, UL, T]); floorq = np.float32([C, LR, B, LL])
def hexmask():
    m = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(m, HEX.astype(np.int32), 255); return m
def fillquad(img, quad, color): cv2.fillConvexPoly(img, quad.astype(np.int32), color, cv2.LINE_AA)
def quadlines(img, quad, n, color, thick):
    p0, p1, p2, p3 = [np.array(q, np.float32) for q in quad]
    for i in range(1, n):
        cv2.line(img, tuple((p0+(p1-p0)*i/n).astype(int)), tuple((p3+(p2-p3)*i/n).astype(int)), color, thick, cv2.LINE_AA)
        cv2.line(img, tuple((p0+(p3-p0)*i/n).astype(int)), tuple((p1+(p2-p1)*i/n).astype(int)), color, thick, cv2.LINE_AA)
def edges(img, color, thick):
    cv2.polylines(img, [HEX.astype(np.int32)], True, color, thick, cv2.LINE_AA)
    for v in (T, LR, LL): cv2.line(img, tuple(np.int32(C)), tuple(np.int32(v)), color, thick, cv2.LINE_AA)
def save(bgr, name):
    bgra = cv2.cvtColor(bgr.astype(np.uint8), cv2.COLOR_BGR2BGRA); bgra[:, :, 3] = hexmask(); cv2.imwrite(f"{OUT}/{name}", bgra)
Hfloor = cv2.getPerspectiveTransform(np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]), floorq)
def fp2(u, v): return cv2.perspectiveTransform(np.float32([[[u, v]]]), Hfloor)[0][0]

# 공통: 소스 이미지를 3면에 매핑(사진/seg/depth)
def warp_faces(src, dl=0.86):
    ph, pw = src.shape[:2]; out = np.zeros((H, W, 3), np.uint8)
    regs = [(floorq, [[pw*.12, ph*.66], [pw*.88, ph*.66], [pw*.88, ph], [pw*.12, ph]]),
            (leftq, [[0, ph*.04], [pw*.44, ph*.04], [pw*.44, ph*.92], [0, ph*.92]]),
            (rightq, [[pw*.56, ph*.04], [pw, ph*.04], [pw, ph*.92], [pw*.56, ph*.92]])]
    for q, s in regs:
        wp = cv2.warpPerspective(src, cv2.getPerspectiveTransform(np.float32(s), q), (W, H))
        m = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(m, q.astype(np.int32), 255); out[m > 0] = wp[m > 0]
    ml = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(ml, leftq.astype(np.int32), 255); out[ml > 0] = (out[ml > 0]*dl).astype(np.uint8)
    return out

# 1) 실제 방 사진 — hex_photo 는 gen_hex_photo.py 에서 코너뷰 실사진으로 생성(3면 warp 합성 폐기).
#    여기서 다시 만들지 않음(재실행해도 hex_photo 유지).
# 2) Seg / 3) Depth — gen_hex_ai.py 에서 start.png 실제 추론(Mask2Former/DepthPro)으로 생성. 여기서 덮어쓰지 않음.
sc = warp_faces(cv2.imread(f"{PIPE}/seg.png")); edges(sc, (60, 55, 50), 2)  # save(sc, "hex_seg.png")
dc = warp_faces(cv2.imread(f"{PIPE}/depth.png")); edges(dc, (200, 200, 200), 2)  # save(dc, "hex_depth.png")
# 4) Point Map — seg 색 점 구름
pm = np.zeros((H, W, 3), np.uint8); rng = np.random.RandomState(3)
for q, col in ((floorq, (110, 200, 120)), (leftq, (235, 130, 80)), (rightq, (245, 150, 150))):
    for _ in range(1500):
        u, v = rng.rand(), rng.rand(); p = cv2.perspectiveTransform(np.float32([[[u, v]]]), cv2.getPerspectiveTransform(np.float32([[0,0],[1,0],[1,1],[0,1]]), q))[0][0]
        cc = tuple(int(min(255, c*(0.75+0.5*rng.rand()))) for c in col)
        cv2.circle(pm, tuple(p.astype(int)), 3, cc, -1, cv2.LINE_AA)
edges(pm, (245, 235, 220), 2)  # hex_point 는 gen_hex_point_wire.py 에서 start 기반으로 생성 — 덮어쓰지 않음
# 5) Wireframe — gen_hex_point_wire.py 에서 회색 버전으로 생성 — 덮어쓰지 않음
# 6) Texture(가구 없는 텍스처 방) / 7) 3D(가구)
def textured():
    d = np.zeros((H, W, 3), np.uint8)
    fillquad(d, floorq, (150, 178, 210)); fillquad(d, leftq, (200, 176, 148)); fillquad(d, rightq, (222, 202, 178))
    quadlines(d, floorq, 7, (120, 148, 180), 1); quadlines(d, leftq, 5, (182, 158, 132), 1); quadlines(d, rightq, 5, (204, 184, 160), 1)
    return d
def isobox(d, u0, v0, u1, v1, hf, color):
    base = [fp2(u0, v0), fp2(u1, v0), fp2(u1, v1), fp2(u0, v1)]; hpx = hf*H*0.3; top = [(x, y-hpx) for (x, y) in base]
    for _, quad in sorted([((base[i][1]+base[(i+1)%4][1])/2, np.float32([base[i], base[(i+1)%4], top[(i+1)%4], top[i]])) for i in range(4)], key=lambda f: f[0]):
        k = 0.8; fillquad(d, quad, tuple(int(min(255, c*k)) for c in color)); cv2.polylines(d, [quad.astype(np.int32)], True, (70, 58, 46), 1, cv2.LINE_AA)
    tq = np.float32(top); fillquad(d, tq, tuple(int(min(255, c*1.14)) for c in color)); cv2.polylines(d, [tq.astype(np.int32)], True, (70, 58, 46), 1, cv2.LINE_AA)
# hex_texture 는 gen_hex_stages.py 에서 end 팔레트(흰 벽+우드)로 생성 — 여기서 덮어쓰지 않음
d3 = textured()
rug = [fp2(*p) for p in ((0.2, 0.5), (0.72, 0.5), (0.72, 0.92), (0.2, 0.92))]; fillquad(d3, np.float32(rug), (150, 120, 95)); cv2.polylines(d3, [np.int32(rug)], True, (110, 85, 65), 2, cv2.LINE_AA)
isobox(d3, 0.06, 0.06, 0.5, 0.42, 0.42, (135, 140, 158)); isobox(d3, 0.06, 0.5, 0.34, 0.92, 0.5, (110, 122, 96))
isobox(d3, 0.6, 0.1, 0.92, 0.5, 0.46, (96, 112, 132)); isobox(d3, 0.4, 0.56, 0.68, 0.86, 0.24, (120, 158, 196)); isobox(d3, 0.79, 0.63, 0.9, 0.78, 0.14, (95, 130, 105))
edges(d3, (245, 235, 220), 3); save(d3, "hex_3d.png")
print("stage hex images saved: photo/seg/depth/point/wire/texture/3d")
