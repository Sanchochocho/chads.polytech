import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import { canUse3D, reducedMotion } from "../settings3d.js";

// Мраморный бюст и красная линия скана на нём
function BustModel({ onReady }) {
  const { nodes } = useGLTF("/img/bust.glb");
  const lineImage = useTexture("/img/scan-line.png");
  const bust = useRef(null);
  const line = useRef(null);
  const width = useThree((state) => state.viewport.width); // видимая ширина сцены
  const isPhone = window.innerWidth <= 800;

  useEffect(() => {
    onReady();
  }, []);

  // useFrame вызывается на каждый кадр
  useFrame(({ clock, pointer }) => {
    const time = clock.elapsedTime;

    // бюст медленно покачивается и чуть поворачивается за мышкой
    bust.current.rotation.y = -1.02 + Math.sin(time * 0.23) * 0.13 + pointer.x * 0.07;

    // цикл скана длится 9 секунд: 6 секунд линия едет сверху вниз, потом пауза
    const seconds = time % 9;
    const lineHeight = 0.74 - (seconds / 6) * 1.2;
    lineImage.offset.y = 0.5 - lineHeight / 0.3;
    line.current.opacity = seconds < 6 ? Math.sin((seconds / 6) * Math.PI) : 0;
  });

  return (
    <group scale={isPhone ? 0.89 : 1} position={isPhone ? [width * 0.12, -0.115, 0] : [Math.min(width * 0.27, 0.78), -0.1, 0]}>
      <group ref={bust}>
        <mesh geometry={nodes.bust.geometry} material={nodes.bust.material} />

        {/* та же форма ещё раз, но прозрачная и с картинкой красной линии */}
        <mesh geometry={nodes.line.geometry}>
          <meshBasicMaterial ref={line} map={lineImage} transparent toneMapped={false} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      </group>
    </group>
  );
}

export default function Bust() {
  const [ready, setReady] = useState(false);

  // Пока 3D грузится, видна обычная картинка
  return (
    <div className={ready ? "bust ready" : "bust"} aria-hidden="true">
      <img src="/img/bust.webp" alt="" />

      {canUse3D && (
        <Canvas
          camera={{ position: [0, 0, 5.13], fov: 14 }}
          dpr={[1, 1.75]}
          frameloop={reducedMotion ? "demand" : "always"}
          eventSource={document.getElementById("root")}
          eventPrefix="client"
        >
          <Suspense fallback={null}>
            <BustModel onReady={() => setReady(true)} />
          </Suspense>
          <hemisphereLight color="#ffffff" groundColor="#636367" intensity={0.41} />
          <directionalLight color="#ffffff" intensity={4.87} position={[-3, 2.1, 0.55]} />
          <directionalLight color="#eff2ff" intensity={1.1} position={[2.5, 2, -2.5]} />
        </Canvas>
      )}
    </div>
  );
}
