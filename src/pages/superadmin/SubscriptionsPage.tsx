import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  ArrowUpRight,
  Download,
  List,
  ReceiptText,
  RotateCcw,
  Search,
  Timeline,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
  superAdminBillingOperationsApi as api,
  type BillingEnvironment,
  type BillingListParams,
  type BillingTab,
  type GlobalBillingActivityRow,
  type GlobalChargeRow,
  type GlobalSubscriptionRow,
} from '@/api/superAdminBillingOperations';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import PageHeader from '@/components/shared/PageHeader';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import LifecycleConfirmDialog from './lifecycle/LifecycleConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { showToast } from '@/lib/toast';

const tabs: Array<{ id: BillingTab; label: string }> = [
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'charges', label: 'Charges & Invoices' },
  { id: 'activity', label: 'Activity Logs' },
];

const subscriptionStatuses = [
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

const chargeStatuses = [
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

function money(amount: number | null, currency: string | null) {
  if (amount === null || !currency) return '—';
  try {
    const formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    });
    const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
    return formatter.format(amount / 10 ** decimals);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

function date(value: string | null) {
  return value ? format(new Date(value), 'MMM d, yyyy') : '—';
}

function eventLabel(value: string) {
  return value
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function activityByDay(rows: GlobalBillingActivityRow[]) {
  const days = new Map<string, GlobalBillingActivityRow[]>();
  for (const row of rows) {
    const day = format(new Date(row.createdAt), 'EEEE, MMM d, yyyy');
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  return [...days.entries()];
}

function Status({ value }: { value: string | null }) {
  const label = value ? eventLabel(value) : 'Manual override';
  const tone =
    value === 'active' || value === 'paid'
      ? 'bg-success/10 text-foreground before:bg-success'
      : value === 'failed' || value === 'unpaid' || value === 'canceled'
        ? 'bg-destructive/10 text-foreground before:bg-destructive'
        : 'bg-warning/10 text-foreground before:bg-warning';
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium before:size-1.5 before:rounded-full ${tone}`}
    >
      {label}
    </span>
  );
}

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
      <SelectTrigger className="min-w-36" aria-label={label}>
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

function Inspector({
  inspect,
  panel,
  environment,
  onClose,
  onPanel,
}: {
  inspect: string | null;
  panel: 'overview' | 'charges' | 'activity';
  environment: BillingEnvironment;
  onClose: () => void;
  onPanel: (panel: 'overview' | 'charges' | 'activity') => void;
}) {
  const [drawerPage, setDrawerPage] = useState(1);
  const [syncOpen, setSyncOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [chargeAction, setChargeAction] = useState<'retry' | 'refund' | null>(
    null,
  );
  const queryClient = useQueryClient();
  const [kind, id] = inspect?.split(':') ?? [];
  const subscription = useQuery({
    queryKey: ['billing-operations', 'subscription-detail', environment, id],
    queryFn: () => api.subscription(id, environment),
    enabled: !!id && kind === 'subscription',
  });
  const charge = useQuery({
    queryKey: ['billing-operations', 'charge-detail', environment, id],
    queryFn: () => api.charge(id, environment),
    enabled: !!id && kind === 'charge',
  });
  const organisationId =
    subscription.data?.organisation.id ?? charge.data?.organisationId;
  const subscriptionId =
    subscription.data?.subscription?.id ?? charge.data?.subscriptionId;
  const scopedParams: BillingListParams = {
    environment,
    subscriptionId,
    page: drawerPage,
    limit: 20,
  };
  const charges = useQuery({
    queryKey: [
      'billing-operations',
      'inspector-charges',
      environment,
      subscriptionId,
      drawerPage,
    ],
    queryFn: () => api.charges(scopedParams),
    enabled: !!subscriptionId && panel === 'charges',
  });
  const activity = useQuery({
    queryKey: [
      'billing-operations',
      'inspector-activity',
      environment,
      subscriptionId,
      drawerPage,
    ],
    queryFn: () => api.activity(scopedParams),
    enabled: !!subscriptionId && panel === 'activity',
  });
  const loading =
    kind === 'subscription' ? subscription.isLoading : charge.isLoading;
  const failed =
    kind === 'subscription' ? subscription.isError : charge.isError;
  const name =
    subscription.data?.organisation.name ??
    charge.data?.organisationName ??
    'Billing record';
  const sync = useMutation({
    mutationFn: (reason: string) =>
      api.syncGateway(organisationId!, environment, reason),
    onSuccess: () => {
      setSyncOpen(false);
      showToast.success('Gateway state synchronized.');
      void queryClient.invalidateQueries({ queryKey: ['billing-operations'] });
    },
  });
  const paymentHold = useMutation({
    mutationFn: ({ reason, hold }: { reason: string; hold: boolean }) =>
      api.setPaymentHold(organisationId!, environment, reason, hold),
    onSuccess: (result) => {
      setHoldOpen(false);
      showToast.success(
        result.paymentHoldActive
          ? 'Payment hold imposed.'
          : 'Payment hold cleared.',
      );
      void queryClient.invalidateQueries({ queryKey: ['billing-operations'] });
    },
  });
  const retry = useMutation({
    mutationFn: (reason: string) =>
      api.retryCharge(organisationId!, charge.data!.id, environment, reason),
    onSuccess: () => {
      setChargeAction(null);
      showToast.success('Charge retry requested.');
      void queryClient.invalidateQueries({ queryKey: ['billing-operations'] });
    },
  });
  const refund = useMutation({
    mutationFn: (reason: string) =>
      api.refundCharge(organisationId!, charge.data!.id, environment, reason),
    onSuccess: () => {
      setChargeAction(null);
      showToast.success('Refund requested.');
      void queryClient.invalidateQueries({ queryKey: ['billing-operations'] });
    },
  });

  return (
    <>
      <Sheet
        open={!!inspect}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent
          className="w-full sm:max-w-[560px]"
          aria-describedby="billing-inspector-description"
        >
          <SheetHeader className="border-b pr-14">
            <SheetTitle>{name}</SheetTitle>
            <SheetDescription id="billing-inspector-description">
              {environment === 'production' ? 'Live' : 'Test'} billing record
            </SheetDescription>
          </SheetHeader>
          <nav
            className="flex gap-1 border-b px-4"
            aria-label="Inspector sections"
          >
            {(['overview', 'charges', 'activity'] as const).map((item) => (
              <Button
                key={item}
                size="sm"
                variant="ghost"
                aria-current={panel === item ? 'page' : undefined}
                className={
                  panel === item
                    ? 'border-primary rounded-none border-b-2'
                    : 'rounded-none'
                }
                onClick={() => {
                  setDrawerPage(1);
                  onPanel(item);
                }}
              >
                {item === 'activity' ? 'Activity Log' : eventLabel(item)}
              </Button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {loading ? (
              <SkeletonList />
            ) : failed ? (
              <ErrorState
                title="Billing record unavailable"
                description="Try opening this record again."
              />
            ) : null}
            {!loading &&
              !failed &&
              panel === 'overview' &&
              subscription.data && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Status</span>
                    <Status
                      value={
                        subscription.data.organisation.paymentHoldActive
                          ? 'payment_hold'
                          : (subscription.data.subscription?.status ?? null)
                      }
                    />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Plan</dt>
                      <dd className="font-medium">
                        {subscription.data.plan?.name ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Price</dt>
                      <dd className="font-medium">
                        {subscription.data.price
                          ? `${money(subscription.data.price.amount, subscription.data.price.currency)} / ${subscription.data.price.interval}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Gateway</dt>
                      <dd>
                        {subscription.data.subscription?.gateway ??
                          subscription.data.organisation.planAccessSource}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Origin</dt>
                      <dd>
                        {subscription.data.subscription?.source ??
                          subscription.data.organisation.planAccessSource}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Period ends</dt>
                      <dd>
                        {date(
                          subscription.data.subscription?.currentPeriodEnd ??
                            null,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Trial ends</dt>
                      <dd>
                        {date(
                          subscription.data.subscription?.trialEndsAt ?? null,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Pending change</dt>
                      <dd>
                        {date(
                          subscription.data.subscription?.pendingPlanChangeAt ??
                            null,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Cancellation</dt>
                      <dd>
                        {subscription.data.subscription?.cancelAtPeriodEnd
                          ? 'At period end'
                          : 'Not scheduled'}
                      </dd>
                    </div>
                  </dl>
                  <div className="bg-muted/50 rounded-xl p-4 text-sm">
                    <p className="font-medium">Workspace sync impact</p>
                    <p className="text-muted-foreground mt-1">
                      {subscription.data.organisation.paymentHoldActive ||
                      subscription.data.organisation.manualHoldReason
                        ? 'A billing or manual hold may pause scheduled syncs.'
                        : 'No billing hold is active.'}
                    </p>
                  </div>
                  <div className="text-muted-foreground space-y-2 text-xs">
                    <p>Owner: {subscription.data.organisation.ownerEmail}</p>
                    <p>
                      Subscription ID:{' '}
                      {subscription.data.subscription?.id ??
                        'Manual plan assignment'}
                    </p>
                    <p>
                      Provider ID:{' '}
                      {subscription.data.subscription?.stripeSubscriptionId ??
                        subscription.data.subscription
                          ?.razorpaySubscriptionId ??
                        '—'}
                    </p>
                  </div>
                </div>
              )}
            {!loading && !failed && panel === 'overview' && charge.data && (
              <div className="space-y-6 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <Status value={charge.data.status} />
                </div>
                <dl className="grid grid-cols-2 gap-5">
                  {[
                    [
                      'Subtotal',
                      money(charge.data.subtotal, charge.data.currency),
                    ],
                    [
                      'Discount',
                      money(charge.data.discountAmount, charge.data.currency),
                    ],
                    ['Tax', money(charge.data.taxAmount, charge.data.currency)],
                    [
                      'Total',
                      money(charge.data.totalAmount, charge.data.currency),
                    ],
                    [
                      'Paid',
                      money(charge.data.amountPaid, charge.data.currency),
                    ],
                    [
                      'Refunded',
                      money(charge.data.refundedAmount, charge.data.currency),
                    ],
                    [
                      'Net collected',
                      money(charge.data.netCollected, charge.data.currency),
                    ],
                    ['Coupon', charge.data.couponCode ?? '—'],
                    [
                      'Period',
                      `${date(charge.data.periodStart)} – ${date(charge.data.periodEnd)}`,
                    ],
                    [
                      'Card',
                      charge.data.cardLast4
                        ? `${charge.data.cardBrand ?? 'Card'} •••• ${charge.data.cardLast4}`
                        : '—',
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="text-muted-foreground space-y-1 text-xs">
                  <p>Invoice: {charge.data.invoiceNumber ?? charge.data.id}</p>
                  <p>
                    Payment reference:{' '}
                    {charge.data.stripePaymentIntentId ??
                      charge.data.razorpayPaymentId ??
                      '—'}
                  </p>
                </div>
                {charge.data.hostedInvoiceUrl && (
                  <a
                    className="text-primary inline-flex items-center gap-1 hover:underline"
                    href={charge.data.hostedInvoiceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open hosted invoice <ArrowUpRight className="size-4" />
                  </a>
                )}
                {charge.data.attempts.length > 0 && (
                  <div>
                    <h3 className="font-semibold">Payment attempts</h3>
                    <div className="mt-2 space-y-3">
                      {charge.data.attempts.map((attempt) => (
                        <div key={attempt.id} className="rounded-lg border p-3">
                          <span>
                            {eventLabel(attempt.status)} ·{' '}
                            {money(attempt.amount, attempt.currency)}
                          </span>
                          <p className="text-muted-foreground">
                            {date(attempt.occurredAt)}
                            {attempt.reason ? ` · ${attempt.reason}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {!loading &&
              !failed &&
              panel === 'charges' &&
              (charges.isLoading ? (
                <SkeletonList />
              ) : charges.isError ? (
                <ErrorState
                  title="Charges unavailable"
                  description="Try again shortly."
                />
              ) : charges.data?.data.length ? (
                <div className="space-y-2">
                  {charges.data.data.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
                    >
                      <div>
                        <p className="font-medium">
                          {row.stripeInvoiceId ??
                            row.razorpayInvoiceId ??
                            row.id}
                        </p>
                        <p className="text-muted-foreground">
                          {date(row.createdAt)} · {row.status}
                        </p>
                      </div>
                      <strong>{money(row.totalAmount, row.currency)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No charges for this subscription.
                </p>
              ))}
            {!loading &&
              !failed &&
              panel === 'activity' &&
              (activity.isLoading ? (
                <SkeletonList />
              ) : activity.isError ? (
                <ErrorState
                  title="Activity unavailable"
                  description="Try again shortly."
                />
              ) : activity.data?.data.length ? (
                <div className="space-y-5">
                  {activity.data.data.map((row) => (
                    <div
                      key={row.id}
                      className="border-border border-l-2 pl-4 text-sm"
                    >
                      <p className="font-medium">{eventLabel(row.eventType)}</p>
                      <p className="text-muted-foreground">
                        {date(row.createdAt)} · {row.oldStatus ?? 'none'} →{' '}
                        {row.newStatus ?? '—'}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No activity for this subscription.
                </p>
              ))}
            {!loading && !failed && !subscriptionId && panel !== 'overview' && (
              <p className="text-muted-foreground text-sm">
                This manual assignment has no provider subscription history.
              </p>
            )}
            {!loading &&
              !failed &&
              panel === 'charges' &&
              !!charges.data?.total && (
                <PaginationBar
                  page={drawerPage}
                  totalPages={Math.ceil(charges.data.total / 20)}
                  total={charges.data.total}
                  pageSize={20}
                  onPageChange={setDrawerPage}
                  className="mt-6"
                />
              )}
            {!loading &&
              !failed &&
              panel === 'activity' &&
              !!activity.data?.total && (
                <PaginationBar
                  page={drawerPage}
                  totalPages={Math.ceil(activity.data.total / 20)}
                  total={activity.data.total}
                  pageSize={20}
                  onPageChange={setDrawerPage}
                  className="mt-6"
                />
              )}
          </div>
          <SheetFooter className="border-t">
            {environment === 'production' &&
              subscription.data?.isCurrentSubscription && (
                <Button
                  variant="outline"
                  disabled={paymentHold.isPending}
                  onClick={() => setHoldOpen(true)}
                >
                  {subscription.data.organisation.paymentHoldActive ||
                  subscription.data.organisation.manualHoldReason
                    ? 'Clear payment hold'
                    : 'Impose payment hold'}
                </Button>
              )}
            {charge.data?.gateway === 'stripe' &&
              ['failed', 'open'].includes(charge.data.status) && (
                <Button
                  variant="outline"
                  disabled={retry.isPending}
                  onClick={() => setChargeAction('retry')}
                >
                  Retry charge
                </Button>
              )}
            {charge.data?.gateway === 'razorpay' &&
              ['paid', 'partially_refunded'].includes(charge.data.status) && (
                <Button
                  variant="outline"
                  disabled={refund.isPending}
                  onClick={() => setChargeAction('refund')}
                >
                  Refund remaining amount
                </Button>
              )}
            {organisationId &&
              subscriptionId &&
              (subscription.data?.isCurrentSubscription ||
                charge.data?.isCurrentSubscription) && (
                <Button
                  variant="outline"
                  disabled={sync.isPending}
                  onClick={() => setSyncOpen(true)}
                >
                  <RotateCcw className="size-4" /> Sync Gateway
                </Button>
              )}
            {organisationId && (
              <Button asChild>
                <Link
                  to={`/super-admin/organisations/${organisationId}/billing`}
                >
                  Manage organisation billing{' '}
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <LifecycleConfirmDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        title="Sync Gateway"
        description={`Recheck ${name}'s ${environment === 'production' ? 'Live' : 'Test'} provider subscription and invoices. This can change billing status and workspace sync access.`}
        actionLabel="Sync Gateway"
        tone="warning"
        organisationName={name}
        requiresNameConfirm
        minReasonLength={8}
        reasonPlaceholder="Why is this gateway sync needed?"
        isSubmitting={sync.isPending}
        errorMessage={
          sync.isError
            ? 'Gateway synchronization failed. Check the selected account and try again.'
            : null
        }
        onSubmit={({ reason }) => sync.mutate(reason)}
      />
      <LifecycleConfirmDialog
        open={holdOpen}
        onOpenChange={setHoldOpen}
        title={
          subscription.data?.organisation.paymentHoldActive ||
          subscription.data?.organisation.manualHoldReason
            ? 'Clear payment hold'
            : 'Impose payment hold'
        }
        description={
          subscription.data?.organisation.paymentHoldActive ||
          subscription.data?.organisation.manualHoldReason
            ? `Lift the payment hold for ${name}. Billing access and scheduled syncs can resume if no separate operational hold remains.`
            : `Pause scheduled sync access for ${name} with a manual payment hold. Existing running syncs are not stopped.`
        }
        actionLabel={
          subscription.data?.organisation.paymentHoldActive ||
          subscription.data?.organisation.manualHoldReason
            ? 'Clear payment hold'
            : 'Impose payment hold'
        }
        tone="warning"
        organisationName={name}
        requiresNameConfirm
        minReasonLength={10}
        reasonPlaceholder="Why is this payment hold changing?"
        isSubmitting={paymentHold.isPending}
        errorMessage={
          paymentHold.isError
            ? 'Payment hold action failed. Check the current billing state and try again.'
            : null
        }
        onSubmit={({ reason }) =>
          paymentHold.mutate({
            reason,
            hold: !(
              subscription.data?.organisation.paymentHoldActive ||
              subscription.data?.organisation.manualHoldReason
            ),
          })
        }
      />
      <LifecycleConfirmDialog
        open={chargeAction === 'retry'}
        onOpenChange={(open) => setChargeAction(open ? 'retry' : null)}
        title="Retry charge"
        description={`Retry this failed Stripe invoice for ${name}. This may charge the customer's saved payment method.`}
        actionLabel="Retry charge"
        tone="warning"
        organisationName={name}
        requiresNameConfirm
        minReasonLength={8}
        reasonPlaceholder="Why is this charge being retried?"
        isSubmitting={retry.isPending}
        errorMessage={
          retry.isError
            ? 'Charge retry failed. Check the invoice and try again.'
            : null
        }
        onSubmit={({ reason }) => retry.mutate(reason)}
      />
      <LifecycleConfirmDialog
        open={chargeAction === 'refund'}
        onOpenChange={(open) => setChargeAction(open ? 'refund' : null)}
        title="Refund remaining amount"
        description={`Refund the remaining paid amount of this Razorpay charge for ${name}. This action cannot be undone.`}
        actionLabel="Issue refund"
        tone="danger"
        organisationName={name}
        requiresNameConfirm
        minReasonLength={8}
        reasonPlaceholder="Why is this payment being refunded?"
        isSubmitting={refund.isPending}
        errorMessage={
          refund.isError
            ? 'Refund failed. Check the payment and try again.'
            : null
        }
        onSubmit={({ reason }) => refund.mutate(reason)}
      />
    </>
  );
}

export default function SubscriptionsPage() {
  const [exporting, setExporting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab =
    tabs.find(({ id }) => id === searchParams.get('tab'))?.id ??
    'subscriptions';
  const environment: BillingEnvironment =
    searchParams.get('mode') === 'test' ? 'sandbox' : 'production';
  const search = searchParams.get('search') ?? '';
  const status = searchParams.get('status') ?? 'all';
  const gateway = searchParams.get('gateway') ?? 'all';
  const pageNumber = Math.max(1, Number(searchParams.get('page')) || 1);
  const inspect = searchParams.get('inspect');
  const panel =
    searchParams.get('panel') === 'charges'
      ? 'charges'
      : searchParams.get('panel') === 'activity'
        ? 'activity'
        : 'overview';
  const view = searchParams.get('view') === 'table' ? 'table' : 'timeline';
  const paymentsOnly = searchParams.get('payments') === 'true';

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

  const params: BillingListParams = useMemo(
    () => ({
      environment,
      page: pageNumber,
      limit: 20,
      search: search || undefined,
      status: tab === 'activity' || status === 'all' ? undefined : status,
      gateway:
        gateway === 'stripe' || gateway === 'razorpay' ? gateway : undefined,
      currency:
        tab === 'charges'
          ? (searchParams.get('currency') ?? undefined)
          : undefined,
      paymentsOnly: tab === 'activity' ? paymentsOnly : undefined,
      from: searchParams.get('from')
        ? `${searchParams.get('from')}T00:00:00.000Z`
        : undefined,
      to: searchParams.get('to')
        ? `${searchParams.get('to')}T23:59:59.999Z`
        : undefined,
      planId:
        tab === 'subscriptions'
          ? (searchParams.get('planId') ?? undefined)
          : undefined,
      subscriptionOrigin:
        tab === 'subscriptions'
          ? ((searchParams.get(
              'subscriptionOrigin',
            ) as BillingListParams['subscriptionOrigin']) ?? undefined)
          : undefined,
      interval:
        tab === 'subscriptions'
          ? ((searchParams.get('interval') as BillingListParams['interval']) ??
            undefined)
          : undefined,
      milestone:
        tab === 'subscriptions'
          ? ((searchParams.get(
              'milestone',
            ) as BillingListParams['milestone']) ?? undefined)
          : undefined,
      eventType:
        tab === 'activity'
          ? (searchParams.get('eventType') ?? undefined)
          : undefined,
      category:
        tab === 'activity'
          ? ((searchParams.get('category') as BillingListParams['category']) ??
            undefined)
          : undefined,
      origin:
        tab === 'activity'
          ? ((searchParams.get('origin') as BillingListParams['origin']) ??
            undefined)
          : undefined,
    }),
    [
      environment,
      pageNumber,
      search,
      status,
      gateway,
      tab,
      paymentsOnly,
      searchParams,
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
  const currencies = useQuery({
    queryKey: ['billing-operations', 'currency-options', environment],
    queryFn: () => api.currencyOptions(environment),
    enabled: tab === 'charges',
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
  const openSubscription = (row: GlobalSubscriptionRow) =>
    update({
      inspect: `subscription:${row.organisationId}`,
      panel: 'overview',
    });
  const openCharge = (row: GlobalChargeRow) =>
    update({ inspect: `charge:${row.id}`, panel: 'overview' });
  const openActivity = (row: GlobalBillingActivityRow) =>
    update({
      inspect: `subscription:${row.organisationId}`,
      panel: 'activity',
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Manage workspace subscriptions, charges, and lifecycle activity across all organisations."
        showAccountContextAlert={false}
        actions={
          <div className="flex items-center gap-2">
            <FilterSelect
              label="Gateway environment"
              value={environment}
              onChange={(value) =>
                update(
                  { mode: value === 'sandbox' ? 'test' : null, inspect: null },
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
                disabled={exporting}
                onClick={exportCharges}
              >
                <Download className="size-4" />{' '}
                {exporting ? 'Exporting…' : 'Export CSV'}
              </Button>
            )}
          </div>
        }
      />
      <div className="border-b">
        <nav className="flex flex-wrap gap-5" aria-label="Billing sections">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`border-b-2 pb-3 text-sm font-medium ${tab === item.id ? 'border-primary text-foreground' : 'text-muted-foreground hover:text-foreground border-transparent'}`}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() =>
                update({
                  tab: item.id,
                  status: null,
                  page: null,
                  inspect: null,
                })
              }
            >
              {item.label}
              {tab === item.id && active.data
                ? ` (${active.data.total.toLocaleString()})`
                : ''}
            </button>
          ))}
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            aria-label="Search billing records"
            value={search}
            onChange={(event) => update({ search: event.target.value }, true)}
            placeholder={
              tab === 'subscriptions'
                ? 'Search organisation or subscription ID'
                : tab === 'charges'
                  ? 'Search invoice, organisation, or coupon'
                  : 'Search organisation or event'
            }
            className="pl-9"
          />
        </div>
        {tab !== 'activity' && (
          <FilterSelect
            label="Status"
            value={status}
            onChange={(value) =>
              update({ status: value === 'all' ? null : value }, true)
            }
            options={
              tab === 'subscriptions' ? subscriptionStatuses : chargeStatuses
            }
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
          <FilterSelect
            label="Subscription origin"
            value={searchParams.get('subscriptionOrigin') ?? 'all'}
            onChange={(value) =>
              update(
                { subscriptionOrigin: value === 'all' ? null : value },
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
        )}
        {tab === 'subscriptions' && (
          <FilterSelect
            label="Plan"
            value={searchParams.get('planId') ?? 'all'}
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
        )}
        {tab === 'charges' && (
          <FilterSelect
            label="Currency"
            value={searchParams.get('currency') ?? 'all'}
            onChange={(value) =>
              update({ currency: value === 'all' ? null : value }, true)
            }
            options={[
              ['all', 'All currencies'],
              ...(currencies.data ?? []).map(
                (currency) => [currency, currency.toUpperCase()] as const,
              ),
            ]}
          />
        )}
        {tab === 'subscriptions' && (
          <FilterSelect
            label="Billing interval"
            value={searchParams.get('interval') ?? 'all'}
            onChange={(value) =>
              update({ interval: value === 'all' ? null : value }, true)
            }
            options={[
              ['all', 'All intervals'],
              ['month', 'Monthly'],
              ['year', 'Yearly'],
            ]}
          />
        )}
        {tab === 'subscriptions' && (
          <FilterSelect
            label="Upcoming milestone"
            value={searchParams.get('milestone') ?? 'all'}
            onChange={(value) =>
              update({ milestone: value === 'all' ? null : value }, true)
            }
            options={[
              ['all', 'All milestones'],
              ['trial_ending', 'Trials ending soon'],
              ['renewing', 'Renewing soon'],
              ['pending_change', 'Scheduled changes'],
            ]}
          />
        )}
        {tab !== 'subscriptions' && (
          <>
            <Input
              type="date"
              aria-label="From date"
              className="w-38"
              value={searchParams.get('from') ?? ''}
              onChange={(event) =>
                update({ from: event.target.value || null }, true)
              }
            />
            <Input
              type="date"
              aria-label="To date"
              className="w-38"
              value={searchParams.get('to') ?? ''}
              onChange={(event) =>
                update({ to: event.target.value || null }, true)
              }
            />
          </>
        )}
        {tab === 'activity' && (
          <Button
            variant={paymentsOnly ? 'secondary' : 'outline'}
            onClick={() =>
              update({ payments: paymentsOnly ? null : 'true' }, true)
            }
          >
            Payments only
          </Button>
        )}
        {tab === 'activity' && (
          <FilterSelect
            label="Event category"
            value={searchParams.get('category') ?? 'all'}
            onChange={(value) =>
              update({ category: value === 'all' ? null : value }, true)
            }
            options={[
              ['all', 'All events'],
              ['payments', 'Payments'],
              ['refunds', 'Refunds'],
              ['lifecycle', 'Lifecycle'],
              ['admin', 'Admin actions'],
              ['holds', 'Holds'],
            ]}
          />
        )}
        {tab === 'activity' && (
          <FilterSelect
            label="Actor or origin"
            value={searchParams.get('origin') ?? 'all'}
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
        {tab === 'activity' && (
          <div className="flex rounded-lg border">
            <Button
              size="icon-sm"
              variant={view === 'timeline' ? 'secondary' : 'ghost'}
              aria-label="Timeline view"
              onClick={() => update({ view: null })}
            >
              <Timeline className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant={view === 'table' ? 'secondary' : 'ghost'}
              aria-label="Table view"
              onClick={() => update({ view: 'table' })}
            >
              <List className="size-4" />
            </Button>
          </div>
        )}
      </div>
      {active.isLoading ? (
        <SkeletonList />
      ) : active.isError ? (
        <ErrorState
          title="Billing records unavailable"
          description="Try loading the list again."
        />
      ) : total === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No billing records found"
          description={
            environment === 'sandbox'
              ? 'No Test records match these filters.'
              : 'No Live records match these filters.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border">
          {tab === 'subscriptions' && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Organisation</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Renews / ends</TableHead>
                  <TableHead className="sr-only">Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subscriptions.data?.data.map((row) => (
                  <TableRow
                    key={row.organisationId}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => openSubscription(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') openSubscription(row);
                    }}
                  >
                    <TableCell className="font-medium whitespace-nowrap">
                      {row.organisationName}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {row.planName ?? '—'}
                      {row.interval ? ` · ${row.interval}` : ''}
                    </TableCell>
                    <TableCell>
                      <Status
                        value={
                          row.paymentHoldActive
                            ? 'payment_hold'
                            : row.cancelAtPeriodEnd
                              ? 'pending_cancel'
                              : row.status
                        }
                      />
                    </TableCell>
                    <TableCell>{row.gateway ?? 'Manual'}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {date(
                        row.pendingPlanChangeAt ??
                          row.trialEndsAt ??
                          row.currentPeriodEnd,
                      )}
                    </TableCell>
                    <TableCell>
                      <ArrowUpRight className="text-muted-foreground size-4" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {tab === 'charges' && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice / order</TableHead>
                  <TableHead>Organisation</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {charges.data?.data.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => openCharge(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') openCharge(row);
                    }}
                  >
                    <TableCell className="font-medium whitespace-nowrap">
                      {row.stripeInvoiceId ?? row.razorpayInvoiceId ?? row.id}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {row.organisationName}
                    </TableCell>
                    <TableCell>{row.planName ?? '—'}</TableCell>
                    <TableCell>{row.gateway}</TableCell>
                    <TableCell>
                      <Status value={row.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {money(row.totalAmount, row.currency)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {date(row.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {tab === 'activity' && view === 'table' && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Organisation</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Transition</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Actor / source</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activity.data?.data.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => openActivity(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') openActivity(row);
                    }}
                  >
                    <TableCell className="whitespace-nowrap">
                      {date(row.createdAt)}
                    </TableCell>
                    <TableCell>{row.organisationName}</TableCell>
                    <TableCell>{eventLabel(row.eventType)}</TableCell>
                    <TableCell>
                      {row.oldStatus ?? 'none'} → {row.newStatus ?? '—'}
                    </TableCell>
                    <TableCell>{money(row.amount, row.currency)}</TableCell>
                    <TableCell>{row.gateway}</TableCell>
                    <TableCell>
                      {row.actorEmail ?? eventLabel(row.origin)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {tab === 'activity' && view === 'timeline' && (
            <div>
              {activityByDay(activity.data?.data ?? []).map(([day, rows]) => (
                <section key={day}>
                  <h2 className="bg-muted/40 text-muted-foreground px-5 py-2 text-xs font-semibold tracking-wide uppercase">
                    {day}
                  </h2>
                  <div className="divide-y">
                    {rows.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        className="hover:bg-muted/50 flex w-full items-center gap-4 px-5 py-4 text-left"
                        onClick={() => openActivity(row)}
                      >
                        <span className="text-muted-foreground w-24 shrink-0 text-xs">
                          {format(new Date(row.createdAt), 'MMM d, HH:mm')}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">
                            {row.organisationName} · {eventLabel(row.eventType)}
                          </span>
                          <span className="text-muted-foreground block text-xs">
                            {row.oldStatus ?? 'none'} → {row.newStatus ?? '—'} ·{' '}
                            {row.actorEmail ?? eventLabel(row.origin)} ·{' '}
                            {row.gateway}
                          </span>
                        </span>
                        <span className="text-sm">
                          {money(row.amount, row.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
      <PaginationBar
        page={pageNumber}
        totalPages={Math.ceil(total / 20)}
        total={total}
        pageSize={20}
        onPageChange={(value) => update({ page: String(value) })}
      />
      <Inspector
        key={inspect}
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
