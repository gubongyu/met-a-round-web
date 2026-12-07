import * as THREE from "three";
import { homography, warpQuads, type Mat3, type WarpPoints, type WarpQuad } from "@/lib/projectorWarp";

/**
 * lib/projectorWarpPass.ts — 면별 코너핀 워핑 렌더 패스
 *
 * 씬을 렌더타깃에 한 번 그린 뒤, 면마다 호모그래피를 먹인 쿼드 3장으로 화면에 다시
 * 그린다. 이걸로 외부 매핑 소프트웨어 없이 실물 L자 가벽 세 면에 밀착시킨다.
 *
 * 쿼드 밖은 프래그먼트가 `discard` 되므로 **마스킹이 공짜로 따라온다** — 가벽 밖으로
 * 새는 빛이 검정으로 잘린다.
 *
 * 부르는 쪽이 줄 것은 소스 쿼드 3장뿐이다. 소스 쿼드는 "이 씬에서 실물 세 면 노릇을
 * 하는 3개 면이 렌더 결과의 어디에 찍혔나"이고, 씬마다 다르므로 씬이 계산한다
 * (`worldQuadToNdc` 를 쓰면 된다). 순서는 `WARP_FACES` 와 같은 [왼쪽 벽, 오른쪽 벽, 바닥].
 */

const VERT = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform mat3 uH;
  varying vec2 vNdc;
  void main() {
    vec3 p = uH * vec3(vNdc, 1.0);
    vec2 uv = p.xy / p.z;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    gl_FragColor = texture2D(uTex, uv);
  }
`;

/** 월드 좌표 네 점을 카메라로 투영해 NDC 쿼드로. 씬이 소스 쿼드를 만들 때 쓴다. */
export function worldQuadToNdc(
  quad: readonly (readonly number[])[],
  camera: THREE.Camera,
): WarpQuad {
  const v = new THREE.Vector3();
  return quad.map((p) => {
    v.set(p[0], p[1], p[2]).project(camera);
    return [v.x, v.y];
  }) as WarpQuad;
}

/** NDC 쿼드 → 텍스처 uv 쿼드. NDC 는 [-1,1] y 위, uv 는 [0,1] y 위라 스케일만 다르다. */
function ndcToUv(q: WarpQuad): WarpQuad {
  return q.map(([x, y]) => [(x + 1) / 2, (y + 1) / 2]) as WarpQuad;
}

/** 정규화 박스 좌표(y 아래) → NDC(y 위). */
function boxToNdc(q: WarpQuad): WarpQuad {
  return q.map(([u, v]) => [u * 2 - 1, 1 - v * 2]) as WarpQuad;
}

function toMatrix3(m: Mat3): THREE.Matrix3 {
  // Matrix3.set 은 행 우선 인자를 받는다 — Mat3 와 순서가 같다.
  return new THREE.Matrix3().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
}

/** 행렬 9원소가 모두 유한한가 — 퇴화 쿼드(호모그래피 계산 전제조건 위반) 검출용. */
function isFiniteMat3(m: THREE.Matrix3): boolean {
  return m.elements.every((v) => Number.isFinite(v));
}

export type WarpPass = {
  /**
   * 씬을 렌더타깃에 그린 뒤 워핑해서 화면에 낸다.
   *
   * `setSize` 를 먼저 불러야 한다 — 렌더타깃이 1×1 로 시작하므로, `setSize` 전에
   * `render` 를 부르면 텍셀 하나가 세 면 전체에 늘어붙어 단색 얼룩으로 보인다
   * (에러는 아니다).
   */
  render(scene: THREE.Scene, camera: THREE.Camera, src: [WarpQuad, WarpQuad, WarpQuad], dst: WarpPoints): void;
  setSize(w: number, h: number): void;
  dispose(): void;
};

export function createWarpPass(renderer: THREE.WebGLRenderer): WarpPass {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const faces = [0, 1, 2].map(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: target.texture }, uH: { value: new THREE.Matrix3() } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; // 정점을 NDC 로 직접 쓰므로 컬링 계산이 무의미하다
    quadScene.add(mesh);
    return { geo, mat, mesh };
  });

  return {
    setSize(w, h) {
      target.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    },

    render(scene, camera, src, dst) {
      // autoClear 는 부르는 쪽 렌더러의 설정이라 이 패스가 그 값에 기대면 안 된다 —
      // false 면 렌더타깃에 이전 프레임이 남아 비치고, 캔버스도 안 지워져서 discard
      // 된 마스크 영역에 이전 프레임이 그대로 남는다. 실물 벽에는 얼룩으로 보인다.
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.clear();

      const dstQuads = warpQuads(dst);
      for (let i = 0; i < 3; i++) {
        const d = boxToNdc(dstQuads[i]);
        const s = ndcToUv(src[i]);
        const pos = faces[i].geo.getAttribute("position") as THREE.BufferAttribute;
        for (let k = 0; k < 4; k++) pos.setXYZ(k, d[k][0], d[k][1], 0);
        pos.needsUpdate = true;

        const h = toMatrix3(homography(d, s));
        // 퇴화 쿼드(점 두 개가 겹치는 등)면 호모그래피가 Infinity/NaN 투성이가 된다.
        // 그 면만 안 그리고 나머지 두 면은 정상 렌더 — 운영자는 그 면이 검게 빠지는
        // 걸 보고 보정점을 너무 세게 겹쳤다는 걸 바로 알 수 있다.
        const ok = isFiniteMat3(h);
        faces[i].mesh.visible = ok;
        if (ok) (faces[i].mat.uniforms.uH.value as THREE.Matrix3).copy(h);
      }

      renderer.render(quadScene, quadCamera);
    },

    dispose() {
      for (const f of faces) {
        f.geo.dispose();
        f.mat.dispose();
      }
      target.dispose();
    },
  };
}
