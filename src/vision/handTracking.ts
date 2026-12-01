import {
  FilesetResolver,
  HandLandmarker,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export interface HandTrackingFrame {
  detected: boolean;
  landmarks: NormalizedLandmark[];
  handedness: string;
  confidence: number;
  wrist: NormalizedLandmark | null;
  thumbTip: NormalizedLandmark | null;
  indexTip: NormalizedLandmark | null;
  middleTip: NormalizedLandmark | null;
  ringTip: NormalizedLandmark | null;
  littleTip: NormalizedLandmark | null;
  timestampMs: number;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const KEY_TIP_INDICES = new Set([0, 4, 8, 12, 16, 20]);

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private ready = false;
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private lastFrame: HandTrackingFrame | null = null;

  public isReady(): boolean {
    return this.ready;
  }

  public async initialize(): Promise<void> {
    if (this.ready && this.landmarker) return;

    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm'
    );

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/models/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/models/hand_landmarker.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }

    this.ready = true;
  }

  public detect(video: HTMLVideoElement): HandTrackingFrame {
    const rawNow = performance.now();
    const now = rawNow > this.lastTimestampMs ? rawNow : this.lastTimestampMs + 1;

    if (
      !this.landmarker ||
      !this.ready ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return this.emptyFrame(now);
    }

    // Return cached frame on duplicate video frames (e.g. 60Hz RAF on 30fps cam)
    // so hand detection does not flicker off every other frame.
    if (video.currentTime === this.lastVideoTime && this.lastFrame) {
      return this.lastFrame;
    }
    this.lastVideoTime = video.currentTime;
    this.lastTimestampMs = now;

    const result = this.landmarker.detectForVideo(video, now);
    if (!result.landmarks || result.landmarks.length === 0) {
      const empty = this.emptyFrame(now);
      this.lastFrame = empty;
      return empty;
    }

    const landmarks = result.landmarks[0];
    const handednessEntry = result.handednesses?.[0]?.[0];

    const frame: HandTrackingFrame = {
      detected: true,
      landmarks,
      handedness: handednessEntry?.categoryName ?? 'Right',
      confidence: handednessEntry?.score ?? 0.9,
      wrist: landmarks[0] ?? null,
      thumbTip: landmarks[4] ?? null,
      indexTip: landmarks[8] ?? null,
      middleTip: landmarks[12] ?? null,
      ringTip: landmarks[16] ?? null,
      littleTip: landmarks[20] ?? null,
      timestampMs: now,
    };
    this.lastFrame = frame;
    return frame;
  }

  public dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.ready = false;
    this.lastFrame = null;
  }

  private emptyFrame(timestampMs: number): HandTrackingFrame {
    return {
      detected: false,
      landmarks: [],
      handedness: 'None',
      confidence: 0,
      wrist: null,
      thumbTip: null,
      indexTip: null,
      middleTip: null,
      ringTip: null,
      littleTip: null,
      timestampMs,
    };
  }
}

export function drawHandOverlay(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  mirrored = true
): void {
  ctx.clearRect(0, 0, width, height);
  if (landmarks.length === 0) return;

  const mapX = (x: number) => (mirrored ? (1 - x) * width : x * width);
  const mapY = (y: number) => y * height;

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.78)';
  for (const [a, b] of HAND_CONNECTIONS) {
    const lmA = landmarks[a];
    const lmB = landmarks[b];
    if (!lmA || !lmB) continue;
    ctx.beginPath();
    ctx.moveTo(mapX(lmA.x), mapY(lmA.y));
    ctx.lineTo(mapX(lmB.x), mapY(lmB.y));
    ctx.stroke();
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const x = mapX(lm.x);
    const y = mapY(lm.y);
    const isKey = KEY_TIP_INDICES.has(i);

    ctx.beginPath();
    ctx.arc(x, y, isKey ? 5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = isKey ? '#ff7a18' : '#00e5ff';
    ctx.fill();
    if (isKey) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }
}
