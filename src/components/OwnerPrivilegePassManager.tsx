/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SYMBOLIC STUDIO — Privilege Pass Registry & Discount Controller
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  KeyRound,
  Plus,
  RefreshCw,
  Copy,
  Check,
  Search,
  Edit3,
  Trash2,
  Power,
  Percent,
  Banknote,
  Truck,
  Layers,
  Calendar,
  Save,
  X,
  Shuffle,
  Calculator,
  CopyPlus,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { PrivilegePass, PrivilegePassDiscountType } from "../types";
import {
  fetchAllPrivilegePasses,
  createPrivilegePass,
  updatePrivilegePass,
  togglePrivilegePassActive,
  deletePrivilegePass,
  normalizePassCode,
  generateSymbolicPassCode,
  formatPassBenefit,
  getPassLifecycleState,
  PrivilegePassLifecycleState,
} from "../lib/privilegePassService";
import { STANDARD_SHIPPING_FEE, COMPLIMENTARY_SHIPPING_THRESHOLD } from "../lib/financialValuation";
import { useAuth } from "../lib/AuthContext";
import { soundManager } from "../lib/soundEffects";

interface OwnerPrivilegePassManagerProps {
  onNotify: (type: "success" | "error", message: string) => void;
  onActiveCountChange?: (activeCount: number) => void;
}

type FilterTab = "all" | "active" | "paused" | "ended";

interface FormState {
  code: string;
  label: string;
  description: string;
  discountType: PrivilegePassDiscountType;
  discountValue: string;
  maxDiscountCap: string;
  minimumOrderAmount: string;
  usageLimit: string;
  freeShipping: boolean;
  isActive: boolean;
  stackableWithReferral: boolean;
  startsAtDate: string;
  expiresAtDate: string;
}

const EMPTY_FORM: FormState = {
  code: "",
  label: "",
  description: "",
  discountType: "percentage",
  discountValue: "15",
  maxDiscountCap: "",
  minimumOrderAmount: "",
  usageLimit: "",
  freeShipping: false,
  isActive: true,
  stackableWithReferral: false,
  startsAtDate: "",
  expiresAtDate: "",
};

function timestampToDateInput(ts?: number | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function dateInputToStartMs(val: string): number | null {
  if (!val) return null;
  const parts = val.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

function dateInputToEndMs(val: string): number | null {
  if (!val) return null;
  const parts = val.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime();
}

function passToForm(pass: PrivilegePass): FormState {
  return {
    code: pass.code,
    label: pass.label,
    description: pass.description || "",
    discountType: pass.discountType,
    discountValue: String(pass.discountValue ?? 0),
    maxDiscountCap: pass.maxDiscountCap && pass.maxDiscountCap > 0 ? String(pass.maxDiscountCap) : "",
    minimumOrderAmount:
      pass.minimumOrderAmount && pass.minimumOrderAmount > 0 ? String(pass.minimumOrderAmount) : "",
    usageLimit: pass.usageLimit && pass.usageLimit > 0 ? String(pass.usageLimit) : "",
    freeShipping: Boolean(pass.freeShipping),
    isActive: pass.isActive !== false,
    stackableWithReferral: Boolean(pass.stackableWithReferral),
    startsAtDate: timestampToDateInput(pass.startsAt),
    expiresAtDate: timestampToDateInput(pass.expiresAt),
  };
}

const LIFECYCLE_BADGE: Record<
  PrivilegePassLifecycleState,
  { label: string; className: string }
> = {
  active: {
    label: "ACTIVE",
    className: "bg-emerald-100 text-emerald-900 border-emerald-700",
  },
  paused: {
    label: "PAUSED",
    className: "bg-neutral-200 text-neutral-800 border-neutral-500",
  },
  scheduled: {
    label: "SCHEDULED",
    className: "bg-sky-100 text-sky-900 border-sky-700",
  },
  expired: {
    label: "EXPIRED",
    className: "bg-amber-100 text-amber-900 border-amber-700",
  },
  exhausted: {
    label: "LIMIT MET",
    className: "bg-red-100 text-red-900 border-red-700",
  },
};

export default function OwnerPrivilegePassManager({
  onNotify,
  onActiveCountChange,
}: OwnerPrivilegePassManagerProps) {
  const { user } = useAuth();
  const [passes, setPasses] = useState<PrivilegePass[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [simSubtotal, setSimSubtotal] = useState<number>(4500);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const onActiveCountChangeRef = useRef(onActiveCountChange);

  useEffect(() => {
    onActiveCountChangeRef.current = onActiveCountChange;
  }, [onActiveCountChange]);

  useEffect(() => {
    if (!hasLoaded || !onActiveCountChangeRef.current) return;
    const activeCount = passes.filter((p) => getPassLifecycleState(p) === "active").length;
    onActiveCountChangeRef.current(activeCount);
  }, [passes, hasLoaded]);

  const loadPasses = async (forceServer: boolean = false) => {
    if (forceServer) setSyncing(true);
    else setLoading(true);
    try {
      const list = await fetchAllPrivilegePasses(forceServer);
      setPasses(list);
      setHasLoaded(true);
      if (forceServer) {
        soundManager.playSuccess(0.1);
        onNotify(
          "success",
          `Synced ${list.length} Privilege Pass${list.length === 1 ? "" : "es"} from Firestore.`
        );
      }
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to load Privilege Passes.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadPasses(false);
  }, []);

  const editingPass = useMemo(
    () => (editingCode ? passes.find((p) => p.code === editingCode) || null : null),
    [passes, editingCode]
  );

  const stats = useMemo(() => {
    let active = 0;
    let paused = 0;
    let ended = 0;
    let totalRedemptions = 0;
    const now = Date.now();
    for (const p of passes) {
      totalRedemptions += p.usageCount || 0;
      const state = getPassLifecycleState(p, now);
      if (state === "active") active++;
      else if (state === "paused") paused++;
      else ended++;
    }
    return { total: passes.length, active, paused, ended, totalRedemptions };
  }, [passes]);

  const filteredPasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return passes.filter((p) => {
      const state = getPassLifecycleState(p, now);
      if (filterTab === "active" && state !== "active") return false;
      if (filterTab === "paused" && state !== "paused") return false;
      if (filterTab === "ended" && state !== "scheduled" && state !== "expired" && state !== "exhausted") {
        return false;
      }
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
      );
    });
  }, [passes, filterTab, searchQuery]);

  // Live discount preview for current form state
  const simPreview = useMemo(() => {
    const sub = Math.max(0, Number(simSubtotal) || 0);
    const val = Math.max(0, Number(form.discountValue) || 0);
    const cap = Math.max(0, Math.round(Number(form.maxDiscountCap) || 0));
    const min = Math.max(0, Math.round(Number(form.minimumOrderAmount) || 0));

    const meetsMin = min === 0 || sub >= min;
    let discount = 0;
    let wasCapped = false;

    if (meetsMin && sub > 0) {
      if (form.discountType === "percentage") {
        const raw = Math.round((sub * Math.min(100, val)) / 100);
        if (cap > 0 && raw > cap) {
          discount = cap;
          wasCapped = true;
        } else {
          discount = raw;
        }
      } else {
        discount = Math.min(sub, Math.round(val));
      }
    }

    const freeShip =
      sub > 0 && (sub >= COMPLIMENTARY_SHIPPING_THRESHOLD || (meetsMin && form.freeShipping));
    const shipping = sub > 0 ? (freeShip ? 0 : STANDARD_SHIPPING_FEE) : 0;
    const total = Math.max(0, sub - discount + shipping);
    return { sub, min, meetsMin, discount, wasCapped, freeShip, shipping, total };
  }, [simSubtotal, form]);

  const startNewPass = () => {
    soundManager.playClick(0.06);
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const startEditPass = (pass: PrivilegePass) => {
    soundManager.playClick(0.06);
    setEditingCode(pass.code);
    setForm(passToForm(pass));
    setFormError(null);
    setConfirmDeleteCode(null);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const startDuplicatePass = (pass: PrivilegePass) => {
    soundManager.playClick(0.06);
    setEditingCode(null);
    const candidate = normalizePassCode(`${pass.code}-2`).slice(0, 32);
    setForm({
      ...passToForm(pass),
      code: passes.some((p) => p.code === candidate)
        ? generateSymbolicPassCode(pass.code.slice(0, 6))
        : candidate,
      label: `${pass.label} (Copy)`.slice(0, 80),
      isActive: false,
    });
    setFormError(null);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const applyPreset = (
    preset: "drop10" | "patron15" | "vip20" | "flat1000" | "freeShip"
  ) => {
    soundManager.playClick(0.06);
    setFormError(null);
    if (preset === "drop10") {
      setForm((prev) => ({
        ...prev,
        code: prev.code || "DROP-10",
        label: prev.label || "Series Drop Concession",
        discountType: "percentage",
        discountValue: "10",
        maxDiscountCap: "2500",
        minimumOrderAmount: "2000",
        freeShipping: false,
      }));
    } else if (preset === "patron15") {
      setForm((prev) => ({
        ...prev,
        code: prev.code || "PATRON-15",
        label: prev.label || "Patron Circle Pass",
        discountType: "percentage",
        discountValue: "15",
        maxDiscountCap: "4000",
        minimumOrderAmount: "3000",
        freeShipping: false,
      }));
    } else if (preset === "vip20") {
      setForm((prev) => ({
        ...prev,
        code: prev.code || "ARCHIVE-VIP20",
        label: prev.label || "Inner Archive VIP Pass",
        discountType: "percentage",
        discountValue: "20",
        maxDiscountCap: "6000",
        minimumOrderAmount: "",
        freeShipping: true,
      }));
    } else if (preset === "flat1000") {
      setForm((prev) => ({
        ...prev,
        code: prev.code || "GRANT-1000",
        label: prev.label || "Direct Rs. 1,000 Grant",
        discountType: "fixed",
        discountValue: "1000",
        maxDiscountCap: "",
        minimumOrderAmount: "3500",
        freeShipping: false,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        code: prev.code || "DISPATCH-FREE",
        label: prev.label || "Complimentary Courier Pass",
        discountType: "percentage",
        discountValue: "0",
        maxDiscountCap: "",
        minimumOrderAmount: "",
        freeShipping: true,
      }));
    }
  };

  const handleSavePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const normalizedCode = normalizePassCode(form.code);
    const trimmedLabel = form.label.trim();
    const numericValue = Number(form.discountValue || 0);
    const numericCap = Number(form.maxDiscountCap || 0);
    const numericMin = Number(form.minimumOrderAmount || 0);
    const numericLimit = Number(form.usageLimit || 0);

    if (normalizedCode.length < 2) {
      setFormError("Enter a pass code with at least 2 letters or numbers.");
      return;
    }
    if (!trimmedLabel) {
      setFormError("Enter a short pass label or tier name.");
      return;
    }
    if (isNaN(numericValue) || numericValue < 0) {
      setFormError("Discount value cannot be negative.");
      return;
    }
    if (numericValue === 0 && !form.freeShipping) {
      setFormError("Set a discount amount greater than 0 or enable Free Dispatch.");
      return;
    }
    if (form.discountType === "percentage" && numericValue > 100) {
      setFormError("Percentage discount cannot exceed 100%.");
      return;
    }

    const startsAt = dateInputToStartMs(form.startsAtDate);
    const expiresAt = dateInputToEndMs(form.expiresAtDate);
    if (startsAt && expiresAt && expiresAt <= startsAt) {
      setFormError("Expiration date must be after the start date.");
      return;
    }

    const draft = {
      code: normalizedCode,
      label: trimmedLabel.slice(0, 80),
      description: form.description.trim().slice(0, 300),
      discountType: form.discountType,
      discountValue:
        form.discountType === "percentage"
          ? Math.round(numericValue * 100) / 100
          : Math.round(numericValue),
      maxDiscountCap:
        form.discountType === "percentage" && numericCap > 0 ? Math.round(numericCap) : 0,
      minimumOrderAmount: numericMin > 0 ? Math.round(numericMin) : 0,
      usageLimit: numericLimit > 0 ? Math.floor(numericLimit) : 0,
      freeShipping: form.freeShipping,
      isActive: form.isActive,
      stackableWithReferral: form.stackableWithReferral,
      startsAt,
      expiresAt,
    };

    setSaving(true);
    try {
      if (editingPass) {
        const updated = await updatePrivilegePass(
          editingPass.code,
          draft,
          editingPass,
          user?.email || "owner"
        );
        setPasses((prev) =>
          [updated, ...prev.filter((p) => p.code !== editingPass.code && p.code !== updated.code)].sort(
            (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
          )
        );
        setEditingCode(updated.code);
        setForm(passToForm(updated));
        soundManager.playSuccess(0.12);
        onNotify("success", `Updated Privilege Pass ${updated.code}.`);
      } else {
        const created = await createPrivilegePass(draft, user?.email || "owner");
        setPasses((prev) => [created, ...prev.filter((p) => p.code !== created.code)]);
        setEditingCode(null);
        setForm(EMPTY_FORM);
        soundManager.playSuccess(0.12);
        onNotify("success", `Issued Privilege Pass ${created.code} (${formatPassBenefit(created)}).`);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to save Privilege Pass.";
      setFormError(msg);
      onNotify("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (pass: PrivilegePass) => {
    setTogglingCode(pass.code);
    soundManager.playClick(0.06);
    try {
      const nextActive = !pass.isActive;
      const updated = await togglePrivilegePassActive(pass, nextActive, user?.email || "owner");
      setPasses((prev) => prev.map((p) => (p.code === pass.code ? updated : p)));
      if (editingCode === pass.code) {
        setForm(passToForm(updated));
      }
      onNotify(
        "success",
        `Privilege Pass ${pass.code} ${nextActive ? "activated" : "paused"}.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to toggle Privilege Pass status.");
    } finally {
      setTogglingCode(null);
    }
  };

  const handleDeletePass = async (code: string) => {
    setDeletingCode(code);
    try {
      await deletePrivilegePass(code);
      setPasses((prev) => prev.filter((p) => p.code !== code));
      if (editingCode === code) {
        setEditingCode(null);
        setForm(EMPTY_FORM);
      }
      setConfirmDeleteCode(null);
      onNotify("success", `Revoked and deleted Privilege Pass ${code}.`);
    } catch (err: any) {
      onNotify("error", err?.message || "Failed to delete Privilege Pass.");
    } finally {
      setDeletingCode(null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      soundManager.playClick(0.06);
      setCopiedCode(code);
      onNotify("success", `Copied Privilege Pass "${code}".`);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      onNotify("error", "Could not copy code to clipboard.");
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(passes, null, 2));
      setCopiedJson(true);
      onNotify("success", `Copied ${passes.length} Privilege Pass(es) JSON.`);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      onNotify("error", "Could not copy JSON to clipboard.");
    }
  };

  return (
    <div className="w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8 space-y-6">
      {/* Header Bar */}
      <div className="bg-brand-surface border-2 border-brand-text shadow-[4px_4px_0px_#050505] p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[10px] font-mono font-black uppercase tracking-[0.22em] text-brand-accent">
            <KeyRound size={13} />
            <span>SYMBOLIC ARCHIVE // STUDIO CLEARANCE</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-brand-text">
            PRIVILEGE PASS REGISTRY
          </h2>
          <p className="text-xs text-brand-text/70 max-w-2xl">
            Issue and manage multiple Privilege Passes with percentage or flat PKR concessions, caps, usage limits, validity windows, and complimentary dispatch. Open to all customer accounts (old &amp; new, repeat, and post-cancellation or deleted-order reorders — cancelling or deleting an order in Studio automatically restores its redemption slot).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={startNewPass}
            className="px-3.5 py-2 bg-brand-accent text-white border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-brand-text text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus size={13} />
            <span>ISSUE PASS</span>
          </button>
          <button
            type="button"
            onClick={() => loadPasses(true)}
            disabled={syncing}
            className="px-3 py-2 bg-white text-brand-text border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-brand-text hover:text-white text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "SYNCING..." : "SYNC"}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyJson}
            className="px-3 py-2 bg-white text-brand-text border-2 border-brand-text shadow-[2px_2px_0px_#050505] hover:bg-brand-text hover:text-white text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {copiedJson ? <Check size={12} /> : <Copy size={12} />}
            <span>{copiedJson ? "COPIED" : "COPY JSON"}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] p-3.5 sm:p-4">
          <div className="text-[9px] font-mono font-black uppercase tracking-widest text-brand-text/60">
            TOTAL PASSES
          </div>
          <div className="text-2xl sm:text-3xl font-mono font-black text-brand-text mt-1">
            {stats.total}
          </div>
        </div>
        <div className="bg-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] p-3.5 sm:p-4">
          <div className="text-[9px] font-mono font-black uppercase tracking-widest text-emerald-700">
            ACTIVE LIVE
          </div>
          <div className="text-2xl sm:text-3xl font-mono font-black text-emerald-700 mt-1">
            {stats.active}
          </div>
        </div>
        <div className="bg-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] p-3.5 sm:p-4">
          <div className="text-[9px] font-mono font-black uppercase tracking-widest text-brand-accent">
            TOTAL REDEMPTIONS
          </div>
          <div className="text-2xl sm:text-3xl font-mono font-black text-brand-accent mt-1">
            {stats.totalRedemptions}
          </div>
        </div>
        <div className="bg-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] p-3.5 sm:p-4">
          <div className="text-[9px] font-mono font-black uppercase tracking-widest text-brand-text/60">
            PAUSED / ENDED
          </div>
          <div className="text-2xl sm:text-3xl font-mono font-black text-brand-text/80 mt-1">
            {stats.paused + stats.ended}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Pass Registry List */}
        <div className="xl:col-span-7 space-y-4">
          {/* Filter + Search Bar */}
          <div className="bg-brand-surface border-2 border-brand-text p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: `ALL (${stats.total})` },
                  { id: "active", label: `ACTIVE (${stats.active})` },
                  { id: "paused", label: `PAUSED (${stats.paused})` },
                  { id: "ended", label: `SCHED / ENDED (${stats.ended})` },
                ] as Array<{ id: FilterTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-2.5 py-1.5 text-[10px] font-mono font-black uppercase tracking-wider border transition-all cursor-pointer ${
                    filterTab === tab.id
                      ? "bg-brand-text text-white border-brand-text shadow-[1px_1px_0px_#050505]"
                      : "bg-white text-brand-text/75 border-brand-text/25 hover:border-brand-text"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 sm:max-w-[230px]">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-brand-text/45"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="SEARCH CODE OR LABEL..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-brand-text/30 text-[11px] font-mono uppercase focus:outline-none focus:border-brand-accent"
              />
            </div>
          </div>

          {/* Registry Cards */}
          {loading ? (
            <div className="bg-white border-2 border-brand-text p-10 text-center font-mono text-xs uppercase text-brand-text/60">
              Loading Privilege Pass Registry...
            </div>
          ) : filteredPasses.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-brand-text/40 p-10 text-center space-y-3">
              <KeyRound size={26} className="mx-auto text-brand-text/30" />
              <div className="font-mono text-xs font-black uppercase tracking-wider text-brand-text">
                {passes.length === 0
                  ? "No Privilege Passes Issued Yet"
                  : "No Passes Match Current Filter"}
              </div>
              <p className="text-xs text-brand-text/60 max-w-sm mx-auto">
                {passes.length === 0
                  ? "Use the Pass Composer on the right to issue your first VIP, drop, or custodian discount pass."
                  : "Clear your search query or switch the status tab above."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPasses.map((pass) => {
                const state = getPassLifecycleState(pass);
                const badge = LIFECYCLE_BADGE[state];
                const isEditing = editingCode === pass.code;
                const isToggling = togglingCode === pass.code;
                const isDeleting = deletingCode === pass.code;
                const isConfirmingDelete = confirmDeleteCode === pass.code;
                const usagePct =
                  pass.usageLimit && pass.usageLimit > 0
                    ? Math.min(100, Math.round((pass.usageCount / pass.usageLimit) * 100))
                    : 0;

                return (
                  <div
                    key={pass.code}
                    className={`bg-white border-2 transition-all p-4 space-y-3 ${
                      isEditing
                        ? "border-brand-accent shadow-[4px_4px_0px_#ff5500]"
                        : "border-brand-text shadow-[3px_3px_0px_#050505]"
                    }`}
                  >
                    {/* Top Row: Code + Status + Benefit */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyCode(pass.code)}
                            title="Copy pass code"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-brand-text text-white font-mono text-xs sm:text-sm font-black tracking-[0.14em] uppercase hover:bg-brand-accent transition-colors cursor-pointer"
                          >
                            <span>{pass.code}</span>
                            {copiedCode === pass.code ? (
                              <Check size={12} />
                            ) : (
                              <Copy size={11} className="opacity-75" />
                            )}
                          </button>
                          <span
                            className={`px-2 py-0.5 text-[9px] font-mono font-black uppercase tracking-wider border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {isEditing && (
                            <span className="px-2 py-0.5 text-[9px] font-mono font-black uppercase tracking-wider bg-brand-accent/10 text-brand-accent border border-brand-accent">
                              EDITING
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-black uppercase tracking-tight text-brand-text pt-0.5">
                          {pass.label}
                        </div>
                        {pass.description && (
                          <p className="text-[11px] text-brand-text/65 leading-snug">
                            {pass.description}
                          </p>
                        )}
                      </div>

                      <div className="sm:text-right shrink-0">
                        <div className="inline-block sm:block px-2.5 py-1 bg-brand-accent/10 border border-brand-accent/40 font-mono text-xs sm:text-sm font-black uppercase text-brand-accent">
                          {formatPassBenefit(pass)}
                        </div>
                        <div className="text-[9px] font-mono uppercase text-brand-text/55 mt-1">
                          {pass.discountType === "percentage" ? "PERCENTAGE CONCESSION" : "FLAT PKR GRANT"}
                        </div>
                      </div>
                    </div>

                    {/* Rule Constraints Row */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-mono uppercase text-brand-text/70 border-t border-brand-text/10 pt-2.5">
                      <span>
                        MIN ORDER:{" "}
                        <strong className="text-brand-text">
                          {pass.minimumOrderAmount && pass.minimumOrderAmount > 0
                            ? `RS. ${pass.minimumOrderAmount.toLocaleString()}`
                            : "NONE"}
                        </strong>
                      </span>
                      {pass.discountType === "percentage" && (
                        <span>
                          MAX CAP:{" "}
                          <strong className="text-brand-text">
                            {pass.maxDiscountCap && pass.maxDiscountCap > 0
                              ? `RS. ${pass.maxDiscountCap.toLocaleString()}`
                              : "UNCAPPED"}
                          </strong>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Layers size={10} />
                        {pass.stackableWithReferral ? (
                          <strong className="text-emerald-700">STACKABLE W/ REFERRAL</strong>
                        ) : (
                          <span>NON-STACKABLE</span>
                        )}
                      </span>
                      {pass.freeShipping && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <Truck size={10} />
                          FREE DISPATCH
                        </span>
                      )}
                      {(pass.startsAt || pass.expiresAt) && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={10} />
                          {pass.startsAt ? new Date(pass.startsAt).toLocaleDateString() : "NOW"} →{" "}
                          {pass.expiresAt ? new Date(pass.expiresAt).toLocaleDateString() : "OPEN"}
                        </span>
                      )}
                    </div>

                    {/* Usage Progress + Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-brand-text/10 pt-2.5">
                      <div className="flex items-center gap-3 min-w-[160px]">
                        <div className="text-[10px] font-mono uppercase text-brand-text/75 whitespace-nowrap">
                          <strong className="text-brand-text">{pass.usageCount || 0}</strong>
                          {pass.usageLimit && pass.usageLimit > 0
                            ? ` / ${pass.usageLimit} USED`
                            : " USED • UNLIMITED"}
                        </div>
                        {pass.usageLimit && pass.usageLimit > 0 ? (
                          <div className="w-24 h-1.5 bg-brand-text/10 border border-brand-text/20 overflow-hidden">
                            <div
                              className={`h-full ${
                                usagePct >= 100 ? "bg-red-600" : "bg-brand-accent"
                              }`}
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                        ) : null}
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono font-black uppercase text-red-700">
                            DELETE PASS?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeletePass(pass.code)}
                            disabled={isDeleting}
                            className="px-2.5 py-1 bg-red-600 text-white border border-red-800 text-[9px] font-mono font-black uppercase cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? "DELETING..." : "CONFIRM"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCode(null)}
                            className="px-2 py-1 bg-white text-brand-text border border-brand-text/40 text-[9px] font-mono font-black uppercase cursor-pointer"
                          >
                            CANCEL
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(pass)}
                            disabled={isToggling}
                            className={`px-2.5 py-1 border text-[9px] font-mono font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors ${
                              pass.isActive
                                ? "bg-amber-50 text-amber-900 border-amber-600 hover:bg-amber-600 hover:text-white"
                                : "bg-emerald-50 text-emerald-900 border-emerald-700 hover:bg-emerald-700 hover:text-white"
                            }`}
                          >
                            <Power size={10} />
                            <span>{isToggling ? "..." : pass.isActive ? "PAUSE" : "ACTIVATE"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditPass(pass)}
                            className="px-2.5 py-1 bg-white text-brand-text border border-brand-text hover:bg-brand-text hover:text-white text-[9px] font-mono font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Edit3 size={10} />
                            <span>EDIT</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startDuplicatePass(pass)}
                            title="Duplicate pass into composer"
                            className="px-2 py-1 bg-white text-brand-text/80 border border-brand-text/40 hover:border-brand-text hover:text-brand-text text-[9px] font-mono font-black uppercase flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <CopyPlus size={10} />
                            <span className="hidden sm:inline">CLONE</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCode(pass.code)}
                            title="Delete pass"
                            className="px-2 py-1 bg-red-50 text-red-700 border border-red-300 hover:bg-red-600 hover:text-white hover:border-red-700 text-[9px] font-mono font-black uppercase flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Pass Composer / Editor */}
        <div ref={editorRef} className="xl:col-span-5 xl:sticky xl:top-20">
          <form
            onSubmit={handleSavePass}
            className="bg-brand-surface border-2 border-brand-text shadow-[4px_4px_0px_#050505] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b-2 border-brand-text pb-3">
              <div>
                <div className="text-[9px] font-mono font-black uppercase tracking-[0.2em] text-brand-accent">
                  {editingPass ? `EDITING // ${editingPass.code}` : "NEW ARCHIVE CLEARANCE"}
                </div>
                <h3 className="text-base font-black uppercase tracking-tight text-brand-text">
                  {editingPass ? "EDIT PRIVILEGE PASS" : "ISSUE PRIVILEGE PASS"}
                </h3>
              </div>
              {editingPass && (
                <button
                  type="button"
                  onClick={startNewPass}
                  className="px-2 py-1 bg-white border border-brand-text text-[9px] font-mono font-black uppercase flex items-center gap-1 hover:bg-brand-text hover:text-white cursor-pointer"
                >
                  <X size={11} />
                  <span>NEW</span>
                </button>
              )}
            </div>

            {/* Quick Presets (for rapid pass creation) */}
            {!editingPass && (
              <div className="space-y-1.5">
                <div className="text-[9px] font-mono font-black uppercase tracking-wider text-brand-text/60">
                  QUICK PRESETS
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "drop10", text: "10% DROP" },
                    { id: "patron15", text: "15% PATRON" },
                    { id: "vip20", text: "20% VIP + SHIP" },
                    { id: "flat1000", text: "RS. 1,000 OFF" },
                    { id: "freeShip", text: "FREE DISPATCH" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id as any)}
                      className="px-2 py-1 bg-white border border-brand-text/40 hover:border-brand-accent hover:text-brand-accent text-[9px] font-mono font-black uppercase cursor-pointer transition-colors"
                    >
                      {p.text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Code + Generate */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                PASS CODE *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={form.code}
                  onChange={(e) => {
                    setForm((prev) => ({
                      ...prev,
                      code: normalizePassCode(e.target.value),
                    }));
                    setFormError(null);
                  }}
                  placeholder="E.G. SYM-VIP20"
                  className="flex-1 bg-white border-2 border-brand-text px-3 py-2 text-xs font-mono font-black uppercase tracking-[0.14em] focus:outline-none focus:border-brand-accent"
                />
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick(0.05);
                    setForm((prev) => ({
                      ...prev,
                      code: generateSymbolicPassCode("SYM"),
                    }));
                    setFormError(null);
                  }}
                  className="px-3 py-2 bg-white border-2 border-brand-text hover:bg-brand-text hover:text-white text-[10px] font-mono font-black uppercase flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  title="Generate random pass code"
                >
                  <Shuffle size={12} />
                  <span>GEN</span>
                </button>
              </div>
              <p className="text-[9px] font-mono text-brand-text/55">
                Uppercase letters, numbers, hyphens, underscores (2–32 chars).
                {editingPass ? " Changing the code migrates this pass automatically." : ""}
              </p>
            </div>

            {/* Label / Tier Name */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                PASS LABEL / TIER NAME *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={form.label}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, label: e.target.value }));
                  setFormError(null);
                }}
                placeholder="e.g. Founding Custodian Tier"
                className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-sans font-semibold focus:outline-none focus:border-brand-accent"
              />
            </div>

            {/* Discount Type Toggle */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                CONCESSION TYPE
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, discountType: "percentage" }))
                  }
                  className={`py-2 px-3 border-2 text-[10px] font-mono font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    form.discountType === "percentage"
                      ? "bg-brand-text text-white border-brand-text shadow-[2px_2px_0px_#ff5500]"
                      : "bg-white text-brand-text border-brand-text/40 hover:border-brand-text"
                  }`}
                >
                  <Percent size={12} />
                  <span>PERCENTAGE (%)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      discountType: "fixed",
                      maxDiscountCap: "",
                    }))
                  }
                  className={`py-2 px-3 border-2 text-[10px] font-mono font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    form.discountType === "fixed"
                      ? "bg-brand-text text-white border-brand-text shadow-[2px_2px_0px_#ff5500]"
                      : "bg-white text-brand-text border-brand-text/40 hover:border-brand-text"
                  }`}
                >
                  <Banknote size={12} />
                  <span>FIXED PKR</span>
                </button>
              </div>
            </div>

            {/* Discount Value + Cap */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                  {form.discountType === "percentage" ? "DISCOUNT (%)" : "DISCOUNT (PKR)"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={form.discountType === "percentage" ? 100 : 1000000}
                  step={form.discountType === "percentage" ? "1" : "50"}
                  value={form.discountValue}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, discountValue: e.target.value }));
                    setFormError(null);
                  }}
                  className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-mono font-black focus:outline-none focus:border-brand-accent"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {(form.discountType === "percentage"
                    ? ["5", "10", "15", "20", "25", "50"]
                    : ["500", "1000", "1500", "2500"]
                  ).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, discountValue: chip }))
                      }
                      className={`px-1.5 py-0.5 text-[9px] font-mono font-bold border cursor-pointer ${
                        form.discountValue === chip
                          ? "bg-brand-accent text-white border-brand-text"
                          : "bg-white text-brand-text/70 border-brand-text/25 hover:border-brand-text"
                      }`}
                    >
                      {form.discountType === "percentage" ? `${chip}%` : chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                  {form.discountType === "percentage"
                    ? "MAX CAP (PKR)"
                    : "MIN SUBTOTAL (PKR)"}
                </label>
                {form.discountType === "percentage" ? (
                  <>
                    <input
                      type="number"
                      min={0}
                      step="100"
                      value={form.maxDiscountCap}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, maxDiscountCap: e.target.value }))
                      }
                      placeholder="0 = UNCAPPED"
                      className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-brand-accent"
                    />
                    <p className="text-[9px] font-mono text-brand-text/55">
                      Leave blank for no ceiling.
                    </p>
                  </>
                ) : (
                  <>
                    <input
                      type="number"
                      min={0}
                      step="100"
                      value={form.minimumOrderAmount}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          minimumOrderAmount: e.target.value,
                        }))
                      }
                      placeholder="0 = NO MIN"
                      className="w-full bg-white border-2 border-brand-text px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-brand-accent"
                    />
                    <p className="text-[9px] font-mono text-brand-text/55">
                      Blank = any order size.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Min Order (for percentage) + Usage Limit */}
            <div className="grid grid-cols-2 gap-3">
              {form.discountType === "percentage" && (
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                    MIN SUBTOTAL (PKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="100"
                    value={form.minimumOrderAmount}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        minimumOrderAmount: e.target.value,
                      }))
                    }
                    placeholder="0 = NO MIN"
                    className="w-full bg-white border border-brand-text/40 px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-brand-accent"
                  />
                </div>
              )}
              <div
                className={`space-y-1.5 ${
                  form.discountType === "fixed" ? "col-span-2" : ""
                }`}
              >
                <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text">
                  REDEMPTION LIMIT
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={form.usageLimit}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, usageLimit: e.target.value }))
                  }
                  placeholder="0 = UNLIMITED"
                  className="w-full bg-white border border-brand-text/40 px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-brand-accent"
                />
              </div>
            </div>

            {/* Optional Date Window */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="flex items-center gap-1 text-[10px] font-mono font-black uppercase tracking-wider text-brand-text/80">
                  <Clock size={10} />
                  <span>STARTS ON (OPT)</span>
                </label>
                <input
                  type="date"
                  value={form.startsAtDate}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, startsAtDate: e.target.value }))
                  }
                  className="w-full bg-white border border-brand-text/40 px-2.5 py-1.5 text-[11px] font-mono focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="flex items-center gap-1 text-[10px] font-mono font-black uppercase tracking-wider text-brand-text/80">
                  <Calendar size={10} />
                  <span>EXPIRES ON (OPT)</span>
                </label>
                <input
                  type="date"
                  value={form.expiresAtDate}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, expiresAtDate: e.target.value }))
                  }
                  className="w-full bg-white border border-brand-text/40 px-2.5 py-1.5 text-[11px] font-mono focus:outline-none focus:border-brand-accent"
                />
              </div>
            </div>

            {/* Checkboxes / Perks */}
            <div className="bg-white border border-brand-text/25 p-3 space-y-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer text-[11px] font-mono font-bold uppercase text-brand-text">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="accent-[#ff5500] w-3.5 h-3.5"
                />
                <span>PASS ACTIVE (REDEEMABLE AT CHECKOUT)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-[11px] font-mono font-bold uppercase text-brand-text">
                <input
                  type="checkbox"
                  checked={form.freeShipping}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, freeShipping: e.target.checked }))
                  }
                  className="accent-[#ff5500] w-3.5 h-3.5"
                />
                <span>GRANT COMPLIMENTARY DISPATCH (FREE SHIPPING)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer text-[11px] font-mono font-bold uppercase text-brand-text">
                <input
                  type="checkbox"
                  checked={form.stackableWithReferral}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      stackableWithReferral: e.target.checked,
                    }))
                  }
                  className="accent-[#ff5500] w-3.5 h-3.5"
                />
                <span>ALLOW STACKING WITH REFERRAL CODES</span>
              </label>
            </div>

            {/* Description / Terms */}
            <div className="space-y-1">
              <label className="block text-[10px] font-mono font-black uppercase tracking-wider text-brand-text/80">
                PASS NOTE / TERMS (OPTIONAL)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="e.g. Valid on Series 01 acquisitions for founding community members."
                className="w-full bg-white border border-brand-text/40 px-3 py-2 text-xs font-sans focus:outline-none focus:border-brand-accent resize-none"
              />
            </div>

            {/* Live Valuation Simulator */}
            <div className="bg-neutral-900 text-white border-2 border-brand-text p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[9px] font-mono font-black uppercase tracking-widest text-[#ff7733]">
                  <Calculator size={11} />
                  <span>LIVE ORDER PREVIEW</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] font-mono uppercase text-white/60">SUBTOTAL:</span>
                  <input
                    type="number"
                    min={0}
                    step="500"
                    value={simSubtotal}
                    onChange={(e) => setSimSubtotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 bg-neutral-800 border border-white/25 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white text-right focus:outline-none focus:border-[#ff5500]"
                  />
                </div>
              </div>
              {!simPreview.meetsMin ? (
                <div className="text-[10px] font-mono text-amber-300">
                  Below minimum order (Rs. {simPreview.min.toLocaleString()} PKR).
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 text-[10px] font-mono pt-1 border-t border-white/15">
                  <div>
                    <div className="text-white/50 text-[8px]">DISCOUNT</div>
                    <div className="font-black text-[#ff7733]">
                      -Rs. {simPreview.discount.toLocaleString()}
                      {simPreview.wasCapped ? " (CAP)" : ""}
                    </div>
                  </div>
                  <div>
                    <div className="text-white/50 text-[8px]">DISPATCH</div>
                    <div className="font-bold text-emerald-300">
                      {simPreview.freeShip ? "FREE" : `Rs. ${simPreview.shipping}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-white/50 text-[8px]">FINAL TOTAL</div>
                    <div className="font-black text-white">
                      Rs. {simPreview.total.toLocaleString()}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {formError && (
              <div className="p-2.5 bg-red-50 border border-red-600 text-red-800 text-[10px] font-mono font-bold flex items-start gap-2">
                <AlertCircle size={13} className="shrink-0 mt-0.5 text-red-600" />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 bg-brand-accent hover:bg-brand-text text-white border-2 border-brand-text shadow-[3px_3px_0px_#050505] text-xs font-mono font-black uppercase tracking-[0.16em] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {saving ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>SAVING TO FIRESTORE...</span>
                </>
              ) : editingPass ? (
                <>
                  <Save size={14} />
                  <span>SAVE PASS CHANGES</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={14} />
                  <span>ISSUE PRIVILEGE PASS</span>
                </>
              )}
            </button>

            {editingPass && (
              <div className="flex items-center justify-between text-[9px] font-mono uppercase text-brand-text/55 pt-1">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 size={10} />
                  {editingPass.usageCount || 0} REDEMPTION{editingPass.usageCount === 1 ? "" : "S"}
                </span>
                <span>
                  UPDATED {new Date(editingPass.updatedAt).toLocaleDateString()}
                </span>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
