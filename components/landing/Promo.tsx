import { Reveal } from "@/components/landing/Reveal";
import { DeviceFreeSection } from "@/components/landing/DeviceFreeSection";
import { MetricScaleSection } from "@/components/landing/MetricScaleSection";
import { FurnitureShowcaseSection } from "@/components/landing/FurnitureShowcaseSection";
import { RealEstateSection } from "@/components/landing/RealEstateSection";
import { PromoHoneycomb } from "@/components/landing/PromoHoneycomb";
import { ThreeStepSection } from "@/components/landing/ThreeStepSection";

/** 파이프라인 위 사용자 혜택 홍보. 각 항목이 화면을 꽉 채우고 스크롤하면 하나씩 등장. */
export function Promo() {
  return (
    <div>
      {/* 가치 제안 — 풀스크린 인트로: 사진 → 와이어프레임 → 3D 벌집 다이아몬드 */}
      <section className="relative flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-20">
        <Reveal className="max-w-3xl text-center">
          <div className="mb-5 font-mono text-xs font-semibold tracking-[0.14em] text-[#1428A0]">HOW IT CONNECTS</div>
          <h2 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-[#0B1220] sm:text-6xl">
            사진과 사진 사이를
            <br />AI가 이어 붙입니다
          </h2>
          <p className="mx-auto mt-7 max-w-xl text-lg leading-relaxed text-[#4A5568]">
            한 장으로는 알 수 없던 깊이와 치수가, 여러 장을 겹치는 순간 드러납니다.
            <br />벽·바닥 구조를 추출하고 텍스처와 가구를 입혀 실측 3D 방으로 복원합니다.
          </p>
        </Reveal>
        <PromoHoneycomb />
      </section>

      {/* 강점섹션1 — 특별한 장비 불필요(폰 촬영 → 3D 복원 연출) */}
      <DeviceFreeSection />

      {/* 강점섹션2 — 실측 스케일 3D(사진↔AR 3D 분할 + AR 줄자) */}
      <MetricScaleSection />

      {/* 강점섹션3 — 가구 배치 시뮬레이션(빈 3D 방 + 실측 가전 공전) */}
      <div id="usecases" className="scroll-mt-24">
        <FurnitureShowcaseSection />
      </div>

      {/* 강점섹션4 — 부동산·집 구하기(지도 + 매물 마커 + 상세 카드 3D) */}
      <RealEstateSection />

      {/* 3단계 — 대각선 3분할(사진|와이어프레임|텍스처+가구, 한 사진처럼 이어짐) */}
      <ThreeStepSection />
    </div>
  );
}
