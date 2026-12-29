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
  moveTo?: boolean;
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

function buildDesktopPath(
  width: number,
  height: number,
  obs: ObsMetrics[],
  headerBottomY: number
): BuiltStripPath {
  // Smooth, balanced graphic ribbon thickness
  const strokeWidth = clamp(width * 0.025, 20, 34);
  const edgeOff = strokeWidth * 0.82;

  // Two clean, round, well-proportioned signature loops
  const ryLoop = clamp(width * 0.04, 38, 58);
  const loopAdvance = ryLoop * 0.38 * 2 * Math.PI;

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap01 = gap(0, 1);
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap34 = gap(3, 4);
  const gap45 = gap(4, 5);

  const anchorScrolls = new Array<number>(obs.length).fill(0);

  // ENTRY (RIGHT SIDE): One sweeping C² spline down past 01 into a spacious crescent on the left of 02
  const entryY = Math.max(headerBottomY * 0.45, obs[0].top - 90);
  const loop1Y = obs[1].midY + clamp(ryLoop * 1.35, 58, 86);
  const loop1StartX = clamp(width * 0.22, strokeWidth * 2, width * 0.46 - loopAdvance);

  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI - 0.22);

  pb.addClampedSpline(
    [
      { x: width * 0.72, y: obs[0].midY },
      { x: width * 0.3, y: gap01 + 12 },
      { x: Math.max(width * 0.12, loop1StartX - ryLoop * 1.4), y: obs[1].midY - 36 },
      { x: loop1StartX, y: loop1Y },
    ],
    0 // exact horizontal RIGHT tangent into Loop 1
  );
  anchorScrolls[0] = pb.getCurrentScroll() * 0.45;

  // Loop 1: Pure round symmetrical upright loop beside Obs 02
  pb.addRoundLoop(ryLoop, -1);
  anchorScrolls[1] = pb.getCurrentScroll();

  // One long serene C² arc sweeping right past 03 and curving smoothly off the LEFT edge
  pb.addClampedSpline(
    [
      { x: width * 0.66, y: gap12 + 8 },
      { x: width * 0.85, y: obs[2].midY },
      { x: width * 0.5, y: gap23 - 26 },
      { x: -edgeOff, y: gap23 + 22 },
    ],
    Math.PI - 0.18
  );
  anchorScrolls[2] = pb.getCurrentScroll() * 0.86;

  // SINGLE EDGE WRAP: Leave LEFT side, emerge smoothly from opposite RIGHT side
  pb.portalTo(width + edgeOff, gap23 - 18, Math.PI - 0.18);

  // Mirror C² spline gliding past 04 across gap34 into a wide crescent on the right of 05
  const loop2Y = obs[4].midY + clamp(ryLoop * 1.35, 58, 86);
  const loop2StartX = clamp(width * 0.78, width * 0.54 + loopAdvance, width - strokeWidth * 2);

  pb.addClampedSpline(
    [
      { x: width * 0.18, y: obs[3].midY },
      { x: width * 0.62, y: gap34 + 12 },
      { x: Math.min(width * 0.88, loop2StartX + ryLoop * 1.4), y: obs[4].midY - 36 },
      { x: loop2StartX, y: loop2Y },
    ],
    Math.PI // exact horizontal LEFT tangent into Loop 2
  );
  anchorScrolls[3] = pb.getCurrentScroll() * 0.78;

  // Loop 2: Pure round symmetrical upright loop beside Obs 05
  pb.addRoundLoop(ryLoop, 1);
  anchorScrolls[4] = pb.getCurrentScroll();

  // Final effortless C² glide past 06, exiting strictly on the LEFT edge (opposite from where it began)
  const exitY = Math.min(height - strokeWidth * 0.9, obs[5].bottom + 48);
  pb.addClampedSpline(
    [
      { x: width * 0.36, y: gap45 + 14 },
      { x: width * 0.22, y: obs[5].midY + 24 },
      { x: -edgeOff, y: exitY },
    ],
    Math.PI - 0.16
  );
  anchorScrolls[5] = pb.getCurrentScroll();

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll: pb.totalScroll,
    strokeWidth,
    anchorScrolls,
  };
}

function buildMobilePath(width: number, height: number, obs: ObsMetrics[]): BuiltStripPath {
  const strokeWidth = clamp(width * 0.036, 12, 17);
  const edgeOff = strokeWidth * 0.85;
  const ryLoop = clamp(width * 0.088, 28, 42);
  const anchorScrolls = new Array<number>(obs.length).fill(0);

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap34 = gap(3, 4);
  const gap45 = gap(4, 5);

  // Enter smoothly from RIGHT screen edge above Obs 01
  const entryY = Math.max(20, obs[0].top - 52);
  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI - 0.24);

  pb.addClampedSpline(
    [
      { x: width * 0.34, y: obs[0].midY + 30 },
      { x: width * 0.2, y: obs[1].midY },
      { x: width * 0.38, y: gap12 + 12 },
    ],
    0 // horizontal RIGHT tangent into Loop 1
  );
  anchorScrolls[0] = pb.getCurrentScroll() * 0.38;
  anchorScrolls[1] = pb.getCurrentScroll() * 0.72;

  pb.addRoundLoop(ryLoop, -1);

  pb.addClampedSpline(
    [
      { x: width * 0.78, y: obs[2].midY },
      { x: -edgeOff, y: gap23 + 18 },
    ],
    Math.PI - 0.18
  );
  anchorScrolls[2] = pb.getCurrentScroll() * 0.88;

  // SINGLE EDGE WRAP: Leave LEFT side, emerge smoothly on opposite RIGHT side
  pb.portalTo(width + edgeOff, gap23 - 14, Math.PI - 0.18);

  pb.addClampedSpline(
    [
      { x: width * 0.22, y: obs[3].midY },
      { x: width * 0.74, y: gap34 + 18 },
      { x: width * 0.82, y: obs[4].midY },
      { x: width * 0.62, y: gap45 + 12 },
    ],
    Math.PI // horizontal LEFT tangent into Loop 2
  );
  anchorScrolls[3] = pb.getCurrentScroll() * 0.7;
  anchorScrolls[4] = pb.getCurrentScroll() * 0.92;

  pb.addRoundLoop(ryLoop, 1);

  const exitY = Math.min(height - strokeWidth * 0.9, obs[5].bottom + 46);
  pb.addClampedSpline(
    [
      { x: width * 0.3, y: obs[5].midY + 24 },
      { x: -edgeOff, y: exitY },
    ],
    Math.PI - 0.16
  );
  anchorScrolls[5] = pb.getCurrentScroll();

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
                className={`w-full py-16 md:py-0 md:min-h-[70vh] lg:min-h-[74vh] flex items-center ${
                  isRight ? "md:justify-end" : "md:justify-start"
                }`}
              >
                <div
                  ref={(el) => {
                    obsRefs.current[idx] = el;
                  }}
                  className={`group w-full max-w-[460px] lg:max-w-[510px] space-y-4 sm:space-y-5 transition-[opacity,transform] duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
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

                  <p className="obs-body-smooth font-sans font-normal text-[16px] sm:text-[17px] leading-[1.65] max-w-md">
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
