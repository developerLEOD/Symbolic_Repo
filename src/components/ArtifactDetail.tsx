import React, { useState, useEffect } from "react";
import { 
  X, 
  Edit3, 
  Plus, 
  ArrowLeft, 
  ArrowRight, 
  Check, 
  ChevronLeft, 
  ChevronRight, 
  ShieldCheck, 
  Layers, 
  Share2, 
  Maximize2, 
  Ruler, 
  Clock
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Artifact, Specimen, CartItem } from "../types";
import {
  calculateArtifactSetPrice,
  getSpecimenArchitectureSpecs,
  isStorefrontArtifactComingSoon,
  formatArtifactSequenceLabel,
  getArtifactVisibilityTag
} from "../lib/artifactService";
import { soundManager } from "../lib/soundEffects";
import { useAuth } from "../lib/AuthContext";
import { motion, AnimatePresence } from "motion/react";
import ArtifactWatermark from "./ArtifactWatermark";
import ComingSoonArtifactCover from "./ComingSoonArtifactCover";

interface ArtifactDetailProps {
  artifact: Artifact;
  specimens: Specimen[];
  initialSpecimenId?: string;
  onClose: () => void;
  onAddToCart?: (item: CartItem) => void;
  onOpenLedger?: () => void;
  onEditArtifact?: (artifactId: string) => void;
  onAddSpecimen?: (artifactId: string) => void;
  onDeleteArtifact?: (artifactId: string, artifactName: string) => Promise<void> | void;
  onAcquireClick?: (specimenId?: string) => void;
}

export default function ArtifactDetail({
  artifact,
  specimens,
  initialSpecimenId,
  onClose,
  onAddToCart,
  onOpenLedger,
  onEditArtifact,
  onAddSpecimen,
  onDeleteArtifact,
  onAcquireClick
}: ArtifactDetailProps) {
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  
  const rawComingSoon = isStorefrontArtifactComingSoon(artifact);
  const isComingSoon = !isOwner && rawComingSoon;
  const statusTag = getArtifactVisibilityTag(artifact);
  const artifactSequenceLabel = formatArtifactSequenceLabel(artifact, 0);

  // Available child specimens (held back while pre-launch Coming Soon)
  const childSpecimens = isComingSoon
    ? []
    : specimens.filter(s => 
        s.parentArtifactId === artifact.id || 
        s.parentArtifactId === artifact.artifactId ||
        artifact.specimenIds?.includes(s.id)
      );

  // Complete Artifact Set Calculation
  const setCalculation = calculateArtifactSetPrice(artifact, childSpecimens);

  // Active specimen selected (can also be "central_artwork")
  const [activeSpecimenId, setActiveSpecimenId] = useState<string>(() => {
    if (isComingSoon) return "central_artwork";
    if (initialSpecimenId && childSpecimens.some(s => s.id === initialSpecimenId)) {
      return initialSpecimenId;
    }
    return childSpecimens[0]?.id || (artifact.graphic ? "central_artwork" : "");
  });

  const isViewingArtwork = isComingSoon || activeSpecimenId === "central_artwork";

  // Selected specimen object
  const activeSpecimen = isViewingArtwork 
    ? null 
    : (childSpecimens.find(s => s.id === activeSpecimenId) || childSpecimens[0] || null);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Reset active image index whenever active specimen changes
  useEffect(() => {
    setActiveImageIndex(0);
  }, [activeSpecimenId]);

  // Image list for active specimen (falls back to artifact images / graphic)
  const displayImages = isViewingArtwork
    ? [artifact.graphic || "/Logo_NoName.jpg"]
    : activeSpecimen?.images?.length 
      ? activeSpecimen.images 
      : (artifact.images?.length ? artifact.images : [artifact.graphic || "/Logo_NoName.jpg"]);

  // Is active specimen sold out?
  const isSpecimenSoldOut = !activeSpecimen || !activeSpecimen.availability || activeSpecimen.status === "sold_out" || activeSpecimen.inventory <= 0;

  // Navigate to dedicated acquisition page
  const handleProceedToAcquire = (specimenId?: string) => {
    soundManager.playClick();
    if (onAcquireClick) {
      onAcquireClick(specimenId);
    } else {
      const targetSpecimenId = specimenId || activeSpecimen?.id;
      const searchParam = targetSpecimenId ? `?specimen=${targetSpecimenId}` : "";
      navigate(`/acquisitions/${artifact.artifactId || artifact.id}${searchParam}`);
    }
  };

  const handleProceedToSetAcquire = () => {
    soundManager.playClick();
    if (onAcquireClick) {
      onAcquireClick();
    } else {
      navigate(`/acquisitions/${artifact.artifactId || artifact.id}?mode=set`);
    }
  };

  // Handle share link
  const handleShare = () => {
    soundManager.playClick();
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="w-full min-h-screen bg-transparent text-brand-text font-mono selection:bg-brand-text selection:text-white pb-24">
      {/* Background Architectural Grid Pattern */}
      <div className="fixed inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#050505_1px,transparent_1px)] [background-size:24px_24px]" />

      {/* Top Header Navigation Bar */}
      <div className="sticky top-14 sm:top-16 z-40 bg-brand-surface/95 backdrop-blur-md border-b-2 border-brand-text px-4 py-3 flex items-center justify-between shadow-[0_2px_0px_#050505]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors text-xs font-black uppercase shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>RETURN TO ARCHIVE</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 text-[10px] text-brand-text/60">
            <span>ARCHIVE</span>
            <span>//</span>
            {isComingSoon ? (
              <span className="text-brand-accent font-black uppercase">UPCOMING RELEASE // COMING SOON!</span>
            ) : (
              <>
                <span className="text-brand-text font-bold uppercase">{artifact.collectionName}</span>
                <span>//</span>
                <span className="text-brand-accent font-black uppercase">{artifact.name}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Owner Quick Action */}
          {isOwner && (
            <div className="flex items-center gap-1.5">
              {onEditArtifact && (
                <button
                  type="button"
                  onClick={() => onEditArtifact(artifact.id)}
                  className="px-2.5 py-1.5 bg-brand-surface hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text text-[10px] font-black uppercase flex items-center gap-1 shadow-[1.5px_1.5px_0px_#050505] transition-colors cursor-pointer"
                >
                  <Edit3 size={12} />
                  <span className="hidden md:inline">EDIT ARTIFACT</span>
                </button>
              )}
              {onAddSpecimen && (
                <button
                  type="button"
                  onClick={() => onAddSpecimen(artifact.id)}
                  className="px-2.5 py-1.5 bg-brand-accent hover:bg-brand-text text-white border border-brand-text text-[10px] font-black uppercase flex items-center gap-1 shadow-[1.5px_1.5px_0px_#050505] transition-colors cursor-pointer"
                >
                  <Plus size={12} />
                  <span>+ SPECIMEN</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleShare}
            className="p-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
            title="Copy transmission link"
          >
            {copiedLink ? <Check size={16} className="text-emerald-600" /> : <Share2 size={16} />}
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            className="p-1.5 bg-brand-text text-brand-bg hover:bg-brand-accent hover:text-white transition-colors border border-brand-text shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
            aria-label="Close dossier"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        
        {/* ─── 1. ARTIFACT IDENTITY BANNER ─── */}
        <div className="border-2 border-brand-text bg-brand-surface p-5 sm:p-7 shadow-[6px_6px_0px_#050505] mb-8 relative">
          {isComingSoon ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="font-mono text-[9.5px] font-black uppercase tracking-wider bg-[#ff4500] text-white px-2.5 py-0.5">
                    COMING SOON!
                  </span>
                </div>
                <h1 className="text-3xl sm:text-5xl font-mono font-black uppercase tracking-tight text-brand-text leading-none">
                  COMING SOON!
                </h1>
              </div>
              <div className="inline-flex items-center gap-2 bg-white border-2 border-brand-text px-3 py-1.5 shadow-[2px_2px_0px_#050505]">
                <Clock size={14} className="text-[#ff4500]" />
                <span className="text-[10px] font-black uppercase text-black">
                  {artifact.launchDate || "UPCOMING LAUNCH"}
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-brand-text pb-4 mb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="font-mono text-[9.5px] font-black uppercase tracking-wider bg-brand-text text-brand-bg px-2 py-0.5">
                      CANONICAL ARTIFACT
                    </span>
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand-text/60 border border-brand-text/30 px-2 py-0.5">
                      CODE: {artifact.artifactId || "SYM-ART"}
                    </span>
                    <span className="font-mono text-[9.5px] font-black uppercase text-brand-accent bg-brand-accent/10 border border-brand-accent/30 px-2 py-0.5">
                      {`${childSpecimens.length} SPECIMENS`}
                    </span>
                    {isOwner && statusTag && (
                      <span className={`font-mono text-[9.5px] font-black uppercase px-2 py-0.5 border-2 shadow-[2px_2px_0px_#050505] ${statusTag.badgeClass}`}>
                        {statusTag.label}
                      </span>
                    )}
                  </div>
                  <h1 className="text-3xl sm:text-5xl font-mono font-black uppercase tracking-tight text-brand-text leading-none">
                    {artifact.name || artifactSequenceLabel}
                  </h1>
                </div>

                {/* Arabic Inscription Plaque */}
                {artifact.inscription && (
                  <div className="bg-brand-bg border-2 border-brand-text px-4 py-2 shadow-[3px_3px_0px_#050505] flex items-center justify-center shrink-0">
                    <span className="font-serif text-2xl sm:text-3xl font-black text-brand-accent leading-none" dir="rtl">
                      {artifact.inscription.startsWith('#') ? artifact.inscription : `# ${artifact.inscription}`}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-xs sm:text-sm font-mono font-bold uppercase text-brand-text/80 leading-relaxed max-w-4xl">
                {artifact.shortDescription || artifact.concept || artifact.description}
              </p>
            </>
          )}
        </div>

        {/* ─── 2. SPECIMEN SELECTION TABS & MEDIUM MATRIX (HORIZONTAL PREVIEWS) ─── */}
        {!isComingSoon && (
        <div className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-brand-accent" />
              <h2 className="text-sm sm:text-base font-mono font-black uppercase tracking-tight text-brand-text">
                MANIFESTED SPECIMENS ({childSpecimens.length})
              </h2>
            </div>
            <span className="text-[10px] font-mono font-bold uppercase text-brand-text/60">
              Select a physical manifestation to view archival specifications {childSpecimens.length > 3 ? "// SCROLL HORIZONTALLY →" : ""}
            </span>
          </div>

          {/* Horizontal Specimen Preview Cards (with rough archival scatter rotation) */}
          <div className="flex flex-nowrap items-stretch gap-3 sm:gap-4 overflow-x-auto pt-5 pb-6 px-3 snap-x snap-mandatory">
            {/* 00 // Canonical Artwork Graphic Card */}
            {artifact.graphic && (
              <motion.button
                type="button"
                animate={{
                  rotate: isViewingArtwork ? 0 : -2.4,
                  y: isViewingArtwork ? -4 : 4,
                }}
                whileHover={{ rotate: 0, y: -6, scale: 1.03, zIndex: 25 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
                onClick={() => {
                  soundManager.playClick();
                  setActiveSpecimenId("central_artwork");
                }}
                onMouseEnter={() => soundManager.playHover(0.02)}
                className={`shrink-0 w-[165px] sm:w-[190px] md:w-[205px] snap-start p-2.5 text-left border-2 font-mono transition-colors flex flex-col justify-between relative cursor-pointer group ${
                  isViewingArtwork 
                    ? "border-brand-accent bg-brand-surface ring-2 ring-brand-accent shadow-[5px_5px_0px_#ff4500] z-10" 
                    : "border-brand-text bg-brand-surface hover:border-brand-accent shadow-[3px_3px_0px_#050505] hover:shadow-[5px_5px_0px_#050505]"
                }`}
                title={`View ${artifact.name} Central Graphic Artwork`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[8.5px] font-black uppercase tracking-wider text-brand-text/70">
                    00 //
                  </span>
                  <span className="text-[7.5px] font-black uppercase px-1 py-0.2 border bg-brand-text text-brand-bg border-brand-text">
                    CENTRAL ART
                  </span>
                </div>

                <div className="w-full h-24 sm:h-28 bg-brand-bg border border-brand-text/30 overflow-hidden flex items-center justify-center relative my-1">
                  <img
                    src={artifact.graphic}
                    alt={artifact.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain select-none pointer-events-none group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                  />
                  <ArtifactWatermark variant="badge" />
                  <div className="absolute bottom-0 inset-x-0 bg-brand-bg/90 backdrop-blur-[1px] border-t border-brand-text/20 px-1 py-0.5 flex items-center justify-between">
                    <span className="text-[7px] font-black uppercase text-brand-text/75 truncate">
                      CANONICAL GRAPHIC
                    </span>
                    {isViewingArtwork && (
                      <Check size={9} className="text-brand-accent shrink-0" />
                    )}
                  </div>
                </div>

                <div className="pt-1">
                  <h3 className="text-xs sm:text-sm font-black uppercase text-brand-text leading-tight group-hover:text-brand-accent transition-colors truncate">
                    CENTRAL GRAPHIC
                  </h3>
                  <p className="text-[8px] font-bold uppercase text-brand-text/60 line-clamp-1">
                    Design & Thesis
                  </p>
                </div>

                <div className="mt-2 pt-1.5 border-t border-brand-text/20 flex items-baseline justify-between text-[8px]">
                  <span className="font-bold text-brand-text/50">WATERMARK</span>
                  <span className="font-black text-brand-accent truncate ml-1">
                    ENFORCED
                  </span>
                </div>
              </motion.button>
            )}

            {childSpecimens.map((spec, idx) => {
              const isSelected = spec.id === activeSpecimenId;
              const isSold = !spec.availability || spec.status === "sold_out" || spec.inventory <= 0;
              const specImg = spec.images?.[0] || artifact.graphic || artifact.images?.[0];
              const roughPattern = [
                { rotate: 2.3, y: -4 },
                { rotate: -2.1, y: 5 },
                { rotate: 2.7, y: -3 },
                { rotate: -1.8, y: 4 },
                { rotate: 1.9, y: -5 },
                { rotate: -2.5, y: 3 },
              ];
              const offset = roughPattern[idx % roughPattern.length];

              return (
                <motion.button
                  key={spec.id}
                  type="button"
                  animate={{
                    rotate: isSelected ? 0 : offset.rotate,
                    y: isSelected ? -4 : offset.y,
                  }}
                  whileHover={{ rotate: 0, y: -6, scale: 1.03, zIndex: 25 }}
                  transition={{ type: "spring", stiffness: 420, damping: 24 }}
                  onClick={() => {
                    soundManager.playClick();
                    setActiveSpecimenId(spec.id);
                  }}
                  onMouseEnter={() => soundManager.playHover(0.02)}
                  className={`shrink-0 w-[165px] sm:w-[190px] md:w-[205px] snap-start p-2.5 text-left border-2 font-mono transition-colors flex flex-col justify-between relative cursor-pointer group ${
                    isSelected 
                      ? "border-brand-accent bg-brand-surface ring-2 ring-brand-accent shadow-[5px_5px_0px_#ff4500] z-10" 
                      : "border-brand-text bg-brand-surface hover:border-brand-accent shadow-[3px_3px_0px_#050505] hover:shadow-[5px_5px_0px_#050505]"
                  }`}
                  title={`Select ${spec.medium}`}
                >
                  {/* Specimen Identification Header */}
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[8.5px] font-black uppercase tracking-wider text-brand-text/70">
                      0{idx + 1} //
                    </span>
                    <span className={`text-[7.5px] font-black uppercase px-1 py-0.2 border ${
                      isSold 
                        ? "bg-red-50 text-red-600 border-red-300" 
                        : isSelected
                          ? "bg-brand-accent text-white border-brand-accent"
                          : "bg-emerald-50 text-emerald-700 border-emerald-300"
                    }`}>
                      {isSold ? "ALLOTTED" : isSelected ? "ACTIVE" : "AVAILABLE"}
                    </span>
                  </div>

                  {/* Specimen Visual Thumbnail Canvas */}
                  <div className="w-full h-24 sm:h-28 bg-brand-bg border border-brand-text/30 overflow-hidden flex items-center justify-center relative my-1">
                    <img
                      src={specImg}
                      alt={spec.medium}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-1.5 select-none pointer-events-none group-hover:scale-105 transition-transform duration-200"
                      loading="lazy"
                    />
                    <div className="absolute bottom-0 inset-x-0 bg-brand-bg/90 backdrop-blur-[1px] border-t border-brand-text/20 px-1 py-0.5 flex items-center justify-between">
                      <span className="text-[7px] font-black uppercase text-brand-text/75 truncate">
                        {spec.type || spec.medium || "SPECIMEN"}
                      </span>
                      {isSelected && (
                        <Check size={9} className="text-brand-accent shrink-0" />
                      )}
                    </div>
                  </div>

                  {/* Specimen Descriptor */}
                  <div className="pt-1">
                    <h3 className="text-xs sm:text-sm font-black uppercase text-brand-text leading-tight group-hover:text-brand-accent transition-colors truncate">
                      {spec.medium}
                    </h3>
                    <p className="text-[8px] font-bold uppercase text-brand-text/60 line-clamp-1">
                      {spec.type || spec.garmentType || "Standard Edition"}
                    </p>
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-brand-text/20 flex items-baseline justify-between text-[8px]">
                    <span className="font-bold text-brand-text/50">MATERIAL</span>
                    <span className="font-black text-brand-text truncate ml-1">
                      {spec.material || "CANONICAL"}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
        )}

        {/* ─── 3. ACTIVE SPECIMEN DOSSIER & ACQUISITION SUITE OR CENTRAL GRAPHIC DOSSIER ─── */}
        {(activeSpecimen || isViewingArtwork) ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 mb-12">
            
            {/* Left Column: Visual Gallery Canvas (7 Cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div
                data-preview-canvas="true"
                data-specimen-preview="true"
                className={`relative ${
                  isComingSoon ? "aspect-[4/5] bg-white flex items-center justify-center" : "w-full bg-brand-surface"
                } border-2 border-brand-text shadow-[6px_6px_0px_#050505] overflow-hidden`}
              >
                {isComingSoon ? (
                  /* Coming Soon Cover: Pure white bg, Black "Artifact 00x" + Orange "COMING SOON!", NO watermark */
                  <ComingSoonArtifactCover
                    artifactCode={artifactSequenceLabel}
                    variant="detail"
                  />
                ) : (
                  <>
                    <motion.img 
                      key={isViewingArtwork ? "artwork_graphic" : `${activeSpecimen?.id || "spec"}_${activeImageIndex}`}
                      src={displayImages[activeImageIndex] || artifact.graphic || "/Logo_NoName.jpg"} 
                      alt={isViewingArtwork ? `${artifact.name} — Canonical Graphic` : `${artifact.name} ${activeSpecimen?.medium || ""}`}
                      referrerPolicy="no-referrer"
                      initial={{ scale: 0.94, y: 5 }}
                      animate={{ 
                        scale: 1, 
                        y: 0,
                        transition: {
                          type: "spring",
                          stiffness: 650,
                          damping: 26,
                          mass: 0.4
                        }
                      }}
                      className="w-full h-auto block"
                    />

                    {/* Archival Watermark on Central Graphic */}
                    {(isViewingArtwork || displayImages[activeImageIndex] === artifact.graphic) && (
                      <ArtifactWatermark
                        artifactName={artifact.name}
                        artifactId={artifact.artifactId}
                        collectionName={artifact.collectionName}
                        variant="full"
                      />
                    )}

                    {/* Specimen or Central Graphic Tag Overlay */}
                    <div className="absolute top-3 left-3 z-20 flex flex-col gap-1 items-start">
                      {isViewingArtwork ? (
                        <>
                          <span className="text-[9px] font-mono font-black uppercase bg-brand-accent text-white px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                            CANONICAL CENTRAL GRAPHIC
                          </span>
                          <span className="text-[8.5px] font-mono font-black uppercase bg-brand-bg text-brand-text px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                            ARCHIVAL PROOF // WATERMARKED
                          </span>
                        </>
                      ) : activeSpecimen ? (
                        <>
                          <span className="text-[9px] font-mono font-black uppercase bg-brand-text text-brand-bg px-2 py-0.5">
                            SPECIMEN: {activeSpecimen.medium}
                          </span>
                          <span className="text-[8.5px] font-mono font-black uppercase bg-brand-bg text-brand-text px-2 py-0.5 border border-brand-text shadow-[1px_1px_0px_#050505]">
                            SKU: {activeSpecimen.sku}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {/* Owner Status Tag + Fullscreen Button in Top Corner */}
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
                      {isOwner && statusTag && (
                        <span className={`text-[9.5px] font-mono font-black uppercase px-2.5 py-1 border-2 shadow-[2px_2px_0px_#050505] ${statusTag.badgeClass}`}>
                          {statusTag.label}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowFullscreenImage(true)}
                        className="p-1.5 bg-brand-bg hover:bg-brand-text text-brand-text hover:text-brand-bg border border-brand-text transition-colors shadow-[1.5px_1.5px_0px_#050505] cursor-pointer"
                        title="View High Resolution"
                      >
                        <Maximize2 size={16} />
                      </button>
                    </div>
                  </>
                )}

                {/* Multi-angle Arrows */}
                {displayImages.length > 1 && (
                  <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 flex items-center justify-between pointer-events-none z-10">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.08);
                        setActiveImageIndex(prev => (prev === 0 ? displayImages.length - 1 : prev - 1));
                      }}
                      className="pointer-events-auto p-2 bg-brand-surface hover:bg-brand-text hover:text-white text-brand-text border border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick(0.08);
                        setActiveImageIndex(prev => (prev === displayImages.length - 1 ? 0 : prev + 1));
                      }}
                      className="pointer-events-auto p-2 bg-brand-surface hover:bg-brand-text hover:text-white text-brand-text border border-brand-text shadow-[2px_2px_0px_#050505] cursor-pointer"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Multi-angle Thumbnails */}
              {displayImages.length > 1 && (
                <div className="flex gap-3 overflow-x-auto py-3 px-2">
                  {displayImages.map((img, i) => (
                    <motion.button
                      key={i}
                      type="button"
                      animate={{
                        rotate: activeImageIndex === i ? 0 : i % 2 === 0 ? -2.2 : 2.1,
                        y: activeImageIndex === i ? -2 : i % 2 === 0 ? 2 : -2,
                      }}
                      whileHover={{ rotate: 0, y: -3, scale: 1.05 }}
                      transition={{ type: "spring", stiffness: 450, damping: 24 }}
                      onClick={() => {
                        soundManager.playClick(0.06);
                        setActiveImageIndex(i);
                      }}
                      className={`w-16 h-16 sm:w-20 sm:h-20 shrink-0 border-2 overflow-hidden bg-brand-surface p-1 transition-colors cursor-pointer ${
                        activeImageIndex === i 
                          ? "border-brand-accent shadow-[3px_3px_0px_#ff4500] ring-1 ring-brand-accent z-10" 
                          : "border-brand-text/50 shadow-[2px_2px_0px_#050505] hover:border-brand-text"
                      }`}
                    >
                      <img 
                        src={img} 
                        alt={`Angle 0${i+1}`} 
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain" 
                      />
                    </motion.button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Specimen Configurator OR Central Graphic Dossier (5 Cols) */}
            <div className="lg:col-span-5 space-y-6">
              {isViewingArtwork ? (
                /* Central Graphic / Artwork Archival Ledger */
                <div className="border-2 border-brand-text bg-brand-surface p-5 shadow-[4px_4px_0px_#050505] space-y-5">
                  {isComingSoon ? (
                    <div className="space-y-4">
                      <div className="flex items-baseline justify-between gap-2 border-b-2 border-brand-text pb-3">
                        <div>
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#ff4500]">
                            PRE-LAUNCH NOTICE
                          </span>
                          <h2 className="text-xl sm:text-2xl font-mono font-black uppercase text-brand-text leading-tight">
                            {artifactSequenceLabel}
                          </h2>
                        </div>
                        <span className="px-2.5 py-1 bg-[#ff4500] text-white text-xs font-mono font-black uppercase">
                          COMING SOON!
                        </span>
                      </div>
                      <p className="text-xs font-mono font-bold uppercase text-brand-text/75">
                        DETAILS, SPECIFICATIONS &amp; SPECIMENS UNLOCK AT LAUNCH.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-baseline justify-between gap-2 border-b-2 border-brand-text pb-3">
                        <div>
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-brand-accent">
                            ARCHIVAL DESIGN REGISTER
                          </span>
                          <h2 className="text-xl sm:text-2xl font-mono font-black uppercase text-brand-text leading-tight">
                            {artifact.name}
                          </h2>
                        </div>
                        <div className="text-right">
                          <span className="text-[8.5px] font-mono font-bold text-brand-text/60 block">ARCHIVAL ID</span>
                          <span className="text-sm font-mono font-black text-brand-accent">
                            {artifact.artifactId || "SYM-ART"}
                          </span>
                        </div>
                      </div>

                      {artifact.inscription && (
                        <div className="p-3 bg-brand-bg border border-brand-text/30 flex items-center justify-between">
                          <span className="text-[9px] font-mono font-bold uppercase text-brand-text/70">
                            ORIGINAL INSCRIPTION:
                          </span>
                          <span className="font-serif text-lg font-black text-brand-accent">
                            {artifact.inscription}
                          </span>
                        </div>
                      )}

                      <div className="border border-brand-text/30 bg-brand-bg p-3.5 space-y-2 text-xs font-mono">
                        <span className="text-[8.5px] font-black uppercase text-brand-accent block border-b border-brand-text/20 pb-1">
                          CONCEPTUAL THESIS & ARCHIVAL STATUS
                        </span>
                        <p className="text-[11px] font-sans font-medium text-brand-text leading-relaxed">
                          {artifact.concept || artifact.shortDescription || artifact.description}
                        </p>
                        <div className="mt-2 pt-2 border-t border-brand-text/15 flex items-center justify-between text-[8px] uppercase">
                          <span className="text-brand-text/60">WATERMARK PROTOCOL:</span>
                          <span className="font-black text-emerald-700">
                            ENFORCED // CANONICAL ARCHIVE
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {childSpecimens.length > 0 && (
                    <div className="pt-2 border-t-2 border-brand-text space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono font-black uppercase text-brand-text">
                          PHYSICAL MANIFESTATIONS ({childSpecimens.length}):
                        </span>
                        <span className="text-[8px] font-mono font-bold text-brand-text/60 uppercase">
                          Select to configure
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {childSpecimens.map((spec) => (
                          <button
                            key={spec.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              setActiveSpecimenId(spec.id);
                            }}
                            className="p-2.5 border-2 border-brand-text bg-brand-bg hover:bg-brand-text hover:text-brand-bg text-left font-mono transition-colors cursor-pointer flex flex-col justify-between group/btn shadow-[2px_2px_0px_#050505]"
                          >
                            <span className="text-[9.5px] font-black uppercase group-hover/btn:text-brand-accent transition-colors truncate">
                              {spec.medium}
                            </span>
                            <span className="text-[8.5px] font-bold text-brand-accent mt-1">
                              PKR {spec.price.toLocaleString()}
                            </span>
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          if (childSpecimens[0]) setActiveSpecimenId(childSpecimens[0].id);
                        }}
                        className="w-full py-4 px-4 bg-brand-accent text-white hover:bg-brand-text font-mono text-sm font-black uppercase tracking-wider border-2 border-brand-text shadow-[4px_4px_0px_#050505] cursor-pointer flex items-center justify-center gap-2 transition-colors mt-2"
                      >
                        <span>CONFIGURE SPECIMEN OF THIS ARTWORK</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
              ) : activeSpecimen ? (
                /* Specimen Header & Identification */
                <div className="border-2 border-brand-text bg-brand-surface p-5 shadow-[4px_4px_0px_#050505]">
                  <div className="flex items-baseline justify-between gap-2 border-b-2 border-brand-text pb-3 mb-3">
                    <div>
                      <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-brand-text/60">
                        SPECIMEN MANIFESTATION
                      </span>
                      <h2 className="text-xl sm:text-2xl font-mono font-black uppercase text-brand-text leading-tight">
                        {activeSpecimen.medium}
                      </h2>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] font-mono font-bold text-brand-text/60 block">SPECIMEN ID</span>
                      <span className="text-sm font-mono font-black text-brand-accent">
                        {activeSpecimen.sku || "SYM-SPEC"}
                      </span>
                    </div>
                  </div>

                  {/* Physical & Material Specifications Ledger */}
                  <div className="space-y-4">
                    {/* Sizing Information Link */}
                    {activeSpecimen.availableSizes && activeSpecimen.availableSizes.length > 0 && activeSpecimen.mediumCategory === "wear" && (
                      <div className="flex items-center justify-between p-2.5 bg-brand-bg border border-brand-text/30">
                        <div className="flex items-center gap-2">
                          <Ruler size={13} className="text-brand-accent" />
                          <span className="text-[10px] font-mono font-bold uppercase text-brand-text">
                            SIZING MATRIX: {activeSpecimen.availableSizes.join(" / ")}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowSizeGuide(true)}
                          className="text-[9px] font-mono font-black uppercase text-brand-accent hover:underline cursor-pointer"
                        >
                          [ VIEW DIMENSIONS ]
                        </button>
                      </div>
                    )}

                    {/* Tactile Material Specifications Ledger */}
                    <div className="border border-brand-text/30 bg-brand-bg p-3.5 space-y-2.5 text-[9.5px] font-mono uppercase">
                      <span className="text-[8px] font-black text-brand-accent block border-b border-brand-text/20 pb-1">
                        PHYSICAL ARCHITECTURE SPECIFICATIONS // {activeSpecimen.medium}
                      </span>
                      <div className="grid grid-cols-2 gap-3">
                        {getSpecimenArchitectureSpecs(activeSpecimen).map((specItem, idx) => (
                          <div key={idx}>
                            <span className="text-brand-text/50 block text-[7.5px] font-bold">{specItem.label}</span>
                            <span className="font-black text-brand-text block">{specItem.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* ONLY THE ACQUIRE! BUTTON ON THE SPECIFICATION PAGE */}
                    <div className="pt-3 border-t-2 border-brand-text space-y-2.5">
                      <button
                        type="button"
                        onClick={() => handleProceedToAcquire(activeSpecimen?.id)}
                        className="w-full py-5 sm:py-6 px-6 font-mono text-xl sm:text-2xl md:text-3xl font-black uppercase tracking-wider bg-brand-accent text-white hover:bg-brand-text border-2 border-brand-text shadow-[6px_6px_0px_#050505] hover:shadow-[8px_8px_0px_#050505] active:translate-x-[2px] active:translate-y-[2px] transition-all flex items-center justify-between gap-4 cursor-pointer group"
                      >
                        <div className="flex flex-col text-left">
                          <span className="text-[10px] sm:text-xs font-bold text-white/80 uppercase tracking-widest">
                            PHYSICAL ALLOTMENT PROTOCOL //
                          </span>
                          <span className="text-xl sm:text-2xl md:text-3xl font-black text-white uppercase tracking-wider">
                            ACQUIRE!
                          </span>
                        </div>
                        <div className="flex items-center gap-2 bg-brand-text/30 px-4 py-3 border border-white/20 shrink-0 group-hover:bg-brand-accent transition-colors">
                          <span className="text-xs font-black uppercase tracking-wider hidden sm:inline">PROCEED</span>
                          <ArrowRight size={24} className="group-hover:translate-x-1 transition-transform text-white" />
                        </div>
                      </button>

                      <p className="text-[9.5px] font-mono font-bold uppercase text-brand-text/60 text-center tracking-wider pt-1">
                        [ CHOOSE INDIVIDUAL SPECIMENS OR COMPLETE SET BUNDLE IN THE ACQUISITION SUITE ]
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="border-2 border-brand-text bg-brand-surface p-8 text-center shadow-[4px_4px_0px_#050505] mb-12">
            <p className="text-sm font-mono font-black uppercase text-brand-text/70">
              NO PHYSICAL SPECIMENS CURRENTLY REGISTERED UNDER THIS ARTIFACT.
            </p>
            {isOwner && onAddSpecimen && (
              <button
                type="button"
                onClick={() => onAddSpecimen(artifact.id)}
                className="mt-4 px-4 py-2 bg-brand-text text-brand-bg font-mono text-xs font-black uppercase border border-brand-text cursor-pointer"
              >
                + ADD FIRST SPECIMEN
              </button>
            )}
          </div>
        )}

        {/* ─── 5. THE FOUR PILLARS OF SYMBOLIC REPRESENTATION ─── */}
        {!isComingSoon && (
        <div className="border-2 border-brand-text bg-brand-surface p-6 sm:p-8 shadow-[6px_6px_0px_#050505] mb-12">
          <div className="border-b-2 border-brand-text pb-3 mb-6">
            <span className="text-[9px] font-mono font-black uppercase tracking-wider text-brand-accent bg-brand-accent/10 px-2 py-0.5 border border-brand-accent/30">
              CONCEPTUAL ARCHITECTURE //
            </span>
            <h3 className="text-xl sm:text-2xl font-mono font-black uppercase tracking-tight text-brand-text mt-1">
              THE 4 PILLARS OF {artifact.name}
            </h3>
            <p className="text-[10px] font-mono font-bold uppercase text-brand-text/70 mt-0.5">
              The intellectual, spiritual, and moral thesis carried by every specimen of this artifact.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
            {/* Pillar 01 */}
            <div className="border border-brand-text/40 bg-brand-bg p-4 shadow-[2px_2px_0px_#050505]">
              <span className="text-[8.5px] font-black text-brand-accent uppercase block mb-1">
                PILLAR 01 // WHAT THE SYMBOL REPRESENTS
              </span>
              <p className="font-medium text-brand-text normal-case leading-relaxed text-xs sm:text-[13px]">
                {artifact.pillar1Represents || artifact.concept || "Enduring rootedness and unbending moral conviction."}
              </p>
            </div>

            {/* Pillar 02 */}
            <div className="border border-brand-text/40 bg-brand-bg p-4 shadow-[2px_2px_0px_#050505]">
              <span className="text-[8.5px] font-black text-brand-accent uppercase block mb-1">
                PILLAR 02 // WHY IT WAS DELIBERATELY CHOSEN
              </span>
              <p className="font-medium text-brand-text normal-case leading-relaxed text-xs sm:text-[13px]">
                {artifact.pillar2WhyChosen || "Solidarity is not a fleeting trend; it is an enduring covenant translated into tactile armor."}
              </p>
            </div>

            {/* Pillar 03 */}
            <div className="border border-brand-text/40 bg-brand-bg p-4 shadow-[2px_2px_0px_#050505]">
              <span className="text-[8.5px] font-black text-brand-accent uppercase block mb-1">
                PILLAR 03 // WHAT THE ARTIFACT COMMUNICATES
              </span>
              <p className="font-medium text-brand-text normal-case leading-relaxed text-xs sm:text-[13px]">
                {artifact.pillar3Communicates || "Active, deliberate alignment with truth and refusal to assimilate into consumer compliance."}
              </p>
            </div>

            {/* Pillar 04 */}
            <div className="border border-brand-text/40 bg-brand-bg p-4 shadow-[2px_2px_0px_#050505]">
              <span className="text-[8.5px] font-black text-brand-accent uppercase block mb-1">
                PILLAR 04 // WHAT IDEA THE WEARER CARRIES
              </span>
              <p className="font-medium text-brand-text normal-case leading-relaxed text-xs sm:text-[13px]">
                {artifact.pillar4WearerCarries || "The internal oath to preserve moral clarity in speech, personal conduct, and spiritual devotion."}
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Fullscreen Image Lightbox Modal */}
        {showFullscreenImage && (
          <div
            className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4"
            onClick={() => setShowFullscreenImage(false)}
          >
            <button
              type="button"
              onClick={() => setShowFullscreenImage(false)}
              className="absolute top-4 right-4 p-2 text-white hover:text-brand-accent transition-colors z-30"
              aria-label="Close fullscreen"
            >
              <X size={24} />
            </button>
            <div className="relative max-h-[85vh] max-w-[90vw] flex items-center justify-center">
              <img 
                src={displayImages[activeImageIndex] || artifact.graphic} 
                alt={artifact.name}
                referrerPolicy="no-referrer"
                className="max-h-[85vh] max-w-[90vw] object-contain"
              />
              {(isViewingArtwork || (displayImages[activeImageIndex] || artifact.graphic) === artifact.graphic) && (
                <ArtifactWatermark
                  artifactName={artifact.name}
                  artifactId={artifact.artifactId}
                  collectionName={artifact.collectionName}
                  variant="full"
                />
              )}
            </div>
          </div>
        )}

        {/* Size Guide Modal */}
        {showSizeGuide && (
          <div
            className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
            onClick={() => setShowSizeGuide(false)}
          >
            <div 
              className="bg-brand-surface border-2 border-brand-text p-6 max-w-lg w-full shadow-[8px_8px_0px_#050505]"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b-2 border-brand-text pb-3 mb-4">
                <h3 className="text-base font-mono font-black uppercase text-brand-text">
                  HEAVYWEIGHT BOXY CUT // SIZING SPECIFICATION
                </h3>
                <button 
                  type="button" 
                  onClick={() => setShowSizeGuide(false)}
                  className="p-1 hover:bg-brand-text hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
              
              <table className="w-full text-left font-mono text-xs uppercase border-collapse mb-4">
                <thead>
                  <tr className="border-b-2 border-brand-text bg-brand-bg">
                    <th className="p-2">SIZE</th>
                    <th className="p-2">CHEST (IN)</th>
                    <th className="p-2">LENGTH (IN)</th>
                    <th className="p-2">SHOULDER (IN)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-brand-text/30">
                    <td className="p-2 font-black">S</td>
                    <td className="p-2">21.5"</td>
                    <td className="p-2">28.0"</td>
                    <td className="p-2">20.5"</td>
                  </tr>
                  <tr className="border-b border-brand-text/30">
                    <td className="p-2 font-black">M</td>
                    <td className="p-2">22.5"</td>
                    <td className="p-2">29.0"</td>
                    <td className="p-2">21.5"</td>
                  </tr>
                  <tr className="border-b border-brand-text/30">
                    <td className="p-2 font-black">L</td>
                    <td className="p-2">23.5"</td>
                    <td className="p-2">30.0"</td>
                    <td className="p-2">22.5"</td>
                  </tr>
                  <tr className="border-b border-brand-text/30">
                    <td className="p-2 font-black">XL</td>
                    <td className="p-2">24.5"</td>
                    <td className="p-2">31.0"</td>
                    <td className="p-2">23.5"</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[10px] font-mono uppercase text-brand-text/60">
                Engineered with an authentic boxy drop-shoulder cut. If you prefer a tailored profile, size down one step.
              </p>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
