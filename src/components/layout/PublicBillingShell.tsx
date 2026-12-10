import { Link } from 'react-router-dom';

import BrandMark from '@/components/auth/BrandMark';
import { cn } from '@/lib/utils';

interface PublicBillingShellProps {
  children: React.ReactNode;
  /** Optional status pill shown on the right side of the header nav (e.g. "Secure checkout"). */
  badge?: React.ReactNode;
  /** Vertically center `<main>` content when the page is compact (used by Checkout). */
  centerMain?: boolean;
  /** Optional classes applied to the inner container inside `<main>` (e.g. narrower max-width). */
  contentClassName?: string;
}

/**
 * Shared public billing chrome (sticky site header + footer) used by `/plans`
 * and `/checkout` so visitors see consistent navigation and brand framing.
 */
export function PublicBillingShell({
  children,
  badge,
  centerMain = false,
  contentClassName,
}: PublicBillingShellProps) {
  const frontendUrl =
    (import.meta.env.VITE_FRONTEND_URL as string | undefined) || '';
  const pricingHref = frontendUrl ? `${frontendUrl}/pricing` : '/plans';
  const supportHref = frontendUrl
    ? `${frontendUrl}/support`
    : 'mailto:hello@synkazo.com';
  const termsHref = frontendUrl ? `${frontendUrl}/terms` : '/plans';
  const privacyHref = frontendUrl ? `${frontendUrl}/privacy` : '/plans';

  return (
    <div className="bg-background flex min-h-screen flex-col">
      <header className="border-border/70 bg-card/80 sticky top-0 z-30 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {frontendUrl ? (
            <a href={frontendUrl} className="inline-flex items-center">
              <BrandMark />
            </a>
          ) : (
            <Link to="/plans" className="inline-flex items-center">
              <BrandMark />
            </Link>
          )}
          <nav className="flex items-center gap-4 text-xs sm:gap-6 sm:text-sm">
            <Link
              to="/plans"
              className="text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Plans
            </Link>
            <a
              href={pricingHref}
              className="text-muted-foreground hover:text-foreground hidden font-medium transition-colors sm:inline"
            >
              Pricing
            </a>
            <a
              href={supportHref}
              className="text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Support
            </a>
            {badge}
          </nav>
        </div>
      </header>

      <main
        className={cn(
          'flex flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12',
          centerMain && 'justify-center',
        )}
      >
        <div className={cn('mx-auto w-full max-w-6xl', contentClassName)}>
          {children}
        </div>
      </main>

      <footer className="border-border/70 bg-card/40 border-t">
        <div className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <BrandMark className="origin-left scale-75" />
            <span>
              © {new Date().getFullYear()} Synkazo. All rights reserved.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              to="/plans"
              className="hover:text-foreground transition-colors"
            >
              Plans
            </Link>
            <a href={termsHref} className="hover:text-foreground transition-colors">
              Terms
            </a>
            <a
              href={privacyHref}
              className="hover:text-foreground transition-colors"
            >
              Privacy
            </a>
            <a
              href={supportHref}
              className="hover:text-foreground transition-colors"
            >
              Support
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
