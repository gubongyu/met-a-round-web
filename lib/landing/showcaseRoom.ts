// room6 실측 재구성으로 만든 쇼케이스 방.
// 레이어: 포인트클라우드(멀티뷰) · footprint · 3D 와이어프레임 · 가구 배치(텍스처+문/창문/가구).
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { edgesByLength, placeOnEdgeInside, type Pt } from "@/lib/landing/polygon";

const CY = 3; // 바닥 y
const DISP = 1.7; // 씬 표시 배율(스토리와 동일)

export type ShowLayers = { points: boolean; footprint: boolean; wireframe: boolean; furnished: boolean };
export type ShowcaseRoom = {
  group: THREE.Group;
  setLayers: (l: ShowLayers) => void;
  dispose: () => void;
};

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

/** 캔버스 절차 텍스처. */
function wallTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#eae4da"; // 따뜻한 회벽
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(120,110,95,${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function floorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#b48a5c"; // 원목
  ctx.fillRect(0, 0, 256, 256);
  const plank = 256 / 6;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = `rgb(${170 + Math.random() * 25},${130 + Math.random() * 20},${85 + Math.random() * 15})`;
    ctx.fillRect(0, i * plank, 256, plank - 2);
    ctx.strokeStyle = "rgba(80,55,30,0.5)";
    ctx.strokeRect(0, i * plank, 256, plank - 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export async function buildShowcaseRoom(base = "/pipeline/story"): Promise<ShowcaseRoom> {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T) => (disposables.push(o), o);

  const [posBuf, colBuf, clsBuf, fpBuf, polyBuf] = await Promise.all([
    fetch(`${base}/mv_pos.bin`).then((r) => r.arrayBuffer()),
    fetch(`${base}/mv_colb.bin`).then((r) => r.arrayBuffer()),
    fetch(`${base}/mv_cls.bin`).then((r) => r.arrayBuffer()),
    fetch(`${base}/footprint.bin`).then((r) => r.arrayBuffer()),
    fetch(`${base}/footprint_poly.bin`).then((r) => r.arrayBuffer()),
  ]);

  const pos = new Float32Array(posBuf);
  const col = new Uint8Array(colBuf);
  const cls = new Uint8Array(clsBuf);
  const poly = new Float32Array(polyBuf);
  const height = poly[0];
  const s2m = poly[1]; // scene 길이 × s2m = 미터
  const nv = (poly.length - 2) / 2;
  const vx = (k: number) => poly[2 + k * 2];
  const vz = (k: number) => poly[3 + k * 2];
  const M2D = DISP / s2m; // 미터 → 표시 길이

  // 바닥 up-레벨(포인트 클라우드를 extrude 바닥 CY 에 맞추기)
  const floorYs: number[] = [];
  for (let i = 0; i < cls.length; i++) if (cls[i] === 1) floorYs.push(pos[i * 3 + 1]);
  const floorY = floorYs.length ? median(floorYs) : 0;

  // ── 레이어 1: 포인트 클라우드(seg 색) ──
  const pcGeo = track(new THREE.BufferGeometry());
  pcGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const colF = new Float32Array(col.length);
  for (let k = 0; k < col.length; k++) colF[k] = col[k] / 255;
  pcGeo.setAttribute("color", new THREE.BufferAttribute(colF, 3));
  const pcMat = track(new THREE.PointsMaterial({ size: 0.05, vertexColors: true, sizeAttenuation: true }));
  const pointCloud = new THREE.Points(pcGeo, pcMat);
  pointCloud.scale.setScalar(DISP);
  pointCloud.position.set(0, CY - floorY * DISP, 0); // 바닥 정렬
  group.add(pointCloud);

  // ── 레이어 2: footprint(fat line) + 반투명 채움 ──
  const footprint = new THREE.Group();
  const fp = new Float32Array(fpBuf);
  const fpGeo = track(new LineSegmentsGeometry());
  fpGeo.setPositions(Array.from(fp));
  const fpMat = track(new LineMaterial({ color: 0xff4949, linewidth: 0.12, worldUnits: true, transparent: true, depthTest: false }));
  fpMat.resolution.set(window.innerWidth, window.innerHeight);
  const fpLines = new LineSegments2(fpGeo, fpMat);
  fpLines.scale.setScalar(DISP);
  fpLines.position.set(0, CY + 0.05, 0);
  fpLines.renderOrder = 10;
  footprint.add(fpLines);
  // 채움
  const fillShape = new THREE.Shape();
  for (let k = 0; k < nv; k++) {
    if (k === 0) fillShape.moveTo(vx(k), -vz(k));
    else fillShape.lineTo(vx(k), -vz(k));
  }
  fillShape.closePath();
  const fillGeo = track(new THREE.ShapeGeometry(fillShape));
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = track(new THREE.MeshBasicMaterial({ color: 0xff4949, transparent: true, opacity: 0.1, side: THREE.DoubleSide }));
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.scale.setScalar(DISP);
  fill.position.set(0, CY + 0.02, 0);
  footprint.add(fill);
  group.add(footprint);

  // ── 레이어 3: 3D 와이어프레임(유리 + 엣지) ──
  const wireframe = new THREE.Group();
  const exGeo = track(new THREE.ExtrudeGeometry(fillShape, { depth: height, bevelEnabled: false }));
  exGeo.rotateX(-Math.PI / 2);
  const glassMat = track(new THREE.MeshPhysicalMaterial({ color: 0x1428a0, metalness: 0.1, roughness: 0.2, transmission: 0.6, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
  const glass = new THREE.Mesh(exGeo, glassMat);
  const edgeMat = track(new THREE.LineBasicMaterial({ color: 0x00c6ff }));
  glass.add(new THREE.LineSegments(track(new THREE.EdgesGeometry(exGeo)), edgeMat));
  glass.scale.set(DISP, DISP, DISP);
  glass.position.set(0, CY, 0);
  wireframe.add(glass);
  group.add(wireframe);

  // ── 레이어 4: 가구 배치 3D(텍스처 벽/바닥 + 문 + 창문 + 가구) ──
  const furnished = new THREE.Group();
  const wallTex = track(wallTexture());
  const floorTex = track(floorTexture());
  const H = height * DISP; // 표시 높이
  const cx = (() => { let s = 0; for (let k = 0; k < nv; k++) s += vx(k); return (s / nv) * DISP; })();
  const cz = (() => { let s = 0; for (let k = 0; k < nv; k++) s += vz(k); return (s / nv) * DISP; })();

  // 반투명 텍스처 벽(각 footprint 모서리마다 평면) — 안쪽 가구가 비침
  const wallMat = track(new THREE.MeshStandardMaterial({ map: wallTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 0.9 }));
  const doorWinMats: Array<{ dispose: () => void }> = [];
  let longestEdge = { len: -1, k: 0 };
  for (let k = 0; k < nv; k++) {
    const j = (k + 1) % nv;
    const ax = vx(k) * DISP, az = vz(k) * DISP;
    const bx = vx(j) * DISP, bz = vz(j) * DISP;
    const w = Math.hypot(bx - ax, bz - az);
    if (w > longestEdge.len) longestEdge = { len: w, k };
    const wt = wallTex.clone();
    wt.needsUpdate = true;
    wt.repeat.set(w / (H * 0.7), 1);
    const wm = wallMat.clone();
    wm.map = wt;
    doorWinMats.push(wm, wt);
    const geo = new THREE.PlaneGeometry(w, H);
    const wall = new THREE.Mesh(geo, wm);
    wall.position.set((ax + bx) / 2, CY + H / 2, (az + bz) / 2);
    wall.rotation.y = -Math.atan2(bz - az, bx - ax);
    furnished.add(wall);
  }

  // 바닥(원목 텍스처)
  floorTex.repeat.set(3, 3);
  const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8, side: THREE.DoubleSide }));
  const floorMesh = new THREE.Mesh(fillGeo.clone(), floorMat);
  floorMesh.scale.setScalar(DISP);
  floorMesh.position.set(0, CY + 0.03, 0);
  furnished.add(floorMesh);

  // 가장 긴 벽에 문 + 옆 벽에 창문
  const edgeMid = (k: number) => {
    const j = (k + 1) % nv;
    return {
      x: ((vx(k) + vx(j)) / 2) * DISP,
      z: ((vz(k) + vz(j)) / 2) * DISP,
      ang: -Math.atan2((vz(j) - vz(k)) * DISP, (vx(j) - vx(k)) * DISP),
      inx: cx - ((vx(k) + vx(j)) / 2) * DISP,
      inz: cz - ((vz(k) + vz(j)) / 2) * DISP,
    };
  };
  // 문(가장 긴 벽 중앙)
  {
    const e = edgeMid(longestEdge.k);
    const dw = 0.95 * M2D, dh = 2.05 * M2D;
    const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.6 }));
    const door = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.08 * M2D), doorMat);
    const inl = Math.hypot(e.inx, e.inz) || 1;
    door.position.set(e.x + (e.inx / inl) * 0.06, CY + dh / 2, e.z + (e.inz / inl) * 0.06);
    door.rotation.y = e.ang;
    // 손잡이
    const knobMat = track(new THREE.MeshStandardMaterial({ color: 0xd9c27a, metalness: 0.7, roughness: 0.3 }));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05 * M2D, 12, 12), knobMat);
    knob.position.set(dw * 0.35, 0, 0.06 * M2D);
    door.add(knob);
    furnished.add(door);
  }
  // 창문(문 벽 제외한 다른 벽들 중 일부)
  const winMat = track(new THREE.MeshPhysicalMaterial({ color: 0xbfe4ff, transmission: 0.7, transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0, side: THREE.DoubleSide }));
  const frameMat = track(new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 }));
  for (let k = 0; k < nv; k++) {
    if (k === longestEdge.k) continue;
    const j = (k + 1) % nv;
    const w = Math.hypot((vx(j) - vx(k)) * DISP, (vz(j) - vz(k)) * DISP);
    if (w < 1.3 * M2D) continue;
    const e = edgeMid(k);
    const ww = Math.min(1.4 * M2D, w * 0.5), wh = 1.1 * M2D;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.12 * M2D, wh + 0.12 * M2D, 0.06 * M2D), frameMat);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), winMat);
    win.position.z = 0.04 * M2D;
    frame.add(win);
    frame.position.set(e.x, CY + 1.35 * M2D, e.z);
    frame.rotation.y = e.ang;
    furnished.add(frame);
  }

  // 가구 — footprint bbox 안쪽에 배치
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (let k = 0; k < nv; k++) {
    minx = Math.min(minx, vx(k) * DISP); maxx = Math.max(maxx, vx(k) * DISP);
    minz = Math.min(minz, vz(k) * DISP); maxz = Math.max(maxz, vz(k) * DISP);
  }
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const fx = (t: number) => lerp(minx, maxx, t);
  const fz = (t: number) => lerp(minz, maxz, t);
  const clampR = (v: number, a: number, b: number) => (a <= b ? Math.min(b, Math.max(a, v)) : (a + b) / 2);
  const mg = 0.06 * M2D; // 벽 여유
  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rot = 0) => {
    const m = track(new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    // 가구 크기 반영해 footprint bbox 안으로 클램프(벽 밖으로 안 나감)
    const cxp = clampR(x, minx + w / 2 + mg, maxx - w / 2 - mg);
    const czp = clampR(z, minz + d / 2 + mg, maxz - d / 2 - mg);
    b.position.set(cxp, CY + y, czp);
    b.rotation.y = rot;
    furnished.add(b);
    return b;
  };
  // 러그
  const rugMat = track(new THREE.MeshStandardMaterial({ color: 0x3f6ea5, roughness: 1 }));
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.2 * M2D, 1.5 * M2D), rugMat);
  rug.rotateX(-Math.PI / 2);
  rug.position.set(fx(0.5), CY + 0.05, fz(0.5));
  furnished.add(rug);
  // 소파(중앙 한쪽) — 벽쪽 큰 가구는 실제 가전 GLB 로 대체
  addBox(1.9 * M2D, 0.4 * M2D, 0.75 * M2D, fx(0.5), 0.2 * M2D, fz(0.78), 0x556070);
  addBox(1.9 * M2D, 0.45 * M2D, 0.2 * M2D, fx(0.5), 0.45 * M2D, fz(0.9), 0x4a5464); // 등받이
  // 테이블 + 다리
  const tW = 1.1 * M2D, tD = 0.7 * M2D, tH = 0.45 * M2D;
  addBox(tW, 0.06 * M2D, tD, fx(0.5), tH, fz(0.5), 0x7a5230);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    addBox(0.07 * M2D, tH, 0.07 * M2D, fx(0.5) + (sx * tW) / 2 * 0.85, tH / 2, fz(0.5) + (sz * tD) / 2 * 0.85, 0x5a3c22);
  }
  // ── 실제 삼성 가전 GLB 배치(벽에 붙여, footprint 안으로 크기 반영 클램프) ──
  const dmOf = (f: string): [number, number, number] => {
    const m = f.match(/_(\d+)x(\d+)x(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [600, 600, 600];
  };
  const gl = new GLTFLoader();
  const tableTopY = tH + 0.03 * M2D; // 테이블 상판 위
  // 바운딩 박스 극값에 놓으면 다각형 밖(방 바깥)에 떨어진다 — 엣지 인덱스 + 비율 t 로 놓는다.
  const polyPts: Pt[] = Array.from({ length: nv }, (_, k) => ({ x: vx(k) * DISP, z: vz(k) * DISP }));
  const longEdges = edgesByLength(polyPts);
  const wallA = longEdges[0]; // 가장 긴 벽 — 문도 이 벽 가운데에 있으므로 t=0.5 근처는 비워 둔다
  // 이웃한 두 벽 중 더 긴 쪽 — Standby ME 가 붙을 인접 벽
  const wallB = [(wallA + 1) % nv, (wallA + nv - 1) % nv].sort(
    (a, b) => longEdges.indexOf(a) - longEdges.indexOf(b),
  )[0];
  const APPL: Array<{ file: string; edge?: number; t?: number; onTable?: boolean }> = [
    { file: "samsung_fridge_912x1853x683.glb", edge: wallA, t: 0.13 }, // 문 왼쪽
    { file: "samsung_washer_686x984x875_hires_v2.glb", edge: wallA, t: 0.75 }, // 문 오른쪽
    { file: "samsung_ac_363x1883x294.glb", edge: wallA, t: 0.95 }, // 코너 타워
    { file: "samsung_standbyme_716x1106x550base.glb", edge: wallB, t: 0.5 },
    { file: "samsung_microwave_489x275x381_v2.glb", onTable: true }, // 테이블 위 그대로
  ];
  await Promise.all(
    APPL.map(async (a) => {
      let gltf;
      try {
        gltf = await gl.loadAsync(`/furniture/${a.file}`);
      } catch {
        return;
      }
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const dims = dmOf(a.file);
      const targetH = (dims[1] / 1000) * M2D;
      const sc = size.y > 1e-4 ? targetH / size.y : 1;
      const iwD = (dims[0] / 1000) * M2D;
      const idD = (dims[2] / 1000) * M2D;
      model.position.sub(center);
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const mm = mesh.material as THREE.MeshStandardMaterial;
        if (mm && "envMapIntensity" in mm) mm.envMapIntensity = 1.1;
      });
      const wrap = new THREE.Group();
      wrap.add(model);
      wrap.scale.setScalar(sc);
      wrap.position.y = targetH / 2; // 하단이 바닥에 오도록 리프트
      const pivot = new THREE.Group();
      pivot.add(wrap);
      if (a.onTable) {
        // 테이블 위 — 테이블 자체가 이미 다각형 안으로 클램프돼 있다.
        pivot.position.set(fx(0.5) + 0.3 * M2D, CY + tableTopY, fz(0.5));
      } else {
        // 벽(엣지)에 붙이고 방 안쪽을 보게. 발자국이 다각형 밖이면 t 를 중앙 쪽으로 물린다.
        const spot = placeOnEdgeInside(polyPts, a.edge ?? 0, a.t ?? 0.5, iwD, idD, mg);
        pivot.position.set(spot.x, CY + 0.03, spot.z);
        pivot.rotation.y = spot.rotationY;
      }
      furnished.add(pivot);
    }),
  );

  group.add(furnished);

  const layerGroups = { footprint, wireframe, furnished };
  const setLayers = (l: ShowLayers) => {
    pointCloud.visible = l.points;
    layerGroups.footprint.visible = l.footprint;
    layerGroups.wireframe.visible = l.wireframe;
    layerGroups.furnished.visible = l.furnished;
  };

  const dispose = () => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((m) => m.dispose());
    });
    disposables.forEach((d) => d.dispose());
    doorWinMats.forEach((m) => m.dispose());
  };

  return { group, setLayers, dispose };
}
