import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

function PlaceholderModel({ tint = '#a78bfa' }: { tint?: string }) {
  const group = useRef<THREE.Group>(null);
  return <group ref={group} position={[0, -0.2, 0]}>
    <mesh position={[0, 0.05, 0]} castShadow><capsuleGeometry args={[0.42, 0.62, 8, 20]} /><meshStandardMaterial color={tint} metalness={0.35} roughness={0.36} /></mesh>
    <mesh position={[0, 0.79, 0]} castShadow><sphereGeometry args={[0.31, 32, 24]} /><meshStandardMaterial color="#f2d8c8" roughness={0.44} /></mesh>
    <mesh position={[0, 1.06, 0]} castShadow><sphereGeometry args={[0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.54]} /><meshStandardMaterial color="#252235" metalness={0.12} roughness={0.55} /></mesh>
    <mesh position={[-0.47, 0.15, 0]} rotation={[0, 0, -0.26]}><capsuleGeometry args={[0.12, 0.46, 5, 12]} /><meshStandardMaterial color={tint} /></mesh>
    <mesh position={[0.47, 0.15, 0]} rotation={[0, 0, 0.26]}><capsuleGeometry args={[0.12, 0.46, 5, 12]} /><meshStandardMaterial color={tint} /></mesh>
    <mesh position={[0, -0.64, 0]}><torusGeometry args={[0.64, 0.027, 10, 48]} /><meshStandardMaterial color="#b3ff68" emissive="#6ea833" emissiveIntensity={0.5} metalness={0.65} /></mesh>
  </group>;
}
function LoadedModel({ url }: { url: string }) { const gltf = useGLTF(url); const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]); return <primitive object={scene} scale={1.4} position={[0, -1, 0]} />; }
class ModelErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() { return this.state.hasError ? this.props.fallback : this.props.children; }
}
export function Avatar3D({ modelUrl, tint = '#a78bfa', className = '' }: { modelUrl?: string | null; tint?: string; className?: string }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = holderRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver((entries) => setVisible(Boolean(entries[0]?.isIntersecting)), { rootMargin: '120px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={holderRef} className={`avatar-3d ${className}`}>
    {visible ? <Canvas camera={{ position: [0, 0.15, 3.2], fov: 42 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={1.1} /><directionalLight position={[3, 4, 5]} intensity={2} castShadow /><pointLight position={[-3, 1, 2]} color="#a78bfa" intensity={7} />
      <Suspense fallback={<PlaceholderModel tint={tint} />}><ModelErrorBoundary fallback={<PlaceholderModel tint={tint} />}>{modelUrl ? <LoadedModel url={modelUrl} /> : <PlaceholderModel tint={tint} />}</ModelErrorBoundary></Suspense>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={1.0} maxPolarAngle={2.15} rotateSpeed={0.8} autoRotate autoRotateSpeed={1.25} />
    </Canvas> : <div className="avatar-3d-idle"><span>M</span></div>}
  </div>;
}
