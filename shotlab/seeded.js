/**
 * Browser-portable classical basketball tracker near a known shooting wrist.
 *
 * Zero dependencies — works identically in browser (Canvas ImageData) and Node.
 * Uses a single-click seed (cx, cy, r) on one clear frame to learn the ball's
 * YCbCr appearance (weighted toward chromaticity Cb, Cr over luminance Y) and
 * radius r0, then tracks frame-to-frame inside a small ROI using:
 *   1. Soft-capped sign-agnostic luminance radial gradient + 16-angle coverage
 *   2. Signed INWARD radial gradient of P(ball | Y, Cb, Cr)
 *   3. Inner-disk vs outer-annulus color-probability ring contrast
 *   4. Constant-velocity prediction with damping + strict abstention gate
 *
 * Stops reporting positions when the observed circle no longer fits.
 */

export function rgbToYCbCr(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [y, cb, cr];
}

function makeUnitCircle(n) {
  const ux = new Float32Array(n);
  const uy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    ux[i] = Math.cos(a);
    uy[i] = Math.sin(a);
  }
  return { ux, uy };
}

const RING16 = makeUnitCircle(16);
const RING12 = makeUnitCircle(12);

/**
 * Learn ball appearance model from a single user click (cx, cy) and radius r.
 * @param {Uint8ClampedArray|Uint8Array} rgba - Full-frame RGBA pixels
 * @param {number} width
 * @param {number} height
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 */
export function learnBallSeed(rgba, width, height, cx, cy, r) {
  const rad = 0.65 * r;
  const rad2 = rad * rad;
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(width - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(height - 1, Math.ceil(cy + rad));

  const ys = [];
  const cbs = [];
  const crs = [];
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy > rad2) continue;
      const idx = (y * width + x) * 4;
      const [lv, cb, cr] = rgbToYCbCr(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      ys.push(lv);
      cbs.push(cb);
      crs.push(cr);
    }
  }
  if (ys.length < 16) {
    throw new Error("Seed circle has too few in-bounds pixels");
  }
  const medStd = (arr) => {
    const s = Float32Array.from(arr).sort();
    const med = s[s.length >> 1];
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    const mean = sum / arr.length;
    let varSum = 0;
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i] - mean;
      varSum += d * d;
    }
    return { med, std: Math.sqrt(varSum / arr.length) };
  };
  const sy = medStd(ys);
  const scb = medStd(cbs);
  const scr = medStd(crs);
  return {
    r,
    yMed: sy.med,
    cbMed: scb.med,
    crMed: scr.med,
    yStd: Math.max(24, sy.std * 2.0),
    cbStd: Math.max(7, Math.min(14, scb.std * 2.2)),
    crStd: Math.max(8, Math.min(16, scr.std * 2.2)),
  };
}

function computeSobel(field, w, h, gxOut, gyOut, magOut) {
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const tl = field[i - w - 1],
        tc = field[i - w],
        tr = field[i - w + 1];
      const ml = field[i - 1],
        mr = field[i + 1];
      const bl = field[i + w - 1],
        bc = field[i + w],
        br = field[i + w + 1];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) * 0.25;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) * 0.25;
      gxOut[i] = gx;
      gyOut[i] = gy;
      magOut[i] = Math.hypot(gx, gy);
    }
  }
}

function percentile90(arr) {
  // Fast sampled p90 (every 4th element) for browser speed
  const sample = [];
  for (let i = 0; i < arr.length; i += 4) sample.push(arr[i]);
  sample.sort((a, b) => a - b);
  return sample[Math.floor(sample.length * 0.9)] || 0;
}

/**
 * Stateful lightweight ball tracker.
 * Call seed(rgba, w, h, cx, cy, r) once, then step(rgba, w, h, wristHint?) per frame.
 */
export class BallTracker {
  constructor(opts = {}) {
    this.scale = opts.scale ?? 2;
    this.centerStep = opts.centerStep ?? 2;
    this.scoreThr = opts.scoreThr ?? 0.25;
    this.minPIn = opts.minPIn ?? 0.42;
    this.minContrast = opts.minContrast ?? 0.22;
    this.minPCov = opts.minPCov ?? 0.37;
    this.minLCov = opts.minLCov ?? 0.62;
    this.reacquireThr = opts.reacquireThr ?? 0.34;
    this.useVelocity = opts.useVelocity ?? true;
    this.useWristReacquire = opts.useWristReacquire ?? false;
    this.model = null;
    this.lastXY = null;
    this.vel = [0, 0];
    this.missed = 0;
  }

  seed(rgba, width, height, cx, cy, r) {
    this.model = learnBallSeed(rgba, width, height, cx, cy, r);
    this.lastXY = [cx, cy];
    this.vel = [0, 0];
    this.missed = 0;
    return this.model;
  }

  /**
   * Detect ball center on a frame. Returns { present: true, x, y, r, score, ... }
   * or { present: false, reason, score, ... } when abstaining.
   */
  step(rgba, width, height, wristHint = null) {
    if (!this.model) {
      return { present: false, reason: "unseeded", score: 0 };
    }
    const r0 = this.model.r;
    const sc = this.scale;

    let px, py;
    if (this.lastXY) {
      const m = this.useVelocity ? Math.min(this.missed + 1, 2) : 0;
      px = this.lastXY[0] + this.vel[0] * m;
      py = this.lastXY[1] + this.vel[1] * m;
      if (this.useWristReacquire && wristHint && this.missed >= 4) {
        px = wristHint[0];
        py = wristHint[1];
      }
    } else if (wristHint) {
      px = wristHint[0];
      py = wristHint[1];
    } else {
      return { present: false, reason: "no_prior", score: 0 };
    }

    const half = Math.max(36, Math.floor(r0 * (3.2 + Math.min(this.missed, 4) * 0.4)));
    const x0 = Math.max(0, Math.floor(px - half));
    const y0 = Math.max(0, Math.floor(py - half));
    const x1 = Math.min(width, Math.floor(px + half));
    const y1 = Math.min(height, Math.floor(py + half));
    const sw = Math.floor((x1 - x0) / sc);
    const sh = Math.floor((y1 - y0) / sc);
    if (sw < 16 || sh < 16) {
      this.missed++;
      return { present: false, reason: "oob", score: 0 };
    }

    const n = sw * sh;
    const gray = new Float32Array(n);
    const prob = new Float32Array(n);
    const invY = 1 / this.model.yStd;
    const invCb = 1 / this.model.cbStd;
    const invCr = 1 / this.model.crStd;
    const { yMed, cbMed, crMed } = this.model;
    const invSc2 = 1 / (sc * sc);

    for (let sy = 0; sy < sh; sy++) {
      const fy0 = y0 + sy * sc;
      for (let sx = 0; sx < sw; sx++) {
        const fx0 = x0 + sx * sc;
        let rs = 0,
          gs = 0,
          bs = 0;
        for (let dy = 0; dy < sc; dy++) {
          let rowOff = ((fy0 + dy) * width + fx0) * 4;
          for (let dx = 0; dx < sc; dx++) {
            rs += rgba[rowOff];
            gs += rgba[rowOff + 1];
            bs += rgba[rowOff + 2];
            rowOff += 4;
          }
        }
        const rr = rs * invSc2;
        const gg = gs * invSc2;
        const bb = bs * invSc2;
        const [lv, cb, cr] = rgbToYCbCr(rr, gg, bb);
        const i = sy * sw + sx;
        gray[i] = lv;
        const dy = (lv - yMed) * invY;
        const dcb = (cb - cbMed) * invCb;
        const dcr = (cr - crMed) * invCr;
        prob[i] = Math.exp(-0.4 * (0.2 * dy * dy + dcb * dcb + dcr * dcr));
      }
    }

    const lgx = new Float32Array(n),
      lgy = new Float32Array(n),
      lmag = new Float32Array(n);
    computeSobel(gray, sw, sh, lgx, lgy, lmag);
    const lScale = Math.max(12, Math.min(35, percentile90(lmag) + 1e-6));
    for (let i = 0; i < n; i++) {
      const m = lmag[i];
      if (m > 1) {
        const w = Math.tanh(m / lScale) / m;
        lgx[i] *= w;
        lgy[i] *= w;
      } else {
        lgx[i] = 0;
        lgy[i] = 0;
      }
    }

    const pgx = new Float32Array(n),
      pgy = new Float32Array(n),
      pmag = new Float32Array(n);
    computeSobel(prob, sw, sh, pgx, pgy, pmag);
    for (let i = 0; i < n; i++) {
      const m = pmag[i];
      if (m > 0.01) {
        const w = Math.tanh(m / 0.14) / m;
        pgx[i] *= w;
        pgy[i] *= w;
      } else {
        pgx[i] = 0;
        pgy[i] = 0;
      }
    }

    const radii = [Math.round(r0 * 0.92), Math.round(r0), Math.round(r0 * 1.08)];
    const minRPx = radii[0] / sc;
    const margin = Math.max(6, Math.floor(minRPx * 0.25));
    const step = this.centerStep;
    const priorSigma = Math.max(55, r0 * 1.1);
    const inv2Sig2 = 0.5 / (priorSigma * priorSigma);

    let best = null;
    for (const rFull of radii) {
      const r = rFull / sc;
      const rdx16 = new Int32Array(16),
        rdy16 = new Int32Array(16);
      const odx16 = new Int32Array(16),
        ody16 = new Int32Array(16);
      for (let k = 0; k < 16; k++) {
        rdx16[k] = Math.round(RING16.ux[k] * r);
        rdy16[k] = Math.round(RING16.uy[k] * r);
        odx16[k] = Math.round(RING16.ux[k] * r * 1.28);
        ody16[k] = Math.round(RING16.uy[k] * r * 1.28);
      }
      const idx1_12 = new Int32Array(12),
        idy1_12 = new Int32Array(12);
      const idx2_12 = new Int32Array(12),
        idy2_12 = new Int32Array(12);
      for (let k = 0; k < 12; k++) {
        idx1_12[k] = Math.round(RING12.ux[k] * r * 0.35);
        idy1_12[k] = Math.round(RING12.uy[k] * r * 0.35);
        idx2_12[k] = Math.round(RING12.ux[k] * r * 0.68);
        idy2_12[k] = Math.round(RING12.uy[k] * r * 0.68);
      }

      for (let gy = margin; gy < sh - margin; gy += step) {
        const fy = y0 + (gy + 0.5) * sc;
        for (let gx = margin; gx < sw - margin; gx += step) {
          let nValid = 0,
            lSum = 0,
            lHits = 0,
            pSum = 0,
            pHits = 0;
          let oValid = 0,
            oSum = 0;
          for (let k = 0; k < 16; k++) {
            const sx = gx + rdx16[k];
            const sy = gy + rdy16[k];
            if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
              nValid++;
              const idx = sy * sw + sx;
              const ux = RING16.ux[k],
                uy = RING16.uy[k];
              const la = Math.abs(lgx[idx] * ux + lgy[idx] * uy);
              lSum += la;
              if (la > 0.25) lHits++;
              const pi = -(pgx[idx] * ux + pgy[idx] * uy);
              pSum += pi < -0.25 ? -0.25 : pi > 1 ? 1 : pi;
              if (pi > 0.12) pHits++;
            }
            const ox = gx + odx16[k];
            const oy = gy + ody16[k];
            if (ox >= 0 && ox < sw && oy >= 0 && oy < sh) {
              oValid++;
              oSum += prob[oy * sw + ox];
            }
          }
          if (nValid < 11) continue;

          // Quick inner disk color mean
          let inSum = prob[gy * sw + gx];
          let inCnt = 1;
          for (let k = 0; k < 12; k++) {
            const xA = Math.min(sw - 1, Math.max(0, gx + idx1_12[k]));
            const yA = Math.min(sh - 1, Math.max(0, gy + idy1_12[k]));
            const xB = Math.min(sw - 1, Math.max(0, gx + idx2_12[k]));
            const yB = Math.min(sh - 1, Math.max(0, gy + idy2_12[k]));
            inSum += prob[yA * sw + xA] + prob[yB * sw + xB];
            inCnt += 2;
          }
          const pIn = inSum / inCnt;
          const pOut = oSum / Math.max(oValid, 6);
          const contrast = Math.max(0, Math.min(1, pIn - 0.9 * pOut));

          const denom = Math.max(nValid, 10);
          const lMean = lSum / denom;
          const lCov = lHits / denom;
          const pMean = Math.max(0, Math.min(1, pSum / denom));
          const pCov = pHits / denom;

          let raw =
            0.45 * (lMean * (0.4 + 0.6 * lCov)) +
            0.35 * (pMean * (0.35 + 0.65 * pCov)) +
            0.2 * (contrast * pIn);
          raw *= Math.min(1, pIn / 0.35);

          const fx = x0 + (gx + 0.5) * sc;
          const fyC = fy;
          const ddx = fx - px,
            ddy = fyC - py;
          raw *= 0.72 + 0.28 * Math.exp(-(ddx * ddx + ddy * ddy) * inv2Sig2);

          if (!best || raw > best.score) {
            best = {
              x: fx,
              y: fyC,
              r: rFull,
              score: raw,
              pIn,
              pOut,
              contrast,
              pCov,
              lCov,
              lMean,
              pMean,
            };
          }
        }
      }
    }

    const reqThr = this.missed >= 2 ? this.reacquireThr : this.scoreThr;
    const abstain =
      !best ||
      best.score < reqThr ||
      best.pIn < this.minPIn ||
      best.contrast < this.minContrast ||
      (best.pCov < this.minPCov && best.lCov < this.minLCov);

    if (abstain) {
      this.missed++;
      this.vel = [this.vel[0] * 0.5, this.vel[1] * 0.5];
      return {
        present: false,
        reason: "low_confidence",
        score: best ? best.score : 0,
        ...(best ? { pIn: best.pIn, contrast: best.contrast, pCov: best.pCov, lCov: best.lCov } : {}),
      };
    }

    if (this.missed === 0 && this.useVelocity && this.lastXY) {
      const vx = 0.55 * this.vel[0] + 0.45 * (best.x - this.lastXY[0]);
      const vy = 0.55 * this.vel[1] + 0.45 * (best.y - this.lastXY[1]);
      this.vel = [Math.max(-32, Math.min(32, vx)), Math.max(-32, Math.min(32, vy))];
    } else {
      this.vel = [0, 0];
    }
    this.lastXY = [best.x, best.y];
    this.missed = 0;
    return { present: true, ...best };
  }
}

// Track forward from the optional user-specified circle in video coordinates.
// Never substitute a predicted position for an unobserved ball.
export function seededSampler(seed, video) {
  if (!seed) return () => null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const tracker = new BallTracker({ scale: 1, centerStep: 2 });
  let lost = false;
  return (source, t) => {
    if (lost || t < seed.t - 0.001) return null;
    const { width, height } = source;
    if (!tracker.model) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const scale = width / video.videoWidth;
    if (!tracker.model) {
      tracker.seed(pixels, width, height, seed.x * scale, seed.y * scale, seed.r * scale);
      return { x: seed.x, y: seed.y, r: seed.r, seed: true };
    }
    const point = tracker.step(pixels, width, height);
    if (tracker.missed >= 10) lost = true;
    return point.present ? { x: point.x / scale, y: point.y / scale, r: point.r / scale } : null;
  };
}
