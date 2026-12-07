"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { snapToPerimeter, type Wall } from "@/lib/landing/perimeter";

/** 강점섹션3 "가구 배치 시뮬레이션" — 밝은 배경이 서서히 드러나고, room6 빈 와이어프레임이 먼저 등장,
 *  이어서 삼성 가전(GLB, 실측 정규화)이 뜬다. 가전을 클릭하면 지정 배치 위치가 하이라이트되고,
 *  드래그해 그 자리에 놓으면 스냅되어 고정된다. */

// 4×4 m 방. file 에 mm 치수(WxHxD)가 들어 있고, 처음 제안하는 자리는 벽(wall)+벽을 따라가는 비율(t).
// t 는 -1(벽의 한쪽 끝) ~ +1(반대쪽 끝).
const ROOM_SIZE = 4; // 방 한 변(m) — 정육면체
const MARGIN = 0.06; // 벽에서 띄우는 여유(m)
const FURNITURE: Array<{ file: string; label: string; wall: Wall; t: number }> = [
  { file: "samsung_fridge_912x1853x683.glb", label: "냉장고", wall: "back", t: -0.6 },
  { file: "samsung_washer_686x984x875_hires_v2.glb", label: "세탁기", wall: "back", t: 0.1 },
  { file: "samsung_ac_363x1883x294.glb", label: "에어컨", wall: "right", t: -0.5 },
  { file: "samsung_standbyme_716x1106x550base.glb", label: "Standby ME", wall: "left", t: 0.1 },
  { file: "samsung_microwave_489x275x381_v2.glb", label: "전자레인지", wall: "front", t: 0.55 },
];
const dimsOf = (file: string): [number, number, number] => {
  const m = file.match(/_(\d+)x(\d+)x(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [600, 600, 600];
};

function sizeSprite(label: string, dims: [number, number, number]): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 88;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(6,26,45,0.9)";
  ctx.beginPath();
  ctx.roundRect(4, 4, 312, 80, 16);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#eaf6ff";
  ctx.font = 'bold 30px "Pretendard", ui-sans-serif, sans-serif';
  ctx.fillText(label, 160, 34);
  ctx.fillStyle = "#5ff3ff";
  ctx.font = '600 22px "Pretendard", ui-monospace, monospace';
  const cm = dims.map((d) => Math.round(d / 10));
  ctx.fillText(`${cm[0]}×${cm[1]}×${cm[2]} cm`, 160, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(1.4, 0.385, 1);
  return sp;
}

type Holder = {
  i: number;
  model: THREE.Group;
  pivot: THREE.Group;
  ih: number;
  iw: number;
  id: number;
  target: THREE.Vector3;
  targetRot: number;
  stage: THREE.Vector3;
  highlight: THREE.Group;
  hlMat: THREE.MeshBasicMaterial;
  placed: boolean;
  spin: number;
  phase: number;
};

export function FurnitureShowcaseSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const inner = innerRef.current;
    const mount = mountRef.current;
    if (!section || !inner || !mount) return;
    const ss = (v: number) => {
      const c = Math.min(1, Math.max(0, v));
      return c * c * (3 - 2 * c);
    };

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 200);
    camera.position.set(6, 5, 11);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    const dom = renderer.domElement;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(6, 12, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8ec5ff, 0.7);
    rim.position.set(-8, 5, -6);
    scene.add(rim);

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    const disposables: Array<{ dispose: () => void }> = [];
    const holders: Holder[] = [];
    // 방은 4×4×4 m 정육면체 — 바닥 그리드가 와이어프레임과 정확히 같은 범위를 덮는다.
    const hM = ROOM_SIZE;
    const halfW = ROOM_SIZE / 2;
    const halfD = ROOM_SIZE / 2;
    const floorY = -hM / 2;
    let roomEdgeMat: THREE.LineBasicMaterial | null = null;
    let gridMat: THREE.Material | null = null;

    const state = { p: 0, appear: 0 }; // appear: 가전 등장(0~1)

    // 빈 방 와이어프레임 — 4×4×4 박스의 모서리
    {
      const geo = new THREE.BoxGeometry(ROOM_SIZE, hM, ROOM_SIZE);
      const edges = new THREE.EdgesGeometry(geo);
      geo.dispose();
      disposables.push(edges);
      roomEdgeMat = new THREE.LineBasicMaterial({ color: 0x1466ff, transparent: true, opacity: 0 });
      disposables.push(roomEdgeMat);
      roomGroup.add(new THREE.LineSegments(edges, roomEdgeMat));

      // 바닥 그리드 — 같은 4×4 바닥에 딱 맞춘다(구조 밖으로 안 나간다).
      const gpos: number[] = [];
      const cell = ROOM_SIZE / 8;
      const gline = (x1: number, z1: number, x2: number, z2: number) => gpos.push(x1, 0, z1, x2, 0, z2);
      for (let x = -halfW; x <= halfW + 1e-6; x += cell) gline(x, -halfD, x, halfD);
      for (let z = -halfD; z <= halfD + 1e-6; z += cell) gline(-halfW, z, halfW, z);
      const ggeo = new THREE.BufferGeometry();
      ggeo.setAttribute("position", new THREE.Float32BufferAttribute(gpos, 3));
      disposables.push(ggeo);
      gridMat = new THREE.LineBasicMaterial({ color: 0x1466ff, transparent: true, opacity: 0 });
      disposables.push(gridMat);
      const grid = new THREE.LineSegments(ggeo, gridMat);
      grid.position.y = floorY + 0.01;
      roomGroup.add(grid);

      const maxd = Math.max(halfW, halfD);
      // 방(4×4×4)과 둘레를 도는 가전이 한 화면에 다 들어오도록 줌아웃.
      camera.position.set(maxd * 2.1, maxd * 1.75, maxd * 5.3);
      camera.lookAt(0, maxd * 0.15, 0);
      // 캔버스 스프라이트에 한글이 □ 로 찍히지 않도록 폰트를 먼저 굽는다.
      const ready = document.fonts
        ? Promise.all([
            document.fonts.load('bold 30px "Pretendard"'),
            document.fonts.load('600 22px "Pretendard"'),
          ]).catch(() => undefined)
        : Promise.resolve(undefined);
      ready.then(() => loadFurniture());
    }

    const Rr = () => Math.max(halfW, halfD) + 1.4;

    function loadFurniture() {
      const loader = new GLTFLoader();
      FURNITURE.forEach((f, i) => {
        loader.load(`/furniture/${f.file}`, (gltf) => {
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const dims = dimsOf(f.file);
          const s = size.y > 1e-4 ? dims[1] / 1000 / size.y : 1;
          model.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) {
              const mm = mesh.material as THREE.MeshStandardMaterial;
              if (mm && "envMapIntensity" in mm) mm.envMapIntensity = 1.15;
            }
          });
          const ih = dims[1] / 1000;
          const iw = dims[0] / 1000;
          const id = dims[2] / 1000;
          // 래퍼로 중심 정렬 후 스케일 → 하단이 y0 에 오도록 리프트
          const wrap = new THREE.Group();
          model.position.sub(center);
          wrap.add(model);
          wrap.scale.setScalar(s);
          wrap.position.y = ih / 2;
          wrap.userData.hi = i;
          const pivot = new THREE.Group();
          pivot.add(wrap);
          const sprite = sizeSprite(f.label, dims);
          sprite.position.y = ih + 0.45;
          pivot.add(sprite);

          // 처음 제안하는 자리 — 지정한 벽 위 t 지점. snapToPerimeter 가 벽 여유·회전까지 정한다.
          const seedX = f.wall === "back" || f.wall === "front" ? f.t * halfW : f.wall === "left" ? -halfW : halfW;
          const seedZ = f.wall === "left" || f.wall === "right" ? f.t * halfD : f.wall === "back" ? -halfD : halfD;
          const spot = snapToPerimeter(seedX, seedZ, halfW, halfD, iw, id, MARGIN);
          const target = new THREE.Vector3(spot.x, floorY, spot.z);
          const targetRot = spot.rotationY;
          const ang = (i / FURNITURE.length) * Math.PI * 2;
          const stage = new THREE.Vector3(Math.cos(ang) * Rr(), floorY + 0.35 + (i % 3) * 0.28, Math.sin(ang) * Rr());
          pivot.position.copy(stage);

          // 배치 위치 하이라이트(바닥 사각형 + 외곽)
          const hlGroup = new THREE.Group();
          const hlMat = new THREE.MeshBasicMaterial({ color: 0x22e0ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(iw, id), hlMat);
          plane.rotation.x = -Math.PI / 2;
          const ring = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(iw, ih, id)),
            new THREE.LineBasicMaterial({ color: 0x22e0ff, transparent: true, opacity: 0, depthWrite: false }),
          );
          ring.position.y = ih / 2;
          hlGroup.add(plane, ring);
          hlGroup.position.set(target.x, floorY + 0.02, target.z);
          hlGroup.rotation.y = targetRot;
          hlGroup.visible = false;
          scene.add(hlGroup);

          scene.add(pivot);
          holders.push({ i, model: wrap, pivot, ih, iw, id, target, targetRot, stage, highlight: hlGroup, hlMat, placed: false, spin: 0.25 + (i % 2) * 0.15, phase: i * 1.3 });
        });
      });
    }

    // ── 인터랙션: 클릭→하이라이트, 드래그→스냅 ──
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    let sel: Holder | null = null;
    let dragging: Holder | null = null;
    const setNdc = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    };
    const findHolder = (o: THREE.Object3D | null): Holder | null => {
      let cur: THREE.Object3D | null = o;
      while (cur && cur.userData.hi === undefined) cur = cur.parent;
      return cur ? holders.find((h) => h.i === cur!.userData.hi && !h.placed) ?? null : null;
    };
    const floorPlane = () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
    const onDown = (e: PointerEvent) => {
      if (state.appear < 0.9) return;
      setNdc(e);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(holders.filter((h) => !h.placed).map((h) => h.model), true);
      const h = hits.length ? findHolder(hits[0].object) : null;
      if (h) {
        sel = h;
        dragging = h;
        dom.setPointerCapture(e.pointerId);
        dom.style.cursor = "grabbing";
        if (hintRef.current) hintRef.current.style.opacity = "0";
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) {
        if (state.appear >= 0.9) {
          setNdc(e);
          ray.setFromCamera(ndc, camera);
          dom.style.cursor = ray.intersectObjects(holders.filter((h) => !h.placed).map((h) => h.model), true).length ? "grab" : "default";
        }
        return;
      }
      setNdc(e);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(floorPlane(), hit)) {
        // 가장 가까운 벽에 붙이고 방 안쪽을 보게 — 어느 벽에든 놓을 수 있다.
        const spot = snapToPerimeter(hit.x, hit.z, halfW, halfD, dragging.iw, dragging.id, MARGIN);
        dragging.target.set(spot.x, floorY, spot.z);
        dragging.targetRot = spot.rotationY;
        dragging.pivot.position.set(spot.x, floorY, spot.z);
        dragging.pivot.rotation.y = spot.rotationY;
        dragging.highlight.position.set(spot.x, floorY + 0.02, spot.z);
        dragging.highlight.rotation.y = spot.rotationY;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragging) {
        // 드래그 중 이미 벽에 붙어 있다 — 놓으면 그 자리에 고정된다.
        dragging.pivot.position.copy(dragging.target);
        dragging.pivot.rotation.y = dragging.targetRot;
        dragging.model.rotation.y = 0; // 회전은 pivot 이 갖고, 모델은 정면(+z)을 유지
        dragging.placed = true;
        sel = null;
        dom.releasePointerCapture?.(e.pointerId);
        dom.style.cursor = "default";
        dragging = null;
      }
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);

    // ── 스크롤: 배경 리빌 → 와이어프레임 → 가전 등장 → 종료 ──
    const onScroll = () => {
      const total = section.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;
      state.p = p;
      const bg = ss(p / 0.12);
      const room = ss((p - 0.1) / 0.16);
      state.appear = ss((p - 0.3) / 0.22);
      const ex = ss((p - 0.9) / 0.1);
      if (bgRef.current) bgRef.current.style.opacity = String(bg * (1 - ex));
      mount.style.opacity = String(room * (1 - ex));
      if (roomEdgeMat) roomEdgeMat.opacity = 0.95 * room;
      if (gridMat) gridMat.opacity = 0.4 * room;
      roomGroup.scale.setScalar(0.92 + room * 0.08);
      if (textRef.current) {
        textRef.current.style.opacity = String(bg * (1 - ex));
        textRef.current.style.transform = `translateY(${-ex * 12}vh)`;
      }
      if (hintRef.current) hintRef.current.style.opacity = String(state.appear > 0.95 && !holders.every((h) => h.placed) ? 0.9 * (1 - ex) : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      for (const h of holders) {
        const ap = ss(Math.min(1, Math.max(0, (state.appear - h.i * 0.06) / 0.4)));
        if (!h.placed) {
          h.pivot.scale.setScalar(ap);
          if (h !== dragging && h.pivot.position.distanceToSquared(h.stage) < 0.01) {
            h.pivot.position.y = h.stage.y + Math.sin(t * 1.1 + h.phase) * 0.12;
          }
          h.model.rotation.y = h !== dragging ? t * h.spin : h.model.rotation.y;
        } else {
          h.pivot.scale.setScalar(1);
        }
        // 하이라이트 표시/펄스
        const show = h.placed || h === sel;
        h.highlight.visible = show && state.appear > 0.5;
        const pulse = 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(t * 3));
        const col = h.placed ? 0x2ce6a6 : 0x22e0ff;
        h.hlMat.color.setHex(col);
        h.hlMat.opacity = h.placed ? 0.4 : pulse;
        const ringMat = (h.highlight.children[1] as THREE.LineSegments).material as THREE.LineBasicMaterial;
        ringMat.color.setHex(col);
        ringMat.opacity = h.placed ? 0.9 : 0.4 + 0.4 * (0.5 + 0.5 * Math.sin(t * 3));
      }
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mm = mesh.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
        else if (mm) mm.dispose();
      });
      disposables.forEach((d) => d.dispose());
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (dom.parentNode === mount) mount.removeChild(dom);
    };
  }, []);

  return (
    <section ref={sectionRef} className="relative" style={{ height: "600vh" }}>
      <div ref={innerRef} className="sticky top-0 h-screen overflow-hidden bg-[#eaf3ff]">
        {/* 밝은 푸른 배경 — 스크롤로 리빌 */}
        <div
          ref={bgRef}
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_38%,#f2f8ff,#c3ddf9_55%,#9cc3f0)]"
          style={{ opacity: 0 }}
        />
        <div ref={mountRef} className="absolute inset-0 touch-none" style={{ opacity: 0 }} />
        <div
          ref={textRef}
          className="pointer-events-none absolute inset-x-0 top-[10vh] z-10 px-6 text-center will-change-[opacity,transform]"
          style={{ opacity: 0 }}
        >
          {/* 이모지는 머신 폰트에 따라 □ 로 깨져 인라인 SVG(소파)로 그린다 (의존성 없음) */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="mx-auto h-12 w-12 text-[#1428A0] sm:h-14 sm:w-14"
          >
            <path d="M4.5 11V8.2A2.2 2.2 0 0 1 6.7 6h10.6a2.2 2.2 0 0 1 2.2 2.2V11" />
            <path d="M4.5 11a2 2 0 0 0-2 2v3.3h19V13a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1.4H6.5V13a2 2 0 0 0-2-2Z" />
            <path d="M4.4 16.3V18M19.6 16.3V18" />
          </svg>
          <h2 className="mx-auto mt-4 max-w-3xl text-[clamp(30px,4.6vw,54px)] font-extrabold leading-[1.1] tracking-tight text-[#0B1220]">
            사기 전에, 놓아 봅니다
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[#3D4A5C]">
            실제 크기 그대로의 가전을 내 방에 놓아 보세요.
            <br />
            배치를 링크로 공유하면, 가족과 같은 화면을 보며 정할 수 있습니다.
          </p>
        </div>
        {/* 조작 힌트 */}
        <div
          ref={hintRef}
          className="pointer-events-none absolute inset-x-0 bottom-10 z-10 text-center font-mono text-xs font-semibold tracking-wider text-[#1428A0]"
          style={{ opacity: 0 }}
        >
          가전을 클릭 → 배치 위치가 표시됩니다
        </div>
      </div>
    </section>
  );
}
