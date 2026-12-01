import { useRef, useState, useCallback, useEffect } from 'react';
import { FilesetResolver, PoseLandmarker, type PoseLandmarkerResult } from '@mediapipe/tasks-vision';

export const usePoseTracking = () => {
  const [isPoseLoaded, setIsPoseLoaded] = useState(false);
  const [poseError, setPoseError] = useState<string | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);

  useEffect(() => {
    let isActive = true;

    const initPose = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/wasm');
        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 2,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

        if (isActive) {
          poseRef.current = landmarker;
          setIsPoseLoaded(true);
        } else {
          landmarker.close();
        }
      } catch (err: unknown) {
        if (isActive) {
          setPoseError(err instanceof Error ? err.message : 'Error initializing PoseLandmarker');
        }
      }
    };

    void initPose();

    return () => {
      isActive = false;
      if (poseRef.current) {
        try {
          poseRef.current.close();
        } catch {
          // ignore cleanup error
        }
        poseRef.current = null;
      }
    };
  }, []);

  const detectPose = useCallback((videoElement: HTMLVideoElement, timestamp: number): PoseLandmarkerResult | null => {
    if (!poseRef.current) return null;
    try {
      return poseRef.current.detectForVideo(videoElement, timestamp);
    } catch {
      return null;
    }
  }, []);

  return { isPoseLoaded, detectPose, poseError };
};

