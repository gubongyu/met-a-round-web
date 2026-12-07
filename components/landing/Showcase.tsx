"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildShowcaseRoom, type ShowcaseRoom, type ShowLayers } from "@/lib/landing/showcaseRoom";

export function Showcase() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<ShowLayers>({ points: false, footprint: false, wireframe: false, furnished: true });
  const roomRef = useRef<ShowcaseRoom | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 1000);
    const target = new THREE.Vector3(0, 4, 0);
    let theta = 0.7;
    let phi = 1.15;
    let radius = 20;
    const apply = () => {
      camera.position.set(
        target.x + radius * Math.sin(phi) * Math.sin(theta),
        target.y + radius * Math.cos(phi),
        target.z + radius * Math.sin(phi) * Math.cos(theta),
      );
      camera.lookAt(target);
    };

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.PointLight(0xffffff, 120, 200);
    key.position.set(6, 16, 10);
    scene.add(key);
    const fill = new THREE.PointLight(0x00c6ff, 40, 120);
    fill.position.set(-10, 8, -6);
    scene.add(fill);

    let disposed = false;
    buildShowcaseRoom("/pipeline/story5")
      .then((room) => {
        if (disposed) {
          room.dispose();
          return;
        }
        scene.add(room.group);
        roomRef.current = room;
        room.setLayers({ points: false, footprint: false, wireframe: false, furnished: true });
      })
      .catch(() => {});
    apply();

    let dragging = false;
    let lx = 0;
    let ly = 0;
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onUp = () => (dragging = false);
    const onMoveP = (e: PointerEvent) => {
      if (!dragging) return;
      theta -= (e.clientX - lx) * 0.006;
      phi = Math.min(2.6, Math.max(0.3, phi - (e.clientY - ly) * 0.006));
      lx = e.clientX;
      ly = e.clientY;
      apply();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      radius = Math.min(40, Math.max(8, radius + e.deltaY * 0.02));
      apply();
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointermove", onMoveP);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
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
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointermove", onMoveP);
      dom.removeEventListener("wheel", onWheel);
      roomRef.current?.dispose();
      renderer.dispose();
      if (dom.parentNode === mount) mount.removeChild(dom);
    };
  }, []);

  useEffect(() => {
    roomRef.current?.setLayers(layers);
  }, [layers]);

  const LABELS: Record<keyof ShowLayers, string> = {
    points: "점군 (Point Cloud)",
    footprint: "바닥 윤곽 (Footprint)",
    wireframe: "3D 와이어프레임",
    furnished: "가구 배치",
  };

  return (
    <section className="mx-auto max-w-6xl px-6 py-24 text-center sm:px-10">
      <div className="mb-3 font-mono text-xs font-semibold tracking-[0.08em] text-[#1428A0]">SHOWCASE</div>
      <h2 className="mb-3 text-3xl font-extrabold text-[#0B1220]">직접 돌려 보세요</h2>
      <p className="mb-10 text-[15px] leading-relaxed text-[#5F6B7A]">
        실제 회의실을 사진만으로 복원한 결과입니다.
        <br />
        드래그로 돌리고, 레이어를 켜고 끄며 어떻게 이어졌는지 확인해 보세요.
      </p>
      <div className="relative mx-auto h-[70vh] max-w-5xl overflow-hidden rounded-3xl border border-[rgba(20,40,160,0.12)] bg-[radial-gradient(ellipse_at_50%_40%,#ffffff,#EAF0FB_70%)]">
        <div ref={mountRef} className="h-full w-full" />
        <div className="absolute right-6 top-6 min-w-[180px] rounded-2xl border border-[rgba(20,40,160,0.12)] bg-white/80 p-4 text-left backdrop-blur-md">
          <div className="mb-3 font-mono text-[11px] font-bold tracking-[0.06em] text-[#8A94A6]">LAYERS</div>
          {(["points", "footprint", "wireframe", "furnished"] as const).map((k) => (
            <label key={k} className="mb-2.5 flex cursor-pointer items-center gap-2.5 text-[13.5px] text-[#0B1220]">
              <input
                type="checkbox"
                checked={layers[k]}
                onChange={() => setLayers((s) => ({ ...s, [k]: !s[k] }))}
                className="h-4 w-4 accent-[#00C6FF]"
              />
              {LABELS[k]}
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
