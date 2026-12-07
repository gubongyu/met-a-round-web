"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { buildStory } from "@/lib/landing/pipelineStory";
import { CONTENT_YAW_DEG, fitForT, type StageFit } from "@/lib/landing/projectorFit";
import { STEP_COUNT } from "@/lib/landing/scroll";
import { stageCenterT } from "@/lib/pipelineProjector";
import {
  ISO_ELEV_DEG,
  cubeCorners,
  cubeWirePositions,
  fitZoomForPoints,
  projectorCameraPosition,
  type ProjectorParams,
} from "@/lib/projector";
import { createWarpPass, worldQuadToNdc } from "@/lib/projectorWarpPass";
import { useWarpPoints } from "@/lib/useProjectorWarp";
import type { WarpQuad } from "@/lib/projectorWarp";

/**
 * components/PipelineProjectorScene.tsx — 파이프라인 투사 전용 씬
 *
 * 랜딩 파이프라인(STEP 00~09)을 실물 L자 가벽(벽 2면 + 바닥, 각 2×2 m)에 영사한다.
 * 그리는 내용은 랜딩과 **같은 story** 하나다(`buildStory`) — 랜딩이 t 로 10단계를 전부
 * 그리므로 투사도 t 하나만 주면 된다.
 *
 * 랜딩과 다른 점은 카메라다. 랜딩은 단계마다 카메라를 옮겨 콘텐츠 크기 차이를 흡수하지만,
 * 투사는 매핑을 한 번 잡으면 끝까지 고정이어야 하므로 카메라를 **절대** 움직이지 않는다.
 * 대신 콘텐츠 그룹(`fitGroup`)을 단계별 맞춤값(`fitForT`)으로 줄이고 옮겨 기준 정육면체
 * (한 변 2 m, 바닥 y=0) 안에 넣는다. 그 정육면체의 먼 세 면(바닥 + 벽 2)이 실물 L자다.
 *
 * 배경은 항상 순수 검정 — 가벽 밖으로 새는 빛을 없앤다.
 */

/** 기준 정육면체 — [-1,1] × [0,2] × [-1,1]. 실물 2×2 m 세 면에 대응한다. */
const CUBE = 2;
const CUBE_CENTER = new THREE.Vector3(0, CUBE / 2, 0);
const CUBE_POINTS = cubeCorners(CUBE);
/**
 * 정육면체의 수직 모서리가 화면 중앙(가이드의 빨간 세로선)에 오는 방향.
 * 아이소 고도에서 45° 면 카메라가 (+x, +z) 쪽에 서고 먼 모서리는 (−1, −1) 이다.
 */
const BASE_YAW = 45;
/** 직교라 거리는 near/far 용일 뿐 — 화면 배율은 zoom 이 정한다. */
const CAM_DISTANCE = 20;
/** 표시 t 의 관성 — 랜딩 스크럽(0.12)보다 조금 느긋하게. */
const INERTIA = 0.08;
/** 콘텐츠가 정육면체 안에서 차지할 최대 폭(m). 2 m 에 10% 여유. */
const FIT_SPAN = 1.8;
/** 콘텐츠 바닥을 정육면체 바닥에서 살짝 띄운다 — 바닥면과 z-파이팅하지 않게. */
const FLOOR_MARGIN = 0.01;
/** 축 정렬을 훑어보는 요(yaw) 후보 간격(도). 직사각형은 90° 주기다. */
const YAW_STEP = 1;

/**
 * 기준 정육면체에서 실물 세 면이 되는 **먼 세 면**의 꼭짓점 — 순서는 `WARP_FACES` 와 같고,
 * 각 면의 네 점은 목적 쿼드(`warpQuads`)와 같은 순서다.
 *
 * 카메라가 BASE_YAW = 45° 로 (+x, +z) 쪽에 서므로 먼 수직 모서리는 x=-1, z=-1 이고
 * 화면 오른쪽은 (+x, -z) 방향이다 → 왼쪽 벽은 평면 x=-1, 오른쪽 벽은 평면 z=-1.
 * (yaw 를 ±45° 넘게 틀면 좌우가 뒤집힌다. 그 각도는 세 면이 안 보이므로 쓰지 않는다.)
 */
const FAR_FACES: [number, number, number][][] = [
  // 왼쪽 벽 x=-1 — [cornerTop, leftTop, leftBottom, cornerInner]
  [
    [-1, CUBE, -1],
    [-1, CUBE, 1],
    [-1, 0, 1],
    [-1, 0, -1],
  ],
  // 오른쪽 벽 z=-1 — [cornerTop, cornerInner, rightBottom, rightTop]
  [
    [-1, CUBE, -1],
    [-1, 0, -1],
    [1, 0, -1],
    [1, CUBE, -1],
  ],
  // 바닥 y=0 — [cornerInner, leftBottom, floorFront, rightBottom]
  [
    [-1, 0, -1],
    [-1, 0, 1],
    [1, 0, 1],
    [1, 0, -1],
  ],
];

export type FitRow = { step: number; t: number; size: [number, number, number] } & StageFit;

/** 크기를 잴 때 양 끝에서 버릴 비율. 방에서 멀리 떨어진 스캔 점이 크기를 좌우하지 않게. */
const TRIM = 0.02;
/** 표본 상한 — 백분위는 이 정도면 충분하고, 측정은 디버그 경로에서만 돈다. */
const SAMPLE_MAX = 30000;

/**
 * 보이는 콘텐츠의 월드 좌표 표본.
 *
 * `Box3.setFromObject` 은 숨긴 파트까지 품어 버리므로(story 는 단계마다 대부분을 숨긴다)
 * `traverseVisible` 로 보이는 것만 모으고, bounding box 대신 **정점을 직접** 뽑는다.
 * 박스로 재면 비스듬히 놓인 방이 실제보다 훨씬 큰 것으로 잡혀(축정렬 박스가 부풀어)
 * 정육면체 안에서 절반 크기로 들어간다.
 *
 * 멀티뷰 점맵은 셰이더가 정점을 중력면으로 눕히므로(`uFlatten`) 같은 규칙으로 y 를 눌러 준다.
 */
function visiblePoints(root: THREE.Object3D): Float32Array | null {
  const chunks: Float32Array[] = [];
  let total = 0;
  root.updateWorldMatrix(true, true);
  root.traverseVisible((o) => {
    const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!geo) return;
    // 굵은 선(LineSegments2)은 `position` 이 단위 세그먼트 틀이고 실제 좌표는
    // instanceStart/End 에 있다. 이걸 놓치면 벽선·footprint 가 아주 작게 잡힌다.
    const srcs = geo.getAttribute("instanceStart")
      ? ([geo.getAttribute("instanceStart"), geo.getAttribute("instanceEnd")].filter(
          Boolean,
        ) as THREE.BufferAttribute[])
      : ([geo.getAttribute("position")].filter(Boolean) as THREE.BufferAttribute[]);
    if (!srcs.length || srcs[0].count === 0) return;
    const mat = (o as THREE.Points).material as THREE.Material | undefined;
    const flat = (mat as THREE.ShaderMaterial | undefined)?.uniforms?.uFlatten?.value;
    const squash = typeof flat === "number" && flat > 0 ? 1 - flat : 1;
    const v = new THREE.Vector3();
    for (const attr of srcs) {
      const stride = Math.max(1, Math.ceil(attr.count / SAMPLE_MAX));
      const out = new Float32Array(Math.ceil(attr.count / stride) * 3);
      let k = 0;
      for (let i = 0; i < attr.count; i += stride) {
        v.set(attr.getX(i), attr.getY(i) * squash, attr.getZ(i)).applyMatrix4(o.matrixWorld);
        out[k * 3] = v.x;
        out[k * 3 + 1] = v.y;
        out[k * 3 + 2] = v.z;
        k++;
      }
      chunks.push(out.subarray(0, k * 3) as Float32Array);
      total += k;
    }
  });
  if (!total) return null;
  const all = new Float32Array(total * 3);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}

/** 양 끝 TRIM 을 버린 [min, max]. */
function trimmedRange(values: number[]): [number, number] {
  values.sort((a, b) => a - b);
  const k = Math.floor(values.length * TRIM);
  return [values[k], values[values.length - 1 - k]];
}

/**
 * 표본을 y 축으로 `yawDeg` 만큼 돌린 좌표계에서 잰 크기·중심·바닥.
 *
 * 회전 규약은 three.js `rotation.y` 와 **같다**(x' = x·cos + z·sin, z' = −x·sin + z·cos).
 * 여기서 찾은 각도가 그대로 `fitGroup.rotation.y` 로 들어가므로 부호가 어긋나면 안 된다.
 */
function measureAtYaw(pts: Float32Array, yawDeg: number) {
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i];
    const z = pts[i + 2];
    xs.push(x * c + z * sn);
    ys.push(pts[i + 1]);
    zs.push(-x * sn + z * c);
  }
  const [x0, x1] = trimmedRange(xs);
  const [y0, y1] = trimmedRange(ys);
  const [z0, z1] = trimmedRange(zs);
  return {
    size: [x1 - x0, y1 - y0, z1 - z0] as [number, number, number],
    center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as [number, number, number],
    minY: y0,
  };
}

/**
 * 한 단계의 맞춤값 — 공간 축을 정육면체 축에 맞춰 돌리고, FIT_SPAN 크기로 줄여 **바닥에 세운다**.
 *
 * - yaw: 바닥 면적을 가장 적게 차지하는 각도를 1° 간격으로 찾는다. 그 각도가 곧 그 단계의
 *   공간 축을 정육면체 축 — 화면에서는 **육각형의 세 중심선**, 실물에서는 L자의 세 모서리 —
 *   에 얹는 각도다. 포인트 클라우드처럼 공간을 보여주는 단계는 이게 맞아야 방이 모서리에
 *   똑바로 선 것으로 읽힌다. 90° 모호성은 부르는 쪽이 정면 기준으로 푼다.
 * - 가로(x·z)는 가운데 정렬, 세로는 콘텐츠 바닥이 정육면체 바닥면(y=0)에 닿게 둔다.
 *   실물에서 그 면이 진짜 바닥이라 평면도는 바닥에 깔리고 3D 방은 바닥에 선다.
 */
function measureStage(root: THREE.Object3D, step: number, update: (t: number) => void): FitRow | null {
  const t = stageCenterT(step);
  update(t);
  const pts = visiblePoints(root);
  if (!pts) return null;

  let best = measureAtYaw(pts, 0);
  let bestYaw = 0;
  let bestCost = Math.max(best.size[0], best.size[2]);
  for (let yaw = YAW_STEP; yaw < 90; yaw += YAW_STEP) {
    const m = measureAtYaw(pts, yaw);
    const cost = Math.max(m.size[0], m.size[2]);
    if (cost < bestCost - 1e-6) {
      best = m;
      bestYaw = yaw;
      bestCost = cost;
    }
  }

  const { size, center, minY } = best;
  const scale = FIT_SPAN / Math.max(size[0], size[1], size[2], 1e-6);
  return {
    step,
    t,
    size,
    yawDeg: bestYaw,
    scale,
    offset: [
      CUBE_CENTER.x - center[0] * scale,
      FLOOR_MARGIN - minY * scale,
      CUBE_CENTER.z - center[2] * scale,
    ],
  };
}

export function PipelineProjectorScene({
  proj,
  t,
  debugFit = false,
  onDisp,
}: {
  proj: ProjectorParams;
  t: number; // 목표 t (관성은 이 안에서 먹인다)
  debugFit?: boolean; // ?debug=fit — 단계별 맞춤값을 측정해 콘솔에 찍는다
  onDisp?: (disp: number) => void; // 매 프레임의 표시 t
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  // 프레임 루프는 한 번만 세운다 — 값은 ref 로 들여보낸다(씬 재생성 = 매핑 붕괴).
  const projRef = useRef(proj);
  projRef.current = proj;
  const tRef = useRef(t);
  tRef.current = t;
  const onDispRef = useRef(onDisp);
  onDispRef.current = onDisp;
  const debugRef = useRef(debugFit);
  debugRef.current = debugFit;
  // 보정값은 셸이 쥔다. 프레임 루프는 한 번만 세우므로 ref 로 넣는다.
  const warpPoints = useWarpPoints();
  const warpRef = useRef(warpPoints);
  warpRef.current = warpPoints;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, CAM_DISTANCE * 4);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 1);
    renderer.localClippingEnabled = true; // seg 크레파스 색칠(clip reveal)용 — 랜딩과 같다
    mount.appendChild(renderer.domElement);
    const warpPass = createWarpPass(renderer);

    // 조명도 랜딩과 같은 값이라 재질이 같은 색으로 보인다.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.PointLight(0x00c6ff, 80, 100);
    key.position.set(8, 14, 10);
    scene.add(key);

    const fitGroup = new THREE.Group();
    scene.add(fitGroup);
    const story = buildStory();
    fitGroup.add(story.group);

    // 정렬용 정육면체 와이어 — 실물 세 면의 모서리를 여기에 맞춘다.
    // 시점 쪽 꼭짓점에 붙은 3모서리는 뺀다(`cubeWirePositions`) — 육각형 안쪽을 가로질러
    // 콘텐츠 위에 겹치기만 한다. 카메라 방향은 BASE_YAW 고정이라 한 번만 잡으면 된다.
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(
        cubeWirePositions(
          CUBE_POINTS,
          projectorCameraPosition(BASE_YAW, {
            yawDeg: 0,
            elevDeg: ISO_ELEV_DEG,
            distance: CAM_DISTANCE,
          }).map((v, i) => v + [CUBE_CENTER.x, CUBE_CENTER.y, CUBE_CENTER.z][i]) as [
            number,
            number,
            number,
          ],
        ),
        3,
      ),
    );
    const cubeWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2 }),
    );
    scene.add(cubeWire);

    // ?debug=fit — 단계별 맞춤값 측정. 텍스처·바이너리가 다 올라온 뒤에 불러야 한다.
    const measure = (): FitRow[] => {
      const keep = { s: fitGroup.scale.x, p: fitGroup.position.clone(), r: fitGroup.rotation.y };
      fitGroup.scale.setScalar(1);
      fitGroup.position.set(0, 0, 0);
      fitGroup.rotation.y = 0; // 회전은 measureStage 가 해석적으로 훑는다
      const rows: FitRow[] = [];
      for (let i = 0; i < STEP_COUNT; i++) {
        const row = measureStage(story.group, i, story.update);
        if (!row) continue;
        // 같은 축 정렬이 90° 주기로 네 가지다. 첫 단계는 정면에 가장 가까운 것을, 다음부터는
        // 직전 단계에 가장 가까운 것을 고른다 — 축은 중심선에 얹히고 보간도 한 바퀴 안 돈다.
        const prev = rows.length ? rows[rows.length - 1].yawDeg : CONTENT_YAW_DEG;
        row.yawDeg += Math.round((prev - row.yawDeg) / 90) * 90;
        rows.push(row);
      }
      fitGroup.scale.setScalar(keep.s);
      fitGroup.position.copy(keep.p);
      fitGroup.rotation.y = keep.r;
      return rows;
    };
    // ?debug=fit — 정렬 확인용. 월드 한 점이 출력 박스의 어디에 찍히는지(NDC) 돌려준다.
    // 정육면체의 수직 먼 모서리가 x=0(가이드 중앙 빨간선), 위아래 꼭짓점이 y=±0.9
    // (안전영역)에 오는지를 눈대중이 아니라 숫자로 확인할 수 있다.
    const project = (p: [number, number, number]): [number, number] => {
      const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
      return [v.x, v.y];
    };
    let measureTimer = 0;
    if (debugRef.current) {
      (window as unknown as { __pipelineProject?: typeof project }).__pipelineProject = project;
      (window as unknown as { __measurePipelineFit?: () => FitRow[] }).__measurePipelineFit =
        measure;
      measureTimer = window.setTimeout(() => {
        const rows = measure();
        (window as unknown as { __pipelineFit?: FitRow[] }).__pipelineFit = rows;
        console.log("[pipeline fit]", JSON.stringify(rows));
      }, 6000);
    }

    let disp = tRef.current;
    let vw = 0;
    let vh = 0;
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const p = projRef.current;

      // 박스 크기는 비율 프리셋·창 크기에 따라 바뀐다 — 매 프레임 확인한다(리스너 없이).
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w < 2 || h < 2) return;
      if (w !== vw || h !== vh) {
        vw = w;
        vh = h;
        renderer.setSize(w, h);
        // 렌더타깃은 드로잉 버퍼 크기 — setPixelRatio 가 곱해 둔 값을 따라간다.
        warpPass.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
        camera.left = -w / 2;
        camera.right = w / 2;
        camera.top = h / 2;
        camera.bottom = -h / 2;
        camera.updateProjectionMatrix();
      }

      disp += (tRef.current - disp) * INERTIA;
      story.update(disp);
      const fit = fitForT(disp);
      fitGroup.scale.setScalar(fit.scale);
      fitGroup.rotation.y = (fit.yawDeg * Math.PI) / 180;
      fitGroup.position.set(fit.offset[0], fit.offset[1], fit.offset[2]);

      // 고정 아이소 카메라 — 매 프레임 다시 써서 어떤 관성도 끼어들지 못하게 한다.
      const pos = projectorCameraPosition(BASE_YAW, {
        yawDeg: p.yawDeg,
        elevDeg: p.elevDeg,
        distance: CAM_DISTANCE,
      });
      camera.position.set(pos[0] + CUBE_CENTER.x, pos[1] + CUBE_CENTER.y, pos[2] + CUBE_CENTER.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(CUBE_CENTER);
      const want =
        fitZoomForPoints(
          CUBE_POINTS,
          { yawDeg: BASE_YAW + p.yawDeg, elevDeg: p.elevDeg },
          w / h,
          h,
        ) * p.zoom;
      if (camera.zoom !== want) {
        camera.zoom = want;
        camera.updateProjectionMatrix();
      }

      cubeWire.visible = p.guides;
      onDispRef.current?.(disp);
      const dst = warpRef.current;
      if (dst) {
        const src = FAR_FACES.map((f) => worldQuadToNdc(f, camera)) as [
          WarpQuad,
          WarpQuad,
          WarpQuad,
        ];
        warpPass.render(scene, camera, src, dst);
      } else {
        renderer.render(scene, camera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      if (measureTimer) window.clearTimeout(measureTimer);
      story.dispose();
      cubeWire.geometry.dispose();
      (cubeWire.material as THREE.Material).dispose();
      warpPass.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 bg-black" />;
}
