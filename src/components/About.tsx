import { useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface AboutProps {
  onBack?: () => void;
  onWhyWeWear?: () => void;
}

const SEC1_STATEMENT =
  "THE LOGO REPRESENTS SOCIETY THROUGH ORANGE, WHICH SYMBOLIZES CONSUMERISM AND CONFORMITY, WHILE THE WHITE CIRCLE REPRESENTS THE SYMBOLIC MUSLIM WHO, DESPITE EXISTING WITHIN IT, REMAINS UNAPOLOGETICALLY DISTINCT.";

interface CalloutConfig {
  text: string;
  tiltDeg: number;
  fromX: number;
  beatStart: number;
  beatEnd: number;
}

// Strict sequential timeline: none of these start until Section 1 word bolding
// AND the downward quint-elastic logo transition are both 100% finished.
const CALLOUTS: CalloutConfig[] = [
  {
    text: "At first glance, the mark is composed of an unmistakable orange square anchoring a singular, solid white circle.",
    tiltDeg: -6,
    fromX: -48,
    beatStart: 0.56,
    beatEnd: 0.665,
  },
  {
    text: "The orange square establishes the surrounding space—a vibrant, uniform field representing the world, the environment, and the conventional crowd that conforms to standard molds.",
    tiltDeg: 5,
    fromX: 48,
    beatStart: 0.665,
    beatEnd: 0.77,
  },
  {
    text: "Set within this plane is a small white circle: solitary, sharp, and resolute. It represents the one who stands apart—the individual whose visual presence, character, and appearance refuse to dissolve into the background.",
    tiltDeg: -5.5,
    fromX: -48,
    beatStart: 0.77,
    beatEnd: 0.875,
  },
  {
    text: "In a society dominated by homogeneous trends and corporate consumerism, being distinct through dignity, modesty, and righteous conviction is not a compromise—it is our strength.",
    tiltDeg: 5.5,
    fromX: 52,
    beatStart: 0.875,
    beatEnd: 0.98,
  },
];

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(t: number) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(t: number) {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function easeInOutQuint(t: number) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

/**
 * Smooth, unhurried in/out quintic elastic easing:
 * Soft quintic S-curve blended with gentle elastic anticipation and rebound settle.
 */
function easeInOutQuintElastic(t: number) {
  const x = clamp(t, 0, 1);
  if (x === 0) return 0;
  if (x === 1) return 1;

  const q = easeInOutQuint(x);
  const c5 = (2 * Math.PI) / 4.4;
  const el =
    x < 0.5
      ? -(Math.pow(2, 16 * x - 8) * Math.sin((16 * x - 9.1) * c5)) / 2
      : (Math.pow(2, -16 * x + 8) * Math.sin((16 * x - 9.1) * c5)) / 2 + 1;

  return q * 0.62 + el * 0.38;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

interface AnchorRect {
  cx: number;
  cy: number;
  size: number;
}

function applyWordBoldWave(
  nodes: Array<HTMLSpanElement | null>,
  progress: number,
  reduced: boolean,
  maxStroke = 0.72,
  restShade = 158,
  activeShade = 14
) {
  const count = nodes.length;
  if (count === 0) return;

  if (reduced) {
    for (let i = 0; i < count; i++) {
      const el = nodes[i];
      if (!el) continue;
      el.style.color = `rgb(${activeShade}, ${activeShade}, ${activeShade})`;
      el.style.opacity = "1";
      el.style.webkitTextStrokeWidth = `${maxStroke}px`;
    }
    return;
  }

  // Snappy, crisp word-by-word snap strictly left-to-right in reading order
  const spread = 0.94;
  const span = 0.06;
  const denom = Math.max(1, count - 1);

  for (let i = 0; i < count; i++) {
    const el = nodes[i];
    if (!el) continue;
    const wStart = (i / denom) * spread;
    const raw = clamp((progress - wStart) / span, 0, 1);
    const wp = 1 - Math.pow(1 - raw, 3);
    const ch = Math.round(lerp(restShade, activeShade, wp));
    const op = lerp(0.32, 1, wp);
    const stroke = lerp(0, maxStroke, wp);

    el.style.color = `rgb(${ch}, ${ch}, ${ch})`;
    el.style.opacity = op.toFixed(3);
    el.style.webkitTextStrokeWidth = `${stroke.toFixed(3)}px`;
  }
}

export default function About(_props: AboutProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const reelRef = useRef<HTMLDivElement | null>(null);
  const sec1Ref = useRef<HTMLElement | null>(null);
  const sec2Ref = useRef<HTMLElement | null>(null);
  const slot1Ref = useRef<HTMLDivElement | null>(null);
  const slot2Ref = useRef<HTMLDivElement | null>(null);
  const logoOuterRef = useRef<HTMLDivElement | null>(null);

  const sec1WordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const calloutRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const calloutWordRefs = useRef<Array<Array<HTMLSpanElement | null>>>(
    CALLOUTS.map(() => [])
  );

  const sec1Words = useMemo(() => SEC1_STATEMENT.split(" "), []);
  const calloutWordLists = useMemo(
    () => CALLOUTS.map((c) => c.text.split(" ")),
    []
  );

  useEffect(() => {
    document.title = "SYMBOLIC // The Mark of the Distinct";
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    const frame = frameRef.current;
    const viewport = viewportRef.current;
    const reel = reelRef.current;
    const sec1 = sec1Ref.current;
    const sec2 = sec2Ref.current;
    const slot1 = slot1Ref.current;
    const slot2 = slot2Ref.current;
    const logoOuter = logoOuterRef.current;
    if (
      !track ||
      !frame ||
      !viewport ||
      !reel ||
      !sec1 ||
      !sec2 ||
      !slot1 ||
      !slot2 ||
      !logoOuter
    ) {
      return;
    }

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = mq.matches;

    let stageH = 720;
    let sec2ScrollDist = 740;
    let a1: AnchorRect = { cx: 0, cy: 0, size: 320 };
    let a2: AnchorRect = { cx: 0, cy: 0, size: 320 };

    let targetP = 0;
    let currentLogoP = 0;
    let currentTextP = 0;
    let rafId: number | null = null;
    let lastTs = 0;

    // Measure exact layout geometry inside the untransformed reel
    const measureAnchors = () => {
      stageH = Math.max(240, viewport.clientHeight || window.innerHeight - 96);
      sec1.style.height = `${stageH}px`;
      sec2.style.height = `${stageH}px`;

      const prevReelT = reel.style.transform;
      reel.style.transform = "translate3d(0px, 0px, 0px)";

      const vpRect = viewport.getBoundingClientRect();
      const r1 = slot1.getBoundingClientRect();
      const r2 = slot2.getBoundingClientRect();
      sec2ScrollDist = Math.max(stageH, sec2.offsetTop);

      // Anchor coordinates in viewport space when each section is resting in view
      a1 = {
        cx: r1.left - vpRect.left + r1.width * 0.5,
        cy: r1.top - vpRect.top + r1.height * 0.5,
        size: Math.max(1, r1.width),
      };
      a2 = {
        cx: r2.left - vpRect.left + r2.width * 0.5,
        cy: r2.top - vpRect.top - sec2ScrollDist + r2.height * 0.5,
        size: Math.max(1, r2.width),
      };

      reel.style.transform = prevReelT;

      logoOuter.style.width = `${a1.size}px`;
      logoOuter.style.height = `${a1.size}px`;
    };

    const computeTarget = () => {
      const rect = track.getBoundingClientRect();
      const frameH = frame.offsetHeight || window.innerHeight || 800;
      const headerOffset =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--sym-header-offset"
          )
        ) || 64;
      const maxScroll = Math.max(1, rect.height - frameH);
      targetP = clamp((headerOffset - rect.top) / maxScroll, 0, 1);
    };

    const applyTimeline = (logoP: number, textP: number) => {
      // STRICT SEQUENTIAL MASTER TIMELINE:
      // 1) 0.00 -> 0.24 : Section 1 statement snaps bold word-by-word on scroll
      // 2) 0.24 -> 0.56 : Reel scrolls physically upward (ZERO text fade!) while Logo glides slowly DOWN
      // 3) 0.56 -> 0.98 : Section 2 callouts pop in & snap bold strictly one after another, word-by-word

      // --- PHASE 1: Section 1 snappy word-by-word bolding on scroll ---
      const sec1WordP = reducedMotion ? 1 : clamp(textP / 0.24, 0, 1);
      applyWordBoldWave(sec1WordRefs.current, sec1WordP, reducedMotion, 0.58, 166, 10);

      // --- PHASE 2: Physical vertical scroll + slow downward quint-elastic logo glide ---
      const transP = clamp((logoP - 0.24) / 0.32, 0, 1);
      const qTrans = easeInOutQuint(transP);
      const elTrans = reducedMotion ? qTrans : easeInOutQuintElastic(transP);

      // Section 1 physically scrolls up off screen at full crisp opacity (no fade out!)
      const reelY = -qTrans * sec2ScrollDist;
      reel.style.transform = `translate3d(0px, ${reelY.toFixed(2)}px, 0px)`;

      // Logo physically moves DOWN ahead of Section 2 into the viewport's lower half,
      // then glides elastically back up into Section 2's dead-center landing slot
      const cx = lerp(a1.cx, a2.cx, elTrans);
      const downwardDip = reducedMotion ? 0 : Math.sin(Math.PI * qTrans) * stageH * 0.16;
      const cy = lerp(a1.cy, a2.cy, elTrans) + downwardDip;
      const arcBoost = Math.sin(Math.PI * qTrans);
      const scale =
        lerp(1, a2.size / a1.size, elTrans) * (1 + (reducedMotion ? 0 : arcBoost * 0.06));
      const rot =
        lerp(-4.5, 1.5, elTrans) + (reducedMotion ? 0 : arcBoost * 6.5);

      logoOuter.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0px) translate(-50%, -50%) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`;

      // --- PHASE 3: Section 2 callouts strictly one after another, snappy word-by-word ---
      for (let i = 0; i < CALLOUTS.length; i++) {
        const el = calloutRefs.current[i];
        if (!el) continue;
        const cfg = CALLOUTS[i];

        if (reducedMotion) {
          el.style.opacity = "1";
          el.style.transform = `translate3d(0px, 0px, 0px) rotate(${cfg.tiltDeg}deg)`;
          applyWordBoldWave(calloutWordRefs.current[i], 1, true, 0.72, 158, 14);
          continue;
        }

        const localP = clamp(
          (textP - cfg.beatStart) / Math.max(0.01, cfg.beatEnd - cfg.beatStart),
          0,
          1
        );
        const appearP = easeOutCubic(localP / 0.14);
        const wordBoldP = clamp((localP - 0.04) / 0.96, 0, 1);

        const tx = cfg.fromX * (1 - appearP);
        const ty = 14 * (1 - appearP);
        const tilt = cfg.tiltDeg * lerp(0.65, 1, appearP);

        el.style.opacity = appearP.toFixed(4);
        el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) rotate(${tilt.toFixed(2)}deg)`;

        applyWordBoldWave(
          calloutWordRefs.current[i],
          wordBoldP,
          false,
          0.72,
          158,
          14
        );
      }
    };

    const tick = (ts: number) => {
      rafId = null;
      const dt = Math.min(0.05, Math.max(0.001, lastTs ? (ts - lastTs) / 1000 : 0.016));
      lastTs = ts;

      if (reducedMotion) {
        currentLogoP = targetP;
        currentTextP = targetP;
        applyTimeline(currentLogoP, currentTextP);
        return;
      }

      // Logo keeps slow, weighted silk damping; text responds snappy & quick
      const logoAlpha = 1 - Math.exp(-dt * 5.2);
      const textAlpha = 1 - Math.exp(-dt * 26);

      const nextLogoP = currentLogoP + (targetP - currentLogoP) * logoAlpha;
      const nextTextP = currentTextP + (targetP - currentTextP) * textAlpha;
      currentLogoP = Math.abs(targetP - nextLogoP) < 0.00018 ? targetP : nextLogoP;
      currentTextP = Math.abs(targetP - nextTextP) < 0.00018 ? targetP : nextTextP;

      applyTimeline(currentLogoP, currentTextP);

      if (
        Math.abs(targetP - currentLogoP) >= 0.00018 ||
        Math.abs(targetP - currentTextP) >= 0.00018
      ) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTs = 0;
      }
    };

    const scheduleTick = () => {
      computeTarget();
      if (reducedMotion) {
        currentLogoP = targetP;
        currentTextP = targetP;
        applyTimeline(currentLogoP, currentTextP);
        return;
      }
      if (rafId === null) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const syncAll = () => {
      measureAnchors();
      computeTarget();
      currentLogoP = targetP;
      currentTextP = targetP;
      applyTimeline(currentLogoP, currentTextP);
    };

    const onMqChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      syncAll();
    };

    syncAll();

    const ro = new ResizeObserver(syncAll);
    ro.observe(viewport);
    ro.observe(track);

    window.addEventListener("scroll", scheduleTick, { passive: true });
    window.addEventListener("resize", syncAll, { passive: true });
    mq.addEventListener("change", onMqChange);

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", scheduleTick);
      window.removeEventListener("resize", syncAll);
      mq.removeEventListener("change", onMqChange);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, []);

  return (
    <motion.div
      ref={trackRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
      className="relative w-full h-[540svh] bg-white text-[#111111] overflow-x-clip"
    >
      {/* Single pinned viewport frame — generous 540svh runway keeps every motion smooth & slow */}
      <div
        ref={frameRef}
        className="sticky top-[var(--sym-header-offset,4rem)] w-full h-[calc(100svh-var(--sym-header-offset,4rem))] bg-white overflow-hidden flex flex-col justify-between"
      >
        {/* Top full-bleed brand orange bar */}
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.8, ease: EASE_EDITORIAL }}
          className="relative z-30 shrink-0 w-full h-3.5 sm:h-4 lg:h-5 bg-[#ff4500] origin-left"
          aria-hidden="true"
        />

        {/* Viewport holding the vertically scrolling reel & floating shared Logo Mark */}
        <div
          ref={viewportRef}
          className="relative flex-1 w-full overflow-hidden"
        >
          {/* Shared Elastic Quint Logo Mark gliding visibly DOWN into Section 2 */}
          <div
            ref={logoOuterRef}
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-0 left-0 z-20 will-change-transform"
          >
            <motion.div
              initial={{ x: -180, opacity: 0, rotate: -11 }}
              animate={{ x: 0, opacity: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 86, damping: 15, mass: 0.95, delay: 0.14 }}
              className="relative w-full h-full bg-[#ff4500]"
            >
              <span className="absolute w-[23%] h-[23%] rounded-full bg-white left-[66%] top-[47%] -translate-x-1/2 -translate-y-1/2" />
            </motion.div>
          </div>

          {/* Vertically stacked physical reel — Section 1 scrolls cleanly upward with zero fade */}
          <div
            ref={reelRef}
            className="relative z-10 w-full will-change-transform"
          >
            {/* SECTION 1 — THE MARK OF THE DISTINCT (About copy) */}
            <section
              ref={sec1Ref}
              aria-label="The Mark of the Distinct"
              className="w-full flex flex-col justify-between max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-14 py-4 sm:py-6 lg:py-8"
            >
              <div className="space-y-3 sm:space-y-4">
                <motion.h1
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.34, ease: [0.2, 0.95, 0.3, 1] }}
                  className="font-display font-extrabold uppercase text-[#0a0a0a] text-center lg:text-left leading-[0.92] tracking-[-0.04em] text-[clamp(2rem,6.6vw,6.4rem)]"
                >
                  The Mark of the Distinct
                </motion.h1>

                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.32, delay: 0.06, ease: [0.2, 0.95, 0.3, 1] }}
                  className="w-full h-px bg-[#111111]/45 origin-left"
                  aria-hidden="true"
                />
              </div>

              <div className="flex-1 flex items-center min-h-0">
                <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 items-center">
                  {/* Left Anchor Slot for the Shared Logo Mark */}
                  <div className="lg:col-span-5 flex items-center justify-center lg:justify-start">
                    <div
                      ref={slot1Ref}
                      role="img"
                      aria-label="SYMBOLIC Logo: a solid white circle set within an orange square"
                      className="w-[min(46vw,210px)] sm:w-[min(42vw,310px)] lg:w-[min(30vw,410px)] aspect-square opacity-0 pointer-events-none"
                    />
                  </div>

                  {/* Right Column: snappy slide-in from right, then crisp word-by-word bolding on scroll */}
                  <div className="lg:col-span-7 flex flex-col items-center text-center space-y-3 sm:space-y-5 lg:space-y-7">
                    <motion.h2
                      initial={{ x: 90, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ duration: 0.32, delay: 0.12, ease: [0.2, 0.95, 0.3, 1] }}
                      className="font-display font-semibold uppercase text-[#ff4500] tracking-[-0.01em] text-[clamp(1rem,2vw,1.6rem)] self-center lg:self-start lg:ml-[6%]"
                    >
                      The Logo
                    </motion.h2>

                    <motion.p
                      initial={{ x: 110, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ duration: 0.36, delay: 0.18, ease: [0.2, 0.95, 0.3, 1] }}
                      className="font-display font-medium uppercase leading-[1.12] tracking-[-0.015em] text-[clamp(1.1rem,2.7vw,2.55rem)] max-w-[22ch] text-balance"
                    >
                      {sec1Words.map((word, idx) => (
                        <span
                          key={`${word}-${idx}`}
                          ref={(el) => {
                            sec1WordRefs.current[idx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-[#a6a6a6]"
                        >
                          {word}
                        </span>
                      ))}
                    </motion.p>
                  </div>
                </div>
              </div>
            </section>

            {/* Full-bleed orange separator bar gliding cleanly underneath the descending logo */}
            <div
              className="w-full h-3.5 sm:h-4 lg:h-5 bg-[#ff4500]"
              aria-hidden="true"
            />

            {/* SECTION 2 — THE LOGO BREAKDOWN (About copy 2) */}
            <section
              ref={sec2Ref}
              aria-label="The Logo Breakdown"
              className="w-full flex flex-col justify-between max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-14 py-5 sm:py-8 lg:py-10"
            >
              <h2 className="font-display font-semibold uppercase text-[#ff4500] text-center tracking-[-0.01em] text-[clamp(1.15rem,2.2vw,1.9rem)] shrink-0">
                The Logo
              </h2>

              {/* Desktop 3-column symmetric framing around centered Logo; compact stacked layout on mobile */}
              <div className="my-auto w-full grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-y-4 sm:gap-y-6 lg:gap-y-0 lg:gap-x-10 xl:gap-x-16 items-center">
                {/* Left Callouts (1st & 3rd) */}
                <div className="order-2 lg:order-1 flex flex-col justify-between gap-4 sm:gap-7 lg:gap-24 xl:gap-32 items-center lg:items-end">
                  <p
                    ref={(el) => {
                      calloutRefs.current[0] = el;
                    }}
                    className="font-sans font-normal text-center text-[13px] sm:text-[15px] lg:text-[17px] leading-[1.38] sm:leading-[1.46] max-w-[300px] sm:max-w-[320px] opacity-0"
                  >
                    {calloutWordLists[0].map((word, wIdx) => (
                      <span
                        key={`${word}-${wIdx}`}
                        ref={(el) => {
                          calloutWordRefs.current[0][wIdx] = el;
                        }}
                        className="about-scroll-callout inline-block mr-[0.26em] text-[#9e9e9e]"
                      >
                        {word}
                      </span>
                    ))}
                  </p>

                  <p
                    ref={(el) => {
                      calloutRefs.current[2] = el;
                    }}
                    className="font-sans font-normal text-center text-[13px] sm:text-[15px] lg:text-[17px] leading-[1.38] sm:leading-[1.46] max-w-[300px] sm:max-w-[320px] opacity-0 lg:mt-4"
                  >
                    {calloutWordLists[2].map((word, wIdx) => (
                      <span
                        key={`${word}-${wIdx}`}
                        ref={(el) => {
                          calloutWordRefs.current[2][wIdx] = el;
                        }}
                        className="about-scroll-callout inline-block mr-[0.26em] text-[#9e9e9e]"
                      >
                        {word}
                      </span>
                    ))}
                  </p>
                </div>

                {/* Center Anchor Slot where the downward quint-elastic Logo lands */}
                <div className="order-1 lg:order-2 flex items-center justify-center">
                  <div
                    ref={slot2Ref}
                    aria-hidden="true"
                    className="w-[min(36vw,148px)] sm:w-[min(36vw,240px)] lg:w-[min(29vw,390px)] aspect-square opacity-0 pointer-events-none"
                  />
                </div>

                {/* Right Callouts (2nd & 4th) */}
                <div className="order-3 flex flex-col justify-between gap-4 sm:gap-7 lg:gap-24 xl:gap-32 items-center lg:items-start">
                  <p
                    ref={(el) => {
                      calloutRefs.current[1] = el;
                    }}
                    className="font-sans font-normal text-center text-[13px] sm:text-[15px] lg:text-[17px] leading-[1.38] sm:leading-[1.46] max-w-[300px] sm:max-w-[320px] opacity-0"
                  >
                    {calloutWordLists[1].map((word, wIdx) => (
                      <span
                        key={`${word}-${wIdx}`}
                        ref={(el) => {
                          calloutWordRefs.current[1][wIdx] = el;
                        }}
                        className="about-scroll-callout inline-block mr-[0.26em] text-[#9e9e9e]"
                      >
                        {word}
                      </span>
                    ))}
                  </p>

                  <p
                    ref={(el) => {
                      calloutRefs.current[3] = el;
                    }}
                    className="font-sans font-normal text-center text-[13px] sm:text-[15px] lg:text-[17px] leading-[1.38] sm:leading-[1.46] max-w-[300px] sm:max-w-[320px] opacity-0 lg:mt-4"
                  >
                    {calloutWordLists[3].map((word, wIdx) => (
                      <span
                        key={`${word}-${wIdx}`}
                        ref={(el) => {
                          calloutWordRefs.current[3][wIdx] = el;
                        }}
                        className="about-scroll-callout inline-block mr-[0.26em] text-[#9e9e9e]"
                      >
                        {word}
                      </span>
                    ))}
                  </p>
                </div>
              </div>

              <div className="h-2 shrink-0" aria-hidden="true" />
            </section>
          </div>
        </div>

        {/* Bottom full-bleed brand orange bar */}
        <div
          className="relative z-30 shrink-0 w-full h-3.5 sm:h-4 lg:h-5 bg-[#ff4500]"
          aria-hidden="true"
        />
      </div>
    </motion.div>
  );
}
