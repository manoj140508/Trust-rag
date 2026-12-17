import type { ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

export type BadgeTone =
  | "trusted"
  | "warning"
  | "poisoned"
  | "neutral"
  | "scheduled";

const TONE_STYLES: Record<
  BadgeTone,
  {
    bg: string;
    border: string;
    text: string;
    Icon: typeof CheckCircle2;
  }
> = {
  trusted: {
    bg: "bg-sage-soft",
    border: "border-sage/30",
    text: "text-sage",
    Icon: ShieldCheck,
  },
  warning: {
    bg: "bg-ochre-soft",
    border: "border-ochre/30",
    text: "text-ochre",
    Icon: AlertTriangle,
  },
  poisoned: {
    bg: "bg-terracotta-soft",
    border: "border-terracotta/35",
    text: "text-terracotta-deep",
    Icon: ShieldAlert,
  },
  neutral: {
    bg: "bg-sand/65",
    border: "border-taupe-border",
    text: "text-espresso",
    Icon: CheckCircle2,
  },
  scheduled: {
    bg: "bg-paper",
    border: "border-taupe-border",
    text: "text-walnut",
    Icon: Clock,
  },
};

export function StatusBadge({
  tone,
  label,
  className = "",
}: {
  tone: BadgeTone;
  label: string;
  className?: string;
}) {
  const { bg, border, text, Icon } = TONE_STYLES[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium tracking-normal ${bg} ${border} ${text} ${className}`}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function PageMasthead({
  kicker,
  title,
  description,
  status,
  actions,
}: {
  kicker: string;
  title: string;
  description: string;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="page-masthead-title"
      className="border-b border-taupe-border/75 pb-8 pt-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-walnut">
          {kicker}
        </p>
        {status ? <div className="flex items-center gap-2">{status}</div> : null}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-8">
          <h1
            id="page-masthead-title"
            tabIndex={-1}
            className="font-display text-3xl font-semibold tracking-tight text-espresso sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12] focus:outline-none"
          >
            {title}
          </h1>
          <p className="prose-editorial mt-3.5 text-base leading-relaxed text-walnut sm:text-[1.0625rem]">
            {description}
          </p>
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-3 lg:col-span-4 lg:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function LedgerPanel({
  title,
  subtitle,
  indexTag,
  headerAction,
  tone = "paper",
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  indexTag?: string;
  headerAction?: ReactNode;
  tone?: "paper" | "sand" | "ivory";
  children: ReactNode;
  className?: string;
}) {
  const surfaceClass =
    tone === "sand"
      ? "bg-sand/40 border-taupe-border/70 shadow-[0_2px_14px_-4px_rgba(59,43,34,0.04)]"
      : tone === "ivory"
        ? "bg-ivory/90 border-taupe-border/70"
        : "bg-paper border-taupe-border/70 shadow-[0_2px_14px_-4px_rgba(59,43,34,0.05)]";

  return (
    <div className={`rounded-2xl border ${surfaceClass} ${className}`}>
      {title || indexTag || headerAction ? (
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-taupe-border/60 px-6 py-5">
          <div className="min-w-0">
            {indexTag ? (
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-walnut">
                {indexTag}
              </p>
            ) : null}
            {title ? (
              <h2 className="font-display mt-1 text-[1.35rem] font-semibold leading-snug text-espresso">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="mt-1.5 text-sm leading-relaxed text-walnut">
                {subtitle}
              </p>
            ) : null}
          </div>
          {headerAction ? (
            <div className="shrink-0">{headerAction}</div>
          ) : null}
        </div>
      ) : null}
      <div className="p-6">{children}</div>
    </div>
  );
}

export function TechnicalDetails({
  summary = "Technical Details",
  children,
  className = "",
}: {
  summary?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details
      className={`group rounded-xl border border-taupe-border/65 bg-ivory/65 px-4 py-3 text-xs text-walnut ${className}`}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-espresso select-none">
        <span>{summary}</span>
        <ChevronRight
          className="size-3.5 text-walnut transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
      </summary>
      <div className="mt-3 border-t border-taupe-border/55 pt-3 leading-relaxed">
        {children}
      </div>
    </details>
  );
}

export function MetricHint({
  label,
  hint,
}: {
  label: string;
  hint: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5" title={hint}>
      <span>{label}</span>
      <HelpCircle
        className="size-3.5 shrink-0 text-walnut/75"
        aria-label={hint}
      />
    </span>
  );
}

export function RuleDivider({ label }: { label?: string }) {
  return (
    <div className="my-10 flex items-center gap-4" role="separator">
      <div className="h-px flex-1 bg-taupe-border/70" />
      {label ? (
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-walnut">
          {label}
        </span>
      ) : null}
      <div className="h-px flex-1 bg-taupe-border/70" />
    </div>
  );
}
