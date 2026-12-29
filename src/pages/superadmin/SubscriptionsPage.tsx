import { useQuery } from '@tanstack/react-query';
import {
  CreditCard,
  Download,
  History,
  ReceiptText,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  BillingStatusPill,
  formatBillingDate,
  formatBillingMoney,
} from './subscriptions/billingLabels';
import BillingInspectorDrawer from './subscriptions/BillingInspectorDrawer';
import SuperAdminActivityTimeline from './subscriptions/SuperAdminActivityTimeline';
import { ACTIVITY_EVENT_FILTER_OPTIONS } from './subscriptions/billingLabels';

import {
  superAdminBillingOperationsApi as api,
  type BillingEnvironment,
  type BillingListParams,
  type BillingTab,
  type GlobalChargeRow,
  type GlobalSubscriptionRow,
} from '@/api/superAdminBillingOperations';
import DateRangePicker from '@/components/shared/DateRangePicker';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import PaginationBar from '@/components/shared/PaginationBar';
import SortableTableHead from '@/components/shared/SortableTableHead';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { showToast } from '@/lib/toast';

const TABS: Array<{ id: BillingTab; label: string }> = [
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'charges', label: 'Charges & Invoices' },
  { id: 'activity', label: 'Activity Logs' },
];

const SUBSCRIPTION_STATUSES = [
  ['all', 'All statuses'],
  ['active', 'Active'],
  ['trialing', 'Trialing'],
  ['past_due', 'Past due'],
  ['unpaid', 'Unpaid'],
  ['incomplete', 'Incomplete'],
  ['incomplete_expired', 'Incomplete expired'],
  ['paused', 'Paused'],
  ['pending_cancel', 'Canceling'],
  ['canceled', 'Canceled'],
  ['payment_hold', 'Payment hold'],
] as const;

const CHARGE_STATUSES = [
  ['all', 'All statuses'],
  ['paid', 'Paid'],
  ['open', 'Open'],
  ['pending', 'Pending'],
  ['failed', 'Failed'],
  ['refunded', 'Refunded'],
  ['partially_refunded', 'Partially refunded'],
  ['void', 'Void'],
  ['uncollectible', 'Uncollectible'],
  ['draft', 'Draft'],
] as const;

function FilterSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<readonly [string, string]>;
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        size="sm"
        className="border-border/80 bg-card hover:border-foreground/25 dark:bg-card min-w-36"
        aria-label={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([id, text]) => (
          <SelectItem key={id} value={id}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function SubscriptionsPage() {
  const [exporting, setExporting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const tab: BillingTab =
    TABS.find(({ id }) => id === searchParams.get('tab'))?.id ??
    'subscriptions';
  const environment: BillingEnvironment =
    searchParams.get('mode') === 'test' ? 'sandbox' : 'production';
  const search = searchParams.get('search') ?? '';
  const status = searchParams.get('status') ?? 'all';
  const gateway = searchParams.get('gateway') ?? 'all';
  const subscriptionOrigin = searchParams.get('subscriptionOrigin') ?? 'all';
  const planId = searchParams.get('planId') ?? 'all';
  const interval = searchParams.get('interval') ?? 'all';
  const eventType = searchParams.get('eventType') ?? 'all';
  const origin = searchParams.get('origin') ?? 'all';
  const fromDate = searchParams.get('from') ?? '';
  const toDate = searchParams.get('to') ?? '';
  const pageNumber = Math.max(1, Number(searchParams.get('page')) || 1);
  const inspect = searchParams.get('inspect');
  const panel =
    searchParams.get('panel') === 'charges'
      ? 'charges'
      : searchParams.get('panel') === 'activity'
        ? 'activity'
        : 'overview';

  const subSortBy: 'name' | 'createdAt' =
    searchParams.get('sortBy') === 'name' ? 'name' : 'createdAt';
  const subSortOrder: 'asc' | 'desc' =
    searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc';
  const chargeSortOrder: 'asc' | 'desc' =
    searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc';

  const update = (
    changes: Record<string, string | null>,
    resetPage = false,
  ) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (resetPage) next.delete('page');
    setSearchParams(next);
  };

  const hasActiveFilters = useMemo(() => {
    if (search.trim().length > 0 || gateway !== 'all') return true;
    if (tab === 'subscriptions') {
      return (
        status !== 'all' ||
        subscriptionOrigin !== 'all' ||
        planId !== 'all' ||
        interval !== 'all'
      );
    }
    if (tab === 'charges') {
      return status !== 'all' || Boolean(fromDate || toDate);
    }
    return (
      eventType !== 'all' || origin !== 'all' || Boolean(fromDate || toDate)
    );
  }, [
    search,
    gateway,
    tab,
    status,
    subscriptionOrigin,
    planId,
    interval,
    fromDate,
    toDate,
    eventType,
    origin,
  ]);

  const clearFilters = () => {
    update(
      {
        search: null,
        status: null,
        gateway: null,
        subscriptionOrigin: null,
        planId: null,
        interval: null,
        milestone: null,
        currency: null,
        eventType: null,
        category: null,
        origin: null,
        payments: null,
        from: null,
        to: null,
      },
      true,
    );
  };

  const toggleSubSort = (key: 'name' | 'createdAt') => {
    const nextOrder =
      subSortBy === key && subSortOrder === 'asc' ? 'desc' : 'asc';
    update(
      key === 'createdAt' && nextOrder === 'desc'
        ? { sortBy: null, sortOrder: null }
        : { sortBy: key, sortOrder: nextOrder },
      true,
    );
  };

  const toggleChargeSort = () => {
    const nextOrder = chargeSortOrder === 'desc' ? 'asc' : 'desc';
    update(
      nextOrder === 'desc'
        ? { sortBy: null, sortOrder: null }
        : { sortBy: 'createdAt', sortOrder: nextOrder },
      true,
    );
  };

  const params: BillingListParams = useMemo(
    () => ({
      environment,
      page: pageNumber,
      limit: 20,
      search: search.trim() || undefined,
      status: tab === 'activity' || status === 'all' ? undefined : status,
      gateway:
        gateway === 'stripe' || gateway === 'razorpay' ? gateway : undefined,
      from:
        tab !== 'subscriptions' && fromDate
          ? `${fromDate}T00:00:00.000Z`
          : undefined,
      to:
        tab !== 'subscriptions' && toDate
          ? `${toDate}T23:59:59.999Z`
          : undefined,
      sortBy: tab === 'subscriptions' ? subSortBy : tab === 'charges' ? 'createdAt' : undefined,
      sortOrder:
        tab === 'subscriptions'
          ? subSortOrder
          : tab === 'charges'
            ? chargeSortOrder
            : undefined,
      planId:
        tab === 'subscriptions' && planId !== 'all' ? planId : undefined,
      subscriptionOrigin:
        tab === 'subscriptions' && subscriptionOrigin !== 'all'
          ? (subscriptionOrigin as BillingListParams['subscriptionOrigin'])
          : undefined,
      interval:
        tab === 'subscriptions' && interval !== 'all'
          ? (interval as BillingListParams['interval'])
          : undefined,
      eventType:
        tab === 'activity' && eventType !== 'all' ? eventType : undefined,
      origin:
        tab === 'activity' && origin !== 'all'
          ? (origin as BillingListParams['origin'])
          : undefined,
    }),
    [
      environment,
      pageNumber,
      search,
      status,
      gateway,
      tab,
      fromDate,
      toDate,
      subSortBy,
      subSortOrder,
      chargeSortOrder,
      planId,
      subscriptionOrigin,
      interval,
      eventType,
      origin,
    ],
  );

  const exportCharges = async () => {
    setExporting(true);
    try {
      const blob = await api.exportCharges(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `synkazo-charges-${environment === 'production' ? 'live' : 'test'}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast.error(
        'Could not export charges. Narrow the filters or try again.',
      );
    } finally {
      setExporting(false);
    }
  };

  const subscriptions = useQuery({
    queryKey: ['billing-operations', 'subscriptions', params],
    queryFn: () => api.subscriptions(params),
    enabled: tab === 'subscriptions',
  });

  const plans = useQuery({
    queryKey: ['billing-operations', 'plan-options'],
    queryFn: api.planOptions,
    enabled: tab === 'subscriptions',
  });

  const charges = useQuery({
    queryKey: ['billing-operations', 'charges', params],
    queryFn: () => api.charges(params),
    enabled: tab === 'charges',
  });

  const activity = useQuery({
    queryKey: ['billing-operations', 'activity', params],
    queryFn: () => api.activity(params),
    enabled: tab === 'activity',
  });

  const active =
    tab === 'subscriptions'
      ? subscriptions
      : tab === 'charges'
        ? charges
        : activity;
  const total = active.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  const openSubscription = (row: GlobalSubscriptionRow) =>
    update({
      inspect: `subscription:${row.organisationId}`,
      panel: 'overview',
    });

  const openCharge = (row: GlobalChargeRow) =>
    update({ inspect: `charge:${row.id}`, panel: null });

  const headerConfig =
    tab === 'subscriptions'
      ? {
          title: 'Subscriptions',
          subtitle:
            'Workspace subscriptions, plan assignments, and billing status across organisations.',
          icon: CreditCard,
          countLabel: total === 1 ? 'subscription' : 'subscriptions',
        }
      : tab === 'charges'
        ? {
            title: 'Charges & Invoices',
            subtitle:
              'Collected payments, failed attempts, and provider invoices across all workspaces.',
            icon: ReceiptText,
            countLabel: total === 1 ? 'charge' : 'charges',
          }
        : {
            title: 'Activity Logs',
            subtitle:
              'Chronological audit timeline of payments, holds, plan changes, and lifecycle actions.',
            icon: History,
            countLabel: total === 1 ? 'event' : 'events',
          };

  const tabCountFor = (id: BillingTab): number | null => {
    if (id === 'subscriptions' && subscriptions.data)
      return subscriptions.data.total;
    if (id === 'charges' && charges.data) return charges.data.total;
    if (id === 'activity' && activity.data) return activity.data.total;
    return null;
  };

  return (
    <div className="animate-fade-in-up space-y-4">
      <Tabs
        value={tab}
        onValueChange={(nextTab) =>
          update(
            {
              tab: nextTab,
              status: null,
              sortBy: null,
              sortOrder: null,
              page: null,
              inspect: null,
              panel: null,
            },
            true,
          )
        }
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList aria-label="Billing sections">
            {TABS.map((item) => {
              const count = tabCountFor(item.id);
              return (
                <TabsTrigger key={item.id} value={item.id}>
                  {item.label}
                  {count !== null ? ` (${count.toLocaleString()})` : ''}
                </TabsTrigger>
              );
            })}
          </TabsList>

          <div className="flex items-center gap-2">
            <FilterSelect
              label="Gateway environment"
              value={environment}
              onChange={(value) =>
                update(
                  {
                    mode: value === 'sandbox' ? 'test' : null,
                    inspect: null,
                    panel: null,
                  },
                  true,
                )
              }
              options={[
                ['production', 'Live mode'],
                ['sandbox', 'Test mode'],
              ]}
            />
            {tab === 'charges' && (
              <Button
                variant="outline"
                size="sm"
                disabled={exporting}
                onClick={exportCharges}
              >
                <Download className="size-4" aria-hidden />
                {exporting ? 'Exporting…' : 'Export CSV'}
              </Button>
            )}
          </div>
        </div>

        <section className="space-y-3" aria-label={headerConfig.title}>
          <ManagementCardHeader
            title={headerConfig.title}
            subtitle={headerConfig.subtitle}
            icon={headerConfig.icon}
            count={total}
            countLabel={headerConfig.countLabel}
            isLoading={active.isLoading}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-full min-w-52 sm:w-64">
                <InputGroup
                  uiSize="sm"
                  className="border-border/80 bg-card hover:border-foreground/25 focus-within:border-ring focus-within:ring-ring/15 dark:bg-card w-full min-w-0 transition-colors focus-within:ring-2"
                >
                  <InputGroupAddon>
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput
                    aria-label="Search billing records"
                    value={search}
                    onChange={(event) =>
                      update({ search: event.target.value || null }, true)
                    }
                    placeholder={
                      tab === 'subscriptions'
                        ? 'Search organisation or ID…'
                        : tab === 'charges'
                          ? 'Search invoice, org, or coupon…'
                          : 'Search org, invoice, or event…'
                    }
                    autoComplete="off"
                  />
                  {search && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        aria-label="Clear search"
                        onClick={() => update({ search: null }, true)}
                      >
                        <X className="size-3.5" aria-hidden />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>
              </div>

              {tab !== 'activity' && (
                <FilterSelect
                  label="Status"
                  value={status}
                  onChange={(value) =>
                    update({ status: value === 'all' ? null : value }, true)
                  }
                  options={
                    tab === 'subscriptions'
                      ? SUBSCRIPTION_STATUSES
                      : CHARGE_STATUSES
                  }
                />
              )}

              {tab === 'activity' && (
                <FilterSelect
                  label="Event type"
                  value={eventType}
                  onChange={(value) =>
                    update({ eventType: value === 'all' ? null : value }, true)
                  }
                  options={ACTIVITY_EVENT_FILTER_OPTIONS.map((opt) => [
                    opt.value,
                    opt.label,
                  ])}
                />
              )}

              <FilterSelect
                label="Gateway"
                value={gateway}
                onChange={(value) =>
                  update({ gateway: value === 'all' ? null : value }, true)
                }
                options={[
                  ['all', 'All gateways'],
                  ['stripe', 'Stripe'],
                  ['razorpay', 'Razorpay'],
                ]}
              />

              {tab === 'subscriptions' && (
                <>
                  <FilterSelect
                    label="Subscription origin"
                    value={subscriptionOrigin}
                    onChange={(value) =>
                      update(
                        {
                          subscriptionOrigin: value === 'all' ? null : value,
                        },
                        true,
                      )
                    }
                    options={[
                      ['all', 'All origins'],
                      ['marketplace', 'HubSpot Marketplace'],
                      ['self_serve', 'Self serve'],
                      ['manual_override', 'Manual override'],
                    ]}
                  />
                  <FilterSelect
                    label="Plan"
                    value={planId}
                    onChange={(value) =>
                      update({ planId: value === 'all' ? null : value }, true)
                    }
                    options={[
                      ['all', 'All plans'],
                      ...(plans.data ?? []).map(
                        (plan) => [plan.id, plan.name] as const,
                      ),
                    ]}
                  />
                  <FilterSelect
                    label="Billing interval"
                    value={interval}
                    onChange={(value) =>
                      update({ interval: value === 'all' ? null : value }, true)
                    }
                    options={[
                      ['all', 'All intervals'],
                      ['month', 'Monthly'],
                      ['year', 'Yearly'],
                    ]}
                  />
                </>
              )}

              {tab === 'activity' && (
                <FilterSelect
                  label="Actor or origin"
                  value={origin}
                  onChange={(value) =>
                    update({ origin: value === 'all' ? null : value }, true)
                  }
                  options={[
                    ['all', 'All origins'],
                    ['admin', 'Super Admin'],
                    ['gateway', 'Gateway'],
                    ['system', 'System'],
                  ]}
                />
              )}

              {tab !== 'subscriptions' && (
                <DateRangePicker
                  value={{ from: fromDate, to: toDate }}
                  onChange={(range) =>
                    update(
                      {
                        from: range.from || null,
                        to: range.to || null,
                      },
                      true,
                    )
                  }
                  placeholder="Date range"
                  className="w-56"
                />
              )}

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={clearFilters}
                  aria-label="Clear filters"
                  title="Clear filters"
                  className="text-muted-foreground hover:text-foreground shrink-0 rounded-xl"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              )}
            </div>
          </ManagementCardHeader>

          {active.isLoading ? (
            <SkeletonList count={6} />
          ) : active.isError ? (
            <ErrorState
              title="Billing records unavailable"
              description="Try loading the list again."
              onRetry={() => active.refetch()}
            />
          ) : total === 0 ? (
            <Card className="py-4">
              <EmptyState
                icon={headerConfig.icon}
                title="No billing records found"
                description={
                  environment === 'sandbox'
                    ? 'No Test mode records match these filters.'
                    : 'No Live mode records match these filters.'
                }
                action={
                  hasActiveFilters
                    ? {
                        label: 'Clear filters',
                        onClick: clearFilters,
                        icon: X,
                      }
                    : null
                }
              />
            </Card>
          ) : (
            <Card className="overflow-hidden py-0">
              {tab === 'subscriptions' && (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <SortableTableHead
                          active={subSortBy === 'name'}
                          direction={subSortOrder}
                          onClick={() => toggleSubSort('name')}
                        >
                          Organisation
                        </SortableTableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Gateway</TableHead>
                        <TableHead>Renews / ends</TableHead>
                        <SortableTableHead
                          active={subSortBy === 'createdAt'}
                          direction={subSortOrder}
                          onClick={() => toggleSubSort('createdAt')}
                        >
                          Date created
                        </SortableTableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subscriptions.data?.data.map((row) => (
                        <TableRow
                          key={row.organisationId}
                          className="hover:bg-muted/30 cursor-pointer transition-colors"
                          tabIndex={0}
                          onClick={() => openSubscription(row)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') openSubscription(row);
                          }}
                        >
                          <TableCell className="py-2.5">
                            <div className="flex min-w-0 items-center gap-3">
                              <Avatar className="size-8 shrink-0">
                                <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                                  {(row.organisationName || '?')
                                    .charAt(0)
                                    .toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="truncate font-medium">
                                  {row.organisationName}
                                </p>
                                <p className="text-muted-foreground truncate text-xs">
                                  {row.ownerEmail}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="py-2.5 whitespace-nowrap">
                            {row.planName ?? '—'}
                            {row.interval ? ` · ${row.interval}` : ''}
                          </TableCell>
                          <TableCell className="py-2.5">
                            <BillingStatusPill
                              value={
                                row.paymentHoldActive
                                  ? 'payment_hold'
                                  : row.cancelAtPeriodEnd
                                    ? 'pending_cancel'
                                    : row.status
                              }
                            />
                          </TableCell>
                          <TableCell className="py-2.5 capitalize">
                            {row.gateway ?? 'Manual'}
                          </TableCell>
                          <TableCell className="py-2.5 whitespace-nowrap">
                            {formatBillingDate(
                              row.pendingPlanChangeAt ??
                                row.trialEndsAt ??
                                row.currentPeriodEnd,
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground py-2.5 whitespace-nowrap">
                            {formatBillingDate(row.createdAt ?? null)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {tab === 'charges' && (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invoice / order</TableHead>
                        <TableHead>Organisation</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Gateway</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Total</TableHead>
                        <SortableTableHead
                          active
                          direction={chargeSortOrder}
                          onClick={toggleChargeSort}
                        >
                          Date
                        </SortableTableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {charges.data?.data.map((row) => (
                        <TableRow
                          key={row.id}
                          className="hover:bg-muted/30 cursor-pointer transition-colors"
                          tabIndex={0}
                          onClick={() => openCharge(row)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') openCharge(row);
                          }}
                        >
                          <TableCell className="py-2.5 font-mono text-xs font-medium whitespace-nowrap">
                            {row.stripeInvoiceId ??
                              row.razorpayInvoiceId ??
                              row.id}
                          </TableCell>
                          <TableCell className="py-2.5 font-medium whitespace-nowrap">
                            {row.organisationName}
                          </TableCell>
                          <TableCell className="py-2.5 whitespace-nowrap">
                            {row.planName ?? '—'}
                          </TableCell>
                          <TableCell className="py-2.5 capitalize">
                            {row.gateway}
                          </TableCell>
                          <TableCell className="py-2.5">
                            <BillingStatusPill value={row.status} />
                          </TableCell>
                          <TableCell className="py-2.5 font-medium whitespace-nowrap tabular-nums">
                            {formatBillingMoney(row.totalAmount, row.currency)}
                          </TableCell>
                          <TableCell className="text-muted-foreground py-2.5 whitespace-nowrap">
                            {formatBillingDate(row.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {tab === 'activity' && (
                <SuperAdminActivityTimeline rows={activity.data?.data ?? []} />
              )}
            </Card>
          )}
        </section>
      </Tabs>

      {totalPages > 1 && (
        <PaginationBar
          page={pageNumber}
          totalPages={totalPages}
          total={total}
          pageSize={20}
          onPageChange={(value) => update({ page: String(value) })}
        />
      )}

      <BillingInspectorDrawer
        key={inspect ?? 'closed'}
        inspect={inspect}
        panel={panel}
        environment={environment}
        onClose={() => update({ inspect: null, panel: null })}
        onPanel={(value) =>
          update({ panel: value === 'overview' ? null : value })
        }
      />
    </div>
  );
}
