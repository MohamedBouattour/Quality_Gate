/**
 * Design-system atoms — the smallest reusable UI primitives.
 * Everything visual in the dashboard should compose from these.
 * All colors come from CSS design tokens (see src/index.css) so a single
 * `.theme-light` class on <html> re-skins the entire dashboard.
 */
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* Spinner / StatusDot                                                 */
/* ------------------------------------------------------------------ */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("animate-spin", className ?? "h-3.5 w-3.5")} />;
}

export function StatusDot({ active, className }: { active: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "h-1.5 w-1.5 rounded-full",
        active ? "animate-pulse bg-ok" : "bg-fg3",
        className
      )}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */

export type BadgeTone =
  | "neutral" | "plain" | "brand" | "sky" | "emerald"
  | "amber" | "orange" | "red" | "violet";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "border-hair2/60 bg-panelhigh/60 text-fg2",
  plain: "border-transparent bg-panelhigh/80 text-fg2",
  brand: "border-brand/30 bg-brand/10 text-brand",
  sky: "border-info/30 bg-info/10 text-info",
  emerald: "border-ok/30 bg-ok/10 text-ok",
  amber: "border-warn/30 bg-warn/10 text-warn",
  orange: "border-orange/30 bg-orange/10 text-orange",
  red: "border-bad/30 bg-bad/10 text-bad",
  violet: "border-magic/30 bg-magic/10 text-magic",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-none",
        BADGE_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

export type ButtonVariant = "primary" | "danger" | "outline" | "ghost";
export type ButtonSize = "sm" | "md";

const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-1.5 rounded-lg font-medium transition " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas " +
  "disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-b from-brand to-brandstrong text-white shadow-sm shadow-black/30 hover:brightness-110",
  danger:
    "bg-bad/90 text-white shadow-sm shadow-black/30 hover:bg-bad",
  outline: "border border-hair2 bg-panelhigh/60 text-fg hover:bg-panelhigh",
  ghost: "text-fg2 hover:bg-panelhigh/70 hover:text-fg",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "sm", loading = false, disabled, className, children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      {...rest}
    >
      {loading && <Spinner className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ */
/* IconButton                                                          */
/* ------------------------------------------------------------------ */

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, className, children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      title={label}
      aria-label={label}
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-lg border border-hair bg-panelhigh/50 text-fg3 transition",
        "hover:border-hair2 hover:bg-panelhigh hover:text-fg",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ */
/* Form fields                                                         */
/* ------------------------------------------------------------------ */

const FIELD_BASE =
  "rounded-lg border border-hair2/80 bg-inset/80 text-fg transition " +
  "focus:border-brand/70 focus:outline-none focus:ring-1 focus:ring-brand/50 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

export function Label({ htmlFor, className, children }: { htmlFor?: string; className?: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className={cx(
        "shrink-0 text-[11px] font-medium uppercase tracking-wider text-fg3",
        className
      )}
    >
      {children}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={cx(FIELD_BASE, "placeholder:text-fg3", className)}
        {...rest}
      />
    );
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...rest }, ref) {
    return (
      <select
        ref={ref}
        className={cx(FIELD_BASE, "cursor-pointer font-mono text-xs", className)}
        {...rest}
      />
    );
  }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        className={cx(FIELD_BASE, "placeholder:text-fg3", className)}
        {...rest}
      />
    );
  }
);

/* ------------------------------------------------------------------ */
/* ProgressBar                                                         */
/* ------------------------------------------------------------------ */

const BAR_TONES = {
  emerald: "bg-ok",
  amber: "bg-warn",
  red: "bg-bad",
  indigo: "bg-brand",
  violet: "bg-magic",
} as const;

export function ProgressBar({
  value,
  tone = "indigo",
  height = "h-1.5",
  className,
}: {
  value: number; // 0–100
  tone?: keyof typeof BAR_TONES;
  height?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cx("w-full overflow-hidden rounded-full bg-panelhigh", height, className)}
    >
      <div
        className={cx("h-full rounded-full transition-all duration-300", BAR_TONES[tone])}
        style={{ width: `${pct > 0 ? Math.max(pct, 1.5) : 0}%` }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip (CSS-only, keyboard reachable)                              */
/* ------------------------------------------------------------------ */

export function Tooltip({
  id,
  heading,
  description,
  children,
}: {
  id: string;
  heading: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="group relative inline-flex">
      {children}
      <div
        id={id}
        role="tooltip"
        className={cx(
          "pointer-events-none invisible absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-hair2 bg-raised px-3 py-2",
          "text-left text-[11px] leading-relaxed text-fg2 opacity-0 shadow-xl transition duration-150",
          "group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
        )}
      >
        <p className="mb-0.5 font-semibold text-fg">{heading}</p>
        <p>{description}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Alert                                                               */
/* ------------------------------------------------------------------ */

export function Alert({
  tone = "error",
  children,
  className,
}: {
  tone?: "error" | "warning" | "info";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    error: "border-bad/30 bg-bad/10 text-bad",
    warning: "border-warn/30 bg-warn/10 text-warn",
    info: "border-info/30 bg-info/10 text-info",
  } as const;
  const icons = { error: AlertTriangle, warning: AlertTriangle, info: CheckCircle2 } as const;
  const Icon = icons[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex items-start gap-2 rounded-lg border px-3 py-2 text-xs", tones[tone], className)}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stat — compact header metric chip (label + mono value)              */
/* ------------------------------------------------------------------ */

export function Stat({
  icon,
  label,
  value,
  tone = "neutral",
  className,
}: {
  icon?: ReactNode;
  label: string;
  value: string;
  tone?: BadgeTone;
  className?: string;
}) {
  const toneText: Record<BadgeTone, string> = {
    neutral: "text-fg",
    plain: "text-fg",
    brand: "text-brand",
    sky: "text-info",
    emerald: "text-ok",
    amber: "text-warn",
    orange: "text-orange",
    red: "text-bad",
    violet: "text-magic",
  };
  return (
    <div
      className={cx(
        "flex items-center gap-2 rounded-lg border border-hair bg-panelhigh/50 px-2.5 py-1.5 transition",
        "hover:border-hair2 hover:bg-panelhigh",
        className
      )}
    >
      {icon && (
        <span className={cx("grid size-6 place-items-center rounded-md border", BADGE_TONES[tone === "neutral" ? "plain" : tone])}>
          {icon}
        </span>
      )}
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[10px] uppercase tracking-wider text-fg3">{label}</p>
        <p className={cx("truncate font-mono text-[13px] font-semibold", toneText[tone])}>{value}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* EmptyState                                                          */
/* ------------------------------------------------------------------ */

export function EmptyState({
  icon,
  title,
  hint,
  className,
}: {
  icon?: ReactNode;
  title: string;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center gap-1.5 px-4 py-6 text-center", className)}>
      {icon && <span className="text-fg3/50">{icon}</span>}
      <p className="text-xs font-medium text-fg2">{title}</p>
      {hint && <p className="max-w-xs text-[11px] leading-relaxed text-fg3">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel — shared glass card shell with header                         */
/* ------------------------------------------------------------------ */

export function Panel({
  title,
  icon,
  actions,
  headerLeft,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  headerLeft?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cx(
        "glass overflow-hidden rounded-xl border border-hair bg-panel/70 backdrop-blur-sm",
        className
      )}
    >
      {title && (
        <header className="flex items-center gap-2 border-b border-hair bg-raised/60 px-3 py-2">
          {headerLeft}
          {icon && <span className="text-brand">{icon}</span>}
          {title && (
            <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-fg2">
              {title}
            </h2>
          )}
          <div className="ml-auto flex min-w-0 items-center gap-1.5">{actions}</div>
        </header>
      )}
      <div className={cx("p-3", bodyClassName)}>{children}</div>
    </section>
  );
}
