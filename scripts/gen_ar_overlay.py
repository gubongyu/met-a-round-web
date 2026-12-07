import sys
from pathlib import Path
import numpy as np, cv2, torch
from PIL import Image
PROJECT=Path("~/cv-to-3d-reconstruction")
sys.path.insert(0, str(PROJECT/"experiment/02_single_view/04_occlusion_chain"))
import occlusion_fill_structural as OFS
L_WALL,L_FLOOR,L_CEIL=OFS.L_WALL,OFS.L_FLOOR,OFS.L_CEIL
dev=torch.device("cuda" if torch.cuda.is_available() else "cpu")
proc,sm=OFS.setup_seg_model(PROJECT/"models"/"mask2former",dev)

IMGP=str(PROJECT/"data/real_rooms/room6/20260811_202548.jpg")  # hero room.jpg 와 동일
img=cv2.cvtColor(cv2.imread(IMGP),cv2.COLOR_BGR2RGB); h,w=img.shape[:2]
lab=OFS.to_local_labels(OFS.segment(Image.open(IMGP).convert("RGB"),proc,sm,dev).astype(np.int32))
lab=cv2.resize(lab,(w,h),interpolation=cv2.INTER_NEAREST)

STRUCT=[L_WALL,L_FLOOR,L_CEIL]
struct=np.isin(lab,STRUCT)
# seg 틴트(사진 위 은은하게 — 벽 파랑/바닥 초록/천장 코럴)
ov=np.zeros_like(img); ov[lab==L_WALL]=(70,120,235); ov[lab==L_FLOOR]=(90,200,120); ov[lab==L_CEIL]=(245,140,140)
out=img.astype(np.float32).copy()
out[struct]=0.68*img[struct]+0.32*ov[struct]
# 구조 경계선(벽-바닥·벽-천장·벽-벽) = 이미지 상의 3D 와이어프레임
diffx=np.zeros((h,w),bool); diffy=np.zeros((h,w),bool)
neq=lab[:,1:]!=lab[:,:-1]; both=struct[:,1:]&struct[:,:-1]; diffx[:,1:]=neq&both
neq=lab[1:,:]!=lab[:-1,:]; both=struct[1:,:]&struct[:-1,:]; diffy[1:,:]=neq&both
bnd=diffx|diffy
bnd=cv2.dilate(bnd.astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)
out[bnd]=(34,224,255)  # neon cyan
out=np.clip(out,0,255).astype(np.uint8)
HERO="~/AI-WEB/public/hero"; Path(HERO).mkdir(exist_ok=True)
cv2.imwrite(f"{HERO}/room_ar.png",cv2.cvtColor(out,cv2.COLOR_RGB2BGR))
print("saved room_ar.png",out.shape)
