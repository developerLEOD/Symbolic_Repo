import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Share2, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { copyTextWithFallback } from "../lib/clipboard";
import { useToast } from "../lib/toastService";
import { soundManager } from "../lib/soundEffects";
import { useThemeMode } from "../lib/themeMode";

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

// Strict sequential timeline:
// - Phase 1 (0.00 -> 0.10): Section 1 statement word-by-word bolding
// - Phase 2 (0.10 -> 0.24): Sec 1 -> Sec 2 vertical reel + slow downward quint-elastic Logo glide
// - Phase 3 (0.24 -> 0.43): Section 2 callouts strictly one after another, word-by-word
// - Phase 4 (0.43 -> 0.51): Sec 2 -> Sec 3 vertical reel (Logo exits cleanly upward with Sec 2)
// - Phase 5 (0.51 -> 0.98): Section 3's 5 text bodies appear in-place one after another, word-by-word
const CALLOUTS: CalloutConfig[] = [
  {
    text: "At first glance, the mark is composed of an unmistakable orange square anchoring a singular, solid white circle.",
    tiltDeg: -6,
    fromX: -48,
    beatStart: 0.24,
    beatEnd: 0.2875,
  },
  {
    text: "The orange square establishes the surrounding space—a vibrant, uniform field representing the world, the environment, and the conventional crowd that conforms to standard molds.",
    tiltDeg: 5,
    fromX: 48,
    beatStart: 0.2875,
    beatEnd: 0.335,
  },
  {
    text: "Set within this plane is a small white circle: solitary, sharp, and resolute. It represents the one who stands apart—the individual whose visual presence, character, and appearance refuse to dissolve into the background.",
    tiltDeg: -5.5,
    fromX: -48,
    beatStart: 0.335,
    beatEnd: 0.3825,
  },
  {
    text: "In a society dominated by homogeneous trends and corporate consumerism, being distinct through dignity, modesty, and righteous conviction is not a compromise—it is our strength.",
    tiltDeg: 5.5,
    fromX: 52,
    beatStart: 0.3825,
    beatEnd: 0.43,
  },
];

interface SlideSegment {
  text: string;
  accent?: boolean;
}

interface WordToken {
  text: string;
  accent: boolean;
  noSpaceAfter?: boolean;
}

interface Sec3SlideConfig {
  id: string;
  isHeadline?: boolean;
  lines: SlideSegment[][];
  beatStart: number;
  beatEnd: number;
}

const SEC3_SLIDES: Sec3SlideConfig[] = [
  {
    id: "leod-headline",
    isHeadline: true,
    lines: [
      [{ text: "BORN AS A" }],
      [{ text: "SUB-PROJECT" }],
      [{ text: "UNDER THE" }, { text: "LEOD", accent: true }],
      [{ text: "MISSION." }],
    ],
    beatStart: 0.51,
    beatEnd: 0.60,
  },
  {
    id: "leod-origin",
    lines: [
      [
        { text: "Symbolic", accent: true },
        { text: "is owned by a" },
        { text: "Muslim", accent: true },
        { text: "who initiated this studio as a sub-project under the" },
        { text: "Let’s Establish Our Deen", accent: true },
        { text: "(LEOD) mission." },
      ],
    ],
    beatStart: 0.60,
    beatEnd: 0.695,
  },
  {
    id: "leod-aspiration",
    lines: [
      [
        { text: "The" },
        { text: "LEOD", accent: true },
        {
          text: "mission is grounded in a singular aspiration: reviving, establishing, and",
        },
        { text: "proudly upholding", accent: true },
        { text: "our Deen (the" },
        { text: "holistic Islamic System", accent: true },
        {
          text: ", principles, and comprehensive way of life) across every facet of modern daily experience.",
        },
      ],
    ],
    beatStart: 0.695,
    beatEnd: 0.79,
  },
  {
    id: "leod-contrast",
    lines: [
      [
        { text: "For years," },
        { text: "modern merchandise", accent: true },
        { text: "and streetwear have forced youth to become" },
        { text: "passive billboards", accent: true },
        { text: "for foreign" },
        { text: "secular corporations", accent: true },
        { text: ", wearing symbols devoid of" },
        { text: "spiritual depth", accent: true },
        { text: "or personal resonance." },
      ],
    ],
    beatStart: 0.79,
    beatEnd: 0.885,
  },
  {
    id: "leod-resolution",
    lines: [
      [
        { text: "SYMBOLIC", accent: true },
        {
          text: "was initiated to provide an alternative: heavyweight, minimalist, and",
        },
        { text: "meticulously crafted", accent: true },
        { text: "possessions that allow" },
        { text: "believers", accent: true },
        { text: "to embody their" },
        { text: "convictions", accent: true },
        { text: "with quiet strength and uncompromising" },
        { text: "dignity.", accent: true },
      ],
    ],
    beatStart: 0.885,
    beatEnd: 0.98,
  },
];

function tokenizeSlideLines(lines: SlideSegment[][]): WordToken[][] {
  return lines.map((segments) => {
    const tokens: WordToken[] = [];
    for (const seg of segments) {
      const parts = seg.text.trim().split(/\s+/);
      for (const part of parts) {
        if (!part) continue;
        if (/^[.,;:!?)]/.test(part) && tokens.length > 0) {
          tokens[tokens.length - 1].noSpaceAfter = true;
        }
        tokens.push({ text: part, accent: Boolean(seg.accent) });
      }
    }
    return tokens;
  });
}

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
  isDarkMode: boolean,
  maxStroke: number | string = 0.72,
  accents?: boolean[]
) {
  const count = nodes.length;
  if (count === 0) return;

  const restShade = isDarkMode ? 112 : 162;
  const activeShade = isDarkMode ? 244 : 14;
  const isCssString = typeof maxStroke === "string";
  const numericMax = isCssString ? parseFloat(maxStroke) || 0 : maxStroke;
  const unit = isCssString ? maxStroke.replace(/^-?[\d.]+/, "") || "px" : "px";

  if (reduced) {
    for (let i = 0; i < count; i++) {
      const el = nodes[i];
      if (!el) continue;
      el.style.color = accents?.[i]
        ? "rgb(255, 69, 0)"
        : `rgb(${activeShade}, ${activeShade}, ${activeShade})`;
      el.style.opacity = "1";
      el.style.webkitTextStrokeWidth = `${numericMax}${unit}`;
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

    if (accents?.[i]) {
      const r = Math.round(lerp(isDarkMode ? 148 : 244, 255, wp));
      const g = Math.round(lerp(isDarkMode ? 68 : 182, 69, wp));
      const b = Math.round(lerp(isDarkMode ? 42 : 160, 0, wp));
      el.style.color = `rgb(${r}, ${g}, ${b})`;
    } else {
      const ch = Math.round(lerp(restShade, activeShade, wp));
      el.style.color = `rgb(${ch}, ${ch}, ${ch})`;
    }

    const op = lerp(accents?.[i] ? 0.42 : 0.34, 1, wp);
    const stroke = lerp(0, numericMax, wp);

    el.style.opacity = op.toFixed(3);
    el.style.webkitTextStrokeWidth = `${stroke.toFixed(4)}${unit}`;
  }
}

function countBoldedWords(count: number, progress: number, reduced: boolean): number {
  if (count === 0) return 0;
  if (reduced) return count;
  const spread = 0.94;
  const span = 0.06;
  const denom = Math.max(1, count - 1);
  let bold = 0;
  for (let i = 0; i < count; i++) {
    const wStart = (i / denom) * spread;
    const raw = clamp((progress - wStart) / span, 0, 1);
    if (raw >= 0.42) bold++;
  }
  return bold;
}

export default function About({ onBack }: AboutProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isDark } = useThemeMode();
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const [copiedLink, setCopiedLink] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const reelRef = useRef<HTMLDivElement | null>(null);
  const sec1Ref = useRef<HTMLElement | null>(null);
  const sec2Ref = useRef<HTMLElement | null>(null);
  const sec3Ref = useRef<HTMLElement | null>(null);
  const slot1Ref = useRef<HTMLDivElement | null>(null);
  const slot2Ref = useRef<HTMLDivElement | null>(null);
  const logoOuterRef = useRef<HTMLDivElement | null>(null);

  const sec1WordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const calloutRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const calloutWordRefs = useRef<Array<Array<HTMLSpanElement | null>>>(
    CALLOUTS.map(() => [])
  );
  const sec3SlideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const sec3WordRefs = useRef<Array<Array<HTMLSpanElement | null>>>(
    SEC3_SLIDES.map(() => [])
  );

  const sec1Words = useMemo(() => SEC1_STATEMENT.split(" "), []);
  const calloutWordLists = useMemo(
    () => CALLOUTS.map((c) => c.text.split(" ")),
    []
  );
  const sec3Tokenized = useMemo(
    () =>
      SEC3_SLIDES.map((s) => {
        const lines = tokenizeSlideLines(s.lines);
        const accents = lines.flat().map((t) => t.accent);
        return { lines, accents };
      }),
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
    const sec3 = sec3Ref.current;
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
      !sec3 ||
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
    let sec3ScrollDist = 1480;
    let a1: AnchorRect = { cx: 0, cy: 0, size: 320 };
    let a2: AnchorRect = { cx: 0, cy: 0, size: 320 };

    let targetP = 0;
    let currentLogoP = 0;
    let currentTextP = 0;
    let rafId: number | null = null;
    let lastTs = 0;

    // Audio progression trackers (only fire during active animated scroll ticks, not sync/theme observer)
    let prevSec1Bold = 0;
    let prevGlidePhase = 0; // 0 = top, 1 = gliding down, 2 = docked in Sec 2
    const prevCalloutEntered = CALLOUTS.map(() => false);
    const prevCalloutBold = CALLOUTS.map(() => 0);
    const prevSec3Entered = SEC3_SLIDES.map(() => false);
    const prevSec3Bold = SEC3_SLIDES.map(() => 0);

    // Measure exact layout geometry inside the untransformed reel
    const measureAnchors = () => {
      stageH = Math.max(240, viewport.clientHeight || window.innerHeight - 96);
      sec1.style.height = `${stageH}px`;
      sec2.style.height = `${stageH}px`;
      sec3.style.height = `${stageH}px`;

      const prevReelT = reel.style.transform;
      reel.style.transform = "translate3d(0px, 0px, 0px)";

      const vpRect = viewport.getBoundingClientRect();
      const r1 = slot1.getBoundingClientRect();
      const r2 = slot2.getBoundingClientRect();
      sec2ScrollDist = Math.max(stageH, sec2.offsetTop);
      sec3ScrollDist = Math.max(sec2ScrollDist + stageH, sec3.offsetTop);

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

    const applyTimeline = (logoP: number, textP: number, emitAudio: boolean = false) => {
      const darkNow =
        isDarkRef.current || document.documentElement.classList.contains("dark");

      // --- PHASE 1: Section 1 snappy word-by-word bolding on scroll ---
      const sec1WordP = reducedMotion ? 1 : clamp(textP / 0.10, 0, 1);
      applyWordBoldWave(sec1WordRefs.current, sec1WordP, reducedMotion, darkNow, 0.58);
      const sec1BoldNow = countBoldedWords(sec1WordRefs.current.length, sec1WordP, reducedMotion);
      if (emitAudio && sec1BoldNow > prevSec1Bold) {
        soundManager.playWordBoldTick(sec1BoldNow - 1, sec1WordRefs.current.length);
        if (sec1BoldNow === sec1WordRefs.current.length) {
          soundManager.playTextSettle(0.055);
        }
      }
      prevSec1Bold = sec1BoldNow;

      // --- PHASE 2: Physical vertical scroll + slow downward quint-elastic logo glide ---
      const transP = clamp((logoP - 0.10) / 0.14, 0, 1);
      const qTrans = easeInOutQuint(transP);
      const elTrans = reducedMotion ? qTrans : easeInOutQuintElastic(transP);

      const glidePhaseNow = transP >= 0.94 ? 2 : transP >= 0.06 ? 1 : 0;
      if (emitAudio && !reducedMotion) {
        if (prevGlidePhase === 0 && glidePhaseNow === 1) {
          soundManager.playElasticGlide(0.08);
        } else if (prevGlidePhase === 1 && glidePhaseNow === 2) {
          soundManager.playLogoLock(0.085);
        }
      }
      prevGlidePhase = glidePhaseNow;

      // --- PHASE 4: Physical vertical scroll from Section 2 into Section 3 ---
      const trans23P = clamp((logoP - 0.43) / 0.08, 0, 1);
      const qTrans23 = easeInOutQuint(trans23P);
      const sec2To3Delta = qTrans23 * (sec3ScrollDist - sec2ScrollDist);

      // Combined reel displacement (ZERO text fade between sections!)
      const reelY = -(qTrans * sec2ScrollDist + sec2To3Delta);
      reel.style.transform = `translate3d(0px, ${reelY.toFixed(2)}px, 0px)`;

      // Logo physically moves DOWN ahead of Section 2 into the viewport's lower half,
      // settles elastically into Section 2's center slot, then rides upward with Section 2
      const cx = lerp(a1.cx, a2.cx, elTrans);
      const downwardDip = reducedMotion ? 0 : Math.sin(Math.PI * qTrans) * stageH * 0.16;
      const cy = lerp(a1.cy, a2.cy, elTrans) + downwardDip - sec2To3Delta;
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
          applyWordBoldWave(calloutWordRefs.current[i], 1, true, darkNow, 0.72);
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
          darkNow,
          0.72
        );

        const calloutEnteredNow = appearP >= 0.25;
        if (emitAudio && calloutEnteredNow && !prevCalloutEntered[i]) {
          soundManager.playCardSlide(cfg.fromX < 0 ? "left" : "right", 0.065);
        }
        prevCalloutEntered[i] = calloutEnteredNow;

        const calloutBoldNow = countBoldedWords(calloutWordRefs.current[i].length, wordBoldP, false);
        if (emitAudio && calloutBoldNow > prevCalloutBold[i]) {
          soundManager.playWordBoldTick(calloutBoldNow - 1, calloutWordRefs.current[i].length, {
            pitchOffset: 1.0 + i * 0.03,
          });
          if (calloutBoldNow === calloutWordRefs.current[i].length) {
            soundManager.playTextSettle(0.05);
          }
        }
        prevCalloutBold[i] = calloutBoldNow;
      }

      // --- PHASE 5: Section 3 in-place sequential slides, snappy word-by-word bolding ---
      for (let i = 0; i < SEC3_SLIDES.length; i++) {
        const el = sec3SlideRefs.current[i];
        if (!el) continue;
        const slide = SEC3_SLIDES[i];
        const isLast = i === SEC3_SLIDES.length - 1;
        const strokeSpec = slide.isHeadline ? "0.026em" : "0.024em";

        if (reducedMotion) {
          el.style.opacity = "1";
          el.style.transform = "translate3d(0px, 0px, 0px)";
          applyWordBoldWave(
            sec3WordRefs.current[i],
            1,
            true,
            darkNow,
            strokeSpec,
            sec3Tokenized[i].accents
          );
          prevSec3Entered[i] = true;
          prevSec3Bold[i] = sec3WordRefs.current[i].length;
          continue;
        }

        const beatLen = Math.max(0.01, slide.beatEnd - slide.beatStart);
        const rawLocal = (textP - slide.beatStart) / beatLen;

        // Slide 0 rests visibly inside Section 3 as it scrolls into view (no blank white frame),
        // while subsequent slides snap briskly up into the same fixed frame one after another
        const enterP = i === 0 ? 1 : easeOutCubic(clamp(rawLocal / 0.09, 0, 1));
        const exitP = isLast ? 0 : easeOutCubic(clamp((rawLocal - 0.90) / 0.10, 0, 1));

        // Hide completely outside active window so hidden slides never bleed or intercept
        const slideOpacity =
          rawLocal <= 0
            ? i === 0
              ? 1
              : 0
            : !isLast && rawLocal >= 1
              ? 0
              : enterP * (1 - exitP);

        const ty =
          rawLocal <= 0
            ? i === 0
              ? 0
              : 28
            : !isLast && rawLocal >= 1
              ? -28
              : (i === 0 ? 0 : 28 * (1 - enterP)) - 28 * exitP;

        el.style.opacity = slideOpacity.toFixed(4);
        el.style.transform = `translate3d(0px, ${ty.toFixed(2)}px, 0px)`;

        // Word-by-word bolding finishes at 0.78 so the bolded sentence holds cleanly before exit
        const wordBoldP = clamp((rawLocal - (i === 0 ? 0 : 0.04)) / (i === 0 ? 0.78 : 0.74), 0, 1);
        applyWordBoldWave(
          sec3WordRefs.current[i],
          wordBoldP,
          false,
          darkNow,
          strokeSpec,
          sec3Tokenized[i].accents
        );

        const slideEnteredNow =
          i === 0 ? trans23P >= 0.72 : rawLocal > 0 && slideOpacity >= 0.25;
        if (emitAudio && slideEnteredNow && !prevSec3Entered[i]) {
          soundManager.playCardSlide("up", 0.072);
        }
        prevSec3Entered[i] = slideEnteredNow;

        const sec3BoldNow = countBoldedWords(sec3WordRefs.current[i].length, wordBoldP, false);
        if (emitAudio && sec3BoldNow > prevSec3Bold[i]) {
          const wordIdx = sec3BoldNow - 1;
          const isAccentWord = Boolean(sec3Tokenized[i].accents[wordIdx]);
          soundManager.playWordBoldTick(wordIdx, sec3WordRefs.current[i].length, {
            isAccent: isAccentWord,
            pitchOffset: i === 0 ? 0.94 : 1.0,
          });
          if (sec3BoldNow === sec3WordRefs.current[i].length) {
            if (isLast) {
              soundManager.playComingSoonResolve(0.11);
            } else {
              soundManager.playTextSettle(0.058);
            }
          }
        }
        prevSec3Bold[i] = sec3BoldNow;
      }
    };

    const tick = (ts: number) => {
      rafId = null;
      const dt = Math.min(0.05, Math.max(0.001, lastTs ? (ts - lastTs) / 1000 : 0.016));
      lastTs = ts;

      if (reducedMotion) {
        currentLogoP = targetP;
        currentTextP = targetP;
        applyTimeline(currentLogoP, currentTextP, false);
        return;
      }

      // Logo keeps slow, weighted silk damping; text responds snappy & quick
      const logoAlpha = 1 - Math.exp(-dt * 5.2);
      const textAlpha = 1 - Math.exp(-dt * 26);

      const nextLogoP = currentLogoP + (targetP - currentLogoP) * logoAlpha;
      const nextTextP = currentTextP + (targetP - currentTextP) * textAlpha;
      currentLogoP = Math.abs(targetP - nextLogoP) < 0.00018 ? targetP : nextLogoP;
      currentTextP = Math.abs(targetP - nextTextP) < 0.00018 ? targetP : nextTextP;

      applyTimeline(currentLogoP, currentTextP, true);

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
        applyTimeline(currentLogoP, currentTextP, false);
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
      applyTimeline(currentLogoP, currentTextP, false);
    };

    const onMqChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      syncAll();
    };

    // Re-tint words immediately whenever Light/Dark theme class toggles on <html>
    const themeObserver = new MutationObserver(() => {
      applyTimeline(currentLogoP, currentTextP, false);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    syncAll();

    const ro = new ResizeObserver(syncAll);
    ro.observe(viewport);
    ro.observe(track);

    window.addEventListener("scroll", scheduleTick, { passive: true });
    window.addEventListener("resize", syncAll, { passive: true });
    mq.addEventListener("change", onMqChange);

    return () => {
      ro.disconnect();
      themeObserver.disconnect();
      window.removeEventListener("scroll", scheduleTick);
      window.removeEventListener("resize", syncAll);
      mq.removeEventListener("change", onMqChange);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, [sec3Tokenized]);

  const handleCopyAboutLink = async () => {
    soundManager.playClick(0.08);
    const ok = await copyTextWithFallback(window.location.href);
    if (ok) {
      setCopiedLink(true);
      showToast({
        title: "Link Copied",
        description: "About URL copied to clipboard.",
        tone: "accent",
      });
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
      className="w-full max-w-none min-h-screen sym-frosted-screen text-brand-text overflow-x-clip"
    >
      {/* Top edge-to-edge brand orange stripe matching Manifesto editorial page */}
      <motion.div
        initial={{ scaleX: 0.94 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
        className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left mb-8 sm:mb-10"
        aria-hidden="true"
      />

      {/* Frosted Editorial Hero Band matching Manifesto's "WEAR WHAT YOU STAND FOR." */}
      <div className="editorial-container space-y-14 sm:space-y-20 pb-14 sm:pb-20">
        {/* Top Utility Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate("/"))}
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors border border-brand-text bg-brand-surface-elevated px-4 py-2 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <button
            type="button"
            onClick={handleCopyAboutLink}
            aria-label="Copy link to About page"
            className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.1em] text-brand-text hover:bg-brand-text hover:text-brand-bg transition-colors border border-brand-text bg-brand-surface-elevated px-4 py-2 cursor-pointer"
          >
            {copiedLink ? (
              <Check size={14} className="text-brand-accent-ink" aria-hidden="true" />
            ) : (
              <Share2 size={14} aria-hidden="true" />
            )}
            <span>{copiedLink ? "Link Copied" : "Share About"}</span>
          </button>
        </div>

        {/* Full-Width Centered Folio Header */}
        <section
          aria-label="The Mark of the Distinct"
          className="border-b-2 border-brand-text pb-10 sm:pb-12 text-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            onAnimationStart={() => soundManager.playCardSlide("up", 0.065)}
            transition={{ duration: 0.48, ease: EASE_EDITORIAL }}
            className="mx-auto max-w-5xl"
          >
            <h1 className="font-display text-5xl sm:text-7xl xl:text-8xl font-extrabold uppercase text-brand-text leading-[0.9] tracking-[-0.04em] text-center">
              The Mark of the Distinct.
            </h1>
          </motion.div>
        </section>
      </div>

      {/* Pinned 3-Stage Logo & LEOD Story Runway */}
      <div
        ref={trackRef}
        className="relative w-full h-[1080svh] bg-transparent text-brand-text overflow-x-clip"
      >
        {/* Single pinned viewport frame */}
        <div
          ref={frameRef}
          className="sticky top-[var(--sym-header-offset,4rem)] w-full h-[calc(100svh-var(--sym-header-offset,4rem))] sym-frosted-screen overflow-hidden flex flex-col justify-between"
        >
          {/* Top full-bleed brand orange bar */}
          <motion.div
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
            className="relative z-30 shrink-0 w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink origin-left"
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
                whileInView={{ x: 0, opacity: 1, rotate: 0 }}
                onViewportEnter={() => soundManager.playCardSlide("left", 0.075)}
                viewport={{ once: true, amount: "some" }}
                transition={{ type: "spring", stiffness: 86, damping: 15, mass: 0.95, delay: 0.08 }}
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
              {/* SECTION 1 — THE LOGO STATEMENT */}
              <section
                ref={sec1Ref}
                aria-label="The Logo Overview"
                className="w-full flex flex-col justify-center max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-14 py-6 sm:py-8 lg:py-10"
              >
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
                      whileInView={{ x: 0, opacity: 1 }}
                      viewport={{ once: true, amount: "some" }}
                      transition={{ duration: 0.32, delay: 0.08, ease: [0.2, 0.95, 0.3, 1] }}
                      className="font-display font-semibold uppercase text-brand-accent-ink tracking-[-0.01em] text-[clamp(1rem,2vw,1.6rem)] self-center lg:self-start lg:ml-[6%]"
                    >
                      The Logo
                    </motion.h2>

                    <motion.p
                      initial={{ x: 110, opacity: 0 }}
                      whileInView={{ x: 0, opacity: 1 }}
                      onViewportEnter={() => soundManager.playCardSlide("right", 0.058)}
                      viewport={{ once: true, amount: "some" }}
                      transition={{ duration: 0.36, delay: 0.14, ease: [0.2, 0.95, 0.3, 1] }}
                      className="font-display font-medium uppercase leading-[1.12] tracking-[-0.015em] text-[clamp(1.1rem,2.7vw,2.55rem)] max-w-[22ch] text-balance"
                    >
                      {sec1Words.map((word, idx) => (
                        <span
                          key={`${word}-${idx}`}
                          ref={(el) => {
                            sec1WordRefs.current[idx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-brand-text/45"
                        >
                          {word}
                        </span>
                      ))}
                    </motion.p>
                  </div>
                </div>
              </section>

              {/* Full-bleed orange separator bar gliding cleanly underneath the descending logo */}
              <div
                className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink"
                aria-hidden="true"
              />

              {/* SECTION 2 — THE LOGO BREAKDOWN */}
              <section
                ref={sec2Ref}
                aria-label="The Logo Breakdown"
                className="w-full flex flex-col justify-between max-w-[1680px] mx-auto px-5 sm:px-8 lg:px-10 xl:px-12 py-4 sm:py-6 lg:py-8"
              >
                <h2 className="font-display font-bold uppercase text-brand-accent-ink text-center tracking-[-0.015em] text-[clamp(1.4rem,2.8vw,2.5rem)] shrink-0">
                  The Logo
                </h2>

                {/* Desktop 3-column symmetric framing around centered Logo; compact stacked layout on mobile */}
                <div className="my-auto w-full grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-y-5 sm:gap-y-7 lg:gap-y-0 lg:gap-x-8 xl:gap-x-12 items-center">
                  {/* Left Callouts (1st & 3rd) */}
                  <div className="order-2 lg:order-1 flex flex-col justify-between gap-5 sm:gap-7 lg:gap-14 xl:gap-20 items-center lg:items-end">
                    <p
                      ref={(el) => {
                        calloutRefs.current[0] = el;
                      }}
                      className="font-sans font-normal text-center text-[15px] sm:text-[18px] lg:text-[clamp(17px,1.55vw,25px)] leading-[1.3] sm:leading-[1.34] max-w-[360px] sm:max-w-[440px] lg:max-w-[480px] xl:max-w-[520px] opacity-0"
                    >
                      {calloutWordLists[0].map((word, wIdx) => (
                        <span
                          key={`${word}-${wIdx}`}
                          ref={(el) => {
                            calloutWordRefs.current[0][wIdx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-brand-text/45"
                        >
                          {word}
                        </span>
                      ))}
                    </p>

                    <p
                      ref={(el) => {
                        calloutRefs.current[2] = el;
                      }}
                      className="font-sans font-normal text-center text-[15px] sm:text-[18px] lg:text-[clamp(17px,1.55vw,25px)] leading-[1.3] sm:leading-[1.34] max-w-[360px] sm:max-w-[440px] lg:max-w-[480px] xl:max-w-[520px] opacity-0 lg:mt-2"
                    >
                      {calloutWordLists[2].map((word, wIdx) => (
                        <span
                          key={`${word}-${wIdx}`}
                          ref={(el) => {
                            calloutWordRefs.current[2][wIdx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-brand-text/45"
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
                      className="w-[min(36vw,150px)] sm:w-[min(34vw,230px)] lg:w-[min(27vw,390px)] aspect-square opacity-0 pointer-events-none"
                    />
                  </div>

                  {/* Right Callouts (2nd & 4th) */}
                  <div className="order-3 flex flex-col justify-between gap-5 sm:gap-7 lg:gap-14 xl:gap-20 items-center lg:items-start">
                    <p
                      ref={(el) => {
                        calloutRefs.current[1] = el;
                      }}
                      className="font-sans font-normal text-center text-[15px] sm:text-[18px] lg:text-[clamp(17px,1.55vw,25px)] leading-[1.3] sm:leading-[1.34] max-w-[360px] sm:max-w-[440px] lg:max-w-[480px] xl:max-w-[520px] opacity-0"
                    >
                      {calloutWordLists[1].map((word, wIdx) => (
                        <span
                          key={`${word}-${wIdx}`}
                          ref={(el) => {
                            calloutWordRefs.current[1][wIdx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-brand-text/45"
                        >
                          {word}
                        </span>
                      ))}
                    </p>

                    <p
                      ref={(el) => {
                        calloutRefs.current[3] = el;
                      }}
                      className="font-sans font-normal text-center text-[15px] sm:text-[18px] lg:text-[clamp(17px,1.55vw,25px)] leading-[1.3] sm:leading-[1.34] max-w-[360px] sm:max-w-[440px] lg:max-w-[480px] xl:max-w-[520px] opacity-0 lg:mt-2"
                    >
                      {calloutWordLists[3].map((word, wIdx) => (
                        <span
                          key={`${word}-${wIdx}`}
                          ref={(el) => {
                            calloutWordRefs.current[3][wIdx] = el;
                          }}
                          className="about-scroll-callout inline-block mr-[0.26em] text-brand-text/45"
                        >
                          {word}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>

                <div className="h-1 shrink-0" aria-hidden="true" />
              </section>

              {/* Full-bleed orange separator bar between Section 2 and Section 3 */}
              <div
                className="w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink"
                aria-hidden="true"
              />

              {/* SECTION 3 — BORN UNDER THE LEOD MISSION (in-place sequential bolding slides) */}
              <section
                ref={sec3Ref}
                aria-label="Born as a Sub-Project Under the LEOD Mission"
                className="relative w-full flex items-center justify-center max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-16 overflow-hidden motion-reduce:flex-col motion-reduce:gap-6 motion-reduce:py-6 motion-reduce:overflow-y-auto"
              >
                {SEC3_SLIDES.map((slide, sIdx) => {
                  const tokenized = sec3Tokenized[sIdx];
                  let flatIdx = 0;

                  return (
                    <div
                      key={slide.id}
                      ref={(el) => {
                        sec3SlideRefs.current[sIdx] = el;
                      }}
                      className="absolute inset-0 flex items-center justify-center px-5 sm:px-10 lg:px-16 opacity-0 will-change-transform motion-reduce:relative motion-reduce:inset-auto motion-reduce:opacity-100"
                    >
                      {slide.isHeadline ? (
                        <h2 className="font-display font-semibold uppercase text-center leading-[0.92] tracking-[-0.035em] text-[clamp(2.25rem,8.4vw,7.1rem)] select-none">
                          {tokenized.lines.map((lineTokens, lIdx) => (
                            <span key={lIdx} className="block">
                              {lineTokens.map((tok) => {
                                const currentIdx = flatIdx++;
                                return (
                                  <span
                                    key={`${slide.id}-${currentIdx}`}
                                    ref={(el) => {
                                      sec3WordRefs.current[sIdx][currentIdx] = el;
                                    }}
                                    className={`about-scroll-callout inline-block ${
                                      tok.noSpaceAfter ? "mr-0" : "mr-[0.22em]"
                                    } last:mr-0 ${
                                      tok.accent ? "text-brand-accent-ink/45" : "text-brand-text/45"
                                    }`}
                                  >
                                    {tok.text}
                                  </span>
                                );
                              })}
                            </span>
                          ))}
                        </h2>
                      ) : (
                        <p className="font-display font-normal text-center leading-[1.18] tracking-[-0.02em] text-[clamp(1.25rem,3vw,2.75rem)] max-w-[30ch] sm:max-w-[34ch] lg:max-w-[960px] text-balance">
                          {tokenized.lines.map((lineTokens, lIdx) => (
                            <span key={lIdx} className="block">
                              {lineTokens.map((tok) => {
                                const currentIdx = flatIdx++;
                                return (
                                  <span
                                    key={`${slide.id}-${currentIdx}`}
                                    ref={(el) => {
                                      sec3WordRefs.current[sIdx][currentIdx] = el;
                                    }}
                                    className={`about-scroll-callout inline-block ${
                                      tok.noSpaceAfter ? "mr-0" : "mr-[0.24em]"
                                    } last:mr-0 ${
                                      tok.accent ? "text-brand-accent-ink/45" : "text-brand-text/45"
                                    }`}
                                  >
                                    {tok.text}
                                  </span>
                                );
                              })}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                  );
                })}
              </section>
            </div>
          </div>

          {/* Bottom full-bleed brand orange bar */}
          <div
            className="relative z-30 shrink-0 w-full h-3.5 sm:h-4 lg:h-5 bg-brand-accent-ink"
            aria-hidden="true"
          />
        </div>
      </div>
    </motion.div>
  );
}
