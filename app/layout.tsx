import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "met·a·round — 사진에서 공간으로, 가상에서 현실로",
  description:
    "스마트폰 사진 몇 장을 실측 3D 방으로 잇고, 가구를 놓아 보고, 링크로 함께 봅니다.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* Pretendard 가변 폰트(OFL) — public/fonts/pretendard 에 셀프호스팅해 시연장 오프라인에서도 뜬다.
            globals.css 의 @import 로 넣으면 Turbopack 이 번들 대상으로 잡아 실패하므로 link 로 싣는다. */}
        <link rel="stylesheet" href="/fonts/pretendard/pretendard.css" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
