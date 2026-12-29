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
   * Infinitely smooth (C∞) skewed prolate loop-de-loop:
   * Optional skew & belly asymmetry remove rigid compass uniformity while keeping exact tangent lock.
   */
  addOrganicLoop(
    ry: number,
    side: 1 | -1,
    opts?: { rxRatio?: number; advRatio?: number; skew?: number; belly?: number }
  ) {
    if (ry <= 1) return;
    const rxRatio = opts?.rxRatio ?? 1.5;
    const advRatio = opts?.advRatio ?? 0.36;
    const skew = opts?.skew ?? 0;
    const belly = opts?.belly ?? 0;

    const startX = this.x;
    const startY = this.y;
    const ux = Math.cos(this.heading);
    const uy = Math.sin(this.heading);
    const vx = -uy;
    const vy = ux;
    const rx = ry * rxRatio;
    const advance = ry * advRatio;
    const estLen = 2 * Math.PI * ry * 1.7;
    const steps = Math.max(56, Math.ceil(estLen / 2));

    for (let i = 1; i <= steps; i++) {
      const t = (2 * Math.PI * i) / steps;
      const wave = 1 - Math.cos(t);
      const u = advance * t + rx * Math.sin(t) + skew * wave;
      const v = side * ry * wave * (1 + belly * Math.sin(t));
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
  // Bold, thick graphic ribbon weight
  const strokeWidth = clamp(width * 0.036, 28, 50);
  const edgeOff = strokeWidth * 0.72;

  // Generous uniform scale for large expressive loops across viewports
  const u = Math.min(width * 0.088, 118);
  const ryLoop = clamp(u * 0.84, 38, 78);
  const ryTwin = clamp(u * 0.60, 28, 54);
  const ryBig = clamp(u * 0.96, 44, 88);

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap01 = gap(0, 1);
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap34 = gap(3, 4);
  const gap45 = gap(4, 5);

  const anchorScrolls = new Array<number>(obs.length).fill(0);

  // ENTRY -> 01: Burst directly from the RIGHT screen edge, curve into a large skewed loop near Obs 01, then exit LEFT edge
  const entryY = Math.max(headerBottomY * 0.45, obs[0].top - u * 1.15);
  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI - 0.32);

  pb.glideTo(width * 0.68, obs[0].top + u * 0.45, Math.PI - 0.14, 0.44, 0.44);
  pb.addOrganicLoop(ryLoop, 1, {
    rxRatio: 1.52,
    advRatio: 0.34,
    skew: -ryLoop * 0.22,
    belly: 0.12,
  });
  anchorScrolls[0] = pb.getCurrentScroll();

  pb.glideTo(-edgeOff, gap01 + 28, Math.PI - 0.28, 0.46, 0.46);

  // PORTAL 1: Emerge from opposite RIGHT edge -> sweep down-left into a big organic loop beside Obs 02
  pb.portalTo(width + edgeOff, gap01 - 24, Math.PI - 0.28);

  pb.glideTo(width * 0.28, obs[1].top + 32, 2.15, 0.44, 0.42);
  pb.glideTo(width * 0.14, obs[1].midY + 6, Math.PI * 0.5, 0.42, 0.42);
  pb.glideTo(width * 0.24, obs[1].bottom - 6, 0.14, 0.42, 0.44);
  pb.addOrganicLoop(ryBig * 0.88, -1, {
    rxRatio: 1.54,
    advRatio: 0.36,
    skew: ryBig * 0.2,
    belly: -0.1,
  });
  anchorScrolls[1] = pb.getCurrentScroll();

  // 02 -> 03: Dip across gap12 and rise into a large expressive upright loop beside Obs 03, sweeping off RIGHT edge
  pb.glideTo(width * 0.56, gap12 + 22, 0.36, 0.42, 0.42);
  pb.glideTo(width * 0.64, obs[2].midY + 8, -0.14, 0.44, 0.44);
  pb.addOrganicLoop(ryLoop * 1.06, -1, {
    rxRatio: 1.5,
    advRatio: 0.36,
    skew: ryLoop * 0.24,
    belly: 0.12,
  });
  anchorScrolls[2] = pb.getCurrentScroll();

  pb.glideTo(width + edgeOff, obs[2].bottom + 36, 0.26, 0.45, 0.45);

  // PORTAL 2: Emerge from opposite LEFT edge -> sweep twin large counter-loops across gap23 -> arc past 04 off LEFT edge
  pb.portalTo(-edgeOff, gap23 - 18, 0.22);

  pb.glideTo(width * 0.26, gap23 + 18, -0.08, 0.42, 0.42);
  pb.addOrganicLoop(ryTwin, -1, {
    rxRatio: 1.48,
    advRatio: 0.34,
    skew: ryTwin * 0.16,
    belly: 0.08,
  });
  pb.addCosineSCurve(clamp(u * 0.42, 20, 44), -10);
  pb.addOrganicLoop(ryTwin, 1, {
    rxRatio: 1.48,
    advRatio: 0.34,
    skew: -ryTwin * 0.16,
    belly: -0.08,
  });

  pb.glideTo(width * 0.72, obs[3].top - 22, 1.35, 0.44, 0.42);
  pb.glideTo(width * 0.28, obs[3].midY, 2.55, 0.45, 0.44);
  anchorScrolls[3] = pb.getCurrentScroll();

  pb.glideTo(-edgeOff, gap34 - 14, Math.PI - 0.28, 0.45, 0.45);

  // PORTAL 3: Emerge from opposite RIGHT edge -> sweep into big organic loop beside Obs 05 -> curve into final big loop at 06
  pb.portalTo(width + edgeOff, gap34 - 38, Math.PI - 0.26);

  pb.glideTo(width * 0.76, obs[4].midY + 12, Math.PI - 0.12, 0.44, 0.44);
  pb.addOrganicLoop(ryBig * 0.9, 1, {
    rxRatio: 1.54,
    advRatio: 0.36,
    skew: -ryBig * 0.22,
    belly: 0.12,
  });
  anchorScrolls[4] = pb.getCurrentScroll();

  pb.glideTo(width * 0.22, gap45 + 14, 1.85, 0.44, 0.42);
  pb.glideTo(width * 0.26, obs[5].midY + 18, 0.14, 0.42, 0.44);
  pb.addOrganicLoop(ryBig, -1, {
    rxRatio: 1.56,
    advRatio: 0.36,
    skew: ryBig * 0.2,
    belly: 0.14,
  });
  anchorScrolls[5] = pb.getCurrentScroll();

  // Serene sweeping exit off the bottom edge
  pb.glideTo(width * 0.74, height + strokeWidth, 0.56, 0.45, 0.45);

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll: pb.totalScroll,
    strokeWidth,
    anchorScrolls,
  };
}

function buildMobilePath(width: number, height: number, obs: ObsMetrics[]): BuiltStripPath {
  const strokeWidth = clamp(width * 0.052, 16, 24);
  const edgeOff = strokeWidth * 0.75;
  const ryLoop = clamp(width * 0.11, 34, 52);
  const anchorScrolls = new Array<number>(obs.length).fill(0);

  // Enter boldly from RIGHT viewport edge above Observation 01
  const entryY = Math.max(24, obs[0].top - 64);
  const pb = new TangentPathBuilder(width + edgeOff, entryY, Math.PI - 0.3);

  pb.glideTo(width * 0.58, obs[0].top - 10, Math.PI - 0.14, 0.42, 0.42);
  pb.addOrganicLoop(ryLoop * 0.85, 1, {
    rxRatio: 1.48,
    advRatio: 0.34,
    skew: -ryLoop * 0.18,
    belly: 0.1,
  });
  anchorScrolls[0] = pb.getCurrentScroll();

  // Sweep past 01 off the LEFT edge -> emerge from RIGHT edge in gap 01->02
  const gap01 = (obs[0].bottom + obs[1].top) * 0.5;
  pb.glideTo(-edgeOff, gap01 + 14, Math.PI - 0.26, 0.44, 0.44);
  pb.portalTo(width + edgeOff, gap01 - 12, Math.PI - 0.26);

  pb.glideTo(width * 0.24, obs[1].midY, 1.85, 0.44, 0.42);
  anchorScrolls[1] = pb.getCurrentScroll();

  // Sweep across gap 1->2 with a bold upright loop -> off RIGHT edge
  const gap12 = (obs[1].bottom + obs[2].top) * 0.5;
  pb.glideTo(width * 0.34, gap12 + 12, -0.1, 0.42, 0.44);
  pb.addOrganicLoop(ryLoop * 0.9, -1, {
    rxRatio: 1.5,
    advRatio: 0.34,
    skew: ryLoop * 0.18,
    belly: 0.1,
  });
  anchorScrolls[2] = pb.getCurrentScroll();

  pb.glideTo(width + edgeOff, obs[2].midY + 24, 0.28, 0.44, 0.44);

  // Emerge from LEFT edge above 04 -> weave across 04 & loop in gap 3->4
  const gap23 = (obs[2].bottom + obs[3].top) * 0.5;
  pb.portalTo(-edgeOff, gap23 - 10, 0.26);

  pb.glideTo(width * 0.72, obs[3].midY, 1.38, 0.44, 0.42);
  anchorScrolls[3] = pb.getCurrentScroll();

  const gap34 = (obs[3].bottom + obs[4].top) * 0.5;
  pb.glideTo(width * 0.68, gap34 + 8, Math.PI - 0.1, 0.42, 0.44);
  pb.addOrganicLoop(ryLoop * 0.92, 1, {
    rxRatio: 1.5,
    advRatio: 0.36,
    skew: -ryLoop * 0.2,
    belly: 0.1,
  });

  // Off LEFT edge -> emerge from RIGHT edge into 05 & final loop into 06
  pb.glideTo(-edgeOff, obs[4].top + 18, Math.PI - 0.26, 0.44, 0.44);
  pb.portalTo(width + edgeOff, obs[4].top - 6, Math.PI - 0.26);

  pb.glideTo(width * 0.24, obs[4].bottom - 10, 1.65, 0.44, 0.42);
  anchorScrolls[4] = pb.getCurrentScroll();

  const gap45 = (obs[4].bottom + obs[5].top) * 0.5;
  pb.glideTo(width * 0.3, gap45 + 14, 0.08, 0.42, 0.44);
  pb.addOrganicLoop(ryLoop * 0.95, -1, {
    rxRatio: 1.52,
    advRatio: 0.36,
    skew: ryLoop * 0.18,
    belly: 0.12,
  });
  anchorScrolls[5] = pb.getCurrentScroll();

  pb.glideTo(width * 0.72, height + strokeWidth, 0.55, 0.44, 0.44);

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
