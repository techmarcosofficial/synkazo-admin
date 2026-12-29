import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  formatBillingMoney,
  getFriendlyEventLabel,
} from './billingLabels';

import type { GlobalBillingActivityRow } from '@/api/superAdminBillingOperations';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

function formatDayGroup(dateStr: string) {
  const date = new Date(dateStr);
  const dateKey = format(date, 'yyyy-MM-dd');
  const displayDay = isToday(date)
    ? `Today — ${format(date, 'MMM d, yyyy')}`
    : isYesterday(date)
      ? `Yesterday — ${format(date, 'MMM d, yyyy')}`
      : format(date, 'EEEE, MMM d, yyyy');
  return {
    dateKey,
    displayDay,
    timeStr: format(date, 'MMM d · HH:mm'),
    relative: formatDistanceToNow(date, { addSuffix: true }),
  };
}

function getActivityVisuals(row: GlobalBillingActivityRow) {
  const event = row.eventType.toLowerCase();
  const nextStatus = (row.newStatus ?? '').toLowerCase();

  if (
    event.includes('fail') ||
    event.includes('cancel') ||
    event.includes('hold_imposed') ||
    nextStatus === 'past_due' ||
    nextStatus === 'canceled' ||
    nextStatus === 'unpaid'
  ) {
    return {
      nodeClass: 'bg-destructive text-white ring-4 ring-card',
      icon: event.includes('fail') ? (
        <X className="size-2.5 stroke-[3]" aria-hidden="true" />
      ) : (
        <AlertTriangle className="size-2.5 stroke-[2.5]" aria-hidden="true" />
      ),
      badgeClass: 'border-destructive/30 bg-destructive/10 text-destructive',
    };
  }

  if (
    event.includes('paid') ||
    event.includes('succeeded') ||
    event.includes('resumed') ||
    event.includes('reactivated') ||
    event.includes('hold_cleared') ||
    event === 'subscription.active' ||
    event === 'subscription.activated' ||
    event === 'subscription.created' ||
    nextStatus === 'active' ||
    nextStatus === 'paid'
  ) {
    return {
      nodeClass: 'bg-success text-white ring-4 ring-card',
      icon: <Check className="size-2.5 stroke-[3]" aria-hidden="true" />,
      badgeClass: 'border-success/30 bg-success/10 text-success',
    };
  }

  if (event.includes('plan') || (row.oldStatus && row.newStatus)) {
    return {
      nodeClass: 'bg-primary text-white ring-4 ring-card',
      icon: <ArrowRightLeft className="size-2.5 stroke-[2.5]" aria-hidden="true" />,
      badgeClass: 'border-primary/30 bg-primary/10 text-primary',
    };
  }

  return {
    nodeClass: 'bg-muted-foreground text-white ring-4 ring-card',
    icon: <Clock className="size-2.5 stroke-[2.5]" aria-hidden="true" />,
    badgeClass: 'border-border bg-muted/60 text-foreground',
  };
}

function originLabel(row: GlobalBillingActivityRow): string {
  if (row.origin === 'admin') {
    return row.actorEmail ? `Super Admin (${row.actorEmail})` : 'Super Admin';
  }
  if (row.origin === 'gateway') {
    return `Gateway (${row.gateway})`;
  }
  return `System (${row.gateway})`;
}

export default function SuperAdminActivityTimeline({
  rows,
}: {
  rows: GlobalBillingActivityRow[];
}) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggle = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const groups = (() => {
    const map = new Map<
      string,
      { displayDay: string; items: GlobalBillingActivityRow[] }
    >();
    for (const row of rows) {
      const { dateKey, displayDay } = formatDayGroup(row.createdAt);
      if (!map.has(dateKey)) map.set(dateKey, { displayDay, items: [] });
      map.get(dateKey)!.items.push(row);
    }
    return Array.from(map.entries());
  })();

  return (
    <div className="space-y-4 p-4 sm:p-5">
      {groups.map(([dateKey, group]) => (
        <section key={dateKey} className="space-y-2.5">
          <div className="flex items-center gap-2 pt-0.5">
            <div className="bg-muted/80 border-border/50 text-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
              <Calendar
                className="text-muted-foreground size-3"
                aria-hidden="true"
              />
              <span>{group.displayDay}</span>
              <span className="text-muted-foreground text-[10px] font-normal">
                ({group.items.length}{' '}
                {group.items.length === 1 ? 'event' : 'events'})
              </span>
            </div>
          </div>

          <ol className="border-border/70 relative ml-2.5 space-y-2.5 border-l-2 py-0.5 sm:ml-3">
            {group.items.map((row) => {
              const { timeStr, relative } = formatDayGroup(row.createdAt);
              const visuals = getActivityVisuals(row);
              const expanded = Boolean(expandedIds[row.id]);
              const label = getFriendlyEventLabel(row.eventType);
              const hasTransition =
                Boolean(row.oldStatus || row.newStatus) &&
                row.oldStatus !== row.newStatus;

              return (
                <li key={row.id} className="group relative pl-5 sm:pl-6">
                  <span
                    className={cn(
                      'absolute top-3.5 -left-[10px] flex size-[18px] items-center justify-center rounded-full shadow-xs',
                      visuals.nodeClass,
                    )}
                    aria-hidden="true"
                  >
                    {visuals.icon}
                  </span>

                  <div className="bg-card/85 hover:border-border hover:bg-card rounded-xl border border-border/70 transition-colors">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggle(row.id)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-foreground text-sm font-semibold">
                            {row.organisationName}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              'h-5 px-2 text-[11px] font-medium',
                              visuals.badgeClass,
                            )}
                          >
                            {label}
                          </Badge>
                          {row.planName && (
                            <Badge variant="outline" className="h-5 text-[11px]">
                              {row.planName}
                            </Badge>
                          )}
                          {row.amount != null && (
                            <span className="text-foreground text-xs font-semibold tabular-nums">
                              {formatBillingMoney(row.amount, row.currency)}
                            </span>
                          )}
                        </div>

                        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span>{originLabel(row)}</span>
                          {hasTransition && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-medium">
                                <span>{row.oldStatus ?? 'none'}</span>
                                <ArrowRight className="size-3" aria-hidden />
                                <span className="text-foreground">
                                  {row.newStatus ?? '—'}
                                </span>
                              </span>
                            </>
                          )}
                          {row.reason && (
                            <>
                              <span>·</span>
                              <span className="truncate">{row.reason}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="hidden text-right text-[11px] leading-tight sm:block">
                          <p className="text-foreground font-medium">
                            {timeStr}
                          </p>
                          <p className="text-muted-foreground">{relative}</p>
                        </div>
                        <ChevronDown
                          className={cn(
                            'text-muted-foreground size-4 transition-transform duration-150',
                            expanded && 'rotate-180',
                          )}
                          aria-hidden
                        />
                      </div>
                    </button>

                    {expanded && (
                      <div className="border-border/60 bg-muted/25 space-y-3 border-t px-4 py-3.5 text-xs">
                        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <dt className="text-muted-foreground">
                              Actor / origin
                            </dt>
                            <dd className="text-foreground mt-0.5 font-medium">
                              {originLabel(row)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">
                              Status transition
                            </dt>
                            <dd className="text-foreground mt-0.5 font-medium">
                              {row.oldStatus ?? 'none'} → {row.newStatus ?? '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">
                              Plan & amount
                            </dt>
                            <dd className="text-foreground mt-0.5 font-medium">
                              {row.planName ?? '—'}
                              {row.amount != null
                                ? ` · ${formatBillingMoney(row.amount, row.currency)}`
                                : ''}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">
                              Subscription ID
                            </dt>
                            <dd className="text-foreground mt-0.5 font-mono">
                              {row.subscriptionId}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">
                              Invoice / payment reference
                            </dt>
                            <dd className="text-foreground mt-0.5 font-mono">
                              {row.invoiceId ??
                                row.paymentReferenceId ??
                                row.gatewaySubscriptionId ??
                                '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">Timestamp</dt>
                            <dd className="text-foreground mt-0.5">
                              {timeStr} ({relative})
                            </dd>
                          </div>
                        </dl>

                        {(row.reason || row.summary) && (
                          <div className="bg-card rounded-lg border px-3 py-2">
                            <span className="text-muted-foreground font-medium">
                              Details:{' '}
                            </span>
                            <span className="text-foreground">
                              {row.reason ?? row.summary}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-0.5">
                          <span className="text-muted-foreground font-mono text-[11px]">
                            Event: {row.eventType}
                          </span>
                          <Link
                            to={`/super-admin/organisations/${row.organisationId}/billing`}
                            className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
                          >
                            Open organisation billing
                            <ArrowUpRight className="size-3.5" aria-hidden />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
