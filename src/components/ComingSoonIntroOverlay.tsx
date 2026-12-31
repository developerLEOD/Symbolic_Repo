import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, X } from "lucide-react";
import { useComingSoonCampaignState } from "./ComingSoonRibbon";
import { formatArtifactSequenceLabel } from "../lib/artifactService";
import { soundManager } from "../lib/soundEffects";

interface ComingSoonIntroOverlayProps {
  isAppReady: boolean;
  isStudioRoute: boolean;
  onExploreDrop?: () => void;
  onIntroComplete?: () => void;
}

const VISIT_DELAY_MS = 500;
const OVERLAY_HOLD_MS = 3800;

let introPlayedThisVisit = false;

const LINE_ONE_LETTERS = "COMING".split("");
const LINE_TWO_LETTERS = "SOON".split("");

// Matches the LoadingScreen scattered solid orange circles aesthetic:
// expanding from 0 -> 1.2 -> 0.7 -> 0 with size variation and staggered timing
const SCATTERED_ORANGE_CIRCLES = [
  { id: "dot-1", top: "12%", left: "14%", size: 10, duration: 2.8, delay: 0.15, repeatDelay: 1.2 },
  { id: "dot-2", top: "22%", left: "82%", size: 26, duration: 3.3, delay: 0.55, repeatDelay: 1.5 },
  { id: "dot-3", top: "45%", left: "8%", size: 16, duration: 3.0, delay: 0.9, repeatDelay: 1.4 },
  { id: "dot-4", top: "52%", left: "91%", size: 8, duration: 2.6, delay: 0.35, repeatDelay: 1.3 },
  { id: "dot-5", top: "78%", left: "16%", size: 28, duration: 3.5, delay: 0.7, repeatDelay: 1.6 },
  { id: "dot-6", top: "84%", left: "85%", size: 14, duration: 2.9, delay: 0.25, repeatDelay: 1.3 },
  { id: "dot-7", top: "9%", left: "58%", size: 18, duration: 3.2, delay: 1.05, repeatDelay: 1.4 },
  { id: "dot-8", top: "90%", left: "46%", size: 9, duration: 2.7, delay: 0.45, repeatDelay: 1.2 },
  { id: "dot-9", top: "34%", left: "24%", size: 15, duration: 3.1, delay: 1.25, repeatDelay: 1.5 },
];

export default function ComingSoonIntroOverlay({
  isAppReady,
  isStudioRoute,
  onExploreDrop,
  onIntroComplete,
}: ComingSoonIntroOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const { isActive, isSynced, campaign, artifacts, comingSoonArtifacts } = useComingSoonCampaignState();

  const [isDocumentLoaded, setIsDocumentLoaded] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return document.readyState === "complete";
  });
  const [isVisible, setIsVisible] = useState(false);
  const completedRef = useRef(false);
  const playedInThisInstanceRef = useRef(false);

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onIntroComplete?.();
  }, [onIntroComplete]);

  useEffect(() => {
    if (typeof window === "undefined" || isDocumentLoaded) return;
    const handleLoad = () => setIsDocumentLoaded(true);
    window.addEventListener("load", handleLoad, { once: true });
    return () => window.removeEventListener("load", handleLoad);
  }, [isDocumentLoaded]);

  // Trigger 0.5s after webpage finishes loading when Coming Soon is enabled
  useEffect(() => {
    if (
      introPlayedThisVisit ||
      isStudioRoute ||
      !isAppReady ||
      !isSynced ||
      !isDocumentLoaded ||
      !isActive
    ) {
      return;
    }

    const showTimer = window.setTimeout(() => {
      introPlayedThisVisit = true;
      playedInThisInstanceRef.current = true;
      setIsVisible(true);
    }, VISIT_DELAY_MS);

    return () => window.clearTimeout(showTimer);
  }, [isAppReady, isSynced, isDocumentLoaded, isActive, isStudioRoute]);

  // If the Coming Soon screen will not play (studio route, disabled, or already shown), unblock Hero immediately
  useEffect(() => {
    if (isVisible || playedInThisInstanceRef.current) return;
    if (isStudioRoute || introPlayedThisVisit) {
      finishIntro();
      return;
    }
    if (isAppReady && isSynced && !isActive) {
      finishIntro();
      return;
    }
    if (isAppReady && !isSynced) {
      const fallbackId = window.setTimeout(() => {
        if (!introPlayedThisVisit && !playedInThisInstanceRef.current) finishIntro();
      }, 3500);
      return () => window.clearTimeout(fallbackId);
    }
  }, [isAppReady, isSynced, isActive, isStudioRoute, isVisible, finishIntro]);

  // Hold showcase & synchronize sound effects for reveal, kinetic typography, resolve, and choreographed exit
  useEffect(() => {
    if (!isVisible) return;

    const soundTimers: number[] = [];

    // Trigger opening portal wave swoosh & tactile shutter sound
    soundManager.playComingSoonReveal(0.2);

    if (!shouldReduceMotion) {
      // Synchronize subtle rising ticks with "COMING" letter entrances (280ms + 55ms * idx)
      const totalLetters = LINE_ONE_LETTERS.length + LINE_TWO_LETTERS.length;
      LINE_ONE_LETTERS.forEach((_, idx) => {
        const id = window.setTimeout(() => {
          soundManager.playKineticLetterTick(idx, totalLetters, 0.05);
        }, 280 + idx * 55);
        soundTimers.push(id);
      });

      // Synchronize rising ticks with "SOON" letter entrances (560ms + 65ms * idx)
      LINE_TWO_LETTERS.forEach((_, idx) => {
        const id = window.setTimeout(() => {
          soundManager.playKineticLetterTick(LINE_ONE_LETTERS.length + idx, totalLetters, 0.06);
        }, 560 + idx * 65);
        soundTimers.push(id);
      });

      // Harmonic resolve chord when the orange divider sweep & headline settle
      const resolveId = window.setTimeout(() => {
        soundManager.playComingSoonResolve(0.18);
      }, 880);
      soundTimers.push(resolveId);
    } else {
      const resolveId = window.setTimeout(() => {
        soundManager.playComingSoonResolve(0.16);
      }, 200);
      soundTimers.push(resolveId);
    }

    const closeTimer = window.setTimeout(() => {
      soundManager.playComingSoonExit(0.14);
      setIsVisible(false);
    }, OVERLAY_HOLD_MS);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        soundManager.playComingSoonExit(0.14);
        setIsVisible(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      soundTimers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(closeTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isVisible, shouldReduceMotion]);

  const leadArtifact = comingSoonArtifacts[0] || artifacts[artifacts.length - 1] || artifacts[0] || null;
  const actualIdx = leadArtifact
    ? Math.max(0, artifacts.findIndex((a) => a.id === leadArtifact.id))
    : 0;
  const seqLabel = leadArtifact
    ? formatArtifactSequenceLabel(leadArtifact, actualIdx)
    : `Artifact ${String(Math.max(1, artifacts.length)).padStart(3, "0")}`;

  const customBannerText = (campaign.bannerText || "").trim();
  const bannerBelongsToOtherTarget =
    Boolean(leadArtifact) &&
    Boolean(campaign.targetArtifactId) &&
    campaign.targetArtifactId !== leadArtifact?.id &&
    campaign.targetArtifactId !== leadArtifact?.artifactId;
  const releaseHeadline =
    (bannerBelongsToOtherTarget ? "" : customBannerText) ||
    leadArtifact?.launchAnnouncement ||
    leadArtifact?.launchDate ||
    leadArtifact?.name ||
    "Upcoming Archival Release";

  const handleDismiss = () => {
    soundManager.playComingSoonExit(0.14);
    setIsVisible(false);
  };

  const handleExplore = (e: React.MouseEvent) => {
    e.stopPropagation();
    soundManager.playAcquire(0.22);
    setIsVisible(false);
    if (onExploreDrop) {
      window.setTimeout(onExploreDrop, 650);
    }
  };

  return (
    <AnimatePresence onExitComplete={finishIntro}>
      {isVisible && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Coming Soon Release Announcement"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            pointerEvents: "none" as any,
            transition: {
              duration: shouldReduceMotion ? 0.25 : 0.18,
              delay: shouldReduceMotion ? 0 : 0.68,
            },
          }}
          onClick={handleDismiss}
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden select-none cursor-pointer"
        >
          {/* Expanding Vivid Orange Wave Lead Layer -> Reverse Orange Trail on Out */}
          <motion.div
            aria-hidden="true"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { clipPath: "circle(0% at 50% 50%)", opacity: 1 }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { clipPath: "circle(150% at 50% 50%)", opacity: 1 }
            }
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0.25 } }
                : {
                    clipPath: "circle(0% at 50% 50%)",
                    transition: { duration: 0.52, delay: 0.26, ease: [0.64, 0, 0.78, 0] },
                  }
            }
            transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 bg-[#ff4500]"
          />

          {/* Trailing Crisp Pure White Radial Canvas Reveal -> First to Contract on Out */}
          <motion.div
            aria-hidden="true"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { clipPath: "circle(0% at 50% 50%)" }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { clipPath: "circle(150% at 50% 50%)" }
            }
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0.22 } }
                : {
                    clipPath: "circle(0% at 50% 50%)",
                    transition: { duration: 0.5, delay: 0.18, ease: [0.64, 0, 0.78, 0] },
                  }
            }
            transition={{ duration: 0.72, delay: shouldReduceMotion ? 0 : 0.09, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 bg-white"
          >
            {/* Warm Luminous Orange Ambient Glow */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 50% 48%, rgba(255, 69, 0, 0.12) 0%, rgba(255, 115, 45, 0.04) 42%, rgba(255, 255, 255, 1) 78%)",
              }}
            />

            {/* Scattered Simple Orange Circles: Same Expand/Shrink/Close Aesthetic as Loading Screen */}
            {!shouldReduceMotion && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
                {SCATTERED_ORANGE_CIRCLES.map((circle) => (
                  <motion.div
                    key={circle.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none bg-brand-accent"
                    style={{
                      top: circle.top,
                      left: circle.left,
                      width: `${circle.size}px`,
                      height: `${circle.size}px`,
                    }}
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{
                      scale: [0, 1.2, 0.7, 0],
                      opacity: [0, 0.9, 0.6, 0],
                    }}
                    exit={{
                      scale: 0,
                      opacity: 0,
                      transition: { duration: 0.25, ease: "easeIn" },
                    }}
                    transition={{
                      duration: circle.duration,
                      delay: circle.delay,
                      repeat: Infinity,
                      repeatDelay: circle.repeatDelay,
                      ease: "easeInOut",
                      times: [0, 0.45, 0.8, 1],
                    }}
                  />
                ))}
              </div>
            )}
          </motion.div>

          {/* Expanding Concentric Pulse Halo Rings */}
          {!shouldReduceMotion && (
            <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <motion.div
                initial={{ scale: 0.2, opacity: 0.6 }}
                animate={{ scale: 3.2, opacity: 0 }}
                exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.35 } }}
                transition={{ duration: 2.2, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-80 h-80 rounded-full border-2 border-[#ff4500]/40"
              />
              <motion.div
                initial={{ scale: 0.15, opacity: 0.45 }}
                animate={{ scale: 3.8, opacity: 0 }}
                exit={{ scale: 0.15, opacity: 0, transition: { duration: 0.35 } }}
                transition={{ duration: 2.8, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="absolute w-80 h-80 rounded-full border border-[#ff4500]/25"
              />
            </div>
          )}

          {/* Top Floating Close Action */}
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16, scale: 0.85, transition: { duration: 0.22 } }}
            transition={{ duration: 0.35, delay: 0.35 }}
            onClick={(e) => {
              e.stopPropagation();
              handleDismiss();
            }}
            onMouseEnter={() => soundManager.playHover(0.03)}
            aria-label="Close Coming Soon overlay"
            className="absolute top-6 right-6 z-20 w-11 h-11 rounded-full bg-white/90 hover:bg-[#ff4500] text-[#000000] hover:text-white border border-[#ff4500]/30 shadow-[0_6px_20px_rgba(255,69,0,0.14)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={18} />
          </motion.button>

          {/* Pure Enlarged Typographic Centerpiece (In + Choreographed Out) */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-none px-4 sm:px-8 lg:px-12 xl:px-16 text-center cursor-default flex flex-col items-center"
          >
            {/* Expanding Editorial Kicker Typography */}
            <motion.div
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 14, letterSpacing: "0.5em", filter: "blur(6px)" }
              }
              animate={{ opacity: 1, y: 0, letterSpacing: "0.26em", filter: "blur(0px)" }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0, transition: { duration: 0.2 } }
                  : {
                      opacity: 0,
                      y: -18,
                      letterSpacing: "0.48em",
                      filter: "blur(6px)",
                      transition: { duration: 0.26, delay: 0.04, ease: [0.64, 0, 0.78, 0] },
                    }
              }
              transition={{ duration: 0.65, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 text-sm sm:text-base md:text-lg font-bold uppercase text-[#cc3700] mb-4 sm:mb-6"
            >
              <span>{seqLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Next Archival Drop</span>
            </motion.div>

            {/* Colossal Staggered Kinetic Display Typography */}
            <h2
              className="flex flex-col items-center justify-center font-black uppercase tracking-[-0.045em] leading-[0.86] mb-6 sm:mb-8"
              style={{ fontSize: "clamp(3.75rem, 14vw, 9.75rem)" }}
              aria-label="Coming Soon"
            >
              {/* Line 1: COMING */}
              <span className="flex items-center justify-center whitespace-nowrap overflow-hidden py-1">
                {LINE_ONE_LETTERS.map((char, idx) => (
                  <motion.span
                    key={`l1-${idx}`}
                    initial={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 64, rotate: -6, filter: "blur(10px)" }
                    }
                    animate={{
                      opacity: 1,
                      y: 0,
                      rotate: 0,
                      filter: "blur(0px)",
                      transition: {
                        type: "spring",
                        stiffness: 190,
                        damping: 20,
                        delay: 0.28 + idx * 0.055,
                      },
                    }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0, transition: { duration: 0.2 } }
                        : {
                            opacity: 0,
                            y: -70,
                            rotate: 6,
                            scale: 0.9,
                            filter: "blur(10px)",
                            transition: {
                              duration: 0.28,
                              delay: (LINE_ONE_LETTERS.length - 1 - idx) * 0.03,
                              ease: [0.64, 0, 0.78, 0],
                            },
                          }
                    }
                    className="inline-block text-[#000000]"
                  >
                    {char}
                  </motion.span>
                ))}
              </span>

              {/* Line 2: SOON (Blazing Orange Kinetic Sweep) */}
              <span className="flex items-center justify-center whitespace-nowrap overflow-hidden py-1">
                {LINE_TWO_LETTERS.map((char, idx) => (
                  <motion.span
                    key={`l2-${idx}`}
                    initial={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 72, rotate: 6, scale: 0.88, filter: "blur(12px)" }
                    }
                    animate={{
                      opacity: 1,
                      y: 0,
                      rotate: 0,
                      scale: 1,
                      filter: "blur(0px)",
                      transition: {
                        type: "spring",
                        stiffness: 185,
                        damping: 19,
                        delay: 0.56 + idx * 0.065,
                      },
                    }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0, transition: { duration: 0.2 } }
                        : {
                            opacity: 0,
                            y: 72,
                            rotate: -6,
                            scale: 0.86,
                            filter: "blur(10px)",
                            transition: {
                              duration: 0.28,
                              delay: idx * 0.035,
                              ease: [0.64, 0, 0.78, 0],
                            },
                          }
                    }
                    className="inline-block text-[#ff4500]"
                  >
                    {char}
                  </motion.span>
                ))}
              </span>
            </h2>

            {/* Sculptural Orange Divider Sweep */}
            {!shouldReduceMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{
                  scaleX: 1,
                  opacity: 1,
                  transition: { duration: 0.75, delay: 0.85, ease: [0.16, 1, 0.3, 1] },
                }}
                exit={{
                  scaleX: 0,
                  opacity: 0,
                  transition: { duration: 0.24, ease: [0.64, 0, 0.78, 0] },
                }}
                className="w-48 sm:w-64 h-[3px] rounded-full bg-gradient-to-r from-transparent via-[#ff4500] to-transparent mb-5 origin-center"
              />
            )}

            {/* Enlarged Release Title Typography */}
            <motion.p
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, filter: "blur(6px)" }}
              animate={{
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                transition: { duration: 0.55, delay: 0.92, ease: [0.16, 1, 0.3, 1] },
              }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0, transition: { duration: 0.18 } }
                  : {
                      opacity: 0,
                      y: 22,
                      filter: "blur(8px)",
                      transition: { duration: 0.25, delay: 0.02, ease: [0.64, 0, 0.78, 0] },
                    }
              }
              className="text-lg sm:text-2xl md:text-3xl font-bold uppercase tracking-[0.08em] text-[#000000]/85 max-w-2xl mx-auto text-balance mb-8 sm:mb-10"
            >
              {releaseHeadline}
            </motion.p>

            {/* Sleek Action Pill Row */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: 0.45, delay: 1.08, ease: [0.16, 1, 0.3, 1] },
              }}
              exit={{
                opacity: 0,
                y: 20,
                scale: 0.94,
                transition: { duration: 0.22, ease: [0.64, 0, 0.78, 0] },
              }}
              className="flex flex-wrap items-center justify-center gap-3.5 mb-7"
            >
              <motion.button
                type="button"
                whileHover={shouldReduceMotion ? undefined : { scale: 1.04, y: -1 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                onClick={handleExplore}
                onMouseEnter={() => soundManager.playHover(0.04)}
                className="min-h-[46px] px-8 py-3 rounded-full bg-[#ff4500] hover:bg-[#000000] text-white text-sm font-bold uppercase tracking-wider shadow-[0_12px_32px_rgba(255,69,0,0.34)] transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>View Collection</span>
                <ArrowRight size={16} />
              </motion.button>
              <motion.button
                type="button"
                whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                onClick={handleDismiss}
                onMouseEnter={() => soundManager.playHover(0.03)}
                className="min-h-[46px] px-7 py-3 rounded-full bg-white hover:bg-[#ff4500]/10 text-[#000000] border border-[#000000]/20 text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Enter Site
              </motion.button>
            </motion.div>

            {/* Smooth Timeline Sweep */}
            {!shouldReduceMotion && (
              <motion.div
                exit={{ opacity: 0, scaleX: 0, transition: { duration: 0.2 } }}
                className="w-56 sm:w-72 h-[3px] rounded-full bg-[#ff4500]/15 overflow-hidden"
                aria-hidden="true"
              >
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: OVERLAY_HOLD_MS / 1000, ease: "linear" }}
                  className="h-full w-full bg-[#ff4500] origin-left rounded-full"
                />
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
