import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import PlayerPhoto from "./PlayerPhoto.jsx";
import Safe3D from "./Safe3D.jsx";
import { canUse3D, reducedMotion } from "../settings3d.js";

// 3D-человек: загружаем файл .glb и двигаем его
function Person({ player, fullBody, onReady }) {
  const { scene, nodes } = useGLTF(player.model);
  const person = useRef(null);

  // Один раз после загрузки: включаем тени и сообщаем, что модель готова
  useEffect(() => {
    scene.traverse((part) => {
      part.castShadow = part.isMesh && !part.material.transparent;
      part.receiveShadow = true;
    });
    onReady();
  }, [scene]);

  // useFrame вызывается на каждый кадр (около 60 раз в секунду)
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;

    // портрет покачивается, в полный рост человек крутится целиком
    person.current.rotation.y = fullBody ? time * 0.5 : Math.sin(time * 0.45) * 0.75;

    // голова немного поворачивается
    if (nodes.head) nodes.head.rotation.y = Math.sin(time * 0.31) * 0.26;

    // раз в 4 секунды человек моргает (0 - глаза открыты, 1 - закрыты)
    const blinkTime = time % 4;
    const blink = blinkTime < 0.22 ? Math.sin((blinkTime / 0.22) * Math.PI) : 0;
    scene.traverse((part) => {
      if (part.morphTargetInfluences) part.morphTargetInfluences[0] = blink;
    });
  });

  // Сколько метров видно по высоте и какая точка в центре: лицо или середина тела
  const visibleHeight = fullBody ? player.height * 1.1 : 0.46;
  const center = fullBody ? player.height * 0.5 : player.eyes - 0.055;

  return (
    <group scale={1 / visibleHeight}>
      <group ref={person} position-y={-center}>
        <primitive object={scene} />
      </group>
    </group>
  );
}

export default function PlayerModel({ player }) {
  const [fullBody, setFullBody] = useState(false);
  const [ready, setReady] = useState(false);

  // Пока модель грузится (или если 3D не работает), видно обычное фото
  return (
    <>
      {!ready && <PlayerPhoto player={player} />}

      {canUse3D && (
        <div className="model">
          <Safe3D>
            <Canvas
              shadows="percentage"
              camera={{ position: [0, 0, 2.57], fov: 22 }}
              gl={{ toneMappingExposure: 0.82 }}
              dpr={[1, 2]}
              resize={{ offsetSize: true }}
              frameloop={reducedMotion ? "demand" : "always"}
            >
              <Suspense fallback={null}>
                <Person player={player} fullBody={fullBody} onReady={() => setReady(true)} />

                {/* Светящиеся панели вокруг модели, как в фотостудии */}
                <Environment environmentIntensity={0.8}>
                  <color attach="background" args={["#535356"]} />
                  <Lightformer color="#fffaf2" intensity={4.2} scale={3} position={[4, 3.5, 5]} />
                  <Lightformer color="#eff4ff" intensity={0.9} scale={[3, 6]} position={[-6, 1, 3]} />
                  <Lightformer intensity={1.2} scale={[2, 6]} position={[-4, 2, -5]} />
                  <Lightformer intensity={0.45} scale={8} position={[0, 8, 0]} />
                </Environment>
              </Suspense>

              {/* Основной свет с тенью, свет слева и свет сзади */}
              <directionalLight
                color="#fff3ea"
                intensity={4.3}
                position={[2.4, 2.85, 3.2]}
                castShadow
                shadow-mapSize={[2048, 2048]}
                shadow-normalBias={0.008}
                shadow-bias={-0.0004}
              >
                <orthographicCamera attach="shadow-camera" args={[-1.2, 1.2, 1.4, -1.2, 1, 9]} />
              </directionalLight>
              <directionalLight color="#fff0e8" intensity={1.5} position={[-3, 0.6, 2.4]} />
              <directionalLight color="#f9faff" intensity={3.77} position={[-2.4, 2.2, -3]} />
            </Canvas>
          </Safe3D>
        </div>
      )}

      {ready && (
        <button className="model-button" onClick={() => setFullBody(!fullBody)}>
          {fullBody ? "Портрет" : "Во весь рост"}
        </button>
      )}
    </>
  );
}
