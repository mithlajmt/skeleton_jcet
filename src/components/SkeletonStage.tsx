import { useEffect, useRef } from 'react';
import { useWebcam } from '../hooks/useWebcam';
import { usePoseTracking } from '../hooks/usePoseTracking';
import { useHandTracking } from '../hooks/useHandTracking';
import {
  computeCoverViewport,
  drawArticulatedHand,
  drawFullBodySkeleton,
  LandmarkSmoother,
  projectMirroredLandmark,
  SKELETON_THEMES,
  type Pt,
  type SkeletonThemeId,
} from '../utils/skeletonRenderer';

export interface MirrorStats {
  fps: number;
  poses: number;
  hands: number;
}

interface SkeletonStageProps {
  themeId: SkeletonThemeId;
  showBodyGhost: boolean;
  onStats: (stats: MirrorStats) => void;
}

export const SkeletonStage = ({ themeId, showBodyGhost, onStats }: SkeletonStageProps) => {
  const { videoRef, stream, error: webcamError, isLoading: webcamLoading } = useWebcam();
  const { isPoseLoaded, detectPose, poseError } = usePoseTracking();
  const { isHandsLoaded, detectHands, handsError } = useHandTracking();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const smootherRef = useRef(new LandmarkSmoother());
  const latestPosesRef = useRef<Pt[][]>([]);
  const latestHandsRef = useRef<Pt[][]>([]);
  const configRef = useRef({ themeId, showBodyGhost });

  useEffect(() => {
    configRef.current = { themeId, showBodyGhost };
  }, [themeId, showBodyGhost]);

  useEffect(() => {
    let rafId = 0;
    let lastVideoTime = -1;
    let frameCount = 0;
    let lastFpsAt = performance.now();

    const renderLoop = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const now = performance.now();

      if (canvas) {
        if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
        }
        const ctx = canvas.getContext('2d', { alpha: false });

        if (ctx) {
          const { themeId: activeThemeId, showBodyGhost: ghost } = configRef.current;
          const theme = SKELETON_THEMES[activeThemeId];

          // Run AI detection whenever a fresh webcam frame arrives
          if (video && video.readyState >= 2 && video.videoWidth > 0 && lastVideoTime !== video.currentTime) {
            lastVideoTime = video.currentTime;
            const vp = computeCoverViewport(canvas.width, canvas.height, video.videoWidth, video.videoHeight);
            const activeKeys = new Set<string>();

            const nextPoses: Pt[][] = [];
            if (isPoseLoaded) {
              const poseRes = detectPose(video, now);
              if (poseRes?.landmarks) {
                poseRes.landmarks.forEach((lms, idx) => {
                  const key = `pose-${idx}`;
                  activeKeys.add(key);
                  const projected = lms.map((lm) => projectMirroredLandmark(lm, vp));
                  nextPoses.push(smootherRef.current.smooth(key, projected));
                });
              }
            }
            latestPosesRef.current = nextPoses;

            const nextHands: Pt[][] = [];
            if (isHandsLoaded) {
              const handRes = detectHands(video, now);
              if (handRes?.landmarks) {
                handRes.landmarks.forEach((lms, idx) => {
                  const key = `hand-${idx}`;
                  activeKeys.add(key);
                  const projected = lms.map((lm) => projectMirroredLandmark(lm, vp));
                  nextHands.push(smootherRef.current.smooth(key, projected));
                });
              }
            }
            latestHandsRef.current = nextHands;
            smootherRef.current.pruneUnused(activeKeys);
          }

          // FPS reporting every 450ms
          frameCount += 1;
          if (now - lastFpsAt >= 450) {
            const fps = Math.round((frameCount * 1000) / (now - lastFpsAt));
            frameCount = 0;
            lastFpsAt = now;
            onStats({
              fps,
              poses: latestPosesRef.current.length,
              hands: latestHandsRef.current.length,
            });
          }

          // Clear pure dark studio canvas (body is completely replaced by skeleton!)
          ctx.fillStyle = theme.bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Optional faint X-Ray body alignment peek (OFF by default)
          if (ghost && video && video.readyState >= 2 && video.videoWidth > 0) {
            const vp = computeCoverViewport(canvas.width, canvas.height, video.videoWidth, video.videoHeight);
            ctx.save();
            ctx.globalAlpha = 0.16;
            ctx.translate(vp.offsetX + vp.drawW, vp.offsetY);
            ctx.scale(-1, 1);
            ctx.drawImage(video, 0, 0, vp.drawW, vp.drawH);
            ctx.restore();
          }

          // Subtle calibration floor / studio horizon lines
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, canvas.height * 0.85);
          ctx.lineTo(canvas.width, canvas.height * 0.85);
          ctx.moveTo(canvas.width * 0.5, 0);
          ctx.lineTo(canvas.width * 0.5, canvas.height);
          ctx.stroke();

          // Match detected 21-point hands to nearest pose wrist so arms flow into articulated fingers
          const usedHandIndices = new Set<number>();
          const hands = latestHandsRef.current;

          for (const posePts of latestPosesRef.current) {
            const lWrist = posePts[15];
            const rWrist = posePts[16];
            const shoulderSpan =
              posePts[11] && posePts[12]
                ? Math.hypot(posePts[12].x - posePts[11].x, posePts[12].y - posePts[11].y)
                : 150;
            const maxSnapDist = Math.max(90, shoulderSpan * 0.85);

            const matchNearestHand = (wrist: Pt | undefined): Pt[] | null => {
              if (!wrist) return null;
              let bestIdx = -1;
              let bestDist = maxSnapDist;
              for (let hi = 0; hi < hands.length; hi++) {
                if (usedHandIndices.has(hi)) continue;
                const d = Math.hypot(hands[hi][0].x - wrist.x, hands[hi][0].y - wrist.y);
                if (d < bestDist) {
                  bestDist = d;
                  bestIdx = hi;
                }
              }
              if (bestIdx !== -1) {
                usedHandIndices.add(bestIdx);
                return hands[bestIdx];
              }
              return null;
            };

            const leftHand = matchNearestHand(lWrist);
            const rightHand = matchNearestHand(rWrist);
            drawFullBodySkeleton(ctx, posePts, [leftHand, rightHand], theme);
          }

          // Draw any standalone close-up hands (e.g. if user just holds hands up close to camera)
          for (let hi = 0; hi < hands.length; hi++) {
            if (!usedHandIndices.has(hi)) {
              drawArticulatedHand(ctx, hands[hi], theme);
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [detectHands, detectPose, isHandsLoaded, isPoseLoaded, onStats, videoRef]);

  const isLoading = !webcamError && (!stream || !isPoseLoaded);
  const fatalError = webcamError || poseError || handsError;

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute w-px h-px opacity-0 pointer-events-none"
      />

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#05070c]/95 z-30 pointer-events-none">
          <progress aria-label="Loading skeleton tracking engine" className="expo-spinner mb-4" />
          <p className="text-slate-200 font-medium text-sm tracking-[0.18em] uppercase">
            {webcamLoading ? 'Connecting Camera...' : 'Loading Pose & Hand Models...'}
          </p>
        </div>
      )}

      {fatalError && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center bg-[#05070c] z-30 p-6 text-center"
        >
          <p className="text-rose-400 font-semibold text-base">{fatalError}</p>
          <p className="text-slate-400 text-xs mt-2">
            Ensure a camera is connected and permission is allowed in your browser.
          </p>
        </div>
      )}
    </>
  );
};

