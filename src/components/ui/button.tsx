import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-colors",
    "disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap",
    {
      primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
      secondary: "bg-surface-muted text-foreground hover:bg-border",
      outline: "border border-border bg-surface text-foreground hover:bg-surface-muted",
      ghost: "text-foreground hover:bg-surface-muted",
      danger: "bg-danger text-white hover:opacity-90",
    }[variant],
    { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-base" }[size],
    className,
  );
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...props} />;
}
