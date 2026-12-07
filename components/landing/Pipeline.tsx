"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { buildRoomParts, type RoomParts } from "@/lib/landing/roomScene";
import { buildStory } from "@/lib/landing/pipelineStory";
import { CAMERA_PRESETS, STEP_COUNT, TIMELINE_MAX, lerp, stepFromT, stageFocus, stageRange } from "@/lib/landing/scroll";
import { STEPS } from "@/lib/landing/steps";

/** 스텝별 미리보기 이미지(public/pipeline/step*.png, room6 — 라벨 없이 재생성). */
const STEP_IMAGES: (string | null)[] = [
  "/pipeline/step0.png", // 0 사진 여러 장 넣기
  "/pipeline/step1.png", // 1 요소 구분(seg)
  "/pipeline/step2.png", // 2 거리(depth)
  "/pipeline/step3.png", // 3 한 공간으로 합치기(멀티뷰)
  "/pipeline/step4.png", // 4 위에서 내려다보기
  "/pipeline/step5.png", // 5 벽의 선 찾기
  "/pipeline/step6.png", // 6 겹치는 벽선 합치기
  "/pipeline/step7.png", // 7 방 평면도 완성
  "/pipeline/step8.png", // 8 실제 크기 3D 방
  "/pipeline/step9.png", // 9 방의 모서리 짚기
];

/** 스텝당 스크롤 길이(vh). 길수록 각 단계·hold 를 더 오래 본다. */
const STEP_VH = 278;

/** 카메라를 스테이지 프리셋 사이로 연속 보간(스크럽). 스테이지 진입→다음 스테이지로 f 만큼. */
function scrubCamera(t: number, camera: THREE.PerspectiveCamera, look: THREE.Vector3) {
  const { i, f } = stageRange(t);
  const j = Math.min(STEP_COUNT - 1, i + 1);
  const e = f * f * (3 - 2 * f); // smoothstep
  const a = CAMERA_PRESETS[i];
  const b = CAMERA_PRESETS[j];
  camera.position.set(lerp(a.pos[0], b.pos[0], e), lerp(a.pos[1], b.pos[1], e), lerp(a.pos[2], b.pos[2], e));
  look.set(lerp(a.look[0], b.look[0], e), lerp(a.look[1], b.look[1], e), lerp(a.look[2], b.look[2], e));
}

export function Pipeline() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mount = canvasWrapRef.current;
    const section = sectionRef.current;
    if (!mount || !section) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 1000);
    const look = new THREE.Vector3(0, 3, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true; // seg 크레파스 색칠(clip reveal)용
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.PointLight(0x00c6ff, 80, 100);
    key.position.set(8, 14, 10);
    scene.add(key);

    const parts = buildRoomParts();
    parts.all.forEach((o) => (o.visible = true)); // 가시성은 매 프레임 opacity 로 제어
    parts.all.forEach((o) => scene.add(o));

    // 스테이지 0~3 이미지 연출(입력→seg→depth→박스). t≳3.5 에서 point map 으로 핸드오프.
    const story = buildStory();
    scene.add(story.group);


    // 스크럽으로 페이드하려면 모든 재질이 transparent 여야 한다.
    const wallMat = parts.wallPoints.material as THREE.PointsMaterial;
    const furnMat = parts.furniture.material as THREE.PointsMaterial;
    const fragMat = parts.fragLines.material as THREE.LineBasicMaterial;
    const solidMat = parts.solidLines.material as THREE.LineBasicMaterial;
    const fpMat = parts.footprintFill.material as THREE.MeshBasicMaterial;
    const exMat = parts.extrudeMesh.material as THREE.MeshPhysicalMaterial;
    const wireMat = (parts.extrudeMesh.children[0] as THREE.LineSegments).material as THREE.LineBasicMaterial;
    const planeMat = (parts.inputPlanes.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
    const cornerMats = parts.corners.children.map((c) => (c as THREE.Mesh).material as THREE.MeshBasicMaterial);
    [wallMat, fragMat, solidMat, wireMat, ...cornerMats].forEach((m) => (m.transparent = true));

    // t 에 따라 각 파트의 opacity/가시성/변형을 연속으로 갱신한다.
    function updateScrub(t: number) {
      const c01 = (x: number) => Math.min(1, Math.max(0, x));

      // 0 INPUT · 1 SEG · 2 DEPTH · 3 MULTIVIEW(진입) — 이미지 연출(story)이 담당
      story.update(t);
      parts.inputPlanes.visible = false; // roomScene 와이어 평면 미사용(이미지로 대체)
      planeMat.opacity = 0;

      const bell = (c: number, w: number) => c01(1 - Math.abs(t - c) / w);

      // 3 MULTIVIEW · 4 GRAVITY — 점맵/정사영은 story(mv 점맵)가 담당. roomScene 점맵은 미사용.
      parts.pointCloud.visible = false;
      parts.wallPoints.visible = false;
      wallMat.opacity = 0;
      parts.furniture.visible = false;
      furnMat.opacity = 0;

      // 5 WALL LINE — story 가 experiment 검출 벽선을 직선으로 그림. roomScene 파편선 미사용.
      parts.fragLines.visible = false;
      fragMat.opacity = 0;

      // 6 MERGE · 7 CLOSURE — story 가 experiment 병합 벽선·footprint 를 그림. roomScene 미사용.
      parts.solidLines.visible = false;
      solidMat.opacity = 0;
      parts.footprintFill.visible = false;
      fpMat.opacity = 0;

      // 8 EXTRUDE · 9 CORNERS — story 가 experiment footprint 를 압출한 3D 방을 그림. roomScene 미사용.
      parts.extrudeMesh.visible = false;
      exMat.opacity = 0;
      wireMat.opacity = 0;
      parts.corners.visible = false;
      cornerMats.forEach((m) => (m.opacity = 0));
    }

    // ScrollTrigger 는 진행도만 기록. 실제 렌더 값은 rAF 에서 관성 보간해 애플식 스크럽을 만든다.
    const progress = { target: 0 };
    const trigger = ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => (progress.target = self.progress),
    });
    requestAnimationFrame(() => ScrollTrigger.refresh());

    let disp = 0;
    let lastStep = -1;
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      disp += (progress.target - disp) * 0.12; // 관성(스무딩)
      const t = disp * TIMELINE_MAX;
      scrubCamera(t, camera, look);
      updateScrub(t);

      // 좌측 상단 단계 제목: 비균등 스테이지 경계 기준, 중앙에서 또렷
      const nearest = stepFromT(t);
      const focus = stageFocus(t);
      if (headlineRef.current) {
        headlineRef.current.style.opacity = String(focus);
        headlineRef.current.style.transform = `translateX(${(1 - focus) * -30}px)`;
      }
      // MET-A-ROUND 워드마크가 진행도만큼 시안으로 차오른다.
      if (barRef.current) barRef.current.style.width = `${disp * 100}%`;
      if (nearest !== lastStep) {
        lastStep = nearest;
        setStep(nearest);
      }

      camera.lookAt(look);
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
      window.removeEventListener("resize", onResize);
      trigger.kill();
      story.dispose();
      parts.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  const cur = STEPS[step];

  return (
    <section id="pipeline" ref={sectionRef} className="relative" style={{ height: `${STEP_COUNT * STEP_VH}vh` }}>
      {/* 스크롤 동안 화면에 고정되는 3D 스테이지 */}
      <div className="sticky top-0 flex h-screen w-full items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#ffffff,#EAF0FB_72%)]">
        <div
          ref={canvasWrapRef}
          className="absolute inset-0"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
        />

        {/* 좌측 상단 단계 제목 (JS 로 opacity/translate 제어) */}
        <div
          ref={headlineRef}
          className="pointer-events-none absolute left-6 top-24 z-20 max-w-sm text-left will-change-[transform,opacity] sm:left-12 sm:top-28"
        >
          <span className="tech-tag mb-3 inline-block">
            STEP {cur.no} · {cur.tag}
          </span>
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-[#0B1220] sm:text-4xl">
            {cur.title}
          </h2>
        </div>

        {/* 우측 호버 상세 설명 — 등장/사라짐 모두 모션 */}
        <div
          className={[
            "pointer-events-none absolute right-6 top-1/2 z-20 w-[min(85vw,360px)] -translate-y-1/2 transition-all duration-500 ease-out sm:right-12",
            hover ? "translate-x-0 scale-100 opacity-100 blur-0" : "translate-x-8 scale-95 opacity-0 blur-[2px]",
          ].join(" ")}
        >
          <div className="glass-morph active overflow-hidden">
            {STEP_IMAGES[step] && (
              <img
                src={STEP_IMAGES[step]!}
                alt={cur.title}
                className="block w-full"
              />
            )}
            <p className="p-6 text-sm leading-relaxed text-[#4A5568]">{cur.body}</p>
          </div>
        </div>

        {/* 하단 프로그레스 — MET-A-ROUND 워드마크가 시안으로 차오른다 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-10 z-10 flex justify-center">
          <div className="relative select-none font-mono text-lg font-extrabold tracking-[0.4em] sm:text-2xl">
            <span className="text-[#1428A0]/15">MET-A-ROUND</span>
            <span
              ref={barRef}
              className="absolute inset-y-0 left-0 overflow-hidden whitespace-nowrap text-[#00C6FF]"
              style={{ width: "0%" }}
            >
              MET-A-ROUND
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
