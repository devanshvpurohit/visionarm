import * as ort from 'onnxruntime-web';

export interface DepthFrameResult {
  width: number;
  height: number;
  /** Normalized [0..1] relative inverse depth map (1 = closest, 0 = farthest) */
  normalizedMap: Float32Array;
  /** Relative proximity [0..1] sampled at hand coordinates (null if no hand) */
  handRelativeProximity: number | null;
  /** Dynamic-range / spatial-contrast quality indicator [0..1] */
  qualityScore: number;
  inferenceTimeMs: number;
}

const INPUT_SIZE = 256;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

function turboColormap(v: number): [number, number, number] {
  // Smooth industrial inferno/cyan-orange depth palette:
  // 0.0 (far) = deep navy/indigo -> 0.5 = cyan/teal -> 1.0 (near) = bright orange/amber
  const t = Math.max(0, Math.min(1, v));
  if (t < 0.35) {
    const k = t / 0.35;
    return [Math.round(12 + k * 10), Math.round(18 + k * 90), Math.round(48 + k * 140)];
  }
  if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    return [Math.round(22 + k * 200), Math.round(108 + k * 120), Math.round(188 - k * 110)];
  }
  const k = (t - 0.7) / 0.3;
  return [Math.round(222 + k * 33), Math.round(228 - k * 80), Math.round(78 - k * 45)];
}

export class MidasDepthEstimator {
  private session: ort.InferenceSession | null = null;
  private inputName = 'input';
  private ready = false;
  private loading = false;
  private offscreenCanvas: HTMLCanvasElement;
  private offscreenCtx: CanvasRenderingContext2D;
  private running = false;

  constructor() {
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = INPUT_SIZE;
    this.offscreenCanvas.height = INPUT_SIZE;
    const ctx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to create 2D context for MiDaS preprocessing');
    this.offscreenCtx = ctx;
  }

  public isReady(): boolean {
    return this.ready;
  }

  public isLoading(): boolean {
    return this.loading;
  }

  public async initialize(modelUrl = '/models/midas.onnx'): Promise<void> {
    if (this.ready || this.loading) return;
    this.loading = true;

    try {
      ort.env.wasm.wasmPaths =
        'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/';
      ort.env.wasm.numThreads = 1;

      const providers: ort.InferenceSession.ExecutionProviderConfig[] = ['wasm'];
      try {
        this.session = await ort.InferenceSession.create(modelUrl, {
          executionProviders: providers,
          graphOptimizationLevel: 'all',
        });
      } catch {
        // Fallback to HuggingFace CDN if local model asset is not bundled
        this.session = await ort.InferenceSession.create(
          'https://huggingface.co/julienkay/sentis-MiDaS/resolve/main/onnx/midas_v21_small_256.onnx',
          {
            executionProviders: providers,
            graphOptimizationLevel: 'all',
          }
        );
      }

      this.inputName = this.session.inputNames[0] ?? 'input';
      this.ready = true;
    } finally {
      this.loading = false;
    }
  }

  public async estimate(
    video: HTMLVideoElement,
    handNormCoord?: { x: number; y: number } | null
  ): Promise<DepthFrameResult | null> {
    if (!this.session || !this.ready || this.running || video.readyState < 2) {
      return null;
    }

    this.running = true;
    const t0 = performance.now();

    try {
      // Draw mirrored frame into 256x256 preprocessing canvas
      this.offscreenCtx.save();
      this.offscreenCtx.scale(-1, 1);
      this.offscreenCtx.drawImage(video, -INPUT_SIZE, 0, INPUT_SIZE, INPUT_SIZE);
      this.offscreenCtx.restore();

      const imageData = this.offscreenCtx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
      const floatInput = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);
      const planeSize = INPUT_SIZE * INPUT_SIZE;

      for (let i = 0; i < planeSize; i++) {
        const idx = i * 4;
        floatInput[i] = (imageData[idx] / 255 - MEAN[0]) / STD[0];
        floatInput[planeSize + i] = (imageData[idx + 1] / 255 - MEAN[1]) / STD[1];
        floatInput[2 * planeSize + i] = (imageData[idx + 2] / 255 - MEAN[2]) / STD[2];
      }

      const inputTensor = new ort.Tensor('float32', floatInput, [
        1,
        3,
        INPUT_SIZE,
        INPUT_SIZE,
      ]);

      const outputs = await this.session.run({ [this.inputName]: inputTensor });
      const firstOutputName = this.session.outputNames[0];
      const rawTensor = outputs[firstOutputName];
      const rawData = rawTensor.data as Float32Array;

      const dims = rawTensor.dims;
      const outH = dims.length >= 3 ? dims[dims.length - 2] : INPUT_SIZE;
      const outW = dims.length >= 2 ? dims[dims.length - 1] : INPUT_SIZE;

      let minVal = Infinity;
      let maxVal = -Infinity;
      for (let i = 0; i < rawData.length; i++) {
        const v = rawData[i];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }

      const range = Math.max(1e-5, maxVal - minVal);
      const normalizedMap = new Float32Array(outW * outH);
      for (let i = 0; i < normalizedMap.length; i++) {
        normalizedMap[i] = (rawData[i] - minVal) / range;
      }

      // Sample hand region (5x5 window) using mirrored x coordinate
      let handRelativeProximity: number | null = null;
      if (handNormCoord) {
        const mx = 1 - handNormCoord.x;
        const cx = Math.max(2, Math.min(outW - 3, Math.round(mx * (outW - 1))));
        const cy = Math.max(2, Math.min(outH - 3, Math.round(handNormCoord.y * (outH - 1))));
        let sum = 0;
        let count = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            sum += normalizedMap[(cy + dy) * outW + (cx + dx)];
            count++;
          }
        }
        handRelativeProximity = sum / count;
      }

      // Quality indicator based on output dynamic range
      const qualityScore = Math.max(0.15, Math.min(1, range / 600));

      return {
        width: outW,
        height: outH,
        normalizedMap,
        handRelativeProximity,
        qualityScore,
        inferenceTimeMs: performance.now() - t0,
      };
    } finally {
      this.running = false;
    }
  }

  public renderToCanvas(
    result: DepthFrameResult,
    targetCanvas: HTMLCanvasElement,
    handNormCoord?: { x: number; y: number } | null
  ): void {
    const { width, height, normalizedMap } = result;
    if (targetCanvas.width !== width || targetCanvas.height !== height) {
      targetCanvas.width = width;
      targetCanvas.height = height;
    }
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(width, height);
    const data = img.data;
    for (let i = 0; i < normalizedMap.length; i++) {
      const [r, g, b] = turboColormap(normalizedMap[i]);
      const p = i * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    if (handNormCoord) {
      const x = (1 - handNormCoord.x) * width;
      const y = handNormCoord.y * height;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  public async dispose(): Promise<void> {
    await this.session?.release();
    this.session = null;
    this.ready = false;
  }
}
