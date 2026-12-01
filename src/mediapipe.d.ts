declare module '@mediapipe/tasks-vision' {
  export interface NormalizedLandmark {
    x: number;
    y: number;
    z: number;
    visibility?: number;
  }

  export interface Category {
    score: number;
    index: number;
    categoryName: string;
    displayName: string;
  }

  export interface HandLandmarkerResult {
    landmarks: NormalizedLandmark[][];
    worldLandmarks: NormalizedLandmark[][];
    handednesses: Category[][];
  }

  export interface PoseLandmarkerResult {
    landmarks: NormalizedLandmark[][];
    worldLandmarks: NormalizedLandmark[][];
  }

  export class FilesetResolver {
    static forVisionTasks(url: string): Promise<unknown>;
  }

  export class HandLandmarker {
    static createFromOptions(vision: unknown, options: Record<string, unknown>): Promise<HandLandmarker>;
    detectForVideo(video: HTMLVideoElement, timestamp: number): HandLandmarkerResult;
    close(): void;
  }

  export class PoseLandmarker {
    static createFromOptions(vision: unknown, options: Record<string, unknown>): Promise<PoseLandmarker>;
    detectForVideo(video: HTMLVideoElement, timestamp: number): PoseLandmarkerResult;
    close(): void;
  }
}

