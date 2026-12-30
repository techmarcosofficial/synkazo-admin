import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  ReceiptText,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  BillingStatusPill,
  formatBillingDate,
  formatBillingDateTime,
  formatBillingMoney,
  getBillingDotTone,
  getFriendlyEventLabel,
} from './billingLabels';

import {
  superAdminBillingOperationsApi as api,
  type BillingEnvironment,
  type BillingListParams,
} from '@/api/superAdminBillingOperations';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { showToast } from '@/lib/toast';
import {
  BillingTimeline,
  type BillingTimelineEntry,
} from '@/pages/organisation/billing/tabs/BillingTimeline';
import LifecycleConfirmDialog from '../lifecycle/LifecycleConfirmDialog';

function CopyableValue({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!value || !navigator?.clipboard) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="flex items-center justify-between gap-2 py-1 text-xs">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-foreground truncate font-mono">
          {value || '—'}
        </span>
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 shrink-0"
            aria-label={`Copy ${label}`}
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="text-success size-3" aria-hidden />
            ) : (
              <Copy className="text-muted-foreground size-3" aria-hidden />
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

function MetricField({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-foreground text-sm font-medium break-words [overflow-wrap:anywhere]">
        {value || '—'}
      </dd>
    </div>
  );
}

export interface BillingInspectorDrawerProps {
  inspect: string | null;
  panel: 'overview' | 'charges' | 'activity';
  environment: BillingEnvironment;
  onClose: () => void;
  onPanel: (panel: 'overview' | 'charges' | 'activity') => void;
}

export default function BillingInspectorDrawer({
  inspect,
  panel,
  environment,
  onClose,
  onPanel,
}: BillingInspectorDrawerProps) {
  const [drawerPage, setDrawerPage] = useState(1);
  const [syncOpen, setSyncOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [retryOpen, setRetryOpen] = useState(false);
  const queryClient = useQueryClient();

  const [kind, id] = inspect?.split(':') ?? [];
  const isSubscription = kind === 'subscription';
  const isCharge = kind === 'charge';

  const subscription = useQuery({
    queryKey: ['billing-operations', 'subscription-detail', environment, id],
    queryFn: () => api.subscription(id, environment),
    enabled: !!id && isSubscription,
  });

  const charge = useQuery({
    queryKey: ['billing-operations', 'charge-detail', environment, id],
    queryFn: () => api.charge(id, environment),
    enabled: !!id && isCharge,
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
    enabled: isSubscription && !!subscriptionId && panel === 'charges',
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
    enabled: isSubscription && !!subscriptionId && panel === 'activity',
  });

  const loading = isSubscription ? subscription.isLoading : charge.isLoading;
  const failed = isSubscription ? subscription.isError : charge.isError;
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
      setRetryOpen(false);
      showToast.success('Charge retry requested.');
      void queryClient.invalidateQueries({ queryKey: ['billing-operations'] });
    },
  });

  const chargesTotalPages = charges.data
    ? Math.max(1, Math.ceil(charges.data.total / 20))
    : 1;
  const activityTotalPages = activity.data
    ? Math.max(1, Math.ceil(activity.data.total / 20))
    : 1;

  const timelineItems: BillingTimelineEntry[] = (activity.data?.data ?? []).map(
    (row) => ({
      key: row.id,
      date: row.createdAt,
      title: getFriendlyEventLabel(row.eventType),
      description: row.reason ?? row.summary ?? null,
      amount:
        row.amount != null ? formatBillingMoney(row.amount, row.currency) : null,
      dotClassName: getBillingDotTone(row.newStatus ?? row.eventType),
      status: row.newStatus ?? undefined,
      paymentId: row.invoiceId ?? row.paymentReferenceId ?? undefined,
      oldStatus: row.oldStatus,
      newStatus: row.newStatus,
    }),
  );

  const hasHold = Boolean(
    subscription.data?.organisation.paymentHoldActive ||
      subscription.data?.organisation.manualHoldReason,
  );

  return (
    <>
      <Sheet
        open={!!inspect}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent
          className="w-full sm:max-w-[580px]"
          aria-describedby="billing-inspector-description"
        >
          <SheetHeader className="border-b pr-14 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="truncate">{name}</SheetTitle>
              <Badge variant="outline" className="text-[11px]">
                {environment === 'production' ? 'Live' : 'Test'}
              </Badge>
            </div>
            <SheetDescription id="billing-inspector-description">
              {isCharge
                ? 'Charge & invoice breakdown'
                : 'Subscription & billing overview'}
            </SheetDescription>
          </SheetHeader>

          {isSubscription && (
            <nav
              className="flex gap-5 border-b px-5"
              aria-label="Inspector sections"
            >
              {(['overview', 'charges', 'activity'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-current={panel === item ? 'page' : undefined}
                  className={
                    panel === item
                      ? 'border-primary text-foreground -mb-px cursor-pointer border-b-2 py-2.5 text-sm font-medium transition-colors'
                      : 'text-muted-foreground hover:text-foreground -mb-px cursor-pointer border-b-2 border-transparent py-2.5 text-sm font-medium transition-colors'
                  }
                  onClick={() => {
                    setDrawerPage(1);
                    onPanel(item);
                  }}
                >
                  {item === 'activity'
                    ? 'Activity Log'
                    : item === 'charges'
                      ? 'Charges'
                      : 'Overview'}
                </button>
              ))}
            </nav>
          )}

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
              isSubscription &&
              panel === 'overview' &&
              subscription.data && (
                <div className="space-y-5">
                  <div className="bg-card flex items-center justify-between rounded-xl border p-4">
                    <div>
                      <p className="text-muted-foreground text-xs">
                        Current status
                      </p>
                      <p className="mt-0.5 text-sm font-semibold">
                        {subscription.data.plan?.name ?? 'No active plan'}
                      </p>
                    </div>
                    <BillingStatusPill
                      value={
                        hasHold
                          ? 'payment_hold'
                          : subscription.data.subscription?.cancelAtPeriodEnd
                            ? 'pending_cancel'
                            : (subscription.data.subscription?.status ?? null)
                      }
                    />
                  </div>

                  <section className="space-y-3 rounded-xl border p-4">
                    <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                      Plan & Schedule
                    </h3>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
                      <MetricField
                        label="Plan"
                        value={subscription.data.plan?.name}
                      />
                      <MetricField
                        label="Price"
                        value={
                          subscription.data.price
                            ? `${formatBillingMoney(
                                subscription.data.price.amount,
                                subscription.data.price.currency,
                              )} / ${subscription.data.price.interval}`
                            : null
                        }
                      />
                      <MetricField
                        label="Gateway"
                        value={
                          subscription.data.subscription?.gateway ??
                          subscription.data.organisation.planAccessSource
                        }
                      />
                      <MetricField
                        label="Origin"
                        value={
                          subscription.data.subscription?.source ??
                          subscription.data.organisation.planAccessSource
                        }
                      />
                      <MetricField
                        label="Period ends"
                        value={formatBillingDate(
                          subscription.data.subscription?.currentPeriodEnd,
                        )}
                      />
                      <MetricField
                        label="Trial ends"
                        value={formatBillingDate(
                          subscription.data.subscription?.trialEndsAt,
                        )}
                      />
                      <MetricField
                        label="Pending plan change"
                        value={formatBillingDate(
                          subscription.data.subscription?.pendingPlanChangeAt,
                        )}
                      />
                      <MetricField
                        label="Cancellation"
                        value={
                          subscription.data.subscription?.cancelAtPeriodEnd
                            ? subscription.data.subscription.cancelScheduledBy === 'super_admin'
                              ? 'Scheduled at period end (by Super Admin)'
                              : subscription.data.subscription.cancelScheduledBy === 'customer'
                                ? 'Scheduled at period end (by customer)'
                                : 'Scheduled at period end'
                            : subscription.data.subscription?.canceledAt
                              ? `Cancelled ${formatBillingDate(subscription.data.subscription.canceledAt)}`
                              : 'Not scheduled'
                        }
                      />
                      {subscription.data.subscription?.cancelAtPeriodEnd &&
                      subscription.data.subscription.cancelScheduledReason ? (
                        <MetricField
                          label="Cancellation reason"
                          value={subscription.data.subscription.cancelScheduledReason}
                        />
                      ) : null}
                    </dl>
                  </section>

                  <section
                    className={`rounded-xl border p-4 text-sm ${
                      hasHold
                        ? 'border-destructive/40 bg-destructive/5'
                        : 'bg-muted/35'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {hasHold ? (
                        <ShieldAlert
                          className="text-destructive mt-0.5 size-4 shrink-0"
                          aria-hidden
                        />
                      ) : (
                        <ShieldCheck
                          className="text-success mt-0.5 size-4 shrink-0"
                          aria-hidden
                        />
                      )}
                      <div>
                        <p className="font-medium">Workspace sync status</p>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                          {hasHold
                            ? subscription.data.organisation.manualHoldReason ||
                              'A billing or manual payment hold may pause scheduled syncs.'
                            : 'No billing hold is active. Sync jobs are unaffected by billing.'}
                        </p>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-1.5 rounded-xl border p-4">
                    <h3 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
                      Identifiers & Owner
                    </h3>
                    <CopyableValue
                      label="Owner email"
                      value={subscription.data.organisation.ownerEmail}
                    />
                    <CopyableValue
                      label="Subscription ID"
                      value={
                        subscription.data.subscription?.id ??
                        'Manual plan assignment'
                      }
                    />
                    <CopyableValue
                      label="Provider ID"
                      value={
                        subscription.data.subscription?.stripeSubscriptionId ??
                        subscription.data.subscription?.razorpaySubscriptionId
                      }
                    />
                  </section>
                </div>
              )}

            {!loading && !failed && isCharge && charge.data && (
              <div className="space-y-5 text-sm">
                <div className="bg-card flex items-center justify-between gap-3 rounded-xl border p-4">
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-xs">
                      Invoice / order
                    </p>
                    <p className="mt-0.5 truncate font-mono text-sm font-semibold">
                      {charge.data.invoiceNumber ?? charge.data.id}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline" className="capitalize">
                      {charge.data.gateway}
                    </Badge>
                    <BillingStatusPill value={charge.data.status} />
                  </div>
                </div>

                <section className="space-y-3 rounded-xl border p-4">
                  <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                    Financial Breakdown
                  </h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
                    <MetricField
                      label="Subtotal"
                      value={formatBillingMoney(
                        charge.data.subtotal,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Discount"
                      value={formatBillingMoney(
                        charge.data.discountAmount,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Tax"
                      value={formatBillingMoney(
                        charge.data.taxAmount,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Total"
                      value={formatBillingMoney(
                        charge.data.totalAmount,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Paid"
                      value={formatBillingMoney(
                        charge.data.amountPaid,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Net collected"
                      value={formatBillingMoney(
                        charge.data.netCollected,
                        charge.data.currency,
                      )}
                    />
                    <MetricField
                      label="Coupon"
                      value={charge.data.couponCode ?? 'None'}
                    />
                    <MetricField
                      label="Card"
                      value={
                        charge.data.cardLast4
                          ? `${charge.data.cardBrand ?? 'Card'} •••• ${charge.data.cardLast4}`
                          : null
                      }
                    />
                  </dl>
                </section>

                <section className="space-y-3 rounded-xl border p-4">
                  <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                    Billing Window & References
                  </h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <MetricField
                      label="Billing period"
                      value={
                        charge.data.periodStart || charge.data.periodEnd
                          ? `${formatBillingDate(charge.data.periodStart)} – ${formatBillingDate(charge.data.periodEnd)}`
                          : null
                      }
                    />
                    <MetricField
                      label="Paid at"
                      value={formatBillingDateTime(charge.data.paidAt)}
                    />
                  </dl>
                  <div className="border-t pt-2">
                    <CopyableValue
                      label="Order ID"
                      value={charge.data.id}
                    />
                    <CopyableValue
                      label="Payment ref"
                      value={
                        charge.data.stripePaymentIntentId ??
                        charge.data.stripeChargeId ??
                        charge.data.razorpayPaymentId
                      }
                    />
                  </div>
                  {(charge.data.hostedInvoiceUrl || charge.data.receiptUrl) && (
                    <div className="flex flex-wrap gap-3 border-t pt-3">
                      {charge.data.hostedInvoiceUrl && (
                        <a
                          className="text-primary inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                          href={charge.data.hostedInvoiceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open hosted invoice
                          <ExternalLink className="size-3.5" aria-hidden />
                        </a>
                      )}
                      {charge.data.receiptUrl &&
                        charge.data.receiptUrl !==
                          charge.data.hostedInvoiceUrl && (
                          <a
                            className="text-primary inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                            href={charge.data.receiptUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open payment receipt
                            <ExternalLink className="size-3.5" aria-hidden />
                          </a>
                        )}
                    </div>
                  )}
                </section>

                {charge.data.attempts.length > 0 && (
                  <section className="space-y-2.5 rounded-xl border p-4">
                    <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                      Payment Attempts
                    </h3>
                    <div className="space-y-2">
                      {charge.data.attempts.map((attempt) => (
                        <div
                          key={attempt.id}
                          className="bg-muted/35 flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-medium">
                              {getFriendlyEventLabel(attempt.status)}
                              {attempt.attemptCount > 1
                                ? ` (Attempt #${attempt.attemptCount})`
                                : ''}
                            </p>
                            <p className="text-muted-foreground mt-0.5">
                              {formatBillingDateTime(attempt.occurredAt)}
                              {attempt.reason ? ` · ${attempt.reason}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold">
                            {formatBillingMoney(
                              attempt.amount,
                              attempt.currency,
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {!loading &&
              !failed &&
              isSubscription &&
              panel === 'charges' &&
              (charges.isLoading ? (
                <SkeletonList />
              ) : charges.isError ? (
                <ErrorState
                  title="Charges unavailable"
                  description="Try again shortly."
                />
              ) : charges.data?.data.length ? (
                <div className="space-y-2.5">
                  {charges.data.data.map((row) => {
                    const invoiceLink =
                      row.hostedInvoiceUrl ?? row.receiptUrl ?? null;
                    return (
                      <div
                        key={row.id}
                        className="bg-card flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-mono text-xs font-semibold">
                              {row.stripeInvoiceId ??
                                row.razorpayInvoiceId ??
                                row.id}
                            </p>
                            <BillingStatusPill value={row.status} />
                          </div>
                          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                            <span>{formatBillingDate(row.createdAt)}</span>
                            {invoiceLink && (
                              <a
                                href={invoiceLink}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
                              >
                                <ReceiptText className="size-3" aria-hidden />
                                View invoice
                                <ExternalLink className="size-3" aria-hidden />
                              </a>
                            )}
                          </div>
                        </div>
                        <strong className="shrink-0 font-semibold">
                          {formatBillingMoney(row.totalAmount, row.currency)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={ReceiptText}
                  title="No charges yet"
                  description="Invoices and payments for this subscription will appear here."
                />
              ))}

            {!loading &&
              !failed &&
              isSubscription &&
              panel === 'activity' &&
              (activity.isLoading ? (
                <SkeletonList />
              ) : activity.isError ? (
                <ErrorState
                  title="Activity unavailable"
                  description="Try again shortly."
                />
              ) : timelineItems.length > 0 ? (
                <BillingTimeline items={timelineItems} groupByDate />
              ) : (
                <EmptyState
                  icon={ReceiptText}
                  title="No activity yet"
                  description="Lifecycle and billing events for this subscription will appear here."
                />
              ))}

            {!loading &&
              !failed &&
              isSubscription &&
              !subscriptionId &&
              panel !== 'overview' && (
                <p className="text-muted-foreground text-sm">
                  This manual assignment has no provider subscription history.
                </p>
              )}

            {!loading &&
              !failed &&
              isSubscription &&
              panel === 'charges' &&
              chargesTotalPages > 1 &&
              !!charges.data && (
                <PaginationBar
                  page={drawerPage}
                  totalPages={chargesTotalPages}
                  total={charges.data.total}
                  pageSize={20}
                  onPageChange={setDrawerPage}
                  className="mt-6"
                />
              )}

            {!loading &&
              !failed &&
              isSubscription &&
              panel === 'activity' &&
              activityTotalPages > 1 &&
              !!activity.data && (
                <PaginationBar
                  page={drawerPage}
                  totalPages={activityTotalPages}
                  total={activity.data.total}
                  pageSize={20}
                  onPageChange={setDrawerPage}
                  className="mt-6"
                />
              )}
          </div>

          <SheetFooter className="border-t">
            {isSubscription &&
              environment === 'production' &&
              subscription.data?.isCurrentSubscription && (
                <Button
                  variant="outline"
                  disabled={paymentHold.isPending}
                  onClick={() => setHoldOpen(true)}
                >
                  {hasHold ? 'Clear payment hold' : 'Impose payment hold'}
                </Button>
              )}
            {isCharge &&
              charge.data?.gateway === 'stripe' &&
              ['failed', 'open'].includes(charge.data.status) && (
                <Button
                  variant="outline"
                  disabled={retry.isPending}
                  onClick={() => setRetryOpen(true)}
                >
                  Retry charge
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
        title={hasHold ? 'Clear payment hold' : 'Impose payment hold'}
        description={
          hasHold
            ? `Lift the payment hold for ${name}. Billing access and scheduled syncs can resume if no separate operational hold remains.`
            : `Pause scheduled sync access for ${name} with a manual payment hold. Existing running syncs are not stopped.`
        }
        actionLabel={hasHold ? 'Clear payment hold' : 'Impose payment hold'}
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
            hold: !hasHold,
          })
        }
      />

      <LifecycleConfirmDialog
        open={retryOpen}
        onOpenChange={setRetryOpen}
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
    </>
  );
}
