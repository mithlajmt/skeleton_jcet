import { useEffect, useRef, useState } from 'react';

export const useWebcam = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let activeStream: MediaStream | null = null;
    let isActive = true;

    const startWebcam = async () => {
      try {
        setIsLoading(true);
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API unavailable in this browser context');
        }
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 60, max: 60 },
            facingMode: 'user',
          },
        });

        if (isActive) {
          setStream(activeStream);
          if (videoRef.current) {
            videoRef.current.srcObject = activeStream;
            videoRef.current.setAttribute('playsinline', 'true');
            void videoRef.current.play();
          }
        }
      } catch (err: unknown) {
        if (isActive) {
          const message = err instanceof Error ? err.message : 'Failed to access webcam';
          setError(message);
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    void startWebcam();

    return () => {
      isActive = false;
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return { videoRef, stream, error, isLoading };
};

