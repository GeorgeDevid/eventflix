import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-text hover:bg-primary-hover",
  secondary: "bg-white/15 text-text backdrop-blur hover:bg-white/25",
  ghost: "bg-transparent text-text-muted hover:bg-surface-raised hover:text-text",
  danger: "bg-danger text-bg hover:brightness-110",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-5 text-base",
  lg: "h-13 px-7 text-lg",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

export function buttonClasses(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex min-w-11 items-center justify-center gap-2 rounded font-semibold transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variants[variant],
    sizes[size],
    extra,
  );
}

export function Button({ variant = "primary", size = "md", className, type, ...rest }: ButtonProps) {
  return <button type={type ?? "button"} className={buttonClasses(variant, size, className)} {...rest} />;
}
