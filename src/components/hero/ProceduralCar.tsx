"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { Text } from "@react-three/drei";

const RED = "#d5001c";

function profile(points: [number, number][]) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) s.lineTo(x, y);
  s.closePath();
  return s;
}

function Extruded({ pts, depth, bevel = 0.08, children, z = 0 }: {
  pts: [number, number][]; depth: number; bevel?: number; children: React.ReactNode; z?: number;
}) {
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(profile(pts), {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 12,
    });
    g.translate(0, 0, -depth / 2 + z);
    g.computeVertexNormals();
    return g;
  }, [pts, depth, bevel, z]);
  return <mesh geometry={geo} castShadow receiveShadow>{children}</mesh>;
}

function Wheel({ x, z }: { x: number; z: number }) {
  const side = Math.sign(z);
  return (
    <group position={[x, 0.36, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.36, 0.36, 0.3, 40]} />
        <meshStandardMaterial color="#0d0d0d" roughness={0.85} />
      </mesh>
      {/* диск центральная гайка */}
      <mesh position={[0, side * 0.152, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.01, 40]} />
        <meshStandardMaterial color="#1b1b1d" metalness={0.9} roughness={0.25} />
      </mesh>
      {Array.from({ length: 10 }).map((_, i) => (
        <mesh key={i} position={[0, side * 0.156, 0]} rotation={[0, (i / 10) * Math.PI * 2, 0]}>
          <boxGeometry args={[0.03, 0.01, 0.46]} />
          <meshStandardMaterial color="#2a2a2e" metalness={0.9} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, side * 0.16, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.02, 6]} />
        <meshStandardMaterial color={RED} metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}

/**
 * Стилизованная модель 911 GT3 R, собранная из примитивов.
 * Заменяется настоящей моделью, если положить файл public/models/porsche.glb.
 */
export function ProceduralCar() {
  const paint = (
    <meshPhysicalMaterial color={RED} metalness={0.35} roughness={0.22} clearcoat={1} clearcoatRoughness={0.06} />
  );
  return (
    <group position={[0, 0, 0]}>
      {/* кузов */}
      <Extruded depth={1.72} pts={[[-2.3, 0.2], [-2.32, 0.78], [-1.7, 0.95], [1.0, 0.93], [1.95, 0.74], [2.32, 0.5], [2.3, 0.2]]}>
        {paint}
      </Extruded>
      {/* расширенные арки */}
      {[-1.45, 1.45].map((x) => [-1, 1].map((s) => (
        <mesh key={`${x}${s}`} position={[x, 0.36, s * 0.86]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.5, 0.5, 0.24, 32, 1, false, Math.PI / 2, Math.PI]} />
          {paint}
        </mesh>
      )))}
      {/* салон / стекло */}
      <Extruded depth={1.26} bevel={0.06} pts={[[-1.75, 0.9], [-0.55, 1.27], [0.2, 1.29], [1.0, 0.9]]}>
        <meshPhysicalMaterial color="#05070a" metalness={0.9} roughness={0.05} clearcoat={1} />
      </Extruded>
      {/* сплиттер и диффузор */}
      <mesh position={[2.25, 0.16, 0]} castShadow><boxGeometry args={[0.4, 0.05, 2.0]} /><meshStandardMaterial color="#111" roughness={0.6} /></mesh>
      <mesh position={[-2.3, 0.22, 0]}><boxGeometry args={[0.3, 0.16, 1.8]} /><meshStandardMaterial color="#0e0e0e" roughness={0.7} /></mesh>
      {/* антикрыло */}
      {[-0.5, 0.5].map((z) => (
        <mesh key={z} position={[-2.05, 1.12, z]}><boxGeometry args={[0.08, 0.36, 0.05]} /><meshStandardMaterial color="#111" /></mesh>
      ))}
      <mesh position={[-2.12, 1.32, 0]} rotation={[0, 0, 0.12]} castShadow>
        <boxGeometry args={[0.42, 0.04, 2.0]} /><meshStandardMaterial color="#111" roughness={0.5} />
      </mesh>
      {[-1.01, 1.01].map((z) => (
        <mesh key={z} position={[-2.12, 1.3, z]}><boxGeometry args={[0.5, 0.18, 0.02]} /><meshStandardMaterial color="#111" /></mesh>
      ))}
      {/* фары */}
      {[-0.62, 0.62].map((z) => (
        <mesh key={z} position={[2.08, 0.72, z]} rotation={[0, 0, -0.55]}>
          <sphereGeometry args={[0.15, 24, 16]} />
          <meshStandardMaterial color="#fff" emissive="#eaf2ff" emissiveIntensity={3} toneMapped={false} />
        </mesh>
      ))}
      {/* задняя светодиодная полоса */}
      <mesh position={[-2.36, 0.7, 0]}>
        <boxGeometry args={[0.02, 0.05, 1.7]} />
        <meshStandardMaterial color="#ff1a2e" emissive="#ff0022" emissiveIntensity={4} toneMapped={false} />
      </mesh>
      {/* ливрея: полоса и надписи */}
      {[-1, 1].map((s) => (
        <group key={s} position={[0, 0, s * 0.951]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <mesh position={[0, 0.45, 0]}><planeGeometry args={[3.6, 0.07]} /><meshStandardMaterial color="#f2f2ee" /></mesh>
          <Text position={[0.15, 0.62, 0.001]} fontSize={0.17} color="#f2f2ee" anchorX="center" letterSpacing={0.25}>PORSCHE</Text>
          <mesh position={[-0.95, 0.66, 0.001]}><circleGeometry args={[0.22, 40]} /><meshStandardMaterial color="#f2f2ee" /></mesh>
          <Text position={[-0.95, 0.65, 0.002]} fontSize={0.24} color="#111" anchorX="center" anchorY="middle" fontWeight={900}>21</Text>
          <Text position={[1.25, 0.3, 0.001]} fontSize={0.09} color="#f2f2ee" anchorX="center" letterSpacing={0.15}>IMF</Text>
        </group>
      ))}
      <Wheel x={1.45} z={0.86} /><Wheel x={1.45} z={-0.86} />
      <Wheel x={-1.45} z={0.88} /><Wheel x={-1.45} z={-0.88} />
    </group>
  );
}
