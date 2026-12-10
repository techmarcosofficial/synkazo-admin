import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';

import HeadingPair from '@/components/shared/HeadingPair';
import { PlanIcon, PLAN_ICON_FEATURE_KEY } from '@/components/common/PlanIcon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { PricingPlan, PublicBillingInterval } from '@/types/pricing';

export interface PricingCta {
  label: string;
  /** Internal route — rendered as a <Link>. */
  to?: string;
  /** Click handler — rendered as a <button>. Ignored when `to` is set. */
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
}

interface PricingCardProps {
  plan: PricingPlan;
  interval: PublicBillingInterval;
  /** Which feature list to render — the caller picks preview vs full. */
  features: string[];
  /** Omit for a display-only card (landing preview). */
  cta?: PricingCta;
}

export function PricingCard({
  plan,
  interval,
  features,
  cta,
}: PricingCardProps) {
  const highlighted = plan.highlighted;

  return (
    <Card
      data-highlighted={highlighted ? 'true' : 'false'}
      className={cn(
        'relative flex h-full flex-col transition-all duration-200',
        highlighted
          ? 'border-primary/70 ring-primary/20 ring-1 bg-card shadow-[0_14px_40px_color-mix(in_oklch,var(--primary)_16%,transparent)] hover:border-primary dark:bg-white/[.075] dark:border-[rgba(248,85,8,0.62)] dark:ring-[rgba(248,85,8,0.25)] dark:shadow-[0_18px_50px_rgba(248,85,8,0.24)] dark:hover:border-[rgba(248,85,8,0.85)]'
          : 'border-border/80 bg-card hover:border-muted-foreground/30',
      )}
    >
      <CardContent className="flex flex-1 flex-col pt-1">
        <div className="mb-4 flex items-center justify-between gap-2.5">
          <div
            className={cn(
              'flex size-11 items-center justify-center rounded-2xl transition-colors',
              highlighted
                ? 'bg-primary text-primary-foreground'
                : 'bg-primary/10 text-primary',
            )}
          >
            <PlanIcon
              iconKey={plan.rawFeatures[PLAN_ICON_FEATURE_KEY]}
              planName={plan.name}
            />
          </div>
          {highlighted && (
            <Badge className="bg-primary text-primary-foreground rounded-full px-3 py-1 text-xs font-extrabold tracking-[0.04em] whitespace-nowrap shadow-none">
              Most Popular
            </Badge>
          )}
        </div>
        <HeadingPair
          visualLevel="card"
          level="h3"
          title={plan.name}
          subtitle={plan.tagline}
          className="mb-4"
        />

        <div className="mb-1 flex items-baseline gap-1">
          <span className="text-foreground text-3xl font-extrabold tracking-tight">
            {plan.price[interval]}
          </span>
          {plan.period[interval] && (
            <span className="text-muted-foreground text-sm">
              {plan.period[interval]}
            </span>
          )}
        </div>
        <p className="text-muted-foreground mb-5 h-4 text-xs">
          {plan.subNote?.[interval] ?? ''}
        </p>

        <ul
          className={cn(
            'mb-8 flex flex-1 flex-col gap-3 border-t pt-5',
            highlighted ? 'border-border dark:border-white/12' : 'border-border/60',
          )}
        >
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2.5 text-sm">
              <Check
                className={cn(
                  'text-primary mt-0.5 shrink-0',
                  highlighted ? 'size-4' : 'size-3.5',
                )}
                strokeWidth={highlighted ? 2.6 : 2.2}
                aria-hidden="true"
              />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        {cta &&
          (cta.to ? (
            <Button
              asChild
              size="lg"
              variant={highlighted ? 'default' : 'outline'}
              className={cn(
                'rounded-2xl',
                highlighted && 'font-bold',
              )}
            >
              <Link to={cta.to}>
                {cta.label}
                {highlighted && <ArrowRight className="size-4" aria-hidden="true" />}
              </Link>
            </Button>
          ) : (
            <Button
              size="lg"
              variant={highlighted ? 'default' : 'outline'}
              className={cn(
                'rounded-2xl',
                highlighted && 'font-bold',
              )}
              onClick={cta.onClick}
              disabled={cta.disabled || cta.loading}
            >
              {cta.loading ? 'Redirecting…' : cta.label}
              {highlighted && !cta.loading && (
                <ArrowRight className="size-4" aria-hidden="true" />
              )}
            </Button>
          ))}
      </CardContent>
    </Card>
  );
}
