import React, { useState, useEffect } from "react";
import { ArrowRight, Zap } from "lucide-react";
import { usePerformanceMode } from "../lib/performanceMode";

const STATUS_MESSAGES = [
  {
    primary: "CURATING ARCHIVAL OBJECTS & SPECIMENS",
    secondary: "INDEXING 400 GSM HOODIES, STONEWARE & HEADWEAR"
  },
  {
    primary: "CALIBRATING MULTI-ANGLE PERSPECTIVES",
    secondary: "PREPARING HIGH-FIDELITY TACTILE ARCHIVES"
  },
  {
    primary: "HARMONIZING DESIGN ETHOS & INSCRIPTIONS",
    secondary: "CRAFTED WITH INTENT • WEAR WITH PURPOSE"
  },
  {
    primary: "THE ARCHIVE OF CONSCIOUS MUSLIMS",
    secondary: "LAUNCHING POSSESSION & IDENTITY STUDIO"
  },
  {
    primary: "ASSEMBLING SYMBOLIC OBJECTS & SPECIMENS",
    secondary: "GARMENTS • HEADWEAR • VESSELS • OBJECTS"
  },
  {
    primary: "DEVELOPING FORMS OF REPRESENTATION",
    secondary: "DESIGN • MATERIAL • FUNCTION • MEANING"
  },
  {
    primary: "INSCRIBING MEANING INTO MATERIAL",
    secondary: "MADE WITH INTENT • KEPT WITH PURPOSE"
  },
  {
    primary: "ENTERING THE SYMBOLIC MUSLIM",
    secondary: "POSSESSION STUDIO // PHYSICAL OBJECTS & ARTIFACTS"
  },
  {
    primary: "OBJECTS UNDER CONSTRUCTION",
    secondary: "WEAR • CARRY • KEEP"
  },
  {
    primary: "MEANING TAKES FORM",
    secondary: "MATERIAL • SYMBOL • FUNCTION"
  },
  {
    primary: "IDENTITY, MADE PHYSICAL",
    secondary: "DESIGNED WITH INTENT • BUILT TO REMAIN"
  },
  {
    primary: "SYMBOLIC MUSLIMS",
    secondary: "POSSESSION STUDIO // BE SYMBOLIC"
  }
];

// Minimalist set of scattered simple orange circles with GPU CSS animation
const SCATTERED_ORANGE_CIRCLES = [
  { id: "dot-1", top: "12%", left: "14%", size: 8, duration: 9.8, delay: 0.4 },
  { id: "dot-2", top: "22%", left: "82%", size: 26, duration: 11.6, delay: 2.2 },
  { id: "dot-3", top: "45%", left: "8%", size: 16, duration: 10.4, delay: 3.6 },
  { id: "dot-4", top: "52%", left: "91%", size: 6, duration: 9.7, delay: 1.2 },
  { id: "dot-5", top: "78%", left: "16%", size: 28, duration: 12.2, delay: 2.8 },
  { id: "dot-6", top: "84%", left: "85%", size: 12, duration: 10.4, delay: 0.8 },
  { id: "dot-7", top: "8%", left: "58%", size: 18, duration: 11.1, delay: 4.0 },
  { id: "dot-8", top: "90%", left: "46%", size: 7, duration: 9.5, delay: 1.8 },
  { id: "dot-9", top: "34%", left: "24%", size: 14, duration: 11.3, delay: 4.8 }
];

export default function LoadingScreen() {
  const { isOptimizedMode, isSlowLoading, enterLiteFromLoader } = usePerformanceMode();
  const [index, setIndex] = useState(() => Math.floor(Math.random() * STATUS_MESSAGES.length));

  const simplifyVisuals = isOptimizedMode || isSlowLoading;

  useEffect(() => {
    if (simplifyVisuals) return;
    const timer = setInterval(() => {
      setIndex((prev) => {
        let nextIndex = Math.floor(Math.random() * STATUS_MESSAGES.length);
        if (nextIndex === prev) {
          nextIndex = (prev + 1) % STATUS_MESSAGES.length;
        }
        return nextIndex;
      });
    }, 1800);
    return () => clearInterval(timer);
  }, [simplifyVisuals]);

  const current = STATUS_MESSAGES[index];

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-brand-bg px-4 py-8 sm:py-12 select-none font-mono overflow-hidden">
      {/* Subtle Background Grid Pattern */}
      {!simplifyVisuals && (
        <div className="absolute inset-0 opacity-[0.025] pointer-events-none bg-[radial-gradient(#050505_1px,transparent_1px)] [background-size:18px_18px]" />
      )}

      {/* Scattered Simple Orange Circles: Pure GPU CSS scale/opacity cycle (paused when optimized/slow) */}
      {!simplifyVisuals && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
          {SCATTERED_ORANGE_CIRCLES.map((circle) => (
            <div
              key={circle.id}
              className="absolute rounded-full pointer-events-none bg-brand-accent sym-circle-pulse"
              style={{
                top: circle.top,
                left: circle.left,
                width: `${circle.size}px`,
                height: `${circle.size}px`,
                opacity: 0,
                ["--dur" as string]: `${circle.duration}s`,
                ["--delay" as string]: `${circle.delay}s`,
              } as React.CSSProperties}
            />
          ))}
        </div>
      )}

      {/* Top Balancing Spacer */}
      <div className="h-4 sm:h-8 w-full shrink-0 relative z-10" />

      {/* Center: Brand Logo & Title */}
      <div className="relative z-10 flex flex-col items-center max-w-md w-full text-center my-auto">
        <div
          className={`${simplifyVisuals ? "" : "sym-logo-pulse"} relative w-36 h-36 sm:w-44 sm:h-44 md:w-48 md:h-48 mb-6 shrink-0 overflow-hidden bg-brand-surface flex items-center justify-center border-2 sm:border-[3px] border-brand-text shadow-[6px_6px_0px_#000000]`}
        >
          <img
            src="/Logo_NoName.webp"
            alt="SYMBOLIC logo"
            referrerPolicy="no-referrer"
            loading="eager"
            fetchPriority="high"
            className="w-full h-full object-contain p-3.5 sm:p-4"
          />
        </div>

        {/* Brand Lockup */}
        <div className="text-center flex flex-col items-center">
          <div className="w-fit inline-flex flex-col items-end leading-none">
            <span className="block text-3xl sm:text-4xl md:text-5xl font-mono font-black tracking-tight uppercase text-brand-text leading-none">
              SYMBOLIC
            </span>
            <span className="self-end text-sm sm:text-base md:text-lg font-mono font-black italic tracking-wider text-brand-accent-ink uppercase leading-none -mt-1 sm:-mt-1.5 md:-mt-2">
              MUSLIMS
            </span>
          </div>
          <p className="text-[9px] sm:text-[10px] font-mono tracking-widest text-brand-text/75 uppercase mt-3 font-semibold">
            POSSESSION &amp; IDENTITY STUDIO
          </p>
        </div>
      </div>

      {/* Bottom Part: Loading Progress Bar, Slow-Web Lite State & Status Text */}
      <div className="relative z-10 flex flex-col items-center max-w-md w-full text-center pb-2 sm:pb-4 shrink-0 space-y-3">
        <div className="w-56 sm:w-64 h-2 bg-brand-surface border-2 border-brand-text overflow-hidden shadow-[3px_3px_0px_#000000]">
          <div
            className={`h-full bg-brand-accent-ink ${
              simplifyVisuals ? "w-2/3" : "sym-progress-slide"
            }`}
          />
        </div>

        <div className="min-h-12 sm:min-h-14 flex flex-col items-center justify-center w-full px-2">
          {isSlowLoading || isOptimizedMode ? (
            <div className="flex flex-col items-center text-center space-y-2.5 w-full">
              <div className="space-y-1">
                <p className="text-[11px] sm:text-xs font-mono font-black tracking-[0.14em] uppercase text-brand-text leading-tight flex items-center justify-center gap-1.5">
                  <Zap size={12} aria-hidden="true" className="text-brand-accent-ink shrink-0" />
                  <span>
                    {isSlowLoading
                      ? "SLOW CONNECTION DETECTED"
                      : "OPTIMIZED LITE MODE READY"}
                  </span>
                </p>
                <p className="text-[9px] sm:text-[10px] font-mono tracking-[0.14em] text-brand-accent-ink font-bold uppercase leading-tight">
                  SWITCHING TO LIGHTWEIGHT DISPLAY FOR FASTER LOADING
                </p>
              </div>
              {isSlowLoading && (
                <button
                  type="button"
                  onClick={enterLiteFromLoader}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-brand-text text-brand-bg hover:bg-brand-accent-ink border-2 border-brand-text shadow-[3px_3px_0px_#ff4500] font-sans text-[11px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer"
                >
                  <span>Enter Lite View Now</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div
              key={index}
              className="sym-status-fade flex flex-col items-center text-center space-y-1 w-full"
            >
              <p className="text-[11px] sm:text-xs font-mono font-black tracking-[0.16em] uppercase text-brand-text leading-tight">
                {current.primary}
              </p>
              <p className="text-[9px] sm:text-[10px] font-mono tracking-[0.2em] text-brand-accent-ink font-bold uppercase leading-tight">
                {current.secondary}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
