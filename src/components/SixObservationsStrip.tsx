import { useEffect, useRef, useState } from "react";
import { soundManager } from "../lib/soundEffects";
import { useThemeMode } from "../lib/themeMode";
import { applyWordBoldWave, countBoldedWords, splitWords } from "../lib/wordBoldWave";

export interface ObservationItem {
  code: string;
  title: string;
  body: string;
}

const OBSERVATIONS: ObservationItem[] = [
  {
    code: "01",
    title: "YOU ARE NOT CORPORATE BILLBOARD SPACE",
    body: "Modern streetwear and fashion ask you to pay high prices to become walking advertisements for another company's logo. What you wear should communicate your own values and identity—not increase another brand's equity.",
  },
  {
    code: "02",
    title: "THE SYMBOL BELONGS TO THE WEARER",
    body: "A symbol printed on your chest should express something about who you are: conviction, discipline, patience, and purpose. SYMBOLIC remains discreet on the interior label because the primary canvas belongs to you.",
  },
  {
    code: "03",
    title: "CONFIDENT, UNAPOLOGETIC IDENTITY",
    body: "Muslim identity is not a decorative novelty or a fleeting subculture trend. It is a profound worldview defined by dignity, restraint, and unwavering conviction. We express this through sharp, deliberate, uncompromising form.",
  },
  {
    code: "04",
    title: "PERMANENCE OVER THE DROP CYCLE",
    body: "Disposable fast fashion manufactures disposable identity. We build dense 400 GSM combed cotton and high-fire stoneware designed for repeated daily wear and study.",
  },
  {
    code: "05",
    title: "THE HIERARCHY OF WEARING",
    body: "WEARER → STATEMENT & SYMBOL → ARTIFACT → BRAND. In that exact order. The brand is merely the maker; the statement is yours.",
  },
  {
    code: "06",
    title: "OWN LESS, STAND FOR MORE",
    body: "Reject mindless accumulation. Choose deliberate pieces that represent what you refuse to compromise on, and wear them with intentionality.",
  },
];

const OBSERVATION_BODY_WORDS = OBSERVATIONS.map((item) => splitWords(item.body));

interface PathSample {
  x: number;
  y: number;
  s: number;
  scroll: number;
  moveTo?: boolean;
}

interface BuiltStripPath {
  samples: PathSample[];
  totalS: number;
  totalScroll: number;
  minY: number;
  maxY: number;
  strokeWidth: number;
  anchorScrolls: number[];
}

interface ObsMetrics {
  top: number;
  midY: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Pure analytical, strictly tangent-locked (C¹ / C∞) geometry builder.
 * Zero random wobble, zero jitter, zero spline overshoot.
 */
class TangentPathBuilder {
  x: number;
  y: number;
  heading: number; // radians: 0 = +X right, π/2 = +Y down, π = -X left, -π/2 = -Y up
  samples: PathSample[] = [];
  totalS = 0;
  totalScroll = 0;

  constructor(startX: number, startY: number, startHeading: number) {
    this.x = startX;
    this.y = startY;
    this.heading = startHeading;
    this.samples.push({ x: startX, y: startY, s: 0, scroll: 0 });
  }

  private pushPoint(nx: number, ny: number) {
    const prev = this.samples[this.samples.length - 1];
    const dx = nx - prev.x;
    const dy = ny - prev.y;
    const ds = Math.hypot(dx, dy);
    if (ds < 0.01) return;
    this.totalS += ds;
    // Monotonic scroll map: vertical drops ~1:1, horizontal sweeps/upward loops keep gliding smoothly
    this.totalScroll += Math.max(dy, ds * 0.45);
    this.samples.push({ x: nx, y: ny, s: this.totalS, scroll: this.totalScroll });
    this.x = nx;
    this.y = ny;
  }

  /** Lift brush off one viewport edge and emerge cleanly from the opposite viewport edge */
  portalTo(nx: number, ny: number, newHeading: number) {
    this.x = nx;
    this.y = ny;
    this.heading = newHeading;
    this.samples.push({
      x: nx,
      y: ny,
      s: this.totalS,
      scroll: this.totalScroll,
      moveTo: true,
    });
  }

  /**
   * Minimum-bending-energy C²-continuous clamped cubic spline through waypoints.
   * Solves the exact tridiagonal system via Thomas algorithm so position (C⁰),
   * tangent (C¹), AND curvature (C²) are silky smooth across every span with zero kinks.
   */
  addClampedSpline(
    waypoints: Array<{ x: number; y: number }>,
    endHeading: number,
    startHeading?: number
  ) {
    if (waypoints.length === 0) return;
    const pts = [{ x: this.x, y: this.y }, ...waypoints];
    const n = pts.length - 1;

    // Chord-length parameterization prevents overshoot/pinching on uneven spans
    const h: number[] = [];
    for (let i = 0; i < n; i++) {
      const d = Math.max(1, Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));
      h.push(d);
    }

    const sHead = startHeading ?? this.heading;
    const vx0 = Math.cos(sHead);
    const vy0 = Math.sin(sHead);
    const vxn = Math.cos(endHeading);
    const vyn = Math.sin(endHeading);

    const solve1D = (vals: number[], d0: number, dn: number) => {
      // Solve clamped cubic spline second derivatives M[0..n]
      const size = n + 1;
      const a = new Array<number>(size).fill(0);
      const b = new Array<number>(size).fill(0);
      const c = new Array<number>(size).fill(0);
      const rhs = new Array<number>(size).fill(0);

      // Left boundary: 2 h0 M0 + h0 M1 = 6 * ((v1 - v0)/h0 - d0)
      b[0] = 2 * h[0];
      c[0] = h[0];
      rhs[0] = 6 * ((vals[1] - vals[0]) / h[0] - d0);

      for (let i = 1; i < n; i++) {
        a[i] = h[i - 1];
        b[i] = 2 * (h[i - 1] + h[i]);
        c[i] = h[i];
        rhs[i] =
          6 * ((vals[i + 1] - vals[i]) / h[i] - (vals[i] - vals[i - 1]) / h[i - 1]);
      }

      // Right boundary: h_{n-1} M_{n-1} + 2 h_{n-1} M_n = 6 * (dn - (vn - v_{n-1})/h_{n-1})
      a[n] = h[n - 1];
      b[n] = 2 * h[n - 1];
      rhs[n] = 6 * (dn - (vals[n] - vals[n - 1]) / h[n - 1]);

      // Thomas forward elimination
      for (let i = 1; i < size; i++) {
        const w = a[i] / b[i - 1];
        b[i] -= w * c[i - 1];
        rhs[i] -= w * rhs[i - 1];
      }

      // Back substitution
      const M = new Array<number>(size).fill(0);
      M[n] = rhs[n] / b[n];
      for (let i = n - 1; i >= 0; i--) {
        M[i] = (rhs[i] - c[i] * M[i + 1]) / b[i];
      }
      return M;
    };

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const mx = solve1D(xs, vx0, vxn);
    const my = solve1D(ys, vy0, vyn);

    for (let i = 0; i < n; i++) {
      const hi = h[i];
      const steps = Math.max(20, Math.ceil(hi / 2.2));
      for (let j = 1; j <= steps; j++) {
        const u = (hi * j) / steps;
        const v = hi - u;
        const x =
          (mx[i] * v * v * v + mx[i + 1] * u * u * u) / (6 * hi) +
          (xs[i] / hi - (mx[i] * hi) / 6) * v +
          (xs[i + 1] / hi - (mx[i + 1] * hi) / 6) * u;
        const y =
          (my[i] * v * v * v + my[i + 1] * u * u * u) / (6 * hi) +
          (ys[i] / hi - (my[i] * hi) / 6) * v +
          (ys[i + 1] / hi - (my[i + 1] * hi) / 6) * u;
        this.pushPoint(x, y);
      }
    }

    this.heading = endHeading;
  }

  /**
   * Exact constant-radius circular arc around center (cx, cy) from startAngle to endAngle (radians).
   * Guarantees plump, perfectly round bends with zero cone/parabola pinching.
   * Sets heading automatically to the exact exit tangent direction.
   */
  addCircularArc(
    cx: number,
    cy: number,
    radius: number,
    startAngle: number,
    endAngle: number
  ) {
    if (radius <= 0.1 || Math.abs(endAngle - startAngle) < 0.0001) return;
    const arcLen = Math.abs(endAngle - startAngle) * radius;
    const steps = Math.max(24, Math.ceil(arcLen / 1.8));
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / steps;
      const px = cx + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      if (i === 0 && Math.hypot(px - this.x, py - this.y) < 0.5) continue;
      this.pushPoint(px, py);
    }
    this.heading =
      endAngle >= startAngle ? endAngle + Math.PI / 2 : endAngle - Math.PI / 2;
  }

  /**
   * Pure symmetric (C∞) prolate trochoid loop-de-loop:
   * Zero skew and zero belly distortion so the loop eye forms a crisp ~1:1 round circle
   * with perfectly tangent-matched entry and exit flares.
   */
  addRoundLoop(ry: number, side: 1 | -1, rxRatio = 1.44, advRatio = 0.38) {
    if (ry <= 1) return;
    const startX = this.x;
    const startY = this.y;
    const ux = Math.cos(this.heading);
    const uy = Math.sin(this.heading);
    const vx = -uy;
    const vy = ux;
    const rx = ry * rxRatio;
    const advance = ry * advRatio;
    const estLen = 2 * Math.PI * ry * 1.65;
    const steps = Math.max(64, Math.ceil(estLen / 1.8));

    for (let i = 1; i <= steps; i++) {
      const t = (2 * Math.PI * i) / steps;
      const u = advance * t + rx * Math.sin(t);
      const v = side * ry * (1 - Math.cos(t));
      this.pushPoint(startX + ux * u + vx * v, startY + uy * u + vy * v);
    }
  }

  getCurrentScroll(): number {
    return this.totalScroll;
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function arcPoint(cx: number, cy: number, r: number, angle: number) {
  return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
}

function finalizeYScrollMap(samples: PathSample[]): {
  minY: number;
  maxY: number;
  totalScroll: number;
} {
  if (samples.length === 0) return { minY: 0, maxY: 1, totalScroll: 1 };
  const minY = samples[0].y;
  let runningMaxY = minY;
  const monoY = new Array<number>(samples.length);
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].y > runningMaxY) runningMaxY = samples[i].y;
    monoY[i] = runningMaxY;
  }
  const maxY = Math.max(minY + 1, runningMaxY);

  // Lock scroll progress strictly to vertical Y so the brush tip never lags behind
  // Observation 06, while blending any upward loop / portal plateau smoothly by arc length
  let i = 0;
  while (i < samples.length) {
    const val = monoY[i];
    if (i + 1 < samples.length && monoY[i + 1] <= val + 0.01) {
      let j = i;
      while (j + 1 < samples.length && monoY[j + 1] <= val + 0.01) j++;
      // Extend forward slightly into the next downward run so motion never pauses post-loop
      const cap = Math.min(maxY, val + 150);
      let k = j;
      while (k + 1 < samples.length && monoY[k] < cap) k++;

      const startScroll = i > 0 ? Math.max(samples[i - 1].scroll, val - minY) : 0;
      const endScroll = Math.max(startScroll + 0.01, monoY[k] - minY);
      const startS = samples[i].s;
      const sSpan = Math.max(0.001, samples[k].s - startS);

      for (let p = i; p <= k; p++) {
        const frac = (samples[p].s - startS) / sSpan;
        samples[p].scroll = startScroll + (endScroll - startScroll) * frac;
      }
      i = k + 1;
    } else {
      const prevScroll = i > 0 ? samples[i - 1].scroll : 0;
      samples[i].scroll = Math.max(prevScroll, val - minY);
      i++;
    }
  }

  for (let k = 1; k < samples.length; k++) {
    if (samples[k].scroll < samples[k - 1].scroll) {
      samples[k].scroll = samples[k - 1].scroll;
    }
  }

  return { minY, maxY, totalScroll: Math.max(1, samples[samples.length - 1].scroll) };
}

function buildDesktopPath(
  width: number,
  height: number,
  obs: ObsMetrics[],
  headerBottomY: number
): BuiltStripPath {
  // Bold, confident ribbon thickness
  const strokeWidth = clamp(width * 0.032, 26, 44);
  const edgeOff = strokeWidth * 0.85;

  // Estimate vertical breathing room per observation row
  const avgRowH = Math.max(280, (obs[5].bottom - obs[0].top) / 5.5);
  // Large, constant-radius plump circular bends (zero cone shapes!)
  const R = Math.min(clamp(width * 0.14, 105, 190), avgRowH * 0.38);
  const rBowl = R * 0.86;

  // Two pure, balanced, round loops
  const ryLoop = clamp(width * 0.041, 38, 58);
  const loopAdvance = ryLoop * 0.38 * 2 * Math.PI;

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap23 = gap(2, 3);

  // ENTRY (RIGHT EDGE): Smooth sweeping glide down into Bend 1 (left plump bowl beside Obs 02)
  const entryY = Math.max(headerBottomY * 0.4, obs[0].top - 86);
  const b1StartAng = Math.PI * 1.18;
  const b1EndAng = Math.PI * 0.5; // exits exact horizontal RIGHT (heading = 0)
  const b1Cx = clamp(
    width * 0.24,
    width * 0.09 + rBowl,
    Math.max(width * 0.09 + rBowl, width * 0.45 - loopAdvance)
  );
  const b1Cy = obs[1].midY - rBowl * 0.14;
  const b1Start = arcPoint(b1Cx, b1Cy, rBowl, b1StartAng);
  const b1StartHeading = b1StartAng - Math.PI / 2; // CCW

  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI * 0.94);

  pb.addClampedSpline([b1Start], b1StartHeading);
  pb.addCircularArc(b1Cx, b1Cy, rBowl, b1StartAng, b1EndAng);
  pb.addRoundLoop(ryLoop, -1); // upright crisp 1:1 round loop beside Obs 02

  // Sweep cleanly past Obs 03 (right open side) in one monotonic silk curve off the RIGHT edge at gap23
  // Keeping Part 1 strictly on the right eliminates any overlap with Part 2 emerging on the left
  pb.addClampedSpline([{ x: width + edgeOff, y: gap23 - 10 }], Math.PI * 0.08);

  // SINGLE EDGE WRAP: Leave RIGHT side at gap23, emerge simultaneously from opposite LEFT side at gap23
  pb.portalTo(-edgeOff, gap23 + 10, Math.PI * 0.14);

  // Glide gently across Obs 04's open left column directly into Bend 4 (plump right bowl beside Obs 05)
  const b4StartAng = -Math.PI * 0.18;
  const b4EndAng = Math.PI * 0.5; // exits exact horizontal LEFT (heading = π)
  const b4Cx = clamp(
    width * 0.76,
    width * 0.55 + loopAdvance,
    Math.max(width * 0.55 + loopAdvance, width * 0.91 - rBowl)
  );
  const b4Cy = obs[4].midY - rBowl * 0.14;
  const b4Start = arcPoint(b4Cx, b4Cy, rBowl, b4StartAng);
  const b4StartHeading = b4StartAng + Math.PI / 2; // CW

  pb.addClampedSpline([{ x: width * 0.28, y: obs[3].midY }, b4Start], b4StartHeading);
  pb.addCircularArc(b4Cx, b4Cy, rBowl, b4StartAng, b4EndAng);
  pb.addRoundLoop(ryLoop, 1); // upright crisp 1:1 round loop beside Obs 05

  // FINAL EXIT (LEFT EDGE — opposite side from entry)
  const exitY = Math.min(height - strokeWidth * 0.95, obs[5].bottom + 42);
  pb.addClampedSpline([{ x: -edgeOff, y: exitY }], Math.PI * 0.84);

  const { minY, maxY, totalScroll } = finalizeYScrollMap(pb.samples);
  const anchorScrolls = obs.map((o) => Math.max(0, o.top - minY));

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll,
    minY,
    maxY,
    strokeWidth,
    anchorScrolls,
  };
}

function buildMobilePath(width: number, height: number, obs: ObsMetrics[]): BuiltStripPath {
  const strokeWidth = clamp(width * 0.045, 15, 22);
  const edgeOff = strokeWidth * 0.85;
  const ryLoop = clamp(width * 0.09, 28, 42);
  const rBowl = clamp(width * 0.16, 52, 82);

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap45 = gap(4, 5);

  // Enter smoothly from RIGHT screen edge above Obs 01
  const entryY = Math.max(20, obs[0].top - 52);
  const b1Cx = Math.max(width * 0.1 + rBowl, width * 0.3);
  const b1Cy = gap12 - rBowl * 0.8;
  const b1StartAng = Math.PI * 1.18;
  const b1Start = arcPoint(b1Cx, b1Cy, rBowl, b1StartAng);

  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI * 0.92);

  pb.addClampedSpline([b1Start], b1StartAng - Math.PI / 2);
  pb.addCircularArc(b1Cx, b1Cy, rBowl, b1StartAng, Math.PI * 0.5);
  pb.addRoundLoop(ryLoop, -1);

  // Sweep past Obs 03 and exit cleanly OFF the RIGHT edge at gap23 (zero overlap!)
  pb.addClampedSpline([{ x: width + edgeOff, y: gap23 - 10 }], Math.PI * 0.1);

  // SINGLE EDGE WRAP: Leave RIGHT side, emerge smoothly from opposite LEFT side at gap23
  pb.portalTo(-edgeOff, gap23 + 10, Math.PI * 0.14);

  // Smooth curve through Obs 04 into right bowl + Loop 2
  const b4Cx = Math.min(width * 0.9 - rBowl, width * 0.7);
  const b4Cy = gap45 - rBowl * 0.8;
  const b4StartAng = -Math.PI * 0.18;
  pb.addClampedSpline([arcPoint(b4Cx, b4Cy, rBowl, b4StartAng)], b4StartAng + Math.PI / 2);
  pb.addCircularArc(b4Cx, b4Cy, rBowl, b4StartAng, Math.PI * 0.5);
  pb.addRoundLoop(ryLoop, 1);

  // Exit strictly off LEFT side (opposite from entry)
  const exitY = Math.min(height - strokeWidth * 0.95, obs[5].bottom + 42);
  pb.addClampedSpline([{ x: -edgeOff, y: exitY }], Math.PI * 0.84);

  const { minY, maxY, totalScroll } = finalizeYScrollMap(pb.samples);
  const anchorScrolls = obs.map((o) => Math.max(0, o.top - minY));

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll,
    minY,
    maxY,
    strokeWidth,
    anchorScrolls,
  };
}

function drawPartialStrip(
  ctx: CanvasRenderingContext2D,
  built: BuiltStripPath,
  targetScroll: number
) {
  const { samples, totalScroll, strokeWidth } = built;
  if (samples.length < 2 || targetScroll <= 0.1) return;

  ctx.save();
  ctx.strokeStyle = "#ff4500";
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);

  const clamped = Math.min(targetScroll, totalScroll);
  for (let i = 1; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.moveTo) {
      if (cur.scroll <= clamped) {
        ctx.moveTo(cur.x, cur.y);
        continue;
      } else {
        break;
      }
    }
    if (cur.scroll <= clamped) {
      ctx.lineTo(cur.x, cur.y);
    } else {
      const prev = samples[i - 1];
      const span = Math.max(0.0001, cur.scroll - prev.scroll);
      const t = (clamped - prev.scroll) / span;
      ctx.lineTo(prev.x + (cur.x - prev.x) * t, prev.y + (cur.y - prev.y) * t);
      break;
    }
  }

  ctx.stroke();
  ctx.restore();
}

interface SixObservationsStripProps {
  isOptimizedMode?: boolean;
}

export default function SixObservationsStrip({
  isOptimizedMode = false,
}: SixObservationsStripProps) {
  const { isDark } = useThemeMode();
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const sectionRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const obsRefs = useRef<Array<HTMLDivElement | null>>([]);
  const bodyRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const bodyWordRefs = useRef<Array<Array<HTMLSpanElement | null>>>(
    OBSERVATIONS.map(() => [])
  );
  const refreshThemeRef = useRef<(() => void) | null>(null);
  const builtRef = useRef<BuiltStripPath | null>(null);
  const targetScrollRef = useRef(0);
  const currentScrollRef = useRef(0);
  const obsTargetPRef = useRef<number[]>(new Array(OBSERVATIONS.length).fill(0));
  const obsCurrentPRef = useRef<number[]>(new Array(OBSERVATIONS.length).fill(0));
  const prevObsBoldRef = useRef<number[]>(new Array(OBSERVATIONS.length).fill(0));
  const obsSettledRef = useRef<boolean[]>(new Array(OBSERVATIONS.length).fill(false));
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const prefersReducedRef = useRef(false);
  const [revealed, setRevealed] = useState<boolean[]>(() =>
    new Array(OBSERVATIONS.length).fill(false)
  );
  const revealedRef = useRef<boolean[]>(new Array(OBSERVATIONS.length).fill(false));

  useEffect(() => {
    refreshThemeRef.current?.();
  }, [isDark]);

  useEffect(() => {
    // Match App's <MotionConfig reducedMotion="never"> and About.tsx so OS reduced-motion
    // never silently kills observation text animations on phones; honor explicit isOptimizedMode.
    prefersReducedRef.current = isOptimizedMode;
    if (isOptimizedMode) {
      const all = new Array(OBSERVATIONS.length).fill(true);
      revealedRef.current = all;
      setRevealed(all);
    }
  }, [isOptimizedMode]);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let sectionW = 0;
    let sectionH = 0;

    const renderFrame = (scrollVal: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, sectionW, sectionH);
      if (builtRef.current) {
        drawPartialStrip(ctx, builtRef.current, scrollVal);
      }
    };

    const syncReveals = (scrollVal: number) => {
      const built = builtRef.current;
      if (!built || prefersReducedRef.current) return;
      let changed = false;
      const next = [...revealedRef.current];
      for (let i = 0; i < built.anchorScrolls.length; i++) {
        // Reveal cleanly just as the strip approaches each observation (and keep visible once passed)
        const triggerAt = Math.max(0, built.anchorScrolls[i] - 260);
        if (!next[i] && scrollVal >= triggerAt) {
          next[i] = true;
          changed = true;
          soundManager.playObservationReveal(i);
        }
      }
      if (changed) {
        revealedRef.current = next;
        setRevealed(next);
      }
    };

    const applyObservationWordWaves = (emitAudio: boolean) => {
      const darkNow =
        isDarkRef.current || document.documentElement.classList.contains("dark");
      const reduced = prefersReducedRef.current;

      for (let i = 0; i < OBSERVATIONS.length; i++) {
        const nodes = bodyWordRefs.current[i];
        const total = OBSERVATION_BODY_WORDS[i].length;
        const p = reduced ? 1 : obsCurrentPRef.current[i];

        applyWordBoldWave(nodes, p, {
          reduced,
          isDarkMode: darkNow,
          maxStroke: 0.62,
          restOpacity: 0.36,
          spread: 0.92,
          span: 0.08,
        });

        const boldNow = countBoldedWords(total, p, reduced, 0.92, 0.08);
        if (emitAudio && !reduced && boldNow > prevObsBoldRef.current[i]) {
          soundManager.playWordBoldTick(boldNow - 1, total, {
            pitchOffset: 0.92 + i * 0.028,
            isAccent: boldNow === total,
          });
          if (boldNow === total && !obsSettledRef.current[i]) {
            obsSettledRef.current[i] = true;
            soundManager.playTextSettle(0.055);
          }
        }
        if (boldNow < Math.floor(total * 0.5)) {
          obsSettledRef.current[i] = false;
        }
        prevObsBoldRef.current[i] = boldNow;
      }
    };

    const computeTarget = () => {
      const built = builtRef.current;
      const vh = window.visualViewport?.height || window.innerHeight || 800;
      const isMobile = window.innerWidth < 768;

      if (built) {
        const rect = section.getBoundingClientRect();
        // Track directly against the vertical focal line inside the viewport (~72vh)
        // so the strip tip stays right beside each observation and finishes cleanly past 06
        const focalY = vh * 0.74 - rect.top;
        targetScrollRef.current = clamp(focalY - built.minY, 0, built.totalScroll);
      }

      // Compute independent scroll-driven word bolding targets for all six observation bodies
      for (let i = 0; i < OBSERVATIONS.length; i++) {
        if (prefersReducedRef.current) {
          obsTargetPRef.current[i] = 1;
          continue;
        }
        const bEl = bodyRefs.current[i];
        if (!bEl) continue;
        const br = bEl.getBoundingClientRect();
        const startY = vh * (isMobile ? 0.9 : 0.88);
        const endY = vh * (isMobile ? 0.42 : 0.36);
        obsTargetPRef.current[i] = clamp((startY - br.top) / Math.max(1, startY - endY), 0, 1);
      }

      // Immediately ensure any observation currently inside the viewport is readable
      if (!prefersReducedRef.current) {
        let changed = false;
        const next = [...revealedRef.current];
        for (let i = 0; i < obsRefs.current.length; i++) {
          const el = obsRefs.current[i];
          if (!el || next[i]) continue;
          const r = el.getBoundingClientRect();
          if (r.top < vh * 0.92 && r.bottom > 0) {
            next[i] = true;
            changed = true;
            soundManager.playObservationReveal(i);
          }
        }
        if (changed) {
          revealedRef.current = next;
          setRevealed(next);
        }
      }
    };

    const tick = (ts: number) => {
      rafRef.current = null;
      const dt = Math.min(0.05, lastTsRef.current ? (ts - lastTsRef.current) / 1000 : 0.016);
      lastTsRef.current = ts;

      const target = targetScrollRef.current;
      const current = currentScrollRef.current;

      if (prefersReducedRef.current) {
        currentScrollRef.current = target;
        for (let i = 0; i < OBSERVATIONS.length; i++) {
          obsCurrentPRef.current[i] = 1;
        }
        renderFrame(target);
        syncReveals(target);
        applyObservationWordWaves(false);
        return;
      }

      const alpha = 1 - Math.exp(-dt * 12.5);
      const next = current + (target - current) * alpha;
      currentScrollRef.current = Math.abs(target - next) < 0.15 ? target : next;

      const textAlpha = 1 - Math.exp(-dt * 14);
      let maxTextDiff = 0;
      for (let i = 0; i < OBSERVATIONS.length; i++) {
        const t = obsTargetPRef.current[i];
        const c = obsCurrentPRef.current[i];
        const diff = t - c;
        if (Math.abs(diff) < 0.002) {
          obsCurrentPRef.current[i] = t;
        } else {
          obsCurrentPRef.current[i] = c + diff * textAlpha;
          maxTextDiff = Math.max(maxTextDiff, Math.abs(t - obsCurrentPRef.current[i]));
        }
      }

      renderFrame(currentScrollRef.current);
      syncReveals(currentScrollRef.current);
      applyObservationWordWaves(true);

      if (Math.abs(target - currentScrollRef.current) >= 0.15 || maxTextDiff >= 0.002) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        lastTsRef.current = 0;
      }
    };

    const scheduleFrame = () => {
      computeTarget();
      if (prefersReducedRef.current) {
        currentScrollRef.current = targetScrollRef.current;
        renderFrame(currentScrollRef.current);
        return;
      }
      if (rafRef.current === null) {
        lastTsRef.current = 0;
        rafRef.current = window.requestAnimationFrame(tick);
      }
    };

    const rebuild = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const sRect = section.getBoundingClientRect();
      sectionW = Math.max(1, sRect.width);
      sectionH = Math.max(1, sRect.height);

      canvas.width = Math.round(sectionW * dpr);
      canvas.height = Math.round(sectionH * dpr);
      canvas.style.width = `${sectionW}px`;
      canvas.style.height = `${sectionH}px`;

      const obsMetrics: ObsMetrics[] = OBSERVATIONS.map((_, idx) => {
        const el = obsRefs.current[idx];
        if (!el) {
          const fallbackTop = 180 + idx * 520;
          const isRight = idx % 2 === 1;
          return {
            top: fallbackTop,
            midY: fallbackTop + 120,
            bottom: fallbackTop + 240,
            left: isRight ? sectionW * 0.5 : sectionW * 0.08,
            right: isRight ? sectionW * 0.92 : sectionW * 0.48,
          };
        }
        const r = el.getBoundingClientRect();
        const top = r.top - sRect.top;
        const bottom = r.bottom - sRect.top;
        const left = r.left - sRect.left;
        const right = r.right - sRect.left;
        return { top, midY: (top + bottom) * 0.5, bottom, left, right };
      });

      const hRect = headerRef.current?.getBoundingClientRect();
      const headerBottomY = hRect ? hRect.bottom - sRect.top : 120;

      builtRef.current =
        sectionW >= 768
          ? buildDesktopPath(sectionW, sectionH, obsMetrics, headerBottomY)
          : buildMobilePath(sectionW, sectionH, obsMetrics);

      computeTarget();
      if (!didInitialPaint) {
        didInitialPaint = true;
        currentScrollRef.current = targetScrollRef.current;
        for (let i = 0; i < OBSERVATIONS.length; i++) {
          obsCurrentPRef.current[i] = obsTargetPRef.current[i];
        }
        renderFrame(currentScrollRef.current);
        syncReveals(currentScrollRef.current);
        applyObservationWordWaves(false);
      } else {
        renderFrame(currentScrollRef.current);
        if (rafRef.current === null) {
          lastTsRef.current = 0;
          rafRef.current = window.requestAnimationFrame(tick);
        }
      }
    };

    let didInitialPaint = false;
    let lastBuiltW = 0;

    refreshThemeRef.current = () => applyObservationWordWaves(false);

    rebuild();
    lastBuiltW = section.getBoundingClientRect().width;

    const handleResize = () => {
      const nextW = section.getBoundingClientRect().width;
      // Ignore mobile URL-bar height-only jitter so word-bolding ticks never get interrupted
      if (Math.abs(nextW - lastBuiltW) < 4) {
        scheduleFrame();
        return;
      }
      lastBuiltW = nextW;
      rebuild();
    };

    const ro = new ResizeObserver(() => {
      const nextW = section.getBoundingClientRect().width;
      if (Math.abs(nextW - lastBuiltW) >= 4) {
        lastBuiltW = nextW;
        rebuild();
      }
    });
    ro.observe(section);

    const vv = window.visualViewport;
    window.addEventListener("scroll", scheduleFrame, { passive: true });
    document.addEventListener("scroll", scheduleFrame, { passive: true, capture: true });
    vv?.addEventListener("scroll", scheduleFrame);
    window.addEventListener("touchmove", scheduleFrame, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      refreshThemeRef.current = null;
      ro.disconnect();
      window.removeEventListener("scroll", scheduleFrame);
      document.removeEventListener("scroll", scheduleFrame, { capture: true } as EventListenerOptions);
      vv?.removeEventListener("scroll", scheduleFrame);
      window.removeEventListener("touchmove", scheduleFrame);
      window.removeEventListener("resize", handleResize);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isOptimizedMode]);

  return (
    <section
      ref={sectionRef}
      aria-label="The Six Observations"
      className="relative w-full bg-transparent text-brand-text overflow-x-clip"
    >
      {/* Crisp HiDPI #ff4500 analytical scroll strip rendered behind text */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none select-none absolute top-0 left-0 z-0"
      />

      <div className="relative z-10 max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-16 pt-20 sm:pt-28 pb-24 sm:pb-36">
        {/* Section Header — clean editorial top left / top right with one crisp 1px hairline */}
        <div
          ref={headerRef}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-brand-text/20"
        >
          <h3 className="font-display font-extrabold uppercase tracking-[-0.03em] text-brand-text text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.0]">
            The Six Observations
          </h3>
          <p className="font-sans text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-brand-text/70">
            WEARER &rarr; SYMBOL &rarr; ARTIFACT &rarr; BRAND
          </p>
        </div>

        {/* Six alternating editorial observations directly on frosted canvas */}
        <div className="mt-10 sm:mt-16 flex flex-col">
          {OBSERVATIONS.map((item, idx) => {
            const isRight = idx % 2 === 1;
            const isShown = revealed[idx];

            return (
              <div
                key={item.code}
                className={`w-full py-16 md:py-0 md:min-h-[70vh] lg:min-h-[74vh] flex items-center ${
                  isRight ? "md:justify-end" : "md:justify-start"
                }`}
              >
                <div
                  ref={(el) => {
                    obsRefs.current[idx] = el;
                  }}
                  onMouseEnter={() => soundManager.playHover(0.028)}
                  className={`group w-full max-w-[460px] lg:max-w-[510px] space-y-4 sm:space-y-5 ${
                    isRight ? "md:mr-[3%] lg:mr-[5%]" : "md:ml-[3%] lg:ml-[5%]"
                  }`}
                >
                  <span
                    className={`block font-display font-black tabular-nums text-brand-accent-ink leading-[0.9] tracking-[-0.04em] text-[clamp(3.6rem,10vw,8.5rem)] transition-[opacity,transform] duration-[480ms] ease-[cubic-bezier(0.16,1,0.3,1)] origin-left ${
                      isShown
                        ? "opacity-100 translate-y-0 scale-100"
                        : "opacity-0 translate-y-6 scale-95"
                    }`}
                  >
                    {item.code}
                  </span>

                  <h4
                    className={`font-display font-extrabold uppercase text-brand-text tracking-[-0.025em] leading-[1.08] text-[clamp(1.45rem,3vw,2.6rem)] text-balance transition-[opacity,transform] duration-[520ms] delay-[75ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isShown
                        ? "opacity-100 translate-y-0"
                        : "opacity-0 translate-y-5"
                    }`}
                  >
                    {item.title}
                  </h4>

                  <p
                    ref={(el) => {
                      bodyRefs.current[idx] = el;
                    }}
                    aria-label={item.body}
                    className={`font-sans font-normal text-[16px] sm:text-[17px] leading-[1.65] max-w-md transition-[opacity,transform] duration-[560ms] delay-[150ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isShown
                        ? "opacity-100 translate-y-0"
                        : "opacity-0 translate-y-4"
                    }`}
                  >
                    {OBSERVATION_BODY_WORDS[idx].map((word, wIdx) => (
                      <span key={`${item.code}-w-${wIdx}`}>
                        <span
                          ref={(el) => {
                            bodyWordRefs.current[idx][wIdx] = el;
                          }}
                          className="about-scroll-callout inline-block"
                        >
                          {word}
                        </span>
                        {wIdx < OBSERVATION_BODY_WORDS[idx].length - 1 ? " " : null}
                      </span>
                    ))}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
