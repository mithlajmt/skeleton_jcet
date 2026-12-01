import { useRef, useState, useCallback, useEffect } from 'react';
import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';

export const useHandTracking = () => {
  const [isHandsLoaded, setIsHandsLoaded] = useState(false);
  const [handsError, setHandsError] = useState<string | null>(null);
  const handRef = useRef<HandLandmarker | null>(null);

  useEffect(() => {
    let isActive = true;

    const initHands = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/wasm');
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 4,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.5,
        });

        if (isActive) {
          handRef.current = landmarker;
          setIsHandsLoaded(true);
        } else {
          landmarker.close();
        }
      } catch (err: unknown) {
        if (isActive) {
          setHandsError(err instanceof Error ? err.message : 'Error initializing HandLandmarker');
        }
      }
    };

    void initHands();

    return () => {
      isActive = false;
      if (handRef.current) {
        try {
          handRef.current.close();
        } catch {
          // ignore cleanup error
        }
        handRef.current = null;
      }
    };
  }, []);

  const detectHands = useCallback((videoElement: HTMLVideoElement, timestamp: number): HandLandmarkerResult | null => {
    if (!handRef.current) return null;
    try {
      return handRef.current.detectForVideo(videoElement, timestamp);
    } catch {
      return null;
    }
  }, []);

  return { isHandsLoaded, detectHands, handsError };
};

