import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, Ruler, Check } from "lucide-react";
import { soundManager } from "../lib/soundEffects";

export type SpecimenSizingKey =
  | "hoodie"
  | "sweatshirt"
  | "t-shirt"
  | "full-sleeve"
  | "p-cap"
  | "tote-bag"
  | "mug";

interface ApparelSizeRow {
  size: "S" | "M" | "L" | "XL" | "2XL";
  chestIn: number;
  lengthIn: number;
  shoulderIn: number;
  sleeveIn: number;
}

interface NonApparelDimension {
  label: string;
  valueIn: string;
  valueCm: string;
  note: string;
}

interface SpecimenSizingProfile {
  key: SpecimenSizingKey;
  label: string;
  fabricWeight: string;
  fitSilhouette: string;
  shrinkageNote: string;
  fitGuidelines: string[];
  kind: "apparel" | "accessory";
  apparelRows?: ApparelSizeRow[];
  accessoryDimensions?: NonApparelDimension[];
}

export const SPECIMEN_SIZING_PROFILES: Record<SpecimenSizingKey, SpecimenSizingProfile> = {
  hoodie: {
    key: "hoodie",
    label: "Hoodie",
    fabricWeight: "450 GSM Double-Faced French Terry",
    fitSilhouette: "Structured Boxy Drop-Shoulder Pullover",
    shrinkageNote: "Pre-shrunk enzyme wash (< 1.5% residual length tolerance)",
    kind: "apparel",
    fitGuidelines: [
      "Cut with generous chest ease for effortless layering over heavyweight tees.",
      "Take your usual size for an intentional architectural boxy drape.",
      "Size down one step if you prefer a closer shoulder seam and shorter hem.",
      "Double-lined crossover hood holds structure without drawstring bulk.",
    ],
    apparelRows: [
      { size: "S", chestIn: 21.5, lengthIn: 27.0, shoulderIn: 20.0, sleeveIn: 23.5 },
      { size: "M", chestIn: 22.5, lengthIn: 28.0, shoulderIn: 21.0, sleeveIn: 24.0 },
      { size: "L", chestIn: 23.5, lengthIn: 29.0, shoulderIn: 22.0, sleeveIn: 24.5 },
      { size: "XL", chestIn: 24.5, lengthIn: 30.0, shoulderIn: 23.0, sleeveIn: 25.0 },
      { size: "2XL", chestIn: 25.5, lengthIn: 31.0, shoulderIn: 24.0, sleeveIn: 25.5 },
    ],
  },
  sweatshirt: {
    key: "sweatshirt",
    label: "Sweatshirt",
    fabricWeight: "320–400 GSM Heavyweight Combed Fleece",
    fitSilhouette: "Regular Boxy Crewneck",
    shrinkageNote: "Cold wash inside out and air dry flat to preserve rib tension",
    kind: "apparel",
    fitGuidelines: [
      "Engineered with a clean crewneck collar and wide ribbed cuffs.",
      "True to size across shoulders with balanced body length that sits cleanly at the hip.",
      "Choose your standard size for a structured everyday silhouette.",
      "Size up once for a looser studio fleece fit.",
    ],
    apparelRows: [
      { size: "S", chestIn: 21.0, lengthIn: 27.0, shoulderIn: 19.5, sleeveIn: 23.0 },
      { size: "M", chestIn: 22.0, lengthIn: 28.0, shoulderIn: 20.5, sleeveIn: 23.5 },
      { size: "L", chestIn: 23.0, lengthIn: 29.0, shoulderIn: 21.5, sleeveIn: 24.0 },
      { size: "XL", chestIn: 24.0, lengthIn: 30.0, shoulderIn: 22.5, sleeveIn: 24.5 },
      { size: "2XL", chestIn: 25.0, lengthIn: 31.0, shoulderIn: 23.5, sleeveIn: 25.0 },
    ],
  },
  "t-shirt": {
    key: "t-shirt",
    label: "T-Shirt",
    fabricWeight: "400 GSM Combed Cotton",
    fitSilhouette: "Boxy Drop-Shoulder Cut",
    shrinkageNote: "Garment-washed jersey (< 2% vertical shrinkage in cold cycle)",
    kind: "apparel",
    fitGuidelines: [
      "High-density 400 GSM jersey holds its boxy frame away from the body.",
      "Slightly dropped shoulder seam creates relaxed arm movement.",
      "Take your regular size for the signature studio fit, or size down for a trim cut.",
      "Dense 1-inch ribbed mock-neck collar resists stretching over time.",
    ],
    apparelRows: [
      { size: "S", chestIn: 21.0, lengthIn: 27.0, shoulderIn: 19.5, sleeveIn: 8.5 },
      { size: "M", chestIn: 22.0, lengthIn: 28.0, shoulderIn: 20.5, sleeveIn: 9.0 },
      { size: "L", chestIn: 23.0, lengthIn: 29.0, shoulderIn: 21.5, sleeveIn: 9.5 },
      { size: "XL", chestIn: 24.0, lengthIn: 30.0, shoulderIn: 22.5, sleeveIn: 10.0 },
      { size: "2XL", chestIn: 25.0, lengthIn: 31.0, shoulderIn: 23.5, sleeveIn: 10.5 },
    ],
  },
  "full-sleeve": {
    key: "full-sleeve",
    label: "Full Sleeve",
    fabricWeight: "320 GSM Combed Interlock Thermal",
    fitSilhouette: "Relaxed Boxy Long Sleeve with Ribbed Cuffs",
    shrinkageNote: "Pre-treated interlock cotton (< 1.5% tolerance when line dried)",
    kind: "apparel",
    fitGuidelines: [
      "Tailored to bridge lightweight tees and outerwear across mild or cool seasons.",
      "Snug rib-knit cuffs anchor the sleeve cleanly at the wrist without bunching.",
      "Stay true to size for balanced layering beneath vests or jackets.",
      "Size down if between sizes for a more fitted torso line.",
    ],
    apparelRows: [
      { size: "S", chestIn: 21.0, lengthIn: 27.0, shoulderIn: 19.5, sleeveIn: 23.0 },
      { size: "M", chestIn: 22.0, lengthIn: 28.0, shoulderIn: 20.5, sleeveIn: 23.5 },
      { size: "L", chestIn: 23.0, lengthIn: 29.0, shoulderIn: 21.5, sleeveIn: 24.0 },
      { size: "XL", chestIn: 24.0, lengthIn: 30.0, shoulderIn: 22.5, sleeveIn: 24.5 },
      { size: "2XL", chestIn: 25.0, lengthIn: 31.0, shoulderIn: 23.5, sleeveIn: 25.0 },
    ],
  },
  "p-cap": {
    key: "p-cap",
    label: "P-Cap",
    fabricWeight: "280 GSM Heavy Brushed Cotton Twill",
    fitSilhouette: "Structured 6-Panel Mid-Profile Crown",
    shrinkageNote: "Spot clean only with cold damp cloth to maintain crown structure",
    kind: "accessory",
    fitGuidelines: [
      "Universal head circumference adjustable via solid matte brass tension clasp.",
      "Mid-profile crown clears above the ears without tall trucker bulk.",
      "Pre-curved brim retains crisp arch; gently bends to personal preference.",
      "Internal cotton twill sweatband softens to your head shape after first wears.",
    ],
    accessoryDimensions: [
      { label: "Circumference", valueIn: '21.3" – 24.4"', valueCm: "54 – 62 cm", note: "Adjustable rear brass strap" },
      { label: "Crown Height", valueIn: '4.5"', valueCm: "11.5 cm", note: "Balanced 6-panel mid-profile" },
      { label: "Brim Length", valueIn: '2.8"', valueCm: "7.0 cm", note: "Pre-curved reinforced visor" },
      { label: "Strap Clearance", valueIn: '3.2"', valueCm: "8.0 cm", note: "Tuck-in keyhole opening" },
    ],
  },
  "tote-bag": {
    key: "tote-bag",
    label: "Tote Bag",
    fabricWeight: "18oz (510 GSM) Industrial Duck Canvas",
    fitSilhouette: "Wide-Webbing Structured Field Carry",
    shrinkageNote: "Do not machine wash or wring; spot clean canvas cleanly",
    kind: "accessory",
    fitGuidelines: [
      "Accommodates a 16-inch laptop, hardcover notebooks, and daily essentials upright.",
      "Reinforced 12 cm bottom gusset stands upright when set on flat ground.",
      "Wide shoulder webbing distributes heavy loads comfortably over coats or hoodies.",
      "Includes internal suspended utility pocket for small instruments.",
    ],
    accessoryDimensions: [
      { label: "Body Height", valueIn: '16.5"', valueCm: "42.0 cm", note: "Full vertical compartment" },
      { label: "Body Width", valueIn: '15.0"', valueCm: "38.0 cm", note: "Fits up to 16\" laptop" },
      { label: "Base Gusset", valueIn: '4.7"', valueCm: "12.0 cm", note: "Structured floor expansion" },
      { label: "Strap Drop", valueIn: '11.0"', valueCm: "28.0 cm", note: "Clearance over heavy outerwear" },
    ],
  },
  mug: {
    key: "mug",
    label: "Mug",
    fabricWeight: "1,280°C High-Fired Dense Stoneware (420g)",
    fitSilhouette: "Ergonomic Studio Vessel",
    shrinkageNote: "Kiln-vitrified matte mineral glaze; hand wash advised for deboss longevity",
    kind: "accessory",
    fitGuidelines: [
      "Generous 380 ml (13 oz) capacity built for espresso builds, tea, or black coffee.",
      "Thick-walled stoneware retains thermal warmth longer without exterior scorching.",
      "Wide C-handle accommodates full 3-finger grip comfortably.",
      "Weighted 420 g base stabilizes cleanly on desks and studio workbenches.",
    ],
    accessoryDimensions: [
      { label: "Capacity", valueIn: "13.0 oz", valueCm: "380 ml", note: "Full studio pour volume" },
      { label: "Vessel Height", valueIn: '3.8"', valueCm: "9.6 cm", note: "Low-center stability" },
      { label: "Rim Diameter", valueIn: '3.4"', valueCm: "8.6 cm", note: "Wide aromatic opening" },
      { label: "Dry Weight", valueIn: "14.8 oz", valueCm: "420 g", note: "Thick-base high-fired clay" },
    ],
  },
};

export function resolveSpecimenSizingKey(medium?: string | null): SpecimenSizingKey {
  const m = (medium || "").toLowerCase().trim();
  if (m.includes("hoodie") || m.includes("pullover") || m.includes("jacket")) return "hoodie";
  if (m.includes("sweatshirt") || m.includes("crewneck") || m.includes("fleece")) return "sweatshirt";
  if (m.includes("full sleeve") || m.includes("full-sleeve") || m.includes("long sleeve") || m.includes("thermal")) {
    return "full-sleeve";
  }
  if (m.includes("p-cap") || m.includes("cap") || m.includes("hat") || m.includes("headwear")) return "p-cap";
  if (m.includes("tote") || m.includes("bag") || m.includes("carry")) return "tote-bag";
  if (m.includes("mug") || m.includes("vessel") || m.includes("cup")) return "mug";
  return "t-shirt";
}

function toCm(inches: number): string {
  return (inches * 2.54).toFixed(1);
}

interface SizeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMedium?: string | null;
  selectedSize?: string;
  availableSizes?: string[];
  onSelectSize?: (size: string) => void;
}

export default function SizeGuideModal({
  isOpen,
  onClose,
  initialMedium,
  selectedSize,
  availableSizes,
  onSelectSize,
}: SizeGuideModalProps) {
  const initialKey = useMemo(() => resolveSpecimenSizingKey(initialMedium), [initialMedium]);
  const [activeKey, setActiveKey] = useState<SpecimenSizingKey>(initialKey);
  const [unit, setUnit] = useState<"in" | "cm">("in");
  const [focusedSize, setFocusedSize] = useState<"S" | "M" | "L" | "XL" | "2XL">("M");
  const [fitPreference, setFitPreference] = useState<"tailored" | "standard" | "relaxed">("standard");
  const [userChestIn, setUserChestIn] = useState<number>(39);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (prevOpenRef.current !== isOpen) {
      if (isOpen) {
        soundManager.playDrawerOpen(0.075);
      } else {
        soundManager.playDrawerClose(0.07);
      }
      prevOpenRef.current = isOpen;
    }

    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setActiveKey(resolveSpecimenSizingKey(initialMedium));
      const cleanSelected = (selectedSize || "").toUpperCase().trim();
      if (["S", "M", "L", "XL", "2XL"].includes(cleanSelected)) {
        setFocusedSize(cleanSelected as "S" | "M" | "L" | "XL" | "2XL");
      } else {
        setFocusedSize("M");
      }
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    } else if (previousFocusRef.current && document.body.contains(previousFocusRef.current)) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen, initialMedium, selectedSize]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const profile = SPECIMEN_SIZING_PROFILES[activeKey];

  // Interactive fit recommender calculation for apparel
  const recommendedSize = useMemo(() => {
    if (profile.kind !== "apparel" || !profile.apparelRows) return null;
    // Target flat garment width = half of body chest + comfort ease based on preference
    // Boxy fit typically has ~3" to 4" total garment chest ease (1.5" to 2" flat)
    const easeHalfIn =
      fitPreference === "tailored" ? 1.0 : fitPreference === "relaxed" ? 3.0 : 2.0;
    const targetHalfChest = userChestIn / 2 + easeHalfIn;

    let best = profile.apparelRows[0];
    let minDiff = Math.abs(best.chestIn - targetHalfChest);
    for (const row of profile.apparelRows) {
      const diff = Math.abs(row.chestIn - targetHalfChest);
      if (diff < minDiff) {
        minDiff = diff;
        best = row;
      }
    }
    return best.size;
  }, [profile, userChestIn, fitPreference]);

  if (!isOpen) return null;

  const activeRow =
    profile.apparelRows?.find((r) => r.size === focusedSize) || profile.apparelRows?.[1] || null;

  const formatMeasure = (inches: number) =>
    unit === "in" ? `${inches.toFixed(1)}"` : `${toCm(inches)} cm`;

  const normalizedAvailable = new Set(
    (availableSizes || []).map((s) => s.toUpperCase().trim())
  );
  const canApplySelectedSize =
    Boolean(onSelectSize) &&
    profile.kind === "apparel" &&
    profile.key === initialKey &&
    (normalizedAvailable.size === 0 || normalizedAvailable.has(focusedSize));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-title"
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        data-lenis-prevent
        className="bg-brand-bg border-2 border-brand-text w-full max-w-4xl max-h-[88dvh] overflow-y-auto overscroll-contain shadow-[8px_8px_0px_var(--color-ink)] text-brand-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="sticky top-0 z-20 bg-brand-surface border-b-2 border-brand-text px-5 sm:px-7 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="size-guide-title"
              className="text-lg sm:text-2xl font-bold uppercase tracking-tight text-brand-text truncate"
            >
              {profile.label} Dimensions & Fit Guide
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Unit Switcher */}
            <div
              role="group"
              aria-label="Measurement unit"
              className="inline-flex border border-brand-text bg-brand-bg p-0.5"
            >
              <button
                type="button"
                aria-pressed={unit === "in"}
                onClick={() => {
                  soundManager.playClick(0.04);
                  setUnit("in");
                }}
                className={`px-2.5 py-1 text-xs font-bold uppercase whitespace-nowrap transition-colors cursor-pointer ${
                  unit === "in"
                    ? "bg-brand-text text-brand-bg"
                    : "text-brand-text/70 hover:text-brand-text"
                }`}
              >
                IN
              </button>
              <button
                type="button"
                aria-pressed={unit === "cm"}
                onClick={() => {
                  soundManager.playClick(0.04);
                  setUnit("cm");
                }}
                className={`px-2.5 py-1 text-xs font-bold uppercase whitespace-nowrap transition-colors cursor-pointer ${
                  unit === "cm"
                    ? "bg-brand-text text-brand-bg"
                    : "text-brand-text/70 hover:text-brand-text"
                }`}
              >
                CM
              </button>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => {
                soundManager.playClick(0.04);
                onClose();
              }}
              aria-label="Close size guide"
              className="p-2 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Specimen Type Selector Tabs */}
        <div role="tablist" aria-label="Garment and accessory sizing profiles" className="border-b border-brand-text/20 bg-brand-surface/50 px-5 sm:px-7 py-3 flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
          {(Object.keys(SPECIMEN_SIZING_PROFILES) as SpecimenSizingKey[]).map((key) => {
            const p = SPECIMEN_SIZING_PROFILES[key];
            const isActive = activeKey === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  soundManager.playClick(0.04);
                  setActiveKey(key);
                }}
                className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  isActive
                    ? "bg-brand-text text-brand-bg border-brand-text shadow-[2px_2px_0px_#ff4500]"
                    : "bg-brand-bg text-brand-text/75 border-brand-text/25 hover:border-brand-text hover:text-brand-text"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7 space-y-7">
          {/* Identity Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-brand-text/20 text-xs">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-brand-text/80">
              <strong className="text-brand-text uppercase">{profile.fitSilhouette}</strong>
              <span aria-hidden="true">·</span>
              <span>{profile.fabricWeight}</span>
            </div>
            <span className="text-brand-text/75">{profile.shrinkageNote}</span>
          </div>

          {profile.kind === "apparel" && profile.apparelRows && activeRow ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* Left (5 cols): Interactive Garment Blueprint Schematic */}
              <div className="lg:col-span-5 bg-brand-surface/70 border-2 border-brand-text p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-brand-text/20 pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-text">
                    Flat Garment Schematic
                  </span>
                  <span className="text-xs font-bold uppercase text-brand-accent-ink tabular-nums">
                    Size {activeRow.size}
                  </span>
                </div>

                {/* Architectural Vector Blueprint */}
                <div className="relative bg-brand-bg border border-brand-text/30 p-4 flex items-center justify-center">
                  <svg
                    viewBox="0 0 260 230"
                    className="w-full max-w-[240px] h-auto text-brand-text"
                    aria-label={`${profile.label} measurement diagram`}
                  >
                    {profile.key === "t-shirt" ? (
                      /* Short Sleeve Tee Outline */
                      <path
                        d="M95 28 Q130 42 165 28 L208 42 L232 94 L198 106 L186 78 L186 206 L74 206 L74 78 L62 106 L28 94 L52 42 Z"
                        fill="currentColor"
                        fillOpacity="0.06"
                        stroke="currentColor"
                        strokeWidth="2.2"
                      />
                    ) : profile.key === "hoodie" ? (
                      /* Hoodie Outline with Hood & Kangaroo Pocket */
                      <g>
                        <path
                          d="M98 30 Q130 8 162 30 L170 42 L206 54 L232 152 L202 160 L184 94 L184 206 L76 206 L76 94 L58 160 L28 152 L54 54 L90 42 Z"
                          fill="currentColor"
                          fillOpacity="0.06"
                          stroke="currentColor"
                          strokeWidth="2.2"
                        />
                        <path
                          d="M98 30 Q130 48 162 30"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M94 146 L166 146 L172 190 L88 190 Z"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeDasharray="3 3"
                        />
                      </g>
                    ) : (
                      /* Sweatshirt / Full Sleeve Outline */
                      <path
                        d="M96 30 Q130 44 164 30 L206 46 L232 152 L202 160 L184 92 L184 206 L76 206 L76 92 L58 160 L28 152 L54 46 Z"
                        fill="currentColor"
                        fillOpacity="0.06"
                        stroke="currentColor"
                        strokeWidth="2.2"
                      />
                    )}

                    {/* Shoulder Line (A) */}
                    <line
                      x1="54"
                      y1="44"
                      x2="206"
                      y2="44"
                      stroke="#ff4500"
                      strokeWidth="1.6"
                      strokeDasharray="3 2"
                    />
                    <text x="130" y="21" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ff4500">
                      SHOULDER · {formatMeasure(activeRow.shoulderIn)}
                    </text>

                    {/* Chest Pit-to-Pit Line (B) */}
                    <line
                      x1="76"
                      y1="108"
                      x2="184"
                      y2="108"
                      stroke="#ff4500"
                      strokeWidth="2"
                    />
                    <circle cx="76" cy="108" r="2.5" fill="#ff4500" />
                    <circle cx="184" cy="108" r="2.5" fill="#ff4500" />
                    <rect x="86" y="96" width="88" height="16" fill="var(--color-canvas)" />
                    <text x="130" y="107" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--color-ink)">
                      CHEST · {formatMeasure(activeRow.chestIn)}
                    </text>

                    {/* Body Length Line (C) */}
                    <line
                      x1="150"
                      y1="34"
                      x2="150"
                      y2="206"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeDasharray="4 3"
                    />
                    <text x="130" y="222" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--color-ink)">
                      LENGTH · {formatMeasure(activeRow.lengthIn)} · SLEEVE · {formatMeasure(activeRow.sleeveIn)}
                    </text>
                  </svg>
                </div>

                {/* Live Active Size Stat Readout */}
                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  <div className="bg-brand-bg border border-brand-text/20 p-2.5">
                    <span className="text-[11px] text-brand-text/75 block">Chest (Pit-to-Pit)</span>
                    <strong className="text-sm font-bold text-brand-text">
                      {formatMeasure(activeRow.chestIn)}
                    </strong>
                  </div>
                  <div className="bg-brand-bg border border-brand-text/20 p-2.5">
                    <span className="text-[11px] text-brand-text/75 block">Body Length</span>
                    <strong className="text-sm font-bold text-brand-text">
                      {formatMeasure(activeRow.lengthIn)}
                    </strong>
                  </div>
                  <div className="bg-brand-bg border border-brand-text/20 p-2.5">
                    <span className="text-[11px] text-brand-text/75 block">Shoulder Width</span>
                    <strong className="text-sm font-bold text-brand-text">
                      {formatMeasure(activeRow.shoulderIn)}
                    </strong>
                  </div>
                  <div className="bg-brand-bg border border-brand-text/20 p-2.5">
                    <span className="text-[11px] text-brand-text/75 block">Sleeve Length</span>
                    <strong className="text-sm font-bold text-brand-text">
                      {formatMeasure(activeRow.sleeveIn)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Right (7 cols): Interactive Size Table + Fit Recommender + Guidelines */}
              <div className="lg:col-span-7 space-y-6">
                {/* Interactive Table */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-brand-text">
                      Garment Measurements ({unit === "in" ? "Inches" : "Centimeters"})
                    </span>
                    <span className="text-brand-text/75">Click a row to inspect</span>
                  </div>

                  <div className="overflow-x-auto border-2 border-brand-text bg-brand-bg">
                    <table className="w-full text-left text-xs sm:text-sm tabular-nums">
                      <thead>
                        <tr className="border-b-2 border-brand-text bg-brand-surface text-brand-text">
                          <th className="p-3 font-bold uppercase text-xs">Size</th>
                          <th className="p-3 font-bold uppercase text-xs">Chest</th>
                          <th className="p-3 font-bold uppercase text-xs">Length</th>
                          <th className="p-3 font-bold uppercase text-xs">Shoulder</th>
                          <th className="p-3 font-bold uppercase text-xs">Sleeve</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-text/15">
                        {profile.apparelRows.map((row) => {
                          const isFocused = row.size === focusedSize;
                          const isRecommended = recommendedSize === row.size;
                          const isUnavailable =
                            normalizedAvailable.size > 0 && !normalizedAvailable.has(row.size);

                          return (
                            <tr
                              key={row.size}
                              onClick={() => {
                                soundManager.playClick(0.04);
                                setFocusedSize(row.size);
                              }}
                              className={`cursor-pointer transition-colors ${
                                isFocused
                                  ? "bg-brand-text text-brand-bg"
                                  : "hover:bg-brand-surface/80 text-brand-text"
                              }`}
                            >
                              <td className="p-3 font-bold whitespace-nowrap">
                                <span>{row.size}</span>
                                {isRecommended && (
                                  <span
                                    className={`ml-2 text-[10px] font-bold uppercase ${
                                      isFocused ? "text-brand-accent" : "text-brand-accent"
                                    }`}
                                  >
                                    · Match
                                  </span>
                                )}
                                {isUnavailable && (
                                  <span className="ml-2 text-[10px] opacity-60">· N/A</span>
                                )}
                              </td>
                              <td className="p-3">{formatMeasure(row.chestIn)}</td>
                              <td className="p-3">{formatMeasure(row.lengthIn)}</td>
                              <td className="p-3">{formatMeasure(row.shoulderIn)}</td>
                              <td className="p-3">{formatMeasure(row.sleeveIn)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Quick Interactive Fit Calculator */}
                <div className="bg-brand-surface/60 border border-brand-text/30 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-text">
                      Quick Fit Calculator
                    </span>
                    {recommendedSize && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick(0.05);
                          setFocusedSize(recommendedSize);
                        }}
                        className="text-xs font-bold uppercase text-brand-accent-ink hover:underline cursor-pointer"
                      >
                        Recommended for You: Size {recommendedSize}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="chest-slider" className="text-brand-text/75">
                          Your Chest Circumference
                        </label>
                        <strong className="tabular-nums text-brand-text">
                          {unit === "in" ? `${userChestIn}"` : `${Math.round(userChestIn * 2.54)} cm`}
                        </strong>
                      </div>
                      <input
                        id="chest-slider"
                        type="range"
                        min={34}
                        max={48}
                        step={1}
                        value={userChestIn}
                        onChange={(e) => setUserChestIn(Number(e.target.value))}
                        className="w-full accent-[#ff4500] cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs text-brand-text/75 block">Preferred Drape</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(["tailored", "standard", "relaxed"] as const).map((pref) => (
                          <button
                            key={pref}
                            type="button"
                            aria-pressed={fitPreference === pref}
                            onClick={() => {
                              soundManager.playClick(0.04);
                              setFitPreference(pref);
                            }}
                            className={`py-1.5 px-2 text-xs font-bold uppercase border transition-colors whitespace-nowrap cursor-pointer ${
                              fitPreference === pref
                                ? "bg-brand-text text-brand-bg border-brand-text"
                                : "bg-brand-bg text-brand-text/75 border-brand-text/25 hover:border-brand-text"
                            }`}
                          >
                            {pref === "standard" ? "Boxy" : pref}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Fit & Measuring Guidelines */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text">
                    Fit Guidelines & Measuring Notes
                  </h3>
                  <ul className="space-y-1.5 text-xs sm:text-[13px] text-brand-text/80 leading-relaxed list-disc pl-5">
                    {profile.fitGuidelines.map((guide, idx) => (
                      <li key={idx}>{guide}</li>
                    ))}
                  </ul>
                </div>

                {/* Apply Size Button (when editing active specimen size) */}
                {canApplySelectedSize && onSelectSize && (
                  <div className="pt-2 border-t border-brand-text/20 flex items-center justify-between gap-4">
                    <span className="text-xs text-brand-text/75">
                      Ready to select Size <strong className="text-brand-text">{focusedSize}</strong>?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.06);
                        onSelectSize(focusedSize);
                        onClose();
                      }}
                      className="px-5 py-2.5 bg-brand-accent-ink hover:bg-brand-text text-white hover:text-brand-bg text-xs font-bold uppercase tracking-wider border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Check size={14} />
                      <span>Apply Size {focusedSize}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Accessory / Non-Apparel Profile (P-Cap, Tote Bag, Mug) */
            <div className="grid grid-cols-1 md:grid-cols-12 gap-7 items-start">
              <div className="md:col-span-5 bg-brand-surface/70 border-2 border-brand-text p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-brand-text border-b border-brand-text/20 pb-2">
                  Physical Dimensions ({unit === "in" ? "Imperial" : "Metric"})
                </div>
                <dl className="divide-y divide-brand-text/15">
                  {(profile.accessoryDimensions || []).map((dim) => (
                    <div key={dim.label} className="py-3 flex items-baseline justify-between gap-3">
                      <div>
                        <dt className="text-xs font-bold text-brand-text">{dim.label}</dt>
                        <span className="text-[11px] text-brand-text/75">{dim.note}</span>
                      </div>
                      <dd className="text-sm font-bold tabular-nums text-brand-accent-ink shrink-0">
                        {unit === "in" ? dim.valueIn : dim.valueCm}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="md:col-span-7 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text">
                  Fit & Ergonomic Guidelines
                </h3>
                <ul className="space-y-2 text-xs sm:text-sm text-brand-text/80 leading-relaxed list-disc pl-5">
                  {profile.fitGuidelines.map((guide, idx) => (
                    <li key={idx}>{guide}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
