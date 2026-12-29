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

  /** Exact straight tangent segment of length >= 0 */
  addLine(length: number) {
    if (length <= 0.01) return;
    const startX = this.x;
    const startY = this.y;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let i = 1; i <= steps; i++) {
      const d = (length * i) / steps;
      this.pushPoint(startX + c * d, startY + s * d);
    }
  }

  /** Exact vertical drop straight to targetY when heading === π/2 */
  dropToY(targetY: number) {
    if (targetY <= this.y) return;
    this.addLine(targetY - this.y);
  }

  /** Exact horizontal straight move to targetX when heading === 0 or π */
  moveToX(targetX: number) {
    const dist = Math.cos(this.heading) >= 0 ? targetX - this.x : this.x - targetX;
    if (dist <= 0.01) return;
    this.addLine(dist);
  }

  /**
   * Exact circular arc using uniform aspect unit (radius in px).
   * deltaAngle > 0 turns clockwise in screen coordinates (right → down → left → up).
   * deltaAngle < 0 turns counter-clockwise (right → up → left → down).
   */
  addArc(radius: number, deltaAngle: number) {
    if (radius <= 0.1 || Math.abs(deltaAngle) < 0.0001) return;
    const sign = deltaAngle >= 0 ? 1 : -1;
    // Unit normal pointing toward circle center from current point
    const nx = -Math.sin(this.heading) * sign;
    const ny = Math.cos(this.heading) * sign;
    const cx = this.x + nx * radius;
    const cy = this.y + ny * radius;
    const a0 = Math.atan2(this.y - cy, this.x - cx);
    const arcLen = Math.abs(deltaAngle) * radius;
    const steps = Math.max(12, Math.ceil(arcLen / 2));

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
  const strokeWidth = clamp(width * 0.0135, 10, 18);
  const pad = strokeWidth * 0.65;
  const xMin = width * 0.085 + pad;
  const xMax = width * 0.915 - pad;
  const xMid = width * 0.5;

  // Single uniform geometric scale across phones/tablets/wide desktops so every arc & loop stays round
  const u = Math.min((xMax - xMin) * 0.085, 92);
  const rStd = clamp(u * 0.72, 26, 60);
  const rSmall = clamp(u * 0.5, 20, 42);
  const ryLoop = clamp(u * 0.58, 22, 46);
  const ryTwin = clamp(u * 0.44, 18, 34);
  const rOrbit = clamp(u * 0.78, 28, 56);
  const rRing = clamp(u * 0.96, 36, 70);
  const rHair = clamp(u * 0.62, 24, 46);

  // Open whitespace lane anchors (strictly outside text columns)
  const rightLane = clamp(xMax - Math.max(rHair * 1.4, u * 0.6), width * 0.68, xMax - rSmall);
  const leftLane = clamp(xMin + Math.max(rOrbit * 1.15, u * 0.6), xMin + rOrbit, width * 0.30);

  const gap = (a: number, b: number) => (obs[a].bottom + obs[b].top) * 0.5;
  const gap01 = gap(0, 1);
  const gap12 = gap(1, 2);
  const gap23 = gap(2, 3);
  const gap34 = gap(3, 4);
  const gap45 = gap(4, 5);

  const anchorScrolls = new Array<number>(obs.length).fill(0);

  // ENTRY: Enter cleanly from upper right edge, 90° arc leftward, upright trochoid loop opposite Obs 01
  const entryX = xMax;
  const entryY = Math.max(0, Math.min(headerBottomY - 10, obs[0].top - rStd * 1.8));
  const pb = new TangentPathBuilder(entryX, entryY, Math.PI / 2);

  // Drop slightly and curve 90° leftward above Obs 01's open right space
  const targetTurn1Y = Math.max(entryY + 18, obs[0].top + rStd * 0.2);
  pb.dropToY(Math.max(entryY + 8, targetTurn1Y - rStd));
  pb.addArc(rStd, Math.PI / 2); // heading: π (LEFT)

  // Ensure upright loop fits cleanly inside the open right/upper-center corridor opposite Obs 01
  const loop1Advance = ryLoop * 0.36 * 2 * Math.PI;
  const loop1StartX = clamp(pb.x - 16, xMid + loop1Advance + rStd * 0.5, pb.x);
  pb.moveToX(loop1StartX);
  pb.addTrochoidLoop(ryLoop, 1); // heading π, side +1 => UPRIGHT loop
  anchorScrolls[0] = pb.getCurrentScroll();

  // Glide down-right? No — keep tangent lock: curve smoothly down toward the gap between 01 & 02
  const drop1X = Math.max(xMid + rStd * 0.8, pb.x - 18);
  pb.moveToX(drop1X);
  pb.addArc(rStd, -Math.PI / 2); // heading: π/2 (DOWN)

  // Smooth cosine S-curve down through the gap toward the open left space beside Obs 02
  const gap01TargetY = Math.max(pb.y + 40, gap01 - rStd * 1.1);
  pb.addCosineSCurve(gap01TargetY - pb.y, -(width * 0.04)); // subtle rightward drift (heading π/2: +v is left)

  // 01 → 02: Bold smooth arc across to the open LEFT lane beside Obs 02 + neat 360° circular orbit
  pb.addArc(rStd, Math.PI / 2); // heading: π (LEFT)
  const preLeftTurnX = Math.max(xMin + rOrbit + rStd, leftLane + rStd);
  pb.moveToX(preLeftTurnX);
  pb.addArc(rStd, -Math.PI / 2); // heading: π/2 (DOWN)

  const orbitY = Math.max(pb.y + rOrbit * 0.5, obs[1].midY - rOrbit * 0.35);
  pb.dropToY(orbitY);
  // 360° circular orbit extending cleanly to the RIGHT? Wait: heading π/2, delta -2π -> center is RIGHT (+X), so stays cleanly between leftLane and text column!
  const safeOrbitR = Math.min(rOrbit, Math.max(22, (width * 0.44 - pb.x) * 0.48));
  pb.addArc(safeOrbitR, -Math.PI * 2); // full 360° orbit, ends tangent-locked heading π/2 (DOWN)
  anchorScrolls[1] = pb.getCurrentScroll();

  // Drop down into gap between 02 & 03
  pb.dropToY(Math.max(pb.y + 24, gap12 - rStd));

  // 02 → 03: Smooth arc RIGHT across transition gap with upright playful trochoid loop-de-loop
  pb.addArc(rStd, -Math.PI / 2); // heading: 0 (RIGHT)
  const loop2Advance = ryLoop * 0.36 * 2 * Math.PI;
  const loop2StartX = clamp(xMid - loop2Advance * 0.5, pb.x + 12, xMax - rHair * 2 - loop2Advance);
  pb.moveToX(loop2StartX);
  pb.addTrochoidLoop(ryLoop, -1); // heading 0, side -1 => UPRIGHT loop in the transition gap!

  const preObs3TurnX = Math.max(pb.x + 24, rightLane - rStd);
  const availS23 = Math.max(0, preObs3TurnX - pb.x);
  if (availS23 > 40) {
    pb.addCosineSCurve(availS23, 18); // gentle graceful cosine dip (heading 0: +v is down)
  } else {
    pb.moveToX(preObs3TurnX);
  }
  pb.addArc(rStd, Math.PI / 2); // heading: π/2 (DOWN)

  // Drop opposite Obs 03 and perform an exact 180° semicircular hairpin
  const hairpinY = Math.max(pb.y + rHair, obs[2].midY - rHair * 0.2);
  pb.dropToY(hairpinY);
  const safeHairR = Math.min(rHair, Math.max(22, (xMax - pb.x) * 0.45));
  pb.addArc(safeHairR, -Math.PI / 2); // heading: 0 (RIGHT) -> wait, let's curl inward/left cleanly then 180° hairpin down!
  // Better: stay strictly inside xMax with an exact 180° semicircular hairpin bulging RIGHT
  pb.addArc(safeHairR * 0.7, Math.PI); // heading: π (LEFT), exact 180° semicircular hairpin!
  anchorScrolls[2] = pb.getCurrentScroll();

  // Drop down into gap between 03 & 04
  const afterHairX = Math.max(xMid + rStd, pb.x - 12);
  pb.moveToX(afterHairX);
  pb.addArc(rSmall, -Math.PI / 2); // heading: π/2 (DOWN)
  pb.dropToY(Math.max(pb.y + 16, gap23 - rSmall));

  // 03 → 04: Swing back LEFT with twin balanced counter-loops (one above, one below) in the wide corridor
  pb.addArc(rSmall, Math.PI / 2); // heading: π (LEFT)
  const twinAdv = ryTwin * 0.36 * 2 * Math.PI;
  const twinGap = clamp(u * 0.35, 14, 28);
  const totalTwinSpan = twinAdv * 2 + twinGap;
  if (pb.x - totalTwinSpan > xMin + rStd * 1.4) {
    const startTwinX = clamp(
      xMid + totalTwinSpan * 0.5,
      xMin + rStd * 1.4 + totalTwinSpan,
      pb.x - 10
    );
    pb.moveToX(startTwinX);
    pb.addTrochoidLoop(ryTwin, 1); // heading π, side +1 => UPRIGHT loop (above)
    pb.addLine(twinGap);
    pb.addTrochoidLoop(ryTwin, -1); // heading π, side -1 => HANGING loop (below)
  }

  const dropToObs4X = Math.max(xMin + rSmall * 1.35, leftLane);
  pb.moveToX(dropToObs4X);
  pb.addArc(rSmall, -Math.PI / 2); // heading: π/2 (DOWN)

  // Drop beside Obs 04
  pb.dropToY(Math.max(pb.y + 24, obs[3].midY + rSmall * 0.4));
  anchorScrolls[3] = pb.getCurrentScroll();

  // 04 → 05: Generous circular arc on the LEFT edge with a small inner round curl nestled inside
  const rBig = Math.min(rStd * 1.2, Math.max(30, (gap34 - pb.y) * 0.65));
  const safeBig = Math.max(28, rBig);
  pb.dropToY(Math.max(pb.y + 12, gap34 - safeBig * 0.95));
  pb.addArc(safeBig, -Math.PI / 2); // heading: 0 (RIGHT)

  // Small inner round curl nestled neatly on the hairpin shelf
  const safeCurlR = clamp(u * 0.42, 16, 28);
  pb.addLine(clamp(u * 0.4, 16, 36));
  pb.addArc(safeCurlR, -Math.PI * 2); // crisp 360° inner curl (tangent-locked heading 0, ABOVE shelf!)

  // Glide smoothly right across to frame Obs 05 on the RIGHT open side
  const frameObs5X = clamp(rightLane - rStd, pb.x + rStd, xMax - rStd);
  const availS45 = frameObs5X - pb.x;
  if (availS45 > 44) {
    pb.addCosineSCurve(availS45, 16);
  } else {
    pb.moveToX(frameObs5X);
  }
  pb.addArc(rStd, Math.PI / 2); // heading: π/2 (DOWN)

  pb.dropToY(Math.max(pb.y + 28, obs[4].midY + rStd * 0.25));
  anchorScrolls[4] = pb.getCurrentScroll();

  // 05 → 06: Curve gracefully across the center through a bold full 360° circular ring, exit down toward Obs 06
  pb.dropToY(Math.max(pb.y + 16, gap45 - rStd));
  pb.addArc(rStd, Math.PI / 2); // heading: π (LEFT)

  const ringCenterX = xMid;
  const preRingX = Math.max(xMin + rRing * 1.4, Math.min(pb.x - 16, ringCenterX));
  pb.moveToX(preRingX);
  const safeRingR = Math.min(rRing, Math.max(30, (gap45 - obs[4].top) * 0.45));
  // Heading π (LEFT), delta +2π => center is UP (-Y), bold centered ring!
  pb.addArc(Math.max(30, safeRingR), Math.PI * 2);

  // Move to open LEFT lane beside Obs 06 and curve downward
  const obs6LaneX = Math.max(xMin + rStd, leftLane + rStd * 0.2);
  pb.moveToX(obs6LaneX);
  pb.addArc(rStd, -Math.PI / 2); // heading: π/2 (DOWN)

  pb.dropToY(Math.max(pb.y + 32, obs[5].midY));
  anchorScrolls[5] = pb.getCurrentScroll();

  // Final serene exit sweeping cleanly off the bottom edge of the section
  const remainH = Math.max(80, height + strokeWidth - pb.y);
  pb.addCosineSCurve(remainH, -(width * 0.06)); // gentle drift slightly inward toward bottom

  // Safety guarantee: verify horizontal clamping of every sample without distorting aspect ratio
  for (let i = 0; i < pb.samples.length; i++) {
    pb.samples[i].x = clamp(pb.samples[i].x, width * 0.085, width * 0.915);
  }

  return {
    samples: pb.samples,
    totalS: pb.totalS,
    totalScroll: pb.totalScroll,
    strokeWidth,
    anchorScrolls,
  };
}

function buildMobilePath(width: number, height: number, obs: ObsMetrics[]): BuiltStripPath {
  const strokeWidth = clamp(width * 0.021, 7, 10);
  const gutterX = clamp(width * 0.062, 16, 26);
  const rSmall = clamp(width * 0.042, 12, 18);
  const anchorScrolls = new Array<number>(obs.length).fill(0);

  const pb = new TangentPathBuilder(gutterX, 0, Math.PI / 2);

  for (let i = 0; i < obs.length; i++) {
    const targetMid = obs[i].midY;
    pb.dropToY(Math.max(pb.y + 20, targetMid));
    anchorScrolls[i] = pb.getCurrentScroll();

    if (i < obs.length - 1) {
      const gapY = (obs[i].bottom + obs[i + 1].top) * 0.5;
      pb.dropToY(Math.max(pb.y + 12, gapY - rSmall));
      if (i % 2 === 0) {
        // Neat small 360° curl tucked cleanly into the left gutter gap
        pb.addArc(rSmall, -Math.PI * 2);
      } else {
        // Gentle semicircular arc wave inside the gutter
        pb.addCosineSCurve(rSmall * 2.6, -rSmall * 0.95);
        pb.addCosineSCurve(rSmall * 2.6, rSmall * 0.95);
      }
    }
  }

  pb.dropToY(height + strokeWidth);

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
          return { top: fallbackTop, midY: fallbackTop + 120, bottom: fallbackTop + 240 };
        }
        const r = el.getBoundingClientRect();
        const top = r.top - sRect.top;
        const bottom = r.bottom - sRect.top;
        return { top, midY: (top + bottom) * 0.5, bottom };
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
                ref={(el) => {
                  obsRefs.current[idx] = el;
                }}
                className={`w-full py-16 md:py-0 md:min-h-[70vh] lg:min-h-[74vh] flex items-center pl-12 sm:pl-14 md:pl-0 ${
                  isRight ? "md:justify-end" : "md:justify-start"
                }`}
              >
                <div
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
