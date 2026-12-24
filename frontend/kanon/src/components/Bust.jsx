import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import Safe3D from "./Safe3D.jsx";
import { canUse3D, reducedMotion } from "../settings3d.js";

const START = 0; // с какого угла начинаем
const SPEED = 0.16; // скорость вращения, полный круг примерно за 40 секунд

// Мраморная Пенелопа и голубая линия скана на ней. Сам медленно крутится по кругу.
// drag.active - бюст сейчас тянут, drag.move - на сколько его сдвинули с прошлого кадра
function BustModel({ onReady, drag }) {
  const { nodes } = useGLTF("/img/bust.glb");
  const lineImage = useTexture("/img/scan-line.png");
  const bust = useRef(null);
  const line = useRef(null);
  const angle = useRef(0); // угол поворота
  const speed = useRef(SPEED); // скорость сейчас
  const width = useThree((state) => state.viewport.width); // видимая ширина сцены
  const isPhone = window.innerWidth <= 800;
  // на узком экране статуя меньше, чтобы при повороте не заходить на текст
  const size = isPhone ? 0.75 : Math.min(0.74, width * 0.31);

  useEffect(() => {
    onReady();
  }, []);

  // useFrame вызывается на каждый кадр, delta - сколько секунд прошло с прошлого кадра
  useFrame(({ clock }, delta) => {
    const step = Math.max(0.001, Math.min(delta, 0.05));

    if (drag.current.active) {
      // человек крутит бюст сам
      angle.current += drag.current.move;
      speed.current = drag.current.move / step;
      drag.current.move = 0;
    } else {
      // отпустили: скорость плавно возвращается к обычной
      speed.current += (SPEED - speed.current) * step * 1.5;
      angle.current += speed.current * step;
    }
    bust.current.rotation.y = START + angle.current;

    // цикл скана длится 9 секунд: 6 секунд линия едет сверху вниз, потом пауза
    const seconds = clock.elapsedTime % 9;
    const lineHeight = 0.74 - (seconds / 6) * 1.2;
    lineImage.offset.y = 0.5 - lineHeight / 0.3;
    line.current.opacity = seconds < 6 ? Math.sin((seconds / 6) * Math.PI) : 0;
  });

  return (
    <group scale={size} position={[isPhone ? 0 : width * 0.25, -size * 0.26, 0]}>
      <group ref={bust}>
        <mesh geometry={nodes.bust.geometry} material={nodes.bust.material} />

        {/* та же форма ещё раз, но прозрачная и с картинкой голубой линии */}
        <mesh geometry={nodes.line.geometry}>
          <meshBasicMaterial ref={line} map={lineImage} transparent toneMapped={false} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      </group>
    </group>
  );
}

export default function Bust() {
  const [ready, setReady] = useState(false);
  const drag = useRef({ active: false, move: 0 });

  function startDrag(event) {
    drag.current.active = true;
    event.currentTarget.setPointerCapture(event.pointerId); // не теряем мышку за краем
  }

  function moveDrag(event) {
    if (drag.current.active) drag.current.move += event.movementX * 0.01;
  }

  function stopDrag() {
    drag.current.active = false;
  }

  // Пока 3D грузится, видна обычная картинка
  return (
    <div
      className={ready ? "bust ready" : "bust"}
      aria-hidden="true"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
    >
      <img src="/img/bust.webp" alt="" draggable={false} />

      {canUse3D && (
        <Safe3D>
          <Canvas
            camera={{ position: [0, 0, 5.13], fov: 14 }}
            dpr={[1, 1.75]}
            frameloop={reducedMotion ? "demand" : "always"}
            eventSource={document.getElementById("root")}
            eventPrefix="client"
          >
            <Suspense fallback={null}>
              <BustModel onReady={() => setReady(true)} drag={drag} />
            </Suspense>
            <hemisphereLight color="#e6e9f5" groundColor="#33384c" intensity={0.55} />
            <directionalLight color="#ffffff" intensity={4.87} position={[-3, 2.1, 0.55]} />
            <directionalLight color="#dfe5ff" intensity={0.6} position={[3, 1.5, 2.5]} />
            <directionalLight color="#2c50d8" intensity={3.4} position={[2.5, 1.6, -2.2]} />
          </Canvas>
        </Safe3D>
      )}
    </div>
  );
}
