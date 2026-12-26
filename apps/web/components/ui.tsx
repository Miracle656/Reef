import { forwardRef } from "react";
import { cn } from "@/lib/utils";

// ---- Button ----------------------------------------------------------------

type ButtonVariant = "primary" | "accent" | "outline" | "tint" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-on-ink",
  accent: "bg-accent text-on-accent",
  /** the quieter button: a shade of whatever it is on */
  outline: "bg-surface-muted text-ink",
  tint: "bg-surface-muted text-ink",
  danger: "bg-danger text-white",
  ghost: "text-ink hover:bg-surface-muted",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-14 px-7 text-base",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-bold select-none transition-[transform,background-color,opacity] active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";

// ---- Card (frosted glass) --------------------------------------------------

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass [--field:#e8e5dc] dark:[--field:#1c1c20]", className)} {...props} />;
}

// ---- Input / Textarea ------------------------------------------------------

// 17px: under 16 an iPhone zooms the page in on the field.
const fieldBase =
  "w-full rounded-[20px] border-2 border-transparent bg-[color:var(--field)] px-4 text-[17px] font-medium text-ink " +
  "placeholder:text-ink-soft placeholder:opacity-75 focus:outline-none focus:border-ink transition-[border-color]";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn("h-14", fieldBase, className)} {...props} />,
);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn("py-3.5 resize-none leading-snug", fieldBase, className)} {...props} />,
);
Textarea.displayName = "Textarea";

// ---- Avatar (circle) -------------------------------------------------------

export function Avatar({ src, name, size = 44 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.replace(/^@/, "").slice(0, 2).toUpperCase();
  return (
    <span
      className="inline-grid place-items-center overflow-hidden rounded-full border border-[color:var(--glass-border)] bg-surface-muted font-bold text-ink shadow-[var(--shadow-glass)]"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}

// ---- Spinner / Badge -------------------------------------------------------

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)}
      aria-label="loading"
    />
  );
}

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-surface-muted px-3 py-1.5 text-[13px] font-bold",
        className,
      )}
      {...props}
    />
  );
}
