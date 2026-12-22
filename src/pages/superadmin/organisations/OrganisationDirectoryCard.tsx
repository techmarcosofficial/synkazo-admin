import { formatDistanceToNow } from 'date-fns';
import { ArrowRight, Building2, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';

import { headingTitleStyles } from '@/components/shared/headingStyles';
import StatusBadge, { getStatusTone } from '@/components/shared/StatusBadge';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type {
  OrgStatus,
  SubscriptionStatus,
  SuperAdminOrganisationListItem,
} from '@/types';

export const ORG_STATUS_LABELS: Record<OrgStatus | 'all', string> = {
  all: 'All statuses',
  active: 'Active',
  suspended: 'Suspended',
  pending: 'Pending',
  archived: 'Archived',
};

export const SUBSCRIPTION_LABELS: Record<SubscriptionStatus | 'all', string> = {
  all: 'All billing',
  none: 'No subscription',
  trialing: 'Trialing',
  active: 'Active',
  past_due: 'Past due',
  canceled: 'Cancelled',
  incomplete: 'Incomplete',
  unpaid: 'Unpaid',
  paused: 'Paused',
  pending_cancel: 'Cancelling',
};

export function OrganisationStatusBadge({ status }: { status: OrgStatus }) {
  return (
    <StatusBadge
      status={status}
      label={ORG_STATUS_LABELS[status]}
      tone={status === 'pending' ? 'info' : getStatusTone(status)}
    />
  );
}

export function SubscriptionStatusBadge({
  status,
  showContext = false,
}: {
  status: SubscriptionStatus;
  showContext?: boolean;
}) {
  return (
    <StatusBadge
      status={status}
      tone={getStatusTone(status)}
      label={
        showContext
          ? `Billing: ${SUBSCRIPTION_LABELS[status]}`
          : SUBSCRIPTION_LABELS[status]
      }
    />
  );
}

/** Mirrors the tenant project card's visual structure with organisation data. */
export default function OrganisationDirectoryCard({
  organisation,
}: {
  organisation: SuperAdminOrganisationListItem;
}) {
  const to = `/super-admin/organisations/${organisation.id}/overview`;
  const metrics = [
    { label: 'Members', value: organisation.memberCount },
    { label: 'Projects', value: organisation.projectCount },
  ] as const;

  return (
    <Card
      size="sm"
      className="hover:border-foreground/20 focus-within:border-foreground/20 relative h-full transition-all duration-200 ease-out focus-within:-translate-y-1 hover:-translate-y-1"
    >
      <CardContent className="flex flex-1 flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl">
            <Building2 className="size-6" aria-hidden />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <OrganisationStatusBadge status={organisation.status} />
            <SubscriptionStatusBadge
              status={organisation.subscriptionStatus}
              showContext
            />
          </div>
        </div>

        <div className="min-w-0 space-y-1">
          <Link
            to={to}
            className={cn(
              'group-hover/card:text-primary focus-visible:after:ring-ring block truncate rounded-sm transition-colors outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[""] focus-visible:after:ring-2',
              headingTitleStyles.section,
            )}
          >
            {organisation.name}
          </Link>
          <p className="text-muted-foreground truncate text-xs">
            Owner: {organisation.owner?.email ?? 'Not assigned'}
          </p>
          <p className="text-muted-foreground truncate text-xs">
            Plan: {organisation.plan.name}
          </p>
        </div>

        <dl className="divide-border/60 mt-auto grid grid-cols-2 divide-x">
          {metrics.map((metric) => (
            <div key={metric.label} className="space-y-1.5 px-4 first:pl-0">
              <dt className="text-muted-foreground text-[11px] leading-4 font-semibold tracking-wider uppercase">
                {metric.label}
              </dt>
              <dd className="text-foreground text-2xl leading-7 font-semibold tracking-tight tabular-nums">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>

      <CardFooter className="border-border/60 justify-between gap-3 border-t">
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Created{' '}
            {formatDistanceToNow(new Date(organisation.createdAt), {
              addSuffix: true,
            }).replace('about ', '')}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-medium group-hover/card:underline"
        >
          View
          <ArrowRight className="size-3.5 transition-transform group-hover/card:translate-x-0.5" />
        </span>
      </CardFooter>
    </Card>
  );
}
