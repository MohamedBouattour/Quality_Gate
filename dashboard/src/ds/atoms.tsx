/**
 * Design-system atoms — the smallest reusable UI primitives.
 * Everything visual in the dashboard should compose from these.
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
        active ? "animate-pulse bg-emerald-400" : "bg-slate-500",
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
  neutral: "border-slate-600/40 bg-slate-700/40 text-slate-300",
  plain: "border-transparent bg-slate-800 text-slate-300",
  brand: "border-indigo-500/40 bg-indigo-500/15 text-indigo-300",
  sky: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  emerald: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  amber: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  orange: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  red: "border-red-500/40 bg-red-500/15 text-red-300",
  violet: "border-violet-500/40 bg-violet-500/15 text-violet-300",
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
        "inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none",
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
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-indigo-600 text-white shadow-sm shadow-indigo-950/40 hover:bg-indigo-500",
  danger: "bg-red-600 text-white shadow-sm shadow-red-950/40 hover:bg-red-500",
  outline: "border border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800",
  ghost: "text-slate-300 hover:bg-slate-800",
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
        "grid size-7 shrink-0 place-items-center rounded-lg border border-slate-700 bg-slate-800/70 text-slate-400 transition",
        "hover:bg-slate-800 hover:text-slate-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/80",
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
  "rounded-lg border border-slate-700 bg-slate-950/70 text-slate-200 transition " +
  "focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/60 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

export function Label({ htmlFor, className, children }: { htmlFor?: string; className?: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className={cx(
        "shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-500",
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
        className={cx(FIELD_BASE, "placeholder:text-slate-600", className)}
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
        className={cx(FIELD_BASE, "font-mono text-xs", className)}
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
        className={cx(FIELD_BASE, "placeholder:text-slate-600", className)}
        {...rest}
      />
    );
  }
);

/* ------------------------------------------------------------------ */
/* ProgressBar                                                         */
/* ------------------------------------------------------------------ */

const BAR_TONES = {
  emerald: "bg-emerald-400",
  amber: "bg-amber-400",
  red: "bg-red-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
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
      className={cx("w-full overflow-hidden rounded-full bg-slate-800", height, className)}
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
          "pointer-events-none invisible absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2",
          "text-left text-[11px] leading-relaxed text-slate-300 opacity-0 shadow-xl transition duration-150",
          "group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
        )}
      >
        <p className="mb-0.5 font-semibold text-slate-100">{heading}</p>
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
    error: "border-red-900/50 bg-red-950/40 text-red-300",
    warning: "border-amber-500/40 bg-amber-950/30 text-amber-200",
    info: "border-sky-500/40 bg-sky-950/30 text-sky-200",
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
/* Stat (header metric)                                                */
/* ------------------------------------------------------------------ */

export function Stat({
  icon,
  label,
  value,
  tone = "neutral",
  className,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/50 px-2.5 py-1.5 transition hover:border-slate-700 hover:bg-slate-900",
        className
      )}
    >
      <span
        className={cx(
          "grid size-6 place-items-center rounded-md border",
          BADGE_TONES[tone === "neutral" ? "plain" : tone]
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
        <p className={cx("truncate text-sm font-semibold", tone === "red" ? "text-red-300" : "text-slate-100")}>
          {value}
        </p>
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
      {icon && <span className="text-slate-700">{icon}</span>}
      <p className="text-xs font-medium text-slate-500">{title}</p>
      {hint && <p className="max-w-xs text-[11px] leading-relaxed text-slate-600">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel — shared card shell with header                               */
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
        "overflow-hidden rounded-xl border border-slate-800 bg-slate-900/30 shadow-lg shadow-slate-950/20",
        className
      )}
    >
      {title && (
        <header className="flex items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-2">
          {headerLeft}
          {icon && <span className="text-indigo-400">{icon}</span>}
          {title && (
            <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-slate-400">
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
