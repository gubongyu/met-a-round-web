import sys, glob, gc
from pathlib import Path
import numpy as np, cv2, torch
from PIL import Image
PROJECT=Path("~/cv-to-3d-reconstruction")
sys.path.insert(0, str(PROJECT/"experiment"))
sys.path.insert(0, str(PROJECT/"experiment/02_single_view/04_occlusion_chain"))
sys.path.insert(0, str(PROJECT/"experiment/03_multiview_3d/02_reconstruction"))
import occlusion_fill_structural as OFS
import da3_backbone as DB
from geocalib import GeoCalib
L_WALL,L_FLOOR,L_CEIL=OFS.L_WALL,OFS.L_FLOOR,OFS.L_CEIL
def hbasis(u):
    rr=np.array([1.,0,0]) if abs(u[0])<0.9 else np.array([0,1.,0]); e1=rr-rr.dot(u)*u; e1/=np.linalg.norm(e1); return e1,np.cross(u,e1)
def rot(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s],[s,c]])
def manh_ransac(pts,yaw,dist,min_inl,maxL=14):
    if len(pts)<min_inl: return []
    R=rot(-yaw); P=(pts@R.T).copy(); out=[]; rng=np.random.RandomState(0)
    for _ in range(maxL):
        if len(P)<min_inl: break
        best=0;bi=None;bax=None;bc=None
        for _ in range(250):
            k=rng.randint(len(P))
            for ax in (0,1):
                c=P[k,ax]; inl=np.abs(P[:,ax]-c)<dist
                if inl.sum()>best: best=int(inl.sum());bi=inl;bax=ax;bc=c
        if best<min_inl: break
        ip=P[bi]; o=ip[:,1-bax]; out.append((bax,float(bc),float(np.percentile(o,4)),float(np.percentile(o,96)))); P=P[~bi]
    return out
def merge_lines(lines,tol):
    out=[]
    for ax in (0,1):
        grp=sorted([l for l in lines if l[0]==ax],key=lambda z:z[1]); used=[False]*len(grp)
        for i,l in enumerate(grp):
            if used[i]: continue
            cs=[l[1]]; s0,s1=l[2],l[3]; used[i]=True
            for j in range(i+1,len(grp)):
                if not used[j] and abs(grp[j][1]-np.mean(cs))<tol: cs.append(grp[j][1]); s0=min(s0,grp[j][2]); s1=max(s1,grp[j][3]); used[j]=True
            out.append((ax,float(np.mean(cs)),s0,s1))
    return out
def clu1d(vals,tol):
    if not vals: return []
    v=sorted(vals); reps=[]; grp=[v[0]]
    for x in v[1:]:
        if x-grp[-1]<tol: grp.append(x)
        else: reps.append(float(np.mean(grp))); grp=[x]
    reps.append(float(np.mean(grp))); return reps
def snap(v,arr,tol):
    if not arr: return v
    d=np.abs(np.array(arr)-v); i=int(d.argmin()); return arr[i] if d[i]<tol else v
def staircase(poly):
    P=[poly[0].astype(float)]
    for i in range(1,len(poly)+1):
        cur=P[-1]; nx=poly[i%len(poly)].astype(float); dx,dy=nx-cur
        P.append(np.array([nx[0],cur[1]]) if abs(dx)>=abs(dy) else np.array([cur[0],nx[1]]))
    P=P[:-1]; out=[]; m=len(P)
    for i in range(m):
        a,b,c=P[(i-1)%m],P[i],P[(i+1)%m]
        if np.linalg.norm(b-a)<1e-6: continue
        if abs((b-a)[0]*(c-b)[1]-(b-a)[1]*(c-b)[0])<1e-6: continue
        out.append(b)
    return np.array(out) if len(out)>=4 else np.array(P)
dev=torch.device("cuda" if torch.cuda.is_available() else "cpu")
proc,sm=OFS.setup_seg_model(PROJECT/"models"/"mask2former",dev)
imgs=sorted(glob.glob(str(PROJECT/"data/real_rooms/room5/*.jpg")))
SEGc=[OFS.segment(Image.open(p).convert("RGB"),proc,sm,dev) for p in imgs]
gk=GeoCalib().to(dev)
GRAV=[gk.calibrate(torch.from_numpy(cv2.cvtColor(cv2.imread(p),cv2.COLOR_BGR2RGB)).permute(2,0,1).float().div(255).to(dev))["gravity"].vec3d[0].detach().cpu().numpy() for p in imgs]
Z=DB.load_da3_as_vggt("room5"); WP=np.asarray(Z["world_points"],np.float64); extr=np.asarray(Z["extr"],np.float64); N,H,W,_=WP.shape
n=min(len(imgs),N)
ups=[-(extr[i][:,:3].T@GRAV[i])/(np.linalg.norm(extr[i][:,:3].T@GRAV[i])+1e-9) for i in range(n)]
up=np.mean(ups,0); up/=np.linalg.norm(up)
seg=[cv2.resize(OFS.to_local_labels(SEGc[i].astype(np.int32)),(W,H),interpolation=cv2.INTER_NEAREST) for i in range(n)]
allp=WP[:n].reshape(-1,3); cl=np.concatenate([s.ravel() for s in seg]); fin=np.isfinite(allp).all(1)
if (cl[fin]==L_FLOOR).any() and (cl[fin]==L_CEIL).any() and np.median(allp[fin][cl[fin]==L_FLOOR]@up)>np.median(allp[fin][cl[fin]==L_CEIL]@up): up=-up
e1,e2=hbasis(up)
wp2v=[np.stack([WP[i][(seg[i]==L_WALL)&np.isfinite(WP[i]).all(2)]@e1,WP[i][(seg[i]==L_WALL)&np.isfinite(WP[i]).all(2)]@e2],1) for i in range(n)]
allw=np.vstack(wp2v); diag=np.linalg.norm(np.percentile(allw,99,0)-np.percentile(allw,1,0))
yaw=np.deg2rad(cv2.minAreaRect(allw.astype(np.float32))[2]); Rp=rot(yaw); Rm=rot(-yaw)
lv=[];mvl=[]
for i in range(n):
    pts=wp2v[i]; sub=pts[np.random.RandomState(0).permutation(len(pts))[:15000]] if len(pts)>15000 else pts
    ls=manh_ransac(sub,yaw,diag*0.012,max(20,int(len(sub)*0.025))); lv.append(ls); mvl.append(merge_lines(ls,diag*0.02))
merged=[l for m in mvl for l in m]
Xs=[c for ax,c,_,_ in merged if ax==0]; Ys=[c for ax,c,_,_ in merged if ax==1]
Xc=clu1d(Xs,diag*0.03); Yc=clu1d(Ys,diag*0.03)
RES=520; wyaw=allw@Rm.T
cf=((cl==L_CEIL)|(cl==L_FLOOR))&fin; cf2=np.stack([allp[cf]@e1,allp[cf]@e2],1)@Rm.T
P2=np.vstack([cf2,wyaw]); ylo=P2.min(0)-diag*0.05; yhi=P2.max(0)+diag*0.05
img=np.zeros((RES,RES),np.uint8); q=((cf2-ylo)/(yhi-ylo+1e-9)*(RES-1)).astype(np.int32); q=q[(q>=0).all(1)&(q<RES).all(1)]; img[q[:,1],q[:,0]]=255
img=cv2.dilate(img,np.ones((5,5),np.uint8)); img=cv2.morphologyEx(img,cv2.MORPH_CLOSE,np.ones((int(RES*0.05),int(RES*0.05)),np.uint8))
cnts,_=cv2.findContours(img,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE); poly=None
if cnts:
    cnt=max(cnts,key=cv2.contourArea); ap=cv2.approxPolyDP(cnt,0.012*cv2.arcLength(cnt,True),True).reshape(-1,2)
    ycd=ylo+ap/(RES-1)*(yhi-ylo); st=diag*0.06
    ycd=np.array([[snap(p[0],Xc,st),snap(p[1],Yc,st)] for p in ycd]); poly=staircase(ycd)@Rp.T
def yl2w(l):
    ax,c,s0,s1=l; p0=np.array([c,s0]) if ax==0 else np.array([s0,c]); p1=np.array([c,s1]) if ax==0 else np.array([s1,c]); return p0@Rp.T,p1@Rp.T
STRUCT={OFS.WALL,OFS.FLOOR,OFS.CEILING}
VIEWCOL=[(255,60,60),(0,210,255),(120,255,80),(255,80,230),(255,215,40)]   # 선명한 뷰별 색
SEGCc={OFS.WALL:(90,150,235),OFS.FLOOR:(120,205,140),OFS.CEILING:(245,150,150)}; GRAY=(150,153,160)
POS=[];CA=[];CB=[];FU=[];VW=[];CLc=[]
for i in range(n):
    S=cv2.resize(SEGc[i].astype(np.int32),(W,H),interpolation=cv2.INTER_NEAREST)
    st2=max(1,int(round((H*W/7500)**0.5))); P=WP[i][::st2,::st2].reshape(-1,3); Sr=S[::st2,::st2].reshape(-1); g=np.isfinite(P).all(1); P=P[g];Sr=Sr[g]
    X=np.stack([P@e1,P@up,P@e2],1); POS.append(X); CA.append(np.tile(np.array(VIEWCOL[i],np.uint8),(len(X),1)))
    CB.append(np.array([SEGCc.get(int(c),GRAY) for c in Sr],np.uint8)); FU.append((~np.isin(Sr,list(STRUCT))).astype(np.uint8))
    VW.append(np.full(len(X),i,np.uint8)); CLc.append(np.array([0 if c==OFS.WALL else 1 if c==OFS.FLOOR else 2 if c==OFS.CEILING else 3 for c in Sr],np.uint8))
POS=np.concatenate(POS);CA=np.concatenate(CA);CB=np.concatenate(CB);FU=np.concatenate(FU);VW=np.concatenate(VW);CLc=np.concatenate(CLc)
ctr=np.median(POS,0);POSc=POS-ctr; sp=np.percentile(POSc,98,0)-np.percentile(POSc,2,0); s=6.0/max(sp.max(),1e-3); POSc=(POSc*s).astype(np.float32)
import os as _os; _os.makedirs("~/AI-WEB/public/pipeline/story5",exist_ok=True); D="~/AI-WEB/public/pipeline/story5"
POSc.ravel().tofile(f"{D}/mv_pos.bin");CA.ravel().tofile(f"{D}/mv_cola.bin");CB.ravel().tofile(f"{D}/mv_colb.bin")
FU.tofile(f"{D}/mv_furn.bin");VW.tofile(f"{D}/mv_view.bin");CLc.tofile(f"{D}/mv_cls.bin")
cx,cz=ctr[0],ctr[2]
def toS(p2): return ((p2[0]-cx)*s,0.0,(p2[1]-cz)*s)
LINECOL=[(255,40,40),(20,90,255),(0,190,70),(225,0,190),(255,130,0)]  # 벽선 전용 고채도(라이트 배경 대비)
pv_pos=[];pv_col=[];pv_tgt=[]
for i in range(n):
    for l in lv[i]:
        ax,c,s0,s1=l
        a,b=yl2w(l); pv_pos+=list(toS(a))+list(toS(b)); pv_col+=list(LINECOL[i])+list(LINECOL[i])
        tc=snap(c,Xc,diag*0.06) if ax==0 else snap(c,Yc,diag*0.06)  # 병합: 공통 offset 으로 슬라이드
        ta,tb=yl2w((ax,tc,s0,s1)); pv_tgt+=list(toS(ta))+list(toS(tb))
mg=[];fp=[]
# 뷰 간 병합(cross-view): Xc/Yc 클러스터마다 기여 벽선들을 span 통합 → 소수 벽선
merged_cross=[]
for xc in Xc:
    segs=[l for l in merged if l[0]==0 and abs(l[1]-xc)<diag*0.03]
    if segs: merged_cross.append((0,xc,min(l[2] for l in segs),max(l[3] for l in segs)))
for yc in Yc:
    segs=[l for l in merged if l[0]==1 and abs(l[1]-yc)<diag*0.03]
    if segs: merged_cross.append((1,yc,min(l[2] for l in segs),max(l[3] for l in segs)))
for l in merged_cross:
    a,b=yl2w(l); mg+=list(toS(a))+list(toS(b))
if poly is not None:
    for k in range(len(poly)):
        a=poly[k]; b=poly[(k+1)%len(poly)]; fp+=list(toS(a))+list(toS(b))
np.array(pv_pos,np.float32).tofile(f"{D}/pv_lines_pos.bin"); np.array(pv_col,np.uint8).tofile(f"{D}/pv_lines_col.bin")
np.array(pv_tgt,np.float32).tofile(f"{D}/pv_lines_tgt.bin")  # 병합 슬라이드 타깃
np.array(mg,np.float32).tofile(f"{D}/merged_lines.bin"); np.array(fp,np.float32).tofile(f"{D}/footprint.bin")
# 실측 방 크기(미터) — Depth Pro metric 스케일: SCALE=median(depthpro_depth/da3_depth), metric=world*SCALE
from depth_backends import get_backend
dm_cache=np.load(PROJECT/"data/outputs/06_multiview_3d/da3_cache/real_room5_da3.npz",allow_pickle=True)["depth"]
dp=get_backend("depthpro"); scl=[]
for i0 in range(n):
    md=dp.infer(cv2.imread(imgs[i0])).depth
    md=cv2.resize(md,(dm_cache[i0].shape[1],dm_cache[i0].shape[0]))
    m0=np.isfinite(md)&(md>1e-3)&(dm_cache[i0]>1e-3)
    scl.append(float(np.median(md[m0]/dm_cache[i0][m0])))
SCALE=float(np.median(scl)); del dp; gc.collect(); torch.cuda.empty_cache()
# footprint 폴리곤(순서 정점) + 높이(scene) + scene→meter 변환계수(s2m) — 압출/치수 라벨용
if (CLc==2).any() and (CLc==1).any(): h=abs(float(np.median(POSc[CLc==2][:,1])-np.median(POSc[CLc==1][:,1])))
else: h=abs(float(np.percentile(POSc[CLc==0][:,1],98)-np.percentile(POSc[CLc==0][:,1],2)))
s2m=SCALE/s  # scene 길이 × s2m = 실측 미터 (toS 가 world*s 이므로 world*SCALE = scene*SCALE/s)
polyS=[toS(p) for p in (poly if poly is not None else [])]
arr=[h,s2m]+[c for (x,y,z) in polyS for c in (x,z)]
np.array(arr,np.float32).tofile(f"{D}/footprint_poly.bin")
hfv=[];hcv=[]
for i in range(n):
    ok=np.isfinite(WP[i]).all(2)
    Fp=WP[i][(seg[i]==L_FLOOR)&ok]; Cl=WP[i][(seg[i]==L_CEIL)&ok]
    if len(Fp)>200: hfv.append(np.median(Fp@up))
    if len(Cl)>200: hcv.append(np.median(Cl@up))
Hm=abs(float(np.median(hcv)-np.median(hfv)))*SCALE if hfv and hcv else 0.0
if poly is not None and len(poly)>=4:
    Wm=float(poly[:,0].max()-poly[:,0].min())*SCALE; Dm=float(poly[:,1].max()-poly[:,1].min())*SCALE
else: Wm=Dm=0.0
np.array([Wm,Dm,Hm],np.float32).tofile(f"{D}/metrics.bin"); print("[SCALE] depthpro",round(SCALE,3),"s2m",round(s2m,4))
print("views",n,"perview",sum(len(x) for x in lv),"perview-merge",len(merged),"cross-merge",len(merged_cross),"Xc",len(Xc),"Yc",len(Yc),"footprint",0 if poly is None else len(poly),"height",round(h,2),"metric WxDxH",round(Wm,2),round(Dm,2),round(Hm,2))

# ─────────────────────────────────────────────────────────────
# 파이프라인 카드용 미리보기 이미지 10장 — 라벨/축/제목 없이 깨끗하게
# ─────────────────────────────────────────────────────────────
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d import Axes3D  # noqa
IMGD="~/AI-WEB/public/pipeline"
def savef(fig,name):
    fig.savefig(f"{IMGD}/{name}",dpi=120,bbox_inches="tight",pad_inches=0,facecolor="white"); plt.close(fig)
def clean2d(a):
    a.set_aspect("equal"); a.axis("off")
LC=[np.array(c)/255 for c in LINECOL]
hw=abs(float(np.median(hcv)-np.median(hfv))) if hfv and hcv else 1.0

# 0 INPUT — 입력 사진 2x2 몽타주
fig,axs=plt.subplots(2,2,figsize=(6,4))
for a,ip in zip(axs.ravel(),(imgs*4)[:4]):
    a.imshow(cv2.cvtColor(cv2.imread(ip),cv2.COLOR_BGR2RGB),aspect="auto"); a.axis("off")
fig.subplots_adjust(left=0,right=1,top=1,bottom=0,wspace=0.02,hspace=0.02); savef(fig,"step0.png")

# 1 SEGMENTATION — seg 색 오버레이
def segcol(lbl):
    o=np.full((*lbl.shape,3),(150,153,160),np.uint8)
    o[lbl==L_WALL]=(70,120,235); o[lbl==L_FLOOR]=(90,200,120); o[lbl==L_CEIL]=(245,140,140); return o
im0=cv2.cvtColor(cv2.imread(imgs[0]),cv2.COLOR_BGR2RGB)
S0=cv2.resize(OFS.to_local_labels(SEGc[0].astype(np.int32)),(im0.shape[1],im0.shape[0]),interpolation=cv2.INTER_NEAREST)
blend=(0.35*im0+0.65*segcol(S0)).astype(np.uint8)
fig,a=plt.subplots(figsize=(6,4.5)); a.imshow(blend); a.axis("off"); fig.subplots_adjust(0,0,1,1); savef(fig,"step1.png")

# 2 DEPTH — depth 컬러맵
fig,a=plt.subplots(figsize=(6,4.5)); a.imshow(dm_cache[0],cmap="turbo"); a.axis("off"); fig.subplots_adjust(0,0,1,1); savef(fig,"step2.png")

# 3 MULTIVIEW — seg색 3D 포인트(oblique)
fig=plt.figure(figsize=(6,6)); ax=fig.add_subplot(111,projection="3d")
ss=slice(None,None,4); ax.scatter(POS[ss,0],POS[ss,2],POS[ss,1],c=CB[ss]/255,s=1.2,linewidths=0)
ax.view_init(elev=18,azim=-60); ax.set_axis_off()
try: ax.set_box_aspect((1,1,0.7))
except Exception: pass
savef(fig,"step3.png")

# 4 GRAVITY — top-down 벽 포인트(뷰별 색)
fig,a=plt.subplots(figsize=(6,6))
for i in range(n): a.scatter(wp2v[i][:,0],wp2v[i][:,1],s=1.4,c=[LC[i]],linewidths=0,alpha=0.8)
clean2d(a); fig.subplots_adjust(0,0,1,1); savef(fig,"step4.png")

# 5 WALL LINE — 뷰별 벽선
fig,a=plt.subplots(figsize=(6,6)); a.scatter(allw[:,0],allw[:,1],s=0.5,c="#dddddd",alpha=0.35,linewidths=0)
for i in range(n):
    for l in lv[i]: p0,p1=yl2w(l); a.plot([p0[0],p1[0]],[p0[1],p1[1]],c=LC[i],lw=3,solid_capstyle="round")
clean2d(a); fig.subplots_adjust(0,0,1,1); savef(fig,"step5.png")

# 6 MERGE — 병합 벽선(시안)
fig,a=plt.subplots(figsize=(6,6)); a.scatter(allw[:,0],allw[:,1],s=0.5,c="#dddddd",alpha=0.35,linewidths=0)
for l in merged_cross: p0,p1=yl2w(l); a.plot([p0[0],p1[0]],[p0[1],p1[1]],c="#00b8e6",lw=4,solid_capstyle="round")
clean2d(a); fig.subplots_adjust(0,0,1,1); savef(fig,"step6.png")

# 7 CLOSURE — footprint 폐곡(채움+외곽)
fig,a=plt.subplots(figsize=(6,6)); a.scatter(allw[:,0],allw[:,1],s=0.5,c="#eeeeee",alpha=0.4,linewidths=0)
if poly is not None:
    pw=np.vstack([poly,poly[:1]]); a.fill(pw[:,0],pw[:,1],color="#ff4949",alpha=0.14); a.plot(pw[:,0],pw[:,1],c="#e02424",lw=3.5)
clean2d(a); fig.subplots_adjust(0,0,1,1); savef(fig,"step7.png")

# 8 EXTRUDE — 3D 방 와이어프레임(oblique)
fig=plt.figure(figsize=(6,6)); ax=fig.add_subplot(111,projection="3d")
if poly is not None:
    P=np.vstack([poly,poly[:1]])
    ax.plot(P[:,0],P[:,1],np.zeros(len(P)),c="#2ca86b",lw=2.5)      # 바닥
    ax.plot(P[:,0],P[:,1],np.full(len(P),hw),c="#f28b82",lw=2.5)    # 천장
    for k in range(len(poly)): ax.plot([poly[k,0]]*2,[poly[k,1]]*2,[0,hw],c="#00b8e6",lw=2)  # 기둥
ax.view_init(elev=20,azim=-58); ax.set_axis_off()
try: ax.set_box_aspect((1,1,0.6))
except Exception: pass
savef(fig,"step8.png")

# 9 CORNERS — 방 모서리 표시(top-down footprint + 코너 점)
fig,a=plt.subplots(figsize=(6,6))
if poly is not None:
    pw=np.vstack([poly,poly[:1]]); a.plot(pw[:,0],pw[:,1],c="#e02424",lw=3)
    a.scatter(poly[:,0],poly[:,1],s=160,c="#ff9a3c",edgecolors="#0b1220",linewidths=1.5,zorder=5)
clean2d(a); fig.subplots_adjust(0,0,1,1); savef(fig,"step9.png")
print("preview images: step0..step9.png")

# ─────────────────────────────────────────────────────────────
# room_ar.png — 방 사진에 "실제 카메라 포즈로 투영한 3D 방"을 오버레이(원근 정확)
#   바닥 그리드 + 방 박스(바닥/천장/기둥) 와이어 + 코너 노드 → 진짜 3D 느낌
# ─────────────────────────────────────────────────────────────
if False:  # room5: 히어로(room_ar/줄자/3단계) 출력 스킵
    _c=np.load(PROJECT/"data/outputs/06_multiview_3d/da3_cache/real_room5_da3.npz",allow_pickle=True)
    intr_all=np.asarray(_c["intr"],np.float64)
    vi=[k for k,pp in enumerate(imgs) if "202548" in pp]
    vi=vi[0] if vi else 3
    hCg,wCg=dm_cache[vi].shape
    imgf=cv2.cvtColor(cv2.imread(imgs[vi]),cv2.COLOR_BGR2RGB); Hf,Wf=imgf.shape[:2]
    K=np.diag([Wf/wCg,Hf/hCg,1.0])@intr_all[vi]
    R=extr[vi][:,:3]; tt=extr[vi][:,3]
    hf=float(np.median(hfv)); hc=float(np.median(hcv))
    e1a=np.asarray(e1,np.float64); e2a=np.asarray(e2,np.float64); upa=np.asarray(up,np.float64)
    def w3(x,z,lvl): return x*e1a+z*e2a+lvl*upa
    def proj(P3):
        P3=np.atleast_2d(P3); c=(R@P3.T).T+tt; uv=(K@c.T).T; return uv[:,:2]/uv[:,2:3], c[:,2]
    base=(imgf.astype(np.float32)*0.6)
    Vf=np.array([w3(poly[k,0],poly[k,1],hf) for k in range(len(poly))])
    Vc=np.array([w3(poly[k,0],poly[k,1],hc) for k in range(len(poly))])
    EPS=0.05
    def cam_of(P3): return (R@np.atleast_2d(P3).T).T+tt
    def proj_cam(C): uv=(K@C.T).T; return uv[:,:2]/uv[:,2:3]
    def clip_poly(C):  # 근평면 z>=EPS 로 Sutherland-Hodgman 클립
        out=[]; n=len(C)
        for i in range(n):
            a=C[i]; b=C[(i+1)%n]; ina=a[2]>=EPS; inb=b[2]>=EPS
            if ina: out.append(a)
            if ina!=inb:
                t=(EPS-a[2])/(b[2]-a[2]); out.append(a+t*(b-a))
        return np.array(out) if len(out)>=3 else None
    def clip_path(C,close):  # 폴리라인을 보이는 구간들로 분할
        pts=list(C)+([C[0]] if close else []); segs=[]; cur=[]
        for i in range(len(pts)-1):
            a=pts[i]; b=pts[i+1]; ina=a[2]>=EPS; inb=b[2]>=EPS
            if ina and inb:
                if not cur: cur=[a]
                cur.append(b)
            elif ina and not inb:
                t=(EPS-a[2])/(b[2]-a[2]);
                if not cur: cur=[a]
                cur.append(a+t*(b-a)); segs.append(cur); cur=[]
            elif (not ina) and inb:
                t=(EPS-a[2])/(b[2]-a[2]); cur=[a+t*(b-a),b]
            else:
                if cur: segs.append(cur); cur=[]
        if cur: segs.append(cur)
        return segs
    # experiment 3D 방의 면(바닥/천장/벽)을 반투명 플레인으로 채움 → 모델을 얹은 느낌
    def fillquad(P3,color,alpha):
        cp=clip_poly(cam_of(P3))
        if cp is None: return
        uv=proj_cam(cp); m=np.zeros((Hf,Wf),np.uint8); cv2.fillPoly(m,[uv.astype(np.int32)],255)
        sel=m>0; base[sel]=base[sel]*(1-alpha)+np.array(color,np.float32)*alpha
    fillquad(Vf,(70,205,125),0.52)   # 바닥 초록
    for k in range(len(poly)):
        j=(k+1)%len(poly); fillquad(np.array([Vf[k],Vf[j],Vc[j],Vc[k]]),(80,135,235),0.82)  # 벽 파랑(진하게-배경 가림)
    fillquad(Vc,(230,45,45),0.72)    # 천장 붉은색(진하게) — 맨 위에
    glow=np.zeros((Hf,Wf,3),np.float32)
    def drawline(P3,color,thick,close=False):
        for s in clip_path(cam_of(P3),close):
            if len(s)>=2: cv2.polylines(glow,[proj_cam(np.array(s)).astype(np.int32)],False,color,thick,cv2.LINE_AA)
    # 바닥 그리드
    xs=np.linspace(poly[:,0].min(),poly[:,0].max(),9); zs=np.linspace(poly[:,1].min(),poly[:,1].max(),9)
    for x in xs: drawline(np.array([w3(x,zz,hf) for zz in np.linspace(zs[0],zs[-1],40)]),(20,190,220),2)
    for z in zs: drawline(np.array([w3(xx,z,hf) for xx in np.linspace(xs[0],xs[-1],40)]),(20,190,220),2)
    # 방 박스 와이어
    drawline(Vf,(40,255,160),6,close=True)   # 바닥
    drawline(Vc,(255,120,120),6,close=True)  # 천장
    for k in range(len(poly)): drawline(np.stack([Vf[k],Vc[k]]),(34,224,255),5)  # 기둥
    glow=cv2.GaussianBlur(glow,(0,0),3)
    out=np.clip(base+glow*1.15,0,255).astype(np.uint8)
    # 코너 노드
    for P in (Vf,Vc):
        uv,z=proj(P)
        for k in range(len(uv)):
            if z[k]>0: cv2.circle(out,tuple(uv[k].astype(int)),10,(34,224,255),-1,cv2.LINE_AA); cv2.circle(out,tuple(uv[k].astype(int)),10,(255,255,255),2,cv2.LINE_AA)
    cv2.imwrite("~/AI-WEB/public/hero/room_ar.png",cv2.cvtColor(out,cv2.COLOR_RGB2BGR))
    print("room_ar.png (projected 3D model overlay)",out.shape,"view",vi)

    # ── 3단계 섹션(사진|3D복원|가전 배치 3D) — room_ar 와 동일 정렬(한 사진처럼 이어짐) ──
    def _savejpg(rgb, name):
        b=cv2.cvtColor(rgb.astype(np.uint8),cv2.COLOR_RGB2BGR); b=cv2.resize(b,(1920,int(b.shape[0]*1920/b.shape[1])),interpolation=cv2.INTER_AREA)
        cv2.imwrite(f"~/AI-WEB/public/hero/{name}.jpg",b,[cv2.IMWRITE_JPEG_QUALITY,88])
    _savejpg(out, "three_mid")  # 중앙: room_ar(바닥/벽/천장 색상 진한 오버레이)
    tb=imgf.astype(np.float32).copy()
    def tfill(P3,color,alpha):
        cp=clip_poly(cam_of(P3))
        if cp is None: return
        uv=proj_cam(cp); m=np.zeros((Hf,Wf),np.uint8); cv2.fillPoly(m,[uv.astype(np.int32)],255)
        sel=m>0; tb[sel]=tb[sel]*(1-alpha)+np.array(color,np.float32)*alpha
    tfill(Vf,(205,178,135),0.22)
    tout=np.clip(tb,0,255).astype(np.uint8)
    mx0,mx1=float(poly[:,0].min()),float(poly[:,0].max()); mz0,mz1=float(poly[:,1].min()),float(poly[:,1].max()); m2w=1.0/SCALE
    # 삼성 GLB 실제 모델을 사진 카메라 포즈로 정렬 렌더(trimesh, 소프트 셰이딩)
    import trimesh, re as _re
    GLB="~/AI-WEB/public/furniture"
    def _dm(fn): m=_re.search(r"_(\d+)x(\d+)x(\d+)",fn); return [int(m.group(i)) for i in (1,2,3)]
    def render_glb(fn,cu,cv,yaw=0.0):
        me=trimesh.load(f"{GLB}/{fn}",force="mesh"); v=np.asarray(me.vertices,np.float64); fc=np.asarray(me.faces)
        d=_dm(fn); th=(d[1]/1000.0)/SCALE; mn=v.min(0); mxv=v.max(0); v=v-(mn+mxv)/2; bb=mxv-mn
        v=v*(th/(bb[1] if bb[1]>1e-6 else 1)); v[:,1]-=v[:,1].min()
        cyaw,syaw=np.cos(yaw),np.sin(yaw); vx=v[:,0]*cyaw-v[:,2]*syaw; vz=v[:,0]*syaw+v[:,2]*cyaw; v[:,0]=vx; v[:,2]=vz
        cxw=mx0+(mx1-mx0)*cu; czw=mz0+(mz1-mz0)*cv
        Vw=v[:,0:1]*e1a+v[:,1:2]*upa+v[:,2:3]*e2a+(cxw*e1a+czw*e2a+hf*upa)
        cam=(R@Vw.T).T+tt; z=cam[:,2]; uv=(K@cam.T).T; uv=uv[:,:2]/uv[:,2:3]
        ld=upa*0.55+e1a*0.6+e2a*0.35; ld=ld/np.linalg.norm(ld)
        for fi in np.argsort(-z[fc].mean(1)):
            tri=fc[fi]
            if (z[tri]<=0.1).any(): continue
            a,b,c=Vw[tri]; nrm=np.cross(b-a,c-a); nn=np.linalg.norm(nrm)
            if nn<1e-9: continue
            sh=0.45+0.55*abs((nrm/nn)@ld); col=(228,230,235)
            cv2.fillConvexPoly(tout,uv[tri].astype(np.int32),tuple(int(min(255,ch*sh)) for ch in col),cv2.LINE_AA)
    for fn,cu,cv,yw in [("samsung_fridge_912x1853x683.glb",0.58,0.2,0.0),
                        ("samsung_washer_686x984x875_hires_v2.glb",0.68,0.26,0.0),
                        ("samsung_standbyme_716x1106x550base.glb",0.48,0.22,0.0),
                        ("samsung_ac_363x1883x294.glb",0.9,0.13,0.0)]:
        try: render_glb(fn,cu,cv,yw)
        except Exception as _e: print("glb fail",fn,_e)
    _savejpg(tout, "three_3d")
    print("three_mid/three_3d saved")

    # AR 줄자 — 실제 줄자처럼 눈금(tick) 포함. 높이/가로 각각 PNG + 라벨 위치 메타(DOM 디지털 숫자용)
    import json as _json
    uvf,zf=proj(Vf); uvc,zc=proj(Vc)
    def infr(uv,z): return (z>0) and (0<=uv[0]<Wf) and (0<=uv[1]<Hf)
    CYb=(255,224,34)  # BGR
    def draw_measure(canvas,A3,B3,length_m,step=0.5):
        A3=np.asarray(A3,float); B3=np.asarray(B3,float)
        for s in clip_path(cam_of(np.array([A3,B3])),False):  # 메인 라인
            if len(s)>=2: cv2.polylines(canvas,[proj_cam(np.array(s)).astype(np.int32)],False,CYb+(255,),5,cv2.LINE_AA)
        n=max(2,int(round(length_m/step))); majer=max(1,int(round(1/step)))
        for i in range(n+1):  # 눈금(0.5m, 1m 마다 길게) — 양 끝(i=0,n)은 제외
            if i==0 or i==n: continue
            t=i/n; c=cam_of(A3+(B3-A3)*t)[0]
            if c[2]<=EPS: continue
            uv=proj_cam(c[None])[0]; c2=cam_of(A3+(B3-A3)*min(1,t+1e-3))[0]; uv2=proj_cam(c2[None])[0]
            d=uv2-uv; L=np.hypot(*d)+1e-6; perp=np.array([-d[1],d[0]])/L
            major=(i%majer==0); tl=18 if major else 10
            a=(uv+perp*tl).astype(int); b=(uv-perp*tl).astype(int)
            cv2.line(canvas,tuple(a),tuple(b),CYb+(255,),4 if major else 2,cv2.LINE_AA)
    meta={}
    # 높이: 화면 중앙에 가까운 수직 모서리(천장~바닥 딱 맞음)
    rh_=np.zeros((Hf,Wf,4),np.uint8)
    candh=[k for k in range(len(poly)) if infr(uvf[k],zf[k]) and infr(uvc[k],zc[k])]
    if candh:
        kh=min(candh,key=lambda k:abs(uvf[k][0]-Wf/2))
        draw_measure(rh_,Vc[kh],Vf[kh],Hm); mid=(uvc[kh]+uvf[kh])/2
        meta["h"]={"x":float(mid[0]/Wf),"y":float(mid[1]/Hf),"val":f"{Hm:.1f}"}
    cv2.imwrite("~/AI-WEB/public/hero/room_ruler_h.png",rh_)
    # 가로: 바닥 모서리(바닥좌표축) 중 화면 내 가시 길이가 가장 긴 것
    rw_=np.zeros((Hf,Wf,4),np.uint8); bestw=None
    for k in range(len(poly)):
        j=(k+1)%len(poly)
        for s in clip_path(cam_of(np.array([Vf[k],Vf[j]])),False):
            if len(s)<2: continue
            uv=proj_cam(np.array(s))
            r,q0,q1=cv2.clipLine((0,0,Wf,Hf),tuple(uv[0].astype(int)),tuple(uv[-1].astype(int)))
            if r:
                L=np.hypot(q1[0]-q0[0],q1[1]-q0[1])
                if bestw is None or L>bestw[0]: bestw=(L,k,j,np.array(q0),np.array(q1))
    if bestw:
        _,ka,kb,q0,q1=bestw; wl=float(np.linalg.norm(poly[kb]-poly[ka])*SCALE)
        draw_measure(rw_,Vf[ka],Vf[kb],wl); mid=(q0+q1)/2
        meta["w"]={"x":float(mid[0]/Wf),"y":float(mid[1]/Hf),"val":f"{wl:.1f}"}
    cv2.imwrite("~/AI-WEB/public/hero/room_ruler_w.png",rw_)
    _json.dump(meta,open("~/AI-WEB/public/hero/ruler_meta.json","w"))
    print("ruler h/w png + meta",meta)

# ── 파이프라인 중앙 스토리보드 정적 에셋(room5) ──
import matplotlib.cm as _cm
STORYD = "~/AI-WEB/public/pipeline/story5"; PIPED = "~/AI-WEB/public/pipeline"
nv4 = min(4, n)
for i in range(nv4):
    cv2.imwrite(f"{STORYD}/v{i}.jpg", cv2.resize(cv2.imread(imgs[i]), (640, 360)))
def _segpaint(lbl):
    o = np.full((*lbl.shape, 3), (160, 158, 152), np.uint8)  # 회색(가구/기타), BGR
    o[lbl == L_WALL] = (235, 130, 80); o[lbl == L_FLOOR] = (100, 200, 120); o[lbl == L_CEIL] = (150, 145, 245)
    return o
im0 = cv2.resize(cv2.imread(imgs[0]), (768, 432)); S0 = cv2.resize(seg[0].astype(np.int32), (768, 432), interpolation=cv2.INTER_NEAREST)
segcol = _segpaint(S0)
cv2.imwrite(f"{PIPED}/seg.png", (0.32 * im0 + 0.68 * segcol).astype(np.uint8))
segg = im0.copy(); structm = np.isin(S0, [L_WALL, L_FLOOR, L_CEIL])
segg[structm] = (0.32 * im0[structm] + 0.68 * segcol[structm]).astype(np.uint8)
segg[~structm] = (im0[~structm] * 0.45 + 150 * 0.55).astype(np.uint8)  # 가구 회색
cv2.imwrite(f"{PIPED}/seg_gray.png", segg)
def _depthimg(d, gray=False):
    lo, hi = np.nanpercentile(d, 2), np.nanpercentile(d, 98); dn = np.clip((d - lo) / (hi - lo + 1e-9), 0, 1)
    rgb = np.stack([dn] * 3, -1) if gray else _cm.get_cmap("turbo")(dn)[:, :, :3]
    return cv2.cvtColor((rgb * 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
d0 = cv2.resize(dm_cache[0], (768, 432))
cv2.imwrite(f"{PIPED}/depth.png", _depthimg(d0)); cv2.imwrite(f"{PIPED}/depth_gray.png", _depthimg(d0, True))
for i in range(nv4):
    cv2.imwrite(f"{STORYD}/depth_v{i}.png", _depthimg(cv2.resize(dm_cache[i], (640, 360))))
SUF = ["", "1", "2", "3"]
_e1 = np.asarray(e1, np.float64).reshape(3); _e2 = np.asarray(e2, np.float64).reshape(3); _up = np.asarray(up, np.float64).reshape(3)
_POS = np.asarray(POS, np.float64).reshape(-1, 3); _ctr = np.median(_POS, 0)
_sp = np.percentile(_POS - _ctr, 98, 0) - np.percentile(_POS - _ctr, 2, 0); _s = 6.0 / max(_sp.max(), 1e-3)
for i in range(nv4):
    P = np.asarray(WP[i], np.float64); Hh, Ww = P.shape[:2]; st = max(1, int(round((Hh * Ww / 15000) ** 0.5)))
    Ps = P[::st, ::st].reshape(-1, 3)
    di = cv2.resize(dm_cache[i], (Ww, Hh))[::st, ::st].reshape(-1)  # depth per point
    lo, hi = np.nanpercentile(dm_cache[i], 2), np.nanpercentile(dm_cache[i], 98)
    dn = np.clip((di - lo) / (hi - lo + 1e-9), 0, 1)
    ci = (_cm.get_cmap("turbo")(dn)[:, :3] * 255)  # depth 컬러맵(turbo) → 2D depth 와 색 일치
    g = np.isfinite(Ps).all(1); Ps = Ps[g]; ci = ci[g]
    Xc = ((np.stack([Ps @ _e1, Ps @ _up, Ps @ _e2], 1) - _ctr) * _s).astype(np.float32)
    Xc.ravel().tofile(f"{STORYD}/depth_pos{SUF[i]}.bin"); ci.astype(np.uint8).ravel().tofile(f"{STORYD}/depth_col{SUF[i]}.bin")
# 각 뷰 카메라 방향(shared 프레임) → 흩어질 코너 방향(합쳤을 때와 동일)
_dirs = []
for i in range(nv4):
    C = -extr[i][:, :3].T @ extr[i][:, 3]
    Cc = (np.array([C @ _e1, C @ _up, C @ _e2]) - _ctr) * _s
    d = np.array([Cc[0], Cc[2]], np.float64); n = np.linalg.norm(d)
    _dirs += list((d / n) if n > 1e-6 else np.array([np.cos(i * 1.5708), np.sin(i * 1.5708)]))
np.array(_dirs, np.float32).tofile(f"{STORYD}/depth_dir.bin")
print("center storyboard assets (room5) saved:", nv4, "views; depth_col=turbo + depth_dir")
