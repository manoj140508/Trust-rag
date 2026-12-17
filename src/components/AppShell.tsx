"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, ShieldCheck, X } from "lucide-react";
import { GuidedDemoRibbon } from "@/components/GuidedDemoRibbon";
import { PRIMARY_NAV_ITEMS } from "@/lib/navigation";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const mobileMenuOpen = openMenuPath === pathname;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenuPath(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-dvh flex flex-col bg-ivory text-espresso">
      <a href="#page-masthead-title" className="skip-link">
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-taupe-border/80 bg-paper/92 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-18 items-center justify-between gap-4 py-3.5">
            <Link
              href="/"
              className="group flex items-center gap-3.5 rounded-lg pr-2 text-espresso no-underline"
            >
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-espresso bg-espresso text-ivory font-display text-lg font-semibold tracking-tight shadow-xs transition-colors group-hover:bg-terracotta group-hover:border-terracotta"
                aria-hidden="true"
              >
                TR
              </span>
              <span className="flex flex-col">
                <span className="font-display text-xl font-semibold leading-none tracking-tight text-espresso">
                  TrustRAG
                </span>
                <span className="mt-1 text-[11px] tracking-wide text-walnut">
                  Secure AI Knowledge System
                </span>
              </span>
            </Link>

            <nav aria-label="Primary" className="flex items-center">
              <button
                type="button"
                className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-lg border border-taupe-border bg-ivory px-3.5 py-2 text-sm font-medium text-espresso transition-colors hover:bg-sand/60 lg:hidden"
                aria-expanded={mobileMenuOpen}
                aria-controls="primary-nav-list"
                onClick={() =>
                  setOpenMenuPath((prev) =>
                    prev === pathname ? null : pathname,
                  )
                }
              >
                {mobileMenuOpen ? (
                  <X className="size-4" aria-hidden="true" />
                ) : (
                  <Menu className="size-4" aria-hidden="true" />
                )}
                <span>Menu</span>
              </button>

              <ul className="hidden items-center gap-1.5 lg:flex">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className="nav-link inline-flex min-h-10 items-center rounded-lg border border-transparent px-3.5 py-2 text-sm font-medium text-espresso transition-colors hover:border-taupe-border/70 hover:bg-sand/50"
                      >
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          {mobileMenuOpen ? (
            <div
              id="primary-nav-list"
              className="border-t border-taupe-border/70 py-3.5 lg:hidden"
            >
              <ul className="grid gap-1.5">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setOpenMenuPath(null)}
                        className="nav-link flex min-h-11 items-center justify-between rounded-lg border border-taupe-border/60 bg-ivory px-4 py-2.5 text-sm font-medium text-espresso transition-colors hover:bg-sand/50"
                      >
                        <span>{item.label}</span>
                        <span className="text-xs text-walnut opacity-80">
                          {item.description.split(",")[0]}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </header>

      <GuidedDemoRibbon />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-12 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t border-taupe-border/75 bg-paper/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-7 text-xs text-walnut sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display text-base font-semibold text-espresso">
              TrustRAG
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Controlled Knowledge-Base Poisoning &amp; RAG Defence Research
              Workbench
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-walnut">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="size-3.5 text-sage" aria-hidden="true" />
              <span>
                Server-side synthesis &amp; deterministic security evaluation
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <Link
              href="/presenter"
              className="underline decoration-taupe-strong underline-offset-4 transition-colors hover:text-espresso"
            >
              Presenter Guide
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
