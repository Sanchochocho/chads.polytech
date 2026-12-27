import { useEffect, useRef } from "react";

// Показывает видеопоток. mirror - отразить как в зеркале (для своей камеры).
// videoRef нужен, если снаружи требуется сам элемент <video>, например для сканера.
export default function Video({ stream, mirror, videoRef }) {
  const ownRef = useRef(null);
  const video = videoRef ?? ownRef;

  useEffect(() => {
    video.current.srcObject = stream;
  }, [stream]);

  return <video ref={video} className={mirror ? "mirror" : ""} autoPlay playsInline muted={mirror} />;
}
