import React, { useEffect, useRef, useState } from "react";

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

interface PathSample {
  x: number;
  y: number;
  s: number;
  scroll: number;
}

interface BuiltStripPath {
  samples: PathSample[];
  totalS: number;
  totalScroll: number;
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

  /**
   * Smooth C¹/C² tangent-locked Cubic Bezier transition from current pose to (targetX, targetY)
   * exiting at exact `endHeading`. Produces fluid calligraphic curves with zero straight edges.
   */
  glideTo(
    targetX: number,
    targetY: number,
    endHeading: number,
    tStart = 0.42,
    tEnd = 0.42
  ) {
    const startX = this.x;
    const startY = this.y;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) {
      this.heading = endHeading;
      return;
    }

    const h0 = dist * tStart;
    const h1 = dist * tEnd;

    const c1x = startX + Math.cos(this.heading) * h0;
    const c1y = startY + Math.sin(this.heading) * h0;
    const c2x = targetX - Math.cos(endHeading) * h1;
    const c2y = targetY - Math.sin(endHeading) * h1;

    const polyLen =
      Math.hypot(c1x - startX, c1y - startY) +
      Math.hypot(c2x - c1x, c2y - c1y) +
      Math.hypot(targetX - c2x, targetY - c2y);
    const estLen = (dist + polyLen) * 0.5;
    const steps = Math.max(18, Math.ceil(estLen / 2.2));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      const b0 = mt2 * mt;
      const b1 = 3 * mt2 * t;
      const b2 = 3 * mt * t2;
      const b3 = t2 * t;
      this.pushPoint(
        b0 * startX + b1 * c1x + b2 * c2x + b3 * targetX,
        b0 * startY + b1 * c1y + b2 * c2y + b3 * targetY
      );
    }
    this.heading = endHeading;
  }

  /**
   * Exact circular arc using uniform aspect unit (radius in px).
   * deltaAngle > 0 turns clockwise in screen coordinates (right → down → left → up).
   * deltaAngle < 0 turns counter-clockwise (right → up → left → down).
   */
  addArc(radius: number, deltaAngle: number) {
    if (radius <= 0.1 || Math.abs(deltaAngle) < 0.0001) return;
    const sign = deltaAngle >= 0 ? 1 : -1;
    const nx = -Math.sin(this.heading) * sign;
    const ny = Math.cos(this.heading) * sign;
    const cx = this.x + nx * radius;
    const cy = this.y + ny * radius;
    const a0 = Math.atan2(this.y - cy, this.x - cx);
    const arcLen = Math.abs(deltaAngle) * radius;
    const steps = Math.max(14, Math.ceil(arcLen / 2));

    for (let i = 1; i <= steps; i++) {
      const a = a0 + deltaAngle * (i / steps);
      this.pushPoint(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    }
    this.heading += deltaAngle;
  }

  /**
   * Smooth cosine-eased S-curve with zero entry and exit slope:
   * v(p) = lateral * 0.5 * (1 - cos(PI * p))
   */
  addCosineSCurve(forward: number, lateral: number) {
    if (forward <= 0.01) return;
    const startX = this.x;
    const startY = this.y;
    const ux = Math.cos(this.heading);
    const uy = Math.sin(this.heading);
    const vx = -uy;
    const vy = ux;
    const estLen = Math.hypot(forward, Math.abs(lateral) * 1.15);
    const steps = Math.max(16, Math.ceil(estLen / 2));

    for (let i = 1; i <= steps; i++) {
      const p = i / steps;
      const u = forward * p;
      const v = lateral * 0.5 * (1 - Math.cos(Math.PI * p));
      this.pushPoint(startX + ux * u + vx * v, startY + uy * u + vy * v);
    }
  }

  /**
   * Infinitely smooth (C∞) prolate trochoid loop-de-loop:
   * u(t) = advance * t + rx * sin(t)
   * v(t) = side * ry * (1 - cos(t))  for t ∈ [0, 2π]
   * Entry and exit tangents match current heading exactly.
   */
  addTrochoidLoop(ry: number, side: 1 | -1, rxRatio = 1.46, advRatio = 0.36) {
    if (ry <= 1) return;
    const startX = this.x;
    const startY = this.y;
    const ux = Math.cos(this.heading);
    const uy = Math.sin(this.heading);
    const vx = -uy;
    const vy = ux;
    const rx = ry * rxRatio;
    const advance = ry * advRatio;
    const estLen = 2 * Math.PI * ry * 1.6;
    const steps = Math.max(48, Math.ceil(estLen / 2));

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

function buildDesktopPath(
  width: number,
  height: number,
  obs: ObsMetrics[],
  headerBottomY: number
): BuiltStripPath {
  // Bold, generous ribbon thickness scaled cleanly for desktop & tablet
  const strokeWidth = clamp(width * 0.024, 18, 30);
  const pad = strokeWidth * 0.65;
  const xMin = width * 0.085 + pad;
  const xMax = width * 0.915 - pad;
  const xMid = width * 0.5;

  // Single uniform aspect unit so every loop, orbit, and hairpin stays 100% round
  const u = Math.min((xMax - xMin) * 0.082, 88);
  const ryLoop = clamp(u * 0.56, 22, 46);
  const ryTwin = clamp(u * 0.42, 17, 34);
  const rOrbit = clamp(u * 0.74, 28, 54);
  const rHair = clamp(u * 0.62, 24, 46);
  const rCurl = clamp(u * 0.44, 16, 28);
  const rRing = clamp(u * 0.90, 34, 66);

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap01 = gap(0, 1);
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap34 = gap(3, 4);
  const gap45 = gap(4, 5);

  const anchorScrolls = new Array<number>(obs.length).fill(0);

  // ENTRY -> 01 (left): Enter smoothly from upper-right edge in a sweeping arc into a tilted upright trochoid loop
  const openRight0Start = Math.max(width * 0.54, obs[0].right + strokeWidth * 1.4);
  const loop1Advance = ryLoop * 0.36 * 2 * Math.PI;
  const loop1StartX = clamp(
    xMax - u * 1.3,
    openRight0Start + loop1Advance + ryLoop * 0.6,
    xMax - ryLoop * 0.85
  );
  const entryX = xMax - strokeWidth * 0.35;
  const entryY = Math.max(headerBottomY * 0.55, obs[0].top - u * 1.45);
  const pb = new TangentPathBuilder(entryX, entryY, Math.PI * 0.64);

  pb.glideTo(loop1StartX, obs[0].top + u * 0.25, Math.PI - 0.16, 0.46, 0.44);
  pb.addTrochoidLoop(ryLoop, 1);
  anchorScrolls[0] = pb.getCurrentScroll();

  // 01 -> 02 (right): Sweep gracefully across gap01 through an organic S-bend into the open LEFT space + full 360° orbit
  const openLeft1End = Math.min(width * 0.46, obs[1].left - strokeWidth * 1.4);
  const orbitStartX = clamp(
    xMin + rOrbit * 0.35,
    xMin + strokeWidth * 0.4,
    Math.max(xMin + strokeWidth * 0.4, openLeft1End - rOrbit * 2.15)
  );
  const safeOrbitR = Math.min(rOrbit, Math.max(22, (openLeft1End - orbitStartX) * 0.44));

  pb.glideTo(xMid + u * 0.35, gap01 - 14, Math.PI * 0.68, 0.44, 0.42);
  pb.glideTo(orbitStartX, obs[1].midY - safeOrbitR * 0.25, Math.PI * 0.46, 0.42, 0.44);
  pb.addArc(safeOrbitR, -Math.PI * 2);
  anchorScrolls[1] = pb.getCurrentScroll();

  // 02 -> 03 (left): Sweep smoothly across gap12 with an upright loop-de-loop, curving into a 180° hairpin opposite Obs 03
  const loop2Advance = ryLoop * 0.36 * 2 * Math.PI;
  const loop2StartX = clamp(
    xMid - loop2Advance * 0.55,
    pb.x + u * 0.6,
    xMax - rHair * 2.2 - loop2Advance
  );
  pb.glideTo(loop2StartX, gap12 + 8, -0.14, 0.44, 0.44);
  pb.addTrochoidLoop(ryLoop, -1);

  const openRight2Start = Math.max(width * 0.54, obs[2].right + strokeWidth * 1.4);
  const safeHairR = Math.min(rHair, Math.max(22, (xMax - openRight2Start) * 0.42));
  const hairStartX = clamp(
    xMax - safeHairR * 1.35,
    openRight2Start + 12,
    xMax - safeHairR * 1.1
  );
  pb.glideTo(hairStartX, obs[2].midY - safeHairR * 0.9, -0.12, 0.42, 0.42);
  pb.addArc(safeHairR, Math.PI); // exits smoothly leftward & slightly down (heading π - 0.12)
  anchorScrolls[2] = pb.getCurrentScroll();

  // 03 -> 04 (right): Curve back left across gap23 with twin counter-loops, then sweep around the open left side of 04
  const twinAdv = ryTwin * 0.36 * 2 * Math.PI;
  const twinGap = clamp(u * 0.36, 14, 28);
  const totalTwinSpan = twinAdv * 2 + twinGap;
  if (pb.x - totalTwinSpan > xMin + u * 1.6) {
    const startTwinX = clamp(
      xMid + totalTwinSpan * 0.48,
      xMin + u * 1.6 + totalTwinSpan,
      pb.x - 18
    );
    pb.glideTo(startTwinX, gap23 - 6, Math.PI - 0.08, 0.42, 0.42);
    pb.addTrochoidLoop(ryTwin, 1);
    pb.addCosineSCurve(twinGap, -6);
    pb.addTrochoidLoop(ryTwin, -1);
  }

  const openLeft3End = Math.min(width * 0.46, obs[3].left - strokeWidth * 1.4);
  const left3X = clamp(
    xMin + u * 0.85,
    xMin + strokeWidth * 0.4,
    Math.max(xMin + strokeWidth * 0.4, openLeft3End - strokeWidth * 0.7)
  );
  pb.glideTo(left3X, obs[3].midY, Math.PI * 0.56, 0.44, 0.42);
  anchorScrolls[3] = pb.getCurrentScroll();

  // 04 -> 05 (left): Generous left-edge bowl arc with nestled inner 360° curl -> sweeping wave framing Obs 05
  const safeBig = Math.min(u * 0.84, Math.max(28, (gap34 - obs[3].midY) * 0.62));
  const bowlX = clamp(xMin + safeBig * 0.45, xMin + strokeWidth * 0.45, xMid - safeBig * 1.5);
  pb.glideTo(bowlX, Math.max(pb.y + 20, gap34 - safeBig * 0.85), Math.PI * 0.48, 0.42, 0.42);
  pb.addArc(safeBig, -Math.PI * 0.48); // exits smoothly rightward (heading 0)

  pb.glideTo(pb.x + clamp(u * 0.42, 16, 36), pb.y + 6, -0.08, 0.4, 0.4);
  pb.addArc(rCurl, -Math.PI * 2); // neat inner 360° curl tucked cleanly inside the bowl

  const openRight4Start = Math.max(width * 0.54, obs[4].right + strokeWidth * 1.4);
  const right4X = clamp(
    xMax - u * 0.8,
    openRight4Start + strokeWidth * 0.7,
    xMax - strokeWidth * 0.4
  );
  pb.glideTo(xMid + u * 0.45, gap34 - 14, 0.16, 0.44, 0.44);
  pb.glideTo(right4X, obs[4].midY, Math.PI * 0.46, 0.42, 0.44);
  anchorScrolls[4] = pb.getCurrentScroll();

  // 05 -> 06 (right): Curve across center through a bold full 360° ring, glide past Obs 06, and exit gracefully
  const safeRingR = Math.min(rRing, Math.max(32, (gap45 - obs[4].bottom) * 0.62));
  pb.glideTo(xMid + safeRingR * 0.18, gap45 + safeRingR * 0.35, Math.PI, 0.44, 0.44);
  pb.addArc(safeRingR, Math.PI * 2);

  const openLeft5End = Math.min(width * 0.46, obs[5].left - strokeWidth * 1.4);
  const left5X = clamp(
    xMin + u * 0.9,
    xMin + strokeWidth * 0.4,
    Math.max(xMin + strokeWidth * 0.4, openLeft5End - strokeWidth * 0.7)
  );
  pb.glideTo(left5X, obs[5].midY, Math.PI * 0.44, 0.42, 0.44);
  anchorScrolls[5] = pb.getCurrentScroll();

  // Serene curved sweep off the bottom edge into the following section
  pb.glideTo(xMid - u * 0.35, height + strokeWidth, Math.PI * 0.54, 0.45, 0.45);

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll: pb.totalScroll,
    strokeWidth,
    anchorScrolls,
  };
}

function buildMobilePath(width: number, height: number, obs: ObsMetrics[]): BuiltStripPath {
  const strokeWidth = clamp(width * 0.032, 11, 16);
  const gutterX = clamp(width * 0.068, 18, 30);
  const rCurl = clamp(width * 0.044, 13, 19);
  const sway = clamp(width * 0.025, 8, 13);
  const anchorScrolls = new Array<number>(obs.length).fill(0);

  const pb = new TangentPathBuilder(gutterX - sway * 0.5, 0, Math.PI * 0.46);

  for (let i = 0; i < obs.length; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const midX = gutterX + dir * sway * 0.55;
    pb.glideTo(midX, Math.max(pb.y + 24, obs[i].midY), Math.PI * 0.5 - dir * 0.14, 0.42, 0.42);
    anchorScrolls[i] = pb.getCurrentScroll();

    if (i < obs.length - 1) {
      const gapY = (obs[i].bottom + obs[i + 1].top) * 0.5;
      if (i % 2 === 0) {
        pb.glideTo(gutterX - sway * 0.35, Math.max(pb.y + 18, gapY - rCurl * 0.3), Math.PI * 0.5, 0.42, 0.42);
        pb.addArc(rCurl, -Math.PI * 2);
      } else {
        pb.glideTo(gutterX + sway * 1.15, Math.max(pb.y + 18, gapY - 12), Math.PI * 0.56, 0.42, 0.42);
        pb.glideTo(gutterX - sway * 0.6, gapY + 26, Math.PI * 0.44, 0.42, 0.42);
      }
    }
  }

  pb.glideTo(gutterX + sway * 0.3, height + strokeWidth, Math.PI * 0.5, 0.44, 0.44);

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll: pb.totalScroll,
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
    if (cur.scroll <= clamped) {
      ctx.lineTo(cur.x, cur.y);
    } else {
      const prev = samples[i - 1];
      const span = Math.max(0.0001, cur.scroll - prev.scroll);
      const t = (clamped - prev.scroll) / span;
      // Sub-pixel tip interpolation between neighboring samples for razor-smooth 60/120fps tip glide
      ctx.lineTo(prev.x + (cur.x - prev.x) * t, prev.y + (cur.y - prev.y) * t);
      break;
    }
  }

  ctx.stroke();
  ctx.restore();
}

export default function SixObservationsStrip() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const obsRefs = useRef<Array<HTMLDivElement | null>>([]);
  const builtRef = useRef<BuiltStripPath | null>(null);
  const targetScrollRef = useRef(0);
  const currentScrollRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const prefersReducedRef = useRef(false);
  const [revealed, setRevealed] = useState<boolean[]>(() =>
    new Array(OBSERVATIONS.length).fill(false)
  );
  const revealedRef = useRef<boolean[]>(new Array(OBSERVATIONS.length).fill(false));

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    prefersReducedRef.current = mq.matches;
    if (mq.matches) {
      const all = new Array(OBSERVATIONS.length).fill(true);
      revealedRef.current = all;
      setRevealed(all);
    }

    const onMqChange = (e: MediaQueryListEvent) => {
      prefersReducedRef.current = e.matches;
      if (e.matches) {
        const all = new Array(OBSERVATIONS.length).fill(true);
        revealedRef.current = all;
        setRevealed(all);
      }
    };
    mq.addEventListener("change", onMqChange);
    return () => mq.removeEventListener("change", onMqChange);
  }, []);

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
        }
      }
      if (changed) {
        revealedRef.current = next;
        setRevealed(next);
      }
    };

    const computeTarget = () => {
      const built = builtRef.current;
      if (!built) return;
      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const startTop = vh * 0.72;
      const endTop = vh * 0.25 - sectionH;
      const progress = clamp((startTop - rect.top) / Math.max(1, startTop - endTop), 0, 1);
      targetScrollRef.current = progress * built.totalScroll;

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
        renderFrame(target);
        syncReveals(target);
        return;
      }

      const alpha = 1 - Math.exp(-dt * 12.5);
      const next = current + (target - current) * alpha;
      currentScrollRef.current = Math.abs(target - next) < 0.15 ? target : next;

      renderFrame(currentScrollRef.current);
      syncReveals(currentScrollRef.current);

      if (Math.abs(target - currentScrollRef.current) >= 0.15) {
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
      currentScrollRef.current = targetScrollRef.current;
      renderFrame(currentScrollRef.current);
      syncReveals(currentScrollRef.current);
    };

    rebuild();

    const ro = new ResizeObserver(() => {
      rebuild();
    });
    ro.observe(section);

    window.addEventListener("scroll", scheduleFrame, { passive: true });
    window.addEventListener("resize", rebuild, { passive: true });

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", scheduleFrame);
      window.removeEventListener("resize", rebuild);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label="The Six Observations"
      className="relative w-full bg-white text-[#111111] overflow-x-clip"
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
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#111111]/15"
        >
          <h3 className="font-display font-extrabold uppercase tracking-[-0.03em] text-[#111111] text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.0]">
            The Six Observations
          </h3>
          <p className="font-sans text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-[#4A4A4A]">
            WEARER &rarr; SYMBOL &rarr; ARTIFACT &rarr; BRAND
          </p>
        </div>

        {/* Six alternating editorial observations directly on pure white canvas */}
        <div className="mt-10 sm:mt-16 flex flex-col">
          {OBSERVATIONS.map((item, idx) => {
            const isRight = idx % 2 === 1;
            const isShown = revealed[idx];

            return (
              <div
                key={item.code}
                className={`w-full py-16 md:py-0 md:min-h-[70vh] lg:min-h-[74vh] flex items-center pl-14 sm:pl-16 md:pl-0 ${
                  isRight ? "md:justify-end" : "md:justify-start"
                }`}
              >
                <div
                  ref={(el) => {
                    obsRefs.current[idx] = el;
                  }}
                  className={`w-full max-w-[460px] lg:max-w-[510px] space-y-4 sm:space-y-5 transition-[opacity,transform] duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isRight ? "md:mr-[3%] lg:mr-[5%]" : "md:ml-[3%] lg:ml-[5%]"
                  } ${
                    isShown
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-4"
                  }`}
                >
                  <span
                    className="block font-display font-black tabular-nums text-[#ff4500] leading-[0.9] tracking-[-0.04em] text-[clamp(3.6rem,10vw,8.5rem)]"
                  >
                    {item.code}
                  </span>

                  <h4
                    className="font-display font-extrabold uppercase text-[#111111] tracking-[-0.025em] leading-[1.08] text-[clamp(1.45rem,3vw,2.6rem)] text-balance"
                  >
                    {item.title}
                  </h4>

                  <p className="font-sans text-[16px] sm:text-[17px] leading-[1.65] text-[#4A4A4A] max-w-md">
                    {item.body}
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
