import React from "react";
import { motion, HTMLMotionProps } from "motion/react";
import { soundManager } from "../lib/soundEffects";

interface LiquidCarveButtonProps extends HTMLMotionProps<"button"> {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "dark" | "outline";
  shape?: "pill" | "chamfer" | "rounded" | "box";
  className?: string;
  disableSound?: boolean;
}

export default function LiquidCarveButton({
  children,
  variant = "primary",
  shape = "box",
  className = "",
  onClick,
  onMouseEnter,
  disabled,
  disableSound = false,
  type = "button",
  ...props
}: LiquidCarveButtonProps) {
  const variantStyles = {
    primary:
      "bg-brand-text text-brand-bg border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:bg-brand-accent-ink hover:border-brand-text hover:text-white hover:shadow-[4px_4px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[1px_1px_0px_var(--color-ink)]",
    dark:
      "bg-brand-text text-brand-bg border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:bg-brand-accent-ink hover:border-brand-text hover:text-white hover:shadow-[4px_4px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[1px_1px_0px_var(--color-ink)]",
    secondary:
      "bg-brand-surface text-brand-text border-2 border-brand-text shadow-[3px_3px_0px_var(--color-ink)] hover:bg-brand-text hover:text-brand-bg hover:shadow-[4px_4px_0px_var(--color-ink)] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[1px_1px_0px_var(--color-ink)]",
    outline:
      "bg-transparent text-brand-text border-2 border-brand-text hover:bg-brand-text hover:text-brand-bg active:translate-x-[1px] active:translate-y-[1px]"
  };

  // Standardize crisp sharp architectural corners across all controls
  const shapeStyles = {
    pill: "rounded-none",
    chamfer: "rounded-none",
    rounded: "rounded-none",
    box: "rounded-none"
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !disableSound) {
      soundManager.playClick(0.14);
    }
    if (onClick) {
      onClick(e);
    }
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !disableSound) {
      soundManager.playHover(0.035);
    }
    if (onMouseEnter) {
      onMouseEnter(e);
    }
  };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      data-sound={disableSound ? "none" : undefined}
      whileHover={disabled ? undefined : { y: -1, transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] } }}
      whileTap={disabled ? undefined : { scale: 0.99, y: 1, transition: { duration: 0.08 } }}
      className={`relative px-6 py-3 font-sans text-xs uppercase tracking-[0.1em] font-bold transition-[background-color,color,border-color,box-shadow,transform] duration-150 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none whitespace-nowrap ${shapeStyles[shape]} ${variantStyles[variant]} ${className}`}
      data-cursor-snap="true"
      {...props}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </motion.button>
  );
}
