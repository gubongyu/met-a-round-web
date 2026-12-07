"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildShowcaseRoom, type ShowcaseRoom } from "@/lib/landing/showcaseRoom";

// 실제 지도 타일(OpenStreetMap) — 서울 강남 일대
const Z = 15;
const X0 = 27946;
const Y0 = 12703;
const COLS = 7;
const ROWS = 6;
const TILES = Array.from({ length: COLS * ROWS }, (_, k) => {
  const c = k % COLS;
  const r = Math.floor(k / COLS);
  return { url: `https://tile.openstreetmap.org/${Z}/${X0 + (c - 3)}/${Y0 + (r - 3)}.png`, px: c * 256, py: r * 256 };
});

/** 강점섹션4 "부동산 · 집 구하기" — 지도가 천천히 드러나고, 매물 마커가 하나씩 뜬다.
 *  대표 마커가 클릭되면 매물 상세 카드가 뜨고, 카드 최상단에 텍스처·가구까지 완성된 라이브 3D 방이 있다. */

const MARKERS = [
  { x: 21, y: 33, price: "월 45", main: false },
  { x: 37, y: 60, price: "전세 1.9억", main: false },
  { x: 55, y: 42, price: "월 60", main: true },
  { x: 72, y: 63, price: "매매 3.2억", main: false },
  { x: 81, y: 30, price: "월 52", main: false },
  { x: 32, y: 76, price: "월 48", main: false },
];

export function RealEstateSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rippleRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);

  // 라이브 3D(텍스처·가구 완성 방)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const size = () => ({ w: mount.clientWidth || 360, h: mount.clientHeight || 200 });
    const s0 = size();
    renderer.setSize(s0.w, s0.h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    mount.appendChild(renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex; // PBR 반사 → 더 실제 같은 재질감
    scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe7f0, 0.9));
    const key = new THREE.DirectionalLight(0xfff6ec, 1.6);
    key.position.set(6, 14, 8);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd8f7, 0.6);
    fill.position.set(-9, 5, -6);
    scene.add(fill);

    let room: ShowcaseRoom | null = null;
    let cyc = 6;
    let disposed = false;
    buildShowcaseRoom()
      .then((r) => {
        if (disposed) {
          r.dispose();
          return;
        }
        room = r;
        r.setLayers({ points: false, footprint: false, wireframe: false, furnished: true });
        scene.add(r.group);
        const box = new THREE.Box3().setFromObject(r.group);
        const c = new THREE.Vector3();
        const sz = new THREE.Vector3();
        box.getCenter(c);
        box.getSize(sz);
        cyc = c.y;
        const rad = Math.max(sz.x, sz.z) * 1.5 + sz.y * 0.3;
        camera.position.set(rad * 0.7, c.y + sz.y * 0.45, rad);
        camera.lookAt(0, c.y, 0);
      })
      .catch(() => {});

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      if (room) room.group.rotation.y = clock.getElapsedTime() * 0.35;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      const s = size();
      camera.aspect = s.w / s.h;
      camera.updateProjectionMatrix();
      renderer.setSize(s.w, s.h);
    };
    window.addEventListener("resize", onResize);
    onResize();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      room?.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  // 스크롤 타임라인: 지도 리빌 → 마커 등장 → 대표 마커 클릭 → 상세 카드
  useEffect(() => {
    const section = sectionRef.current;
    const inner = innerRef.current;
    if (!section || !inner) return;
    const ss = (v: number) => {
      const c = Math.min(1, Math.max(0, v));
      return c * c * (3 - 2 * c);
    };
    let raf = 0;
    const update = () => {
      const total = section.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;
      const exit = ss((p - 0.88) / 0.12);

      const mapP = ss(p / 0.16) * (1 - exit);
      if (mapRef.current) {
        mapRef.current.style.opacity = String(mapP);
        mapRef.current.style.transform = `scale(${1.06 - ss(p / 0.16) * 0.06})`;
      }
      // 마커 하나씩(딜레이) — 모두 등장 완료(~0.5) 후 클릭
      markerRefs.current.forEach((el, i) => {
        if (!el) return;
        const mp = ss((p - 0.18 - i * 0.05) / 0.1);
        const isMain = MARKERS[i].main;
        const click = isMain ? ss((p - 0.54) / 0.07) : 0;
        const pop = 1 + click * 0.28 * (1 - ss((p - 0.61) / 0.05)); // 클릭 순간 튐
        el.style.opacity = String(mp * (1 - exit));
        el.style.transform = `translate(-50%,-100%) translateY(${(1 - mp) * -16}px) scale(${mp * pop})`;
        el.style.zIndex = isMain ? "6" : "5";
        el.setAttribute("data-active", isMain && click > 0.4 ? "1" : "0");
      });
      // 클릭 리플 — 마커 등장 후
      if (rippleRef.current) {
        const cp = ss((p - 0.54) / 0.09);
        rippleRef.current.style.opacity = String(cp < 1 ? cp * (1 - cp) * 4 : 0);
        rippleRef.current.style.transform = `translate(-50%,-50%) scale(${0.2 + cp * 2.6})`;
      }
      // 상세 카드 — 클릭 후
      const panelP = ss((p - 0.63) / 0.18) * (1 - exit);
      if (panelRef.current) {
        panelRef.current.style.opacity = String(panelP);
        panelRef.current.style.transform = `translateY(${(1 - panelP) * 26}px)`;
        panelRef.current.style.pointerEvents = panelP > 0.5 ? "auto" : "none";
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const mainIdx = MARKERS.findIndex((m) => m.main);

  return (
    <section ref={sectionRef} className="relative" style={{ height: "600vh" }}>
      <div ref={innerRef} className="sticky top-0 h-screen overflow-hidden bg-[#eef2f7]">
        {/* 실제 지도 타일(OpenStreetMap) — 천천히 드러남 */}
        <div ref={mapRef} className="absolute inset-0 will-change-[opacity,transform]" style={{ opacity: 0 }}>
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ width: COLS * 256, height: ROWS * 256 }}
          >
            {TILES.map((t) => (
              <img
                key={t.url}
                src={t.url}
                alt=""
                loading="lazy"
                className="absolute select-none"
                style={{ left: t.px, top: t.py, width: 256, height: 256 }}
              />
            ))}
          </div>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_58%_48%,transparent_38%,rgba(230,238,247,0.55))]" />
          <span className="absolute bottom-1 right-2 text-[9px] text-[#5F6B7A]/70">© OpenStreetMap</span>
        </div>

        {/* 클릭 리플 (대표 마커 위치) */}
        <div
          ref={rippleRef}
          className="pointer-events-none absolute z-[5] h-24 w-24 rounded-full border-2 border-[#1428A0]"
          style={{ left: `${MARKERS[mainIdx].x}%`, top: `${MARKERS[mainIdx].y}%`, opacity: 0 }}
        />

        {/* 매물 마커 */}
        {MARKERS.map((m, i) => (
          <button
            key={i}
            ref={(el) => {
              markerRefs.current[i] = el;
            }}
            className="group absolute z-[5] will-change-[opacity,transform] [transform:translate(-50%,-100%)]"
            style={{ left: `${m.x}%`, top: `${m.y}%`, opacity: 0 }}
          >
            <div
              className={[
                "flex items-center gap-1.5 rounded-full px-4 py-2 text-[16px] font-extrabold shadow-[0_8px_20px_-4px_rgba(20,40,160,0.45)] ring-1 ring-black/5 transition-colors",
                m.main
                  ? "bg-[#1428A0] text-white group-data-[active=1]:bg-[#00C6FF]"
                  : "bg-white text-[#1428A0]",
              ].join(" ")}
            >
              🏠 {m.price}
            </div>
            <div
              className={[
                "mx-auto h-3 w-3 rotate-45",
                m.main ? "bg-[#1428A0] group-data-[active=1]:bg-[#00C6FF]" : "bg-white",
              ].join(" ")}
              style={{ marginTop: "-2px" }}
            />
          </button>
        ))}

        {/* 제목 */}
        <div className="pointer-events-none absolute left-1/2 top-[6vh] z-10 -translate-x-1/2 px-6 text-center">
          <div className="text-4xl sm:text-5xl">🏠</div>
          <h2 className="mt-3 text-[clamp(28px,4.2vw,50px)] font-extrabold tracking-tight text-[#0B1220]">
            가보지 않은 집에, 함께 서 봅니다
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-[#4A5568]">
            지도에서 매물을 고르면 보정된 사진이 아니라 실측 3D 방이 열립니다.
            <br />
            서울의 자녀와 부산의 부모님이, 같은 방을 동시에 둘러봅니다.
          </p>
        </div>

        {/* 매물 상세 카드 — 최상단에 텍스처·가구 완성 라이브 3D */}
        <div
          ref={panelRef}
          className="absolute right-[4vw] top-1/2 z-20 max-h-[86vh] w-[min(92vw,440px)] -translate-y-1/2 overflow-y-auto rounded-2xl border border-[rgba(20,40,160,0.12)] bg-white/92 shadow-[0_28px_70px_-16px_rgba(20,40,160,0.4)] backdrop-blur-md will-change-[opacity,transform]"
          style={{ opacity: 0 }}
        >
          <div className="relative h-64 w-full bg-[radial-gradient(ellipse_at_50%_45%,#eaf3ff,#cfe0f5)]">
            <div ref={mountRef} className="absolute inset-0" />
            <span className="absolute left-3 top-3 rounded-full bg-[#0B1220]/75 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-[#7fe9ff]">
              3D 둘러보기 · 실측 재구성
            </span>
            <span className="absolute right-3 top-3 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-[#1428A0]">
              드래그로 360° 회전
            </span>
          </div>
          <div className="p-5 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-extrabold text-[#0B1220]">햇살 가득한 신축 원룸</h3>
                <p className="mt-0.5 text-[12.5px] text-[#8A94A6]">서울 강남구 역삼동 · 역삼역 도보 4분</p>
              </div>
              <span className="whitespace-nowrap rounded-lg bg-[#eef2fb] px-2 py-1 text-center font-mono text-[13px] font-extrabold leading-tight text-[#1428A0]">
                월세<br />60 / 1,000
              </span>
            </div>

            {/* 핵심 스펙 그리드 */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#f6f8fc] p-3 text-center">
              {[
                ["실사용 면적", "17.2㎡"],
                ["방/욕실", "1 / 1"],
                ["해당 층", "3 / 5층"],
                ["방향", "남향"],
                ["관리비", "7만원"],
                ["입주", "즉시"],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-[11px] text-[#8A94A6]">{k}</div>
                  <div className="text-[13px] font-bold text-[#0B1220]">{v}</div>
                </div>
              ))}
            </div>

            {/* 실측 치수 */}
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[rgba(20,40,160,0.1)] px-3 py-2">
              <span className="text-base">📐</span>
              <span className="text-[13px] font-semibold text-[#0B1220]">가로 4.0 × 세로 4.3 × 높이 2.6 m</span>
              <span className="ml-auto text-[11px] text-[#8A94A6]">Depth Pro 실측</span>
            </div>

            {/* 옵션 */}
            <div className="mt-3">
              <div className="mb-1.5 text-[12px] font-bold text-[#5F6B7A]">풀옵션</div>
              <div className="flex flex-wrap gap-1.5">
                {["냉장고", "세탁기", "에어컨", "인덕션", "붙박이장", "전자레인지"].map((t) => (
                  <span key={t} className="rounded-full bg-[#eef2fb] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#1428A0]">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <p className="mt-3 text-[12.5px] leading-relaxed text-[#5F6B7A]">
              채광이 좋은 남향 신축 원룸입니다. 사진이 아닌 실측 3D로 방 크기와 가구 배치를 직접 확인하고, 내 가구가
              들어맞는지 미리 가늠할 수 있습니다.
            </p>

            <div className="mt-4 flex gap-2">
              <button className="flex-1 rounded-full bg-[#1428A0] py-2.5 text-[14px] font-semibold text-white">
                3D로 둘러보기 →
              </button>
              <button className="rounded-full border border-[rgba(20,40,160,0.2)] px-4 py-2.5 text-[14px] font-semibold text-[#1428A0]">
                문의
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
