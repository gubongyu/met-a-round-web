"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import gsap from "gsap";
import { buildHero } from "@/lib/landing/heroScene";

/** 히어로 배경 three.js. 가운데 뚫린 도형들이 구름처럼 떠다니고,
 *  개별 도형에 마우스를 올리면 그 도형만 2D→3D 로 기운다. */
export function HeroCanvas() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(0, 0, 11);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    // 삼성 가전 광택을 위한 부드러운 실내 환경 반사.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    scene.add(new THREE.HemisphereLight(0xffffff, 0xe4e8f0, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(5, 6, 8);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff4ec, 0.5);
    fill.position.set(-6, -2, 4);
    scene.add(fill);

    const hero = buildHero();
    scene.add(hero.group);

    // 마우스 위치 기반 레이캐스트로 호버된 도형만 3D 로.
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const parallax = { x: 0, y: 0 };
    let hovered = -1;

    const setHover = (index: number) => {
      if (index === hovered) return;
      hovered = index;
      hero.shapes.forEach((s, i) => {
        gsap.to(s.morph, { p: i === index ? 1 : 0, duration: 0.7, ease: "power3.out" });
      });
    };

    const onMove = (e: MouseEvent) => {
      const r = mount.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      ndc.set(px * 2 - 1, -(py * 2 - 1));
      gsap.to(parallax, { x: (px - 0.5) * 1.2, y: -(py - 0.5) * 0.8, duration: 0.8 });
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(hero.meshes, false);
      setHover(hit.length ? (hit[0].object.userData.index as number) : -1);
    };
    const onLeave = () => {
      setHover(-1);
      gsap.to(parallax, { x: 0, y: 0, duration: 0.8 });
    };
    mount.addEventListener("mousemove", onMove);
    mount.addEventListener("mouseleave", onLeave);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      hero.tick(t);
      hero.group.position.x = parallax.x;
      hero.group.position.y = parallax.y;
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
      mount.removeEventListener("mousemove", onMove);
      mount.removeEventListener("mouseleave", onLeave);
      hero.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0" />;
}
