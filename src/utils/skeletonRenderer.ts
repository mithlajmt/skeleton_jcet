import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type SkeletonThemeId = 'ivory' | 'xray' | 'biomech';

export interface SkeletonTheme {
  id: SkeletonThemeId;
  label: string;
  bg: string;
  boneFill: string;
  boneEdge: string;
  boneHighlight: string;
  jointFill: string;
  jointAccent: string;
  socketDark: string;
}

export const SKELETON_THEMES: Record<SkeletonThemeId, SkeletonTheme> = {
  ivory: {
    id: 'ivory',
    label: 'Anatomical',
    bg: '#05070c',
    boneFill: '#e2e8f0',
    boneEdge: '#94a3b8',
    boneHighlight: '#ffffff',
    jointFill: '#cbd5e1',
    jointAccent: '#f8fafc',
    socketDark: '#090d16',
  },
  xray: {
    id: 'xray',
    label: 'X-Ray',
    bg: '#020612',
    boneFill: 'rgba(125, 211, 252, 0.32)',
    boneEdge: '#7dd3fc',
    boneHighlight: '#e0f2fe',
    jointFill: 'rgba(56, 189, 248, 0.45)',
    jointAccent: '#bae6fd',
    socketDark: '#030b1a',
  },
  biomech: {
    id: 'biomech',
    label: 'Mocap Rig',
    bg: '#05070c',
    boneFill: '#cbd5e1',
    boneEdge: '#475569',
    boneHighlight: '#f8fafc',
    jointFill: '#0f172a',
    jointAccent: '#22d3ee',
    socketDark: '#020617',
  },
};

export interface Pt {
  x: number;
  y: number;
  v: number; // visibility
}

export interface CoverViewport {
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

export function computeCoverViewport(
  canvasW: number,
  canvasH: number,
  videoW: number,
  videoH: number
): CoverViewport {
  const scale = Math.max(canvasW / Math.max(1, videoW), canvasH / Math.max(1, videoH));
  const drawW = videoW * scale;
  const drawH = videoH * scale;
  return {
    offsetX: (canvasW - drawW) / 2,
    offsetY: (canvasH - drawH) / 2,
    drawW,
    drawH,
  };
}

export function projectMirroredLandmark(lm: NormalizedLandmark, vp: CoverViewport): Pt {
  return {
    x: vp.offsetX + (1 - lm.x) * vp.drawW,
    y: vp.offsetY + lm.y * vp.drawH,
    v: lm.visibility ?? 1,
  };
}

/** Adaptive velocity-based EMA smoother: rock-steady when still, zero lag when waving. */
export class LandmarkSmoother {
  private stores = new Map<string, Pt[]>();

  public smooth(key: string, raw: Pt[]): Pt[] {
    const prev = this.stores.get(key);
    if (!prev || prev.length !== raw.length) {
      const cloned = raw.map((p) => ({ ...p }));
      this.stores.set(key, cloned);
      return cloned;
    }

    const out: Pt[] = new Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const p = prev[i];
      const r = raw[i];
      const dist = Math.hypot(r.x - p.x, r.y - p.y);
      // Fast motion -> responsive (0.85), micro jitter -> steady (0.32)
      const alpha = Math.min(0.88, Math.max(0.32, dist / 28));
      p.x += (r.x - p.x) * alpha;
      p.y += (r.y - p.y) * alpha;
      p.v = r.v;
      out[i] = p;
    }
    return out;
  }

  public pruneUnused(activeKeys: Set<string>) {
    for (const k of this.stores.keys()) {
      if (!activeKeys.has(k)) this.stores.delete(k);
    }
  }
}

const HAND_FINGER_CHAINS: ReadonlyArray<readonly number[]> = [
  [0, 1, 2, 3, 4],     // Thumb
  [0, 5, 6, 7, 8],     // Index
  [0, 9, 10, 11, 12],  // Middle
  [0, 13, 14, 15, 16], // Ring
  [0, 17, 18, 19, 20], // Pinky
];

function mid(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) };
}

function visible(p: Pt | undefined, threshold = 0.32): p is Pt {
  return Boolean(p && p.v >= threshold);
}

/** Draws an anatomical long bone with flared condyle heads and shaft contour. */
function drawLongBone(
  ctx: CanvasRenderingContext2D,
  a: Pt,
  b: Pt,
  shaftW: number,
  headR: number,
  theme: SkeletonTheme
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 3) return;

  const angle = Math.atan2(dy, dx);
  const halfShaft = shaftW * 0.5;
  const halfFlare = headR * 0.85;

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);

  ctx.beginPath();
  ctx.moveTo(0, -halfFlare);
  ctx.bezierCurveTo(len * 0.18, -halfShaft, len * 0.82, -halfShaft, len, -halfFlare);
  ctx.arc(len, 0, halfFlare, -Math.PI / 2, Math.PI / 2);
  ctx.bezierCurveTo(len * 0.82, halfShaft, len * 0.18, halfShaft, 0, halfFlare);
  ctx.arc(0, 0, halfFlare, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.closePath();

  ctx.fillStyle = theme.boneFill;
  ctx.fill();
  ctx.lineWidth = Math.max(1, shaftW * 0.16);
  ctx.strokeStyle = theme.boneEdge;
  ctx.stroke();

  // Subtle highlight ridge along the bone shaft
  ctx.beginPath();
  ctx.moveTo(headR * 0.7, -halfShaft * 0.35);
  ctx.lineTo(len - headR * 0.7, -halfShaft * 0.35);
  ctx.strokeStyle = theme.boneHighlight;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(1, shaftW * 0.22);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore();
}

/** Draws twin parallel bones (Radius+Ulna or Tibia+Fibula) for realistic limb anatomy. */
function drawPairedLimbBones(
  ctx: CanvasRenderingContext2D,
  a: Pt,
  b: Pt,
  baseWidth: number,
  theme: SkeletonTheme
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;

  const nx = -dy / len;
  const ny = dx / len;
  const sep = baseWidth * 0.36;

  drawLongBone(
    ctx,
    { x: a.x + nx * sep, y: a.y + ny * sep, v: a.v },
    { x: b.x + nx * sep, y: b.y + ny * sep, v: b.v },
    baseWidth * 0.48,
    baseWidth * 0.42,
    theme
  );
  drawLongBone(
    ctx,
    { x: a.x - nx * sep, y: a.y - ny * sep, v: a.v },
    { x: b.x - nx * sep, y: b.y - ny * sep, v: b.v },
    baseWidth * 0.38,
    baseWidth * 0.36,
    theme
  );
}

function drawJointCap(ctx: CanvasRenderingContext2D, pt: Pt, radius: number, theme: SkeletonTheme) {
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = theme.jointFill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, radius * 0.22);
  ctx.strokeStyle = theme.boneEdge;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = theme.jointAccent;
  ctx.fill();
}

function drawSpineAndRibcage(
  ctx: CanvasRenderingContext2D,
  neck: Pt,
  pelvisCenter: Pt,
  lShoulder: Pt,
  rShoulder: Pt,
  lHip: Pt,
  rHip: Pt,
  u: number,
  theme: SkeletonTheme
) {
  const torsoAngle = Math.atan2(pelvisCenter.y - neck.y, pelvisCenter.x - neck.x) - Math.PI / 2;
  const torsoLen = Math.hypot(pelvisCenter.x - neck.x, pelvisCenter.y - neck.y);
  const shoulderSpan = Math.hypot(rShoulder.x - lShoulder.x, rShoulder.y - lShoulder.y);
  const hipSpan = Math.hypot(rHip.x - lHip.x, rHip.y - lHip.y);

  // 1. Clavicles (S-curved collarbones)
  const sternumTop = {
    x: neck.x + (pelvisCenter.x - neck.x) * 0.1,
    y: neck.y + (pelvisCenter.y - neck.y) * 0.1,
    v: 1,
  };
  for (const shoulder of [lShoulder, rShoulder]) {
    const mx = (sternumTop.x + shoulder.x) / 2;
    const my = (sternumTop.y + shoulder.y) / 2;
    ctx.beginPath();
    ctx.moveTo(sternumTop.x, sternumTop.y);
    ctx.quadraticCurveTo(mx, my - 8 * u, shoulder.x, shoulder.y);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, 7.5 * u);
    ctx.strokeStyle = theme.boneFill;
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.strokeStyle = theme.boneEdge;
    ctx.stroke();
  }

  // 2. Ribcage (6 symmetric rib pairs + central sternum plate)
  const ribCenterTop = {
    x: neck.x + (pelvisCenter.x - neck.x) * 0.14,
    y: neck.y + (pelvisCenter.y - neck.y) * 0.14,
  };
  ctx.save();
  ctx.translate(ribCenterTop.x, ribCenterTop.y);
  ctx.rotate(torsoAngle);

  const ribZoneH = torsoLen * 0.56;
  const ribMaxW = Math.max(shoulderSpan * 0.42, 34 * u);
  const ribCount = 6;

  for (let i = 0; i < ribCount; i++) {
    const t = i / (ribCount - 1);
    const y = t * ribZoneH;
    // Narrow at top, widest at mid-chest, tapering at floating ribs
    const widthProfile = Math.sin(0.35 + t * 2.25);
    const halfW = ribMaxW * widthProfile;
    const drop = 10 * u + t * 6 * u;

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, y - 3 * u);
      ctx.bezierCurveTo(
        side * halfW * 0.72,
        y - 4 * u,
        side * halfW,
        y + drop * 0.5,
        side * halfW * (i >= 4 ? 0.58 : 0.24),
        y + drop
      );
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(3, (6.8 - t * 1.6) * u);
      ctx.strokeStyle = theme.boneFill;
      ctx.stroke();
      ctx.lineWidth = Math.max(1, 1.4 * u);
      ctx.strokeStyle = theme.boneEdge;
      ctx.stroke();
    }
  }

  // Sternum breastbone
  ctx.beginPath();
  ctx.roundRect(-5 * u, -2 * u, 10 * u, ribZoneH * 0.68, 5 * u);
  ctx.fillStyle = theme.boneFill;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1.5 * u);
  ctx.strokeStyle = theme.boneEdge;
  ctx.stroke();
  ctx.restore();

  // 3. Segmented Vertebrae Column
  const vertCount = 11;
  for (let i = 0; i < vertCount; i++) {
    const t = i / (vertCount - 1);
    const vx = neck.x + (pelvisCenter.x - neck.x) * t;
    const vy = neck.y + (pelvisCenter.y - neck.y) * t;
    const vw = (10 + t * 5) * u;
    const vh = Math.max(5, (torsoLen / vertCount) * 0.68);

    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(torsoAngle);
    ctx.beginPath();
    ctx.roundRect(-vw / 2, -vh / 2, vw, vh, 3 * u);
    ctx.fillStyle = theme.boneHighlight;
    ctx.fill();
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.strokeStyle = theme.boneEdge;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Pelvis (Iliac crests + sacrum)
  const pelvisAngle = Math.atan2(rHip.y - lHip.y, rHip.x - lHip.x);
  const pW = Math.max(hipSpan * 0.66, 36 * u);
  const pH = Math.max(24 * u, pW * 0.44);

  ctx.save();
  ctx.translate(pelvisCenter.x, pelvisCenter.y);
  ctx.rotate(pelvisAngle);

  ctx.beginPath();
  ctx.moveTo(-pW, -pH * 0.45);
  ctx.quadraticCurveTo(-pW * 0.45, -pH * 0.9, 0, -pH * 0.35);
  ctx.quadraticCurveTo(pW * 0.45, -pH * 0.9, pW, -pH * 0.45);
  ctx.quadraticCurveTo(pW * 1.05, pH * 0.45, pW * 0.48, pH * 0.62);
  ctx.quadraticCurveTo(0, pH * 0.3, -pW * 0.48, pH * 0.62);
  ctx.quadraticCurveTo(-pW * 1.05, pH * 0.45, -pW, -pH * 0.45);
  ctx.closePath();

  ctx.fillStyle = theme.boneFill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, 2 * u);
  ctx.strokeStyle = theme.boneEdge;
  ctx.stroke();

  // Pelvic foramen cutouts for authentic anatomical silhouette
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * pW * 0.38, pH * 0.16, pW * 0.16, pH * 0.18, side * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = theme.socketDark;
    ctx.fill();
  }
  ctx.restore();
}

function drawSkull(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  neck: Pt,
  u: number,
  theme: SkeletonTheme
) {
  const nose = pts[0];
  const lEye = pts[2];
  const rEye = pts[5];
  const lEar = pts[7];
  const rEar = pts[8];
  if (!visible(nose, 0.2)) return;

  // Cervical spine connection
  const skullBase = { x: nose.x, y: nose.y + 18 * u, v: 1 };
  drawLongBone(ctx, neck, skullBase, 9 * u, 6 * u, theme);

  const eyeSpan = visible(lEye, 0.2) && visible(rEye, 0.2) ? Math.hypot(rEye.x - lEye.x, rEye.y - lEye.y) : 34 * u;
  const earSpan = visible(lEar, 0.2) && visible(rEar, 0.2) ? Math.hypot(rEar.x - lEar.x, rEar.y - lEar.y) : eyeSpan * 2.1;
  const headR = Math.max(26 * u, Math.min(58 * u, Math.max(earSpan * 0.46, eyeSpan * 0.95)));

  const tilt =
    visible(lEye, 0.2) && visible(rEye, 0.2)
      ? Math.atan2(rEye.y - lEye.y, rEye.x - lEye.x)
      : 0;

  ctx.save();
  ctx.translate(nose.x, nose.y - headR * 0.18);
  ctx.rotate(tilt);

  // Cranium + Jawbone silhouette
  ctx.beginPath();
  ctx.arc(0, -headR * 0.14, headR * 0.86, Math.PI * 0.88, Math.PI * 2.12);
  ctx.lineTo(headR * 0.72, headR * 0.48);
  ctx.lineTo(headR * 0.46, headR * 0.98);
  ctx.lineTo(-headR * 0.46, headR * 0.98);
  ctx.lineTo(-headR * 0.72, headR * 0.48);
  ctx.closePath();

  ctx.fillStyle = theme.boneFill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2.2 * u);
  ctx.strokeStyle = theme.boneEdge;
  ctx.stroke();

  // Cheekbone shadow arches
  ctx.strokeStyle = theme.boneEdge;
  ctx.lineWidth = Math.max(1, 1.5 * u);
  ctx.beginPath();
  ctx.moveTo(-headR * 0.74, headR * 0.34);
  ctx.quadraticCurveTo(-headR * 0.45, headR * 0.46, -headR * 0.28, headR * 0.62);
  ctx.moveTo(headR * 0.74, headR * 0.34);
  ctx.quadraticCurveTo(headR * 0.45, headR * 0.46, headR * 0.28, headR * 0.62);
  ctx.stroke();

  // Eye sockets
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * headR * 0.34, headR * 0.08, headR * 0.21, headR * 0.18, side * -0.1, 0, Math.PI * 2);
    ctx.fillStyle = theme.socketDark;
    ctx.fill();

    if (theme.id !== 'ivory') {
      ctx.beginPath();
      ctx.arc(side * headR * 0.34, headR * 0.08, headR * 0.05, 0, Math.PI * 2);
      ctx.fillStyle = theme.jointAccent;
      ctx.fill();
    }
  }

  // Nasal cavity triangle
  ctx.beginPath();
  ctx.moveTo(0, headR * 0.22);
  ctx.lineTo(headR * 0.11, headR * 0.46);
  ctx.lineTo(-headR * 0.11, headR * 0.46);
  ctx.closePath();
  ctx.fillStyle = theme.socketDark;
  ctx.fill();

  // Stylized teeth / jaw suture lines
  ctx.strokeStyle = theme.socketDark;
  ctx.lineWidth = Math.max(1.2, 1.6 * u);
  ctx.beginPath();
  ctx.moveTo(-headR * 0.34, headR * 0.74);
  ctx.lineTo(headR * 0.34, headR * 0.74);
  for (let tx = -2; tx <= 2; tx++) {
    ctx.moveTo(tx * headR * 0.11, headR * 0.64);
    ctx.lineTo(tx * headR * 0.11, headR * 0.84);
  }
  ctx.stroke();

  ctx.restore();
}

export function drawArticulatedHand(
  ctx: CanvasRenderingContext2D,
  handPts: Pt[],
  theme: SkeletonTheme
) {
  const wrist = handPts[0];
  const midMcp = handPts[9];
  if (!wrist || !midMcp) return;

  const palmScale = Math.max(18, Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y));
  const fingerBaseW = Math.max(3.2, palmScale * 0.11);

  // Carpal / palm arch bridges
  const mcpIndices = [5, 9, 13, 17];
  for (let i = 0; i < mcpIndices.length - 1; i++) {
    drawLongBone(ctx, handPts[mcpIndices[i]], handPts[mcpIndices[i + 1]], fingerBaseW * 0.85, fingerBaseW * 0.55, theme);
  }

  // Metacarpals + Phalanges for all 5 fingers
  for (const chain of HAND_FINGER_CHAINS) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = handPts[chain[i]];
      const b = handPts[chain[i + 1]];
      const taper = 1 - i * 0.16;
      drawLongBone(ctx, a, b, fingerBaseW * taper, fingerBaseW * 0.58 * taper, theme);
    }
    for (let i = 1; i < chain.length; i++) {
      drawJointCap(ctx, handPts[chain[i]], Math.max(2.2, fingerBaseW * (0.6 - i * 0.08)), theme);
    }
  }

  drawJointCap(ctx, wrist, Math.max(4, fingerBaseW * 1.15), theme);
}

export function drawFullBodySkeleton(
  ctx: CanvasRenderingContext2D,
  posePts: Pt[],
  matchedHands: (Pt[] | null)[], // [leftHand, rightHand]
  theme: SkeletonTheme
) {
  const lShoulder = posePts[11];
  const rShoulder = posePts[12];
  const lElbow = posePts[13];
  const rElbow = posePts[14];
  const lWrist = posePts[15];
  const rWrist = posePts[16];
  const lHip = posePts[23];
  const rHip = posePts[24];
  const lKnee = posePts[25];
  const rKnee = posePts[26];
  const lAnkle = posePts[27];
  const rAnkle = posePts[28];

  const hasShoulders = visible(lShoulder, 0.25) && visible(rShoulder, 0.25);
  if (!hasShoulders) return;

  const shoulderSpan = Math.hypot(rShoulder.x - lShoulder.x, rShoulder.y - lShoulder.y);
  const u = Math.max(0.45, Math.min(2.1, shoulderSpan / 135));
  const neck = mid(lShoulder, rShoulder);

  const hasHips = visible(lHip, 0.22) && visible(rHip, 0.22);
  const effectiveLHip = hasHips ? lHip : { x: lShoulder.x + (rShoulder.x - lShoulder.x) * 0.18, y: neck.y + shoulderSpan * 1.35, v: 0.5 };
  const effectiveRHip = hasHips ? rHip : { x: rShoulder.x - (rShoulder.x - lShoulder.x) * 0.18, y: neck.y + shoulderSpan * 1.35, v: 0.5 };
  const pelvisCenter = mid(effectiveLHip, effectiveRHip);

  // 1. Torso: Spine, Ribcage, Clavicles, Pelvis
  drawSpineAndRibcage(ctx, neck, pelvisCenter, lShoulder, rShoulder, effectiveLHip, effectiveRHip, u, theme);

  // 2. Legs (Femur, Tibia/Fibula, Foot)
  if (hasHips) {
    const legSpecs: [Pt, Pt | undefined, Pt | undefined, Pt | undefined, Pt | undefined][] = [
      [lHip, lKnee, lAnkle, posePts[29], posePts[31]],
      [rHip, rKnee, rAnkle, posePts[30], posePts[32]],
    ];
    for (const [hip, knee, ankle, heel, footIdx] of legSpecs) {
      if (visible(knee, 0.25)) {
        drawLongBone(ctx, hip, knee, 13 * u, 10 * u, theme);
        drawJointCap(ctx, knee, 9.5 * u, theme);

        if (visible(ankle, 0.25)) {
          drawPairedLimbBones(ctx, knee, ankle, 11 * u, theme);
          drawJointCap(ctx, ankle, 7.5 * u, theme);

          if (visible(heel, 0.2) && visible(footIdx, 0.2)) {
            drawLongBone(ctx, ankle, heel, 6 * u, 4.5 * u, theme);
            drawLongBone(ctx, heel, footIdx, 6 * u, 4.5 * u, theme);
            drawLongBone(ctx, ankle, footIdx, 5.5 * u, 4 * u, theme);
          }
        }
      }
      drawJointCap(ctx, hip, 9.5 * u, theme);
    }
  }

  // 3. Arms (Humerus, Radius/Ulna)
  const armSpecs: [Pt, Pt | undefined, Pt | undefined, Pt[] | null, Pt | undefined, Pt | undefined, Pt | undefined][] = [
    [lShoulder, lElbow, lWrist, matchedHands[0], posePts[17], posePts[19], posePts[21]],
    [rShoulder, rElbow, rWrist, matchedHands[1], posePts[18], posePts[20], posePts[22]],
  ];

  for (const [shoulder, elbow, wrist, detailedHand, pinky, index, thumb] of armSpecs) {
    if (visible(elbow, 0.25)) {
      drawLongBone(ctx, shoulder, elbow, 10.5 * u, 8.5 * u, theme);
      drawJointCap(ctx, elbow, 8 * u, theme);

      if (visible(wrist, 0.25)) {
        const targetWrist = detailedHand ? detailedHand[0] : wrist;
        drawPairedLimbBones(ctx, elbow, targetWrist, 9.5 * u, theme);

        if (detailedHand) {
          drawArticulatedHand(ctx, detailedHand, theme);
        } else {
          // Fallback pose-level hand bones if HandLandmarker hasn't locked yet
          for (const tip of [thumb, index, pinky]) {
            if (visible(tip, 0.25)) {
              drawLongBone(ctx, wrist, tip, 4.5 * u, 3.5 * u, theme);
            }
          }
          drawJointCap(ctx, wrist, 6.5 * u, theme);
        }
      }
    }
    drawJointCap(ctx, shoulder, 9 * u, theme);
  }

  // 4. Skull & Cervical Spine
  drawSkull(ctx, posePts, neck, u, theme);
}

