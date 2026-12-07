"use client";

import { useMemo } from "react";
import * as THREE from "three";

/** Шумная текстура асфальта, рисуется в canvas, без загрузки файлов. */
function useAsphalt() {
  return useMemo(() => {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2a2c30";
    g.fillRect(0, 0, size, size);
    const img = g.getImageData(0, 0, size, size);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rnd() - 0.5) * 38;
      img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    // следы резины по траектории
    g.globalAlpha = 0.18;
    g.fillStyle = "#111";
    g.fillRect(0, size * 0.38, size, size * 0.24);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(40, 2);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
}

/** Небо с переходом от сумеречного синего к закатному у горизонта. */
function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color("#0b1424") },
      mid: { value: new THREE.Color("#2a2340") },
      horizon: { value: new THREE.Color("#c9583a") },
      ground: { value: new THREE.Color(FOG) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; varying vec3 vP;
      uniform vec3 ground;
      void main(){ float h = clamp(vP.y, -0.2, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.02, 0.14, h));
        c = mix(ground, c, smoothstep(-0.02, 0.05, h));
        c = mix(c, top, smoothstep(0.12, 0.6, h));
        gl_FragColor = vec4(c, 1.0); }`,
  }), []);
  return <mesh material={mat}><sphereGeometry args={[900, 48, 24]} /></mesh>;
}

const ROAD_W = 10;
export const FOG = "#3b2630";
const LEN = 700;

function Kerbs({ z }: { z: number }) {
  const n = 350;
  const step = LEN / n;
  return (
    <group position={[0, 0.02, z]}>
      {Array.from({ length: n }).map((_, i) => (
        <mesh key={i} position={[-LEN / 2 + i * step + step / 2, 0, 0]} receiveShadow>
          <boxGeometry args={[step, 0.04, 0.7]} />
          <meshStandardMaterial color={i % 2 ? "#e8e6e1" : "#c8102e"} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

function Barrier({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[LEN, 0.35, 0.08]} />
        <meshStandardMaterial color="#9aa1aa" metalness={0.8} roughness={0.35} />
      </mesh>
      {Array.from({ length: 56 }).map((_, i) => (
        <mesh key={i} position={[-LEN / 2 + i * 4, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.6, 0.08]} />
          <meshStandardMaterial color="#5c636c" metalness={0.6} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function LightPole({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 4.5, 0]}><cylinderGeometry args={[0.07, 0.1, 9, 8]} /><meshStandardMaterial color="#3a3f46" /></mesh>
      <mesh position={[0, 9.1, 0]}>
        <boxGeometry args={[1.2, 0.35, 0.3]} />
        <meshStandardMaterial color="#fff6dd" emissive="#ffe9b8" emissiveIntensity={6} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Grandstand({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {Array.from({ length: 6 }).map((_, i) => (
        <mesh key={i} position={[0, 0.5 + i * 0.7, -i * 0.9]} castShadow>
          <boxGeometry args={[34, 0.7, 0.9]} />
          <meshStandardMaterial color={i % 2 ? "#1e2228" : "#262b32"} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 5.4, -5.2]}>
        <boxGeometry args={[36, 0.2, 7]} />
        <meshStandardMaterial color="#14171b" />
      </mesh>
      {/* баннер IMF */}
      <mesh position={[0, 4.9, -1.6]} rotation={[-0.15, 0, 0]}>
        <planeGeometry args={[18, 1]} />
        <meshStandardMaterial color="#d5001c" emissive="#d5001c" emissiveIntensity={0.6} />
      </mesh>
    </group>
  );
}

/** Прямая старт-финиш: асфальт, поребрики, трава, отбойники, трибуна и мачты света. */
export function Track({ heading }: { heading: number }) {
  const asphalt = useAsphalt();
  return (
    <>
      <Sky />
      <group rotation={[0, heading, 0]}>
        {/* трава */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
          <planeGeometry args={[2400, 2400]} />
          <meshStandardMaterial color="#1d2a1c" roughness={1} />
        </mesh>
        {/* асфальт */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
          <planeGeometry args={[LEN, ROAD_W]} />
          <meshStandardMaterial map={asphalt} roughness={0.85} metalness={0.05} />
        </mesh>
        {/* белые линии края */}
        {[-1, 1].map((s) => (
          <mesh key={s} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, s * (ROAD_W / 2 - 0.25)]}>
            <planeGeometry args={[LEN, 0.15]} />
            <meshStandardMaterial color="#e8e6e1" roughness={0.7} />
          </mesh>
        ))}
        {/* линия старт-финиш в шашку */}
        <group position={[4.2, 0.013, 0]}>
          {Array.from({ length: 2 }).map((_, r) =>
            Array.from({ length: 20 }).map((_, i) => (
              <mesh key={`${r}-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[r * 0.5 - 0.25, 0, -ROAD_W / 2 + i * 0.5 + 0.25]}>
                <planeGeometry args={[0.5, 0.5]} />
                <meshStandardMaterial color={(i + r) % 2 ? "#e8e6e1" : "#111"} roughness={0.7} />
              </mesh>
            )))}
        </group>
        <Kerbs z={ROAD_W / 2 + 0.35} />
        <Kerbs z={-ROAD_W / 2 - 0.35} />
        <Barrier z={-ROAD_W / 2 - 3.5} />
        <Barrier z={ROAD_W / 2 + 6} />
        <Grandstand x={-6} z={-ROAD_W / 2 - 7} />
        {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((x) => <LightPole key={x} x={x} z={-ROAD_W / 2 - 4.5} />)}
        {[-135, -105, -75, -45, -15, 15, 45, 75, 105, 135].map((x) => <LightPole key={x} x={x} z={ROAD_W / 2 + 7} />)}
      </group>
    </>
  );
}
