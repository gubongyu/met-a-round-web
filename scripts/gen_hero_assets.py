import numpy as np, shutil
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d import Axes3D  # noqa
D="~/AI-WEB/public/pipeline/story"
HERO="~/AI-WEB/public/hero"
import os; os.makedirs(HERO,exist_ok=True)

# 방 사진(뷰파인더/배경)
shutil.copy("~/cv-to-3d-reconstruction/data/real_rooms/room6/20260811_202554.jpg", f"{HERO}/room.jpg")

pos=np.fromfile(f"{D}/mv_pos.bin",np.float32).reshape(-1,3)
col=np.fromfile(f"{D}/mv_colb.bin",np.uint8).reshape(-1,3)/255
poly=np.fromfile(f"{D}/footprint_poly.bin",np.float32)
h=poly[0]; nv=(len(poly)-2)//2
V=np.array([[poly[2+k*2],poly[3+k*2]] for k in range(nv)])
fy=float(np.percentile(pos[:,1],3)); cy=fy+h

# 폰 화면용 3D 구조 — 어두운 배경 + seg 포인트 + 방 와이어프레임
fig=plt.figure(figsize=(6,7),facecolor="#0b1220"); ax=fig.add_subplot(111,projection="3d")
ax.set_facecolor("#0b1220")
ss=slice(None,None,3)
ax.scatter(pos[ss,0],pos[ss,2],pos[ss,1],c=col[ss]*0.6+0.4*np.array([0.1,0.55,0.75]),s=1.4,linewidths=0,alpha=0.85)
P=np.vstack([V,V[:1]])
ax.plot(P[:,0],P[:,1],np.full(len(P),fy),c="#2ce6a6",lw=2.6)   # 바닥
ax.plot(P[:,0],P[:,1],np.full(len(P),cy),c="#ff8a8a",lw=2.6)   # 천장
for k in range(nv): ax.plot([V[k,0]]*2,[V[k,1]]*2,[fy,cy],c="#22e0ff",lw=2.2)  # 기둥
ax.view_init(elev=16,azim=-58); ax.set_axis_off()
try: ax.set_box_aspect((1,1,0.62))
except Exception: pass
fig.subplots_adjust(0,0,1,1)
fig.savefig(f"{HERO}/structure.png",dpi=130,facecolor="#0b1220"); plt.close(fig)
print("hero assets: room.jpg, structure.png")
