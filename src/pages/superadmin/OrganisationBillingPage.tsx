import {
  CreditCard,
  Gauge,
  History,
  Receipt,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';

import BillingSubNavigation, { type BillingNavItem } from '@/components/billing/BillingSubNavigation';
import PlanSlider from '@/components/billing/PlanSlider';
import UpcomingBillingAndPaymentCard from '@/components/billing/UpcomingBillingAndPaymentCard';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import PageContextAlert from '@/components/shared/PageContextAlert';
import PaginationBar from '@/components/shared/PaginationBar';
import SkeletonList from '@/components/shared/skeletons/SkeletonList';
import SkeletonTable from '@/components/shared/skeletons/SkeletonTable';
import StatusBadge from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { STATUS_DOT } from '@/pages/organisation/billing/tabs/InvoicesTab';
import AssignPlanDialog from '@/pages/superadmin/billing/AssignPlanDialog';
import BillingActions from '@/pages/superadmin/billing/BillingActions';
import BillingHistorySection from '@/pages/superadmin/billing/BillingHistorySection';
import BillingInvoicesTable from '@/pages/superadmin/billing/BillingInvoicesTable';
import BillingNotesCard from '@/pages/superadmin/billing/BillingNotesCard';
import BillingOverviewHeader from '@/pages/superadmin/billing/BillingOverviewHeader';
import EntitlementsUsage from '@/pages/superadmin/billing/EntitlementsUsage';
import InvoiceDetailDrawer from '@/pages/superadmin/billing/InvoiceDetailDrawer';
import SubscriptionPlanCard from '@/pages/superadmin/billing/SubscriptionPlanCard';
import LifecycleConfirmDialog from '@/pages/superadmin/lifecycle/LifecycleConfirmDialog';
import { useAdminPlansQuery } from '@/queries/useBilling';
import {
  useAssignPlanMutation,
  useCancelSubscriptionAtPeriodEndMutation,
  useCancelSubscriptionImmediateMutation,
  useClearPaymentHoldMutation,
  useImposePaymentHoldMutation,
  useResumeOrganisationWorkMutation,
  useResumeSubscriptionMutation,
  useSuperAdminBillingHistoryQuery,
  useSuperAdminBillingOverviewQuery,
  useSuperAdminInvoicesQuery,
  useSuperAdminOrganisationQuery,
  useSuperAdminSubscriptionQuery,
} from '@/queries/useSuperAdmin';
import type { SuperAdminInvoiceListItem } from '@/types';

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? 'The request failed. Try again.';
}

function formatCurrency(
  amount: number | null | undefined,
  currency?: string | null,
): string {
  if (amount == null) return '—';
  const c = (currency || 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: c,
    }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${c}`;
  }
}

export type SuperAdminBillingSection =
  | 'overview'
  | 'invoices'
  | 'activity';

export default function OrganisationBillingPage() {
  const { organisationId } = useParams<{ organisationId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  // URL Query Params: supports section=overview|invoices|activity with backwards-compatible tab=
  const activeSectionParam = searchParams.get('section') || searchParams.get('tab');
  const activeSection: SuperAdminBillingSection =
    activeSectionParam === 'activity' || activeSectionParam === 'history'
      ? 'activity'
      : activeSectionParam === 'invoices'
        ? 'invoices'
        : 'overview';

  const setActiveSection = (section: SuperAdminBillingSection) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', section);
      next.delete('tab');
      return next;
    });
  };

  // State for Invoice Details Drawer
  const [selectedInvoice, setSelectedInvoice] =
    useState<SuperAdminInvoiceListItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // State for Assign Plan Dialog & Inline Plan Slider
  const [assignPlanOpen, setAssignPlanOpen] = useState(false);
  const [planSliderOpen, setPlanSliderOpen] = useState(false);
  const [assignPlanError, setAssignPlanError] = useState<string | null>(null);

  // State for Lifecycle & Hold Actions
  const [holdAction, setHoldAction] = useState<'impose' | 'clear' | null>(null);
  const [holdError, setHoldError] = useState<string | null>(null);

  type SubscriptionActionKey =
    | 'cancel-scheduled'
    | 'resume'
    | 'cancel-immediate';
  const [subAction, setSubAction] = useState<SubscriptionActionKey | null>(null);

  // Invoices Section filter state
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('all');
  const [paymentPage, setPaymentPage] = useState(1);
  const paymentPageSize = 10;

  // Queries
  const orgQuery = useSuperAdminOrganisationQuery(organisationId);
  const overviewQuery = useSuperAdminBillingOverviewQuery(
    organisationId ?? '',
  );
  const subscriptionQuery = useSuperAdminSubscriptionQuery(
    organisationId ?? '',
  );
  const invoicesQuery = useSuperAdminInvoicesQuery(
    organisationId ?? '',
    1,
    50,
  );
  const historyQuery = useSuperAdminBillingHistoryQuery(
    organisationId ?? '',
    paymentPage,
    paymentPageSize,
    true, // payments only for the flat payments table
  );
  const plansQuery = useAdminPlansQuery();

  // Mutations
  const assignPlanMutation = useAssignPlanMutation(organisationId ?? '');
  const imposeHoldMutation = useImposePaymentHoldMutation(
    organisationId ?? '',
  );
  const clearHoldMutation = useClearPaymentHoldMutation(
    organisationId ?? '',
  );
  const resumeWorkMutation = useResumeOrganisationWorkMutation(
    organisationId ?? '',
  );
  const cancelScheduledMutation =
    useCancelSubscriptionAtPeriodEndMutation(organisationId ?? '');
  const resumeMutation = useResumeSubscriptionMutation(organisationId ?? '');
  const cancelImmediateMutation =
    useCancelSubscriptionImmediateMutation(organisationId ?? '');

  const openInvoiceDetail = (invoice: SuperAdminInvoiceListItem) => {
    setSelectedInvoice(invoice);
    setDrawerOpen(true);
  };

  if (!organisationId) {
    return (
      <EmptyState
        icon={Receipt}
        title="Missing organisation id"
        description="This route requires an organisation identifier in the URL."
      />
    );
  }

  const organisation = orgQuery.data;
  const overview = overviewQuery.data;
  const subscription = subscriptionQuery.data;
  const rawInvoices = invoicesQuery.data?.data ?? [];
  const paymentItems = historyQuery.data?.data ?? [];
  const totalPayments = historyQuery.data?.total ?? 0;

  const paymentHoldActive = organisation?.paymentHoldActive ?? false;
  const isPastDue = overview?.plan.subscriptionStatus === 'past_due';

  // Invoices filtered by status
  const filteredInvoices = useMemo(() => {
    if (invoiceStatusFilter === 'all') return rawInvoices;
    return rawInvoices.filter((inv) => inv.status === invoiceStatusFilter);
  }, [rawInvoices, invoiceStatusFilter]);

  // Top Tabs Navigation Items (matching Super Admin Dashboard style)
  const navItems: BillingNavItem[] = [
    { id: 'overview', label: 'Overview', icon: Gauge },
    {
      id: 'invoices',
      label: 'Invoices & Payments',
      icon: Receipt,
      badge: rawInvoices.length > 0 ? rawInvoices.length : undefined,
    },
    { id: 'activity', label: 'Billing Activity', icon: History },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Drawer: Detailed Invoice Breakdown & Provider Retry */}
      <InvoiceDetailDrawer
        organisationId={organisationId}
        invoice={selectedInvoice}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />

      {/* Assign Plan Dialog */}
      {overview ? (
        <AssignPlanDialog
          open={assignPlanOpen}
          onOpenChange={setAssignPlanOpen}
          plans={plansQuery.data ?? []}
          currentPlanId={overview.plan.planId}
          currentPlanName={overview.plan.planName}
          isSubmitting={assignPlanMutation.isPending}
          errorMessage={assignPlanError}
          onSubmit={async (planId, reason) => {
            setAssignPlanError(null);
            try {
              await assignPlanMutation.mutateAsync({ planId, reason });
              showToast.success('Plan assigned.');
              setAssignPlanOpen(false);
            } catch (err) {
              setAssignPlanError(extractErrorMessage(err));
            }
          }}
        />
      ) : null}

      {/* Manual Hold Confirmation Dialogs (CAP-027) */}
      {organisation && (
        <>
          <LifecycleConfirmDialog
            open={holdAction === 'impose'}
            onOpenChange={(o) => {
              if (!o) setHoldAction(null);
            }}
            title="Impose payment hold"
            description="Stop the sync scheduler and pause queued jobs for this organisation independent of billing state. Tenant reads remain available."
            bodyWarning="Use for compliance / support holds only. Scheduled runs are held until explicitly lifted."
            actionLabel="Impose hold"
            tone="danger"
            organisationName={organisation.name}
            requiresNameConfirm
            minReasonLength={10}
            reasonPlaceholder="Why is this organisation being manually held?"
            isSubmitting={imposeHoldMutation.isPending}
            errorMessage={holdError}
            onSubmit={async ({ reason }) => {
              setHoldError(null);
              try {
                await imposeHoldMutation.mutateAsync({
                  reason,
                  confirmName: organisation.name,
                });
                showToast.success('Payment hold imposed.');
                setHoldAction(null);
              } catch (err) {
                setHoldError(extractErrorMessage(err));
              }
            }}
          />

          <LifecycleConfirmDialog
            open={holdAction === 'clear'}
            onOpenChange={(o) => {
              if (!o) setHoldAction(null);
            }}
            title="Clear payment hold"
            description="Lift the manual payment hold. The scheduler resumes for this organisation on the next tick."
            actionLabel="Clear hold"
            tone="warning"
            organisationName={organisation.name}
            requiresNameConfirm={false}
            minReasonLength={10}
            reasonPlaceholder="Why is this hold being cleared?"
            isSubmitting={clearHoldMutation.isPending}
            errorMessage={holdError}
            onSubmit={async ({ reason }) => {
              setHoldError(null);
              try {
                await clearHoldMutation.mutateAsync({ reason });
                showToast.success('Payment hold cleared.');
                setHoldAction(null);
              } catch (err) {
                setHoldError(extractErrorMessage(err));
              }
            }}
          />
        </>
      )}

      {/* Subscription Lifecycle Dialogs (CAP-031) */}
      {organisation && overview && (
        <>
          <LifecycleConfirmDialog
            open={subAction === 'cancel-scheduled'}
            onOpenChange={(o) => {
              if (!o) setSubAction(null);
            }}
            title="Schedule cancellation at period end"
            description="The subscription will remain active until the current period end date, then move to Free."
            bodyWarning={
              overview?.plan.gateway === 'razorpay' ||
              overview?.plan.planAccessSource === 'razorpay_subscription'
                ? 'Razorpay cancellations cannot be undone or reversed once scheduled. The organisation can subscribe again after the current period ends.'
                : undefined
            }
            actionLabel="Schedule cancellation"
            tone="warning"
            organisationName={organisation.name}
            requiresNameConfirm={false}
            minReasonLength={10}
            reasonPlaceholder="Why is this subscription scheduled to cancel?"
            isSubmitting={cancelScheduledMutation.isPending}
            errorMessage={
              cancelScheduledMutation.isError
                ? extractErrorMessage(cancelScheduledMutation.error)
                : null
            }
            onSubmit={({ reason }) => {
              cancelScheduledMutation.mutate(
                { reason },
                {
                  onSuccess: () => {
                    showToast.success('Cancellation scheduled.');
                    setSubAction(null);
                  },
                },
              );
            }}
          />

          <LifecycleConfirmDialog
            open={subAction === 'resume'}
            onOpenChange={(o) => {
              if (!o) setSubAction(null);
            }}
            title="Resume subscription"
            description="Clear the scheduled cancellation. The subscription will renew normally."
            actionLabel="Resume subscription"
            tone="warning"
            organisationName={organisation.name}
            requiresNameConfirm={false}
            minReasonLength={10}
            reasonPlaceholder="Why is this cancellation being reversed? (min 10 characters)"
            isSubmitting={resumeMutation.isPending}
            errorMessage={
              resumeMutation.isError
                ? extractErrorMessage(resumeMutation.error)
                : null
            }
            onSubmit={({ reason }) => {
              resumeMutation.mutate(
                { reason },
                {
                  onSuccess: () => {
                    showToast.success('Subscription resumed.');
                    setSubAction(null);
                  },
                },
              );
            }}
          />

          <LifecycleConfirmDialog
            open={subAction === 'cancel-immediate'}
            onOpenChange={(o) => {
              if (!o) setSubAction(null);
            }}
            title="Cancel subscription immediately"
            description="Immediately drop the organisation to Free, bypass the period-end wait, and pause over-limit jobs."
            bodyWarning="High-impact action. The customer loses paid plan access immediately."
            actionLabel="Cancel immediately"
            tone="danger"
            organisationName={organisation.name}
            requiresNameConfirm
            minReasonLength={20}
            reasonPlaceholder="Why is this subscription being cancelled immediately? (min 20 characters)"
            isSubmitting={cancelImmediateMutation.isPending}
            errorMessage={
              cancelImmediateMutation.isError
                ? extractErrorMessage(cancelImmediateMutation.error)
                : null
            }
            onSubmit={({ reason }) => {
              cancelImmediateMutation.mutate(
                { reason },
                {
                  onSuccess: () => {
                    showToast.success('Subscription cancelled immediately.');
                    setSubAction(null);
                  },
                },
              );
            }}
          />
        </>
      )}

      {/* ── UNIFIED CONTEXTUAL ALERTS ───────────────────────────────────── */}
      {/* Critical Status: Suspended (Non-dismissible error) */}
      {organisation?.status === 'suspended' && (
        <PageContextAlert
          variant="error"
          title="Organisation Suspended"
          description="Tenant logins and API sessions are completely rejected. Scheduled sync jobs are paused. Reactivate via the Manage organisation dropdown in the header."
          dismissible={false}
        />
      )}

      {/* Top Banner: Manual Payment Hold Active (CAP-027) */}
      {paymentHoldActive && (
        <PageContextAlert
          variant="error"
          title="Manual Billing Hold Active"
          description={
            <>
              Scheduled sync execution and queued runs are paused
              {organisation?.paymentHoldSince ? ` since ${formatDate(organisation.paymentHoldSince)}` : ''}
              {organisation?.manualHoldReason ? `. Reason: ${organisation.manualHoldReason}` : '.'}
            </>
          }
          dismissible={false}
          actions={
            <Button
              variant="outline"
              size="xs"
              className="h-6 text-xs font-semibold"
              disabled={clearHoldMutation.isPending}
              onClick={() => {
                setHoldError(null);
                setHoldAction('clear');
              }}
            >
              Clear payment hold
            </Button>
          }
        />
      )}

      {/* Top Banner: Operational Work Hold Active */}
      {organisation?.syncHealth?.isWorkHeld && (
        <PageContextAlert
          variant="warning"
          title="Operational Work Hold Active"
          description={`${organisation.syncHealth.heldJobs} sync flow${organisation.syncHealth.heldJobs === 1 ? '' : 's'} placed on hold. Future scheduler execution is paused while in-flight jobs finish gracefully.`}
          dismissible={false}
          actions={
            <Button
              size="xs"
              variant="outline"
              className="h-6 text-xs font-semibold"
              disabled={resumeWorkMutation.isPending}
              onClick={() => {
                resumeWorkMutation.mutate(undefined, {
                  onSuccess: (data) => {
                    showToast.success(
                      `Resumed ${data.resumedJobs} job${data.resumedJobs === 1 ? '' : 's'}.`,
                    );
                    void orgQuery.refetch();
                  },
                  onError: () => {
                    showToast.error('Could not resume work. Please try again.');
                  },
                });
              }}
            >
              {resumeWorkMutation.isPending ? 'Resuming…' : 'Resume Held Work'}
            </Button>
          }
        />
      )}

      {/* Top Banner: Recurring-Payment Failure Grace Period (CAP-032) */}
      {isPastDue && (
        <PageContextAlert
          variant="warning"
          title="Subscription Past Due (Grace Period Active)"
          description="Payment retries failed. The organisation is currently in the grace period. If payment is not settled before the grace period expires, the system will downgrade the organisation to the Free tier and halt paid-only sync schedules."
          dismissible={false}
        />
      )}

      {/* Over-Plan Alert Banner (Session-dismissible warning) */}
      {overview?.plan.overLimit.isOverLimit && (
        <PageContextAlert
          variant="warning"
          title="Over-plan resources"
          description="One or more resource counts exceed this plan's limits. Scheduled runs may fail until the plan is upgraded or the count reduces."
          dismissible={true}
          dismissKey={`org-billing:${organisationId}:over-plan`}
        />
      )}

      {/* Top Organisation Billing Actions Bar (pinned on top) */}
      {organisation && overview ? (
        <BillingActions
          organisation={organisation}
          planName={overview.plan.planName}
          subscriptionStatus={overview.plan.subscriptionStatus}
          cancelAtPeriodEnd={overview.plan.cancelAtPeriodEnd}
          planAccessSource={overview.plan.planAccessSource}
          gateway={overview.plan.gateway}
          onAssignPlan={() => setAssignPlanOpen(true)}
          onToggleHold={() => {
            setHoldError(null);
            setHoldAction(paymentHoldActive ? 'clear' : 'impose');
          }}
          onCancelAtPeriodEnd={() => setSubAction('cancel-scheduled')}
          onResumeSubscription={() => setSubAction('resume')}
          onCancelImmediate={() => setSubAction('cancel-immediate')}
        />
      ) : null}

      {/* ── BILLING WORKSPACE WITH SIDEBAR NAVIGATION ─────────────────── */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <BillingSubNavigation
          activeId={activeSection}
          items={navItems}
          onSelect={(id) => setActiveSection(id as SuperAdminBillingSection)}
          title="Organisation Billing"
          selectId="superadmin-billing-section-select"
        />

        {/* ── SECTION CONTENT AREA ──────────────────────────────────────── */}
        <div className="min-w-0 space-y-6">
        {/* ── SECTION 1: OVERVIEW ───────────────────────────────────────── */}
        {activeSection === 'overview' && (
          <div className="space-y-6">
            {overviewQuery.isLoading ? (
              <SkeletonList count={2} />
            ) : overviewQuery.isError ? (
              <ErrorState
                title="Could not load billing overview"
                description={extractErrorMessage(overviewQuery.error)}
                onRetry={() => overviewQuery.refetch()}
              />
            ) : overview ? (
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                {/* Left Column: 6 mini stat cards + Entitlements & Usage (~60-65%) */}
                <div className="space-y-6 lg:col-span-7 xl:col-span-7">
                  {/* 6 mini stat cards */}
                  <BillingOverviewHeader
                    overview={overview}
                    subscriptionId={subscription?.id ?? null}
                  />

                  {/* Entitlements & Usage */}
                  <EntitlementsUsage
                    organisationId={organisationId}
                    planName={overview.plan.planName}
                    overLimit={overview.plan.overLimit}
                    usage={overview.usage}
                  />
                </div>

                {/* Right Column: Subscription Card (top right) + Inline PlanSlider + Upcoming Billing & Payment Method (~35-40%) */}
                <div className="space-y-4 lg:col-span-5 xl:col-span-5">
                  <span className="sr-only">Subscription</span>

                  {/* Subscription Plan "ATM" Card - always appears on top right! */}
                  <SubscriptionPlanCard
                    planName={overview.plan.planName}
                    status={overview.plan.subscriptionStatus}
                    billingInterval={overview.plan.billingInterval}
                    currentPeriodEnd={overview.plan.currentPeriodEnd}
                    planAccessSource={overview.plan.planAccessSource}
                    onChangePlan={() => {
                      setAssignPlanError(null);
                      setPlanSliderOpen((prev) => !prev);
                    }}
                    changePlanLabel={overview ? 'Change Plan' : 'Choose Plan'}
                    className="w-full"
                  />

                  {/* Inline Plan Change Slider rendered right beneath SubscriptionPlanCard */}
                  <PlanSlider
                    title="Change Plan"
                    plans={plansQuery.data ?? []}
                    currentPlanId={overview?.plan?.planId ?? null}
                    currentPlanName={overview?.plan?.planName ?? null}
                    currentBillingInterval={overview?.plan?.billingInterval}
                    isOpen={planSliderOpen}
                    onClose={() => {
                      setPlanSliderOpen(false);
                      setAssignPlanError(null);
                    }}
                    onSavePlanChange={async (planId, reason) => {
                      try {
                        setAssignPlanError(null);
                        await assignPlanMutation.mutateAsync({ planId, reason });
                        showToast.success('Plan changed successfully.');
                        setPlanSliderOpen(false);
                        await overviewQuery.refetch();
                      } catch (err) {
                        const msg = extractErrorMessage(err);
                        setAssignPlanError(msg);
                        showToast.error(msg);
                        throw err;
                      }
                    }}
                    isSubmitting={assignPlanMutation.isPending}
                    errorMessage={assignPlanError}
                  />

                  {/* Upcoming Billing & Payment Method: top - Upcoming billing | then - Payment Method on File */}
                  <UpcomingBillingAndPaymentCard
                    variant="superadmin"
                    plan={{
                      planName: overview.plan.planName,
                      billingInterval: overview.plan.billingInterval,
                      subscriptionStatus: overview.plan.subscriptionStatus,
                      trialEndsAt: overview.plan.trialEndsAt,
                    }}
                    renewalDate={overview.plan.currentPeriodEnd}
                    renewalLabel={
                      overview.plan.cancelAtPeriodEnd
                        ? 'Subscription ends'
                        : overview.plan.subscriptionStatus === 'trialing'
                          ? 'Trial ends'
                          : 'Renews on'
                    }
                    hasSubscription={overview.plan.subscriptionStatus !== 'none'}
                    pendingCancel={overview.plan.cancelAtPeriodEnd}
                    gateway={overview.plan.gateway ?? null}
                    cancelScheduledBy={
                      subscription?.cancelScheduledBy ??
                      overview.plan.cancelScheduledBy ??
                      null
                    }
                    cancelScheduledReason={
                      subscription?.cancelScheduledReason ??
                      overview.plan.cancelScheduledReason ??
                      null
                    }
                    defaultCard={subscription?.paymentMethod ?? null}
                    canManageCards={false}
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ── SECTION 2: INVOICES & PAYMENT HISTORY (DUAL TABLES, NO TIMELINE) ─ */}
        {activeSection === 'invoices' && (
          <div className="space-y-6">
            {/* Table 1: Invoices Table Card with dedicated filters and drawer */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                  <div className="flex items-center gap-2.5">
                    <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-xl">
                      <Receipt className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <CardTitle className="text-base font-bold flex items-center gap-2">
                        <span>All invoices</span>
                        {rawInvoices.length > 0 && (
                          <Badge variant="secondary" className="rounded-full text-[10px] px-2 py-0 border-0 font-normal">
                            {rawInvoices.length}
                          </Badge>
                        )}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Stripe invoices generated for this organisation.
                      </CardDescription>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      value={invoiceStatusFilter}
                      onValueChange={setInvoiceStatusFilter}
                    >
                      <SelectTrigger className="h-8 text-xs w-[120px] rounded-xl">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="paid">Paid</SelectItem>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="void">Void</SelectItem>
                        <SelectItem value="uncollectible">Uncollectible</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                {invoicesQuery.isLoading ? (
                  <SkeletonList count={2} />
                ) : filteredInvoices.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No invoices yet
                  </div>
                ) : (
                  <BillingInvoicesTable
                    invoices={filteredInvoices}
                    onOpenDetail={openInvoiceDetail}
                  />
                )}
              </CardContent>
            </Card>

            {/* Table 2: All Payment History Table (Flat table, NOT timeline tree) */}
            <Card>
              <CardHeader visualLevel="section">
                <div className="flex items-center gap-2.5">
                  <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-xl">
                    <CreditCard className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <span>All payment history</span>
                      {totalPayments > 0 && (
                        <Badge variant="secondary" className="rounded-full text-[10px] px-2 py-0 border-0 font-normal">
                          {totalPayments}
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Recent payments and transaction outcomes for this organisation.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                {historyQuery.isLoading ? (
                  <SkeletonTable rows={4} columns={4} />
                ) : paymentItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No payment history recorded yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-3xl border">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-[170px] text-xs font-semibold">Date</TableHead>
                            <TableHead className="text-xs font-semibold">Event</TableHead>
                            <TableHead className="text-xs font-semibold">Status</TableHead>
                            <TableHead className="text-right text-xs font-semibold">Amount</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paymentItems.map((item, idx) => {
                            const dotClass =
                              item.orderStatus && STATUS_DOT[item.orderStatus as keyof typeof STATUS_DOT]
                                ? STATUS_DOT[item.orderStatus as keyof typeof STATUS_DOT]
                                : 'bg-muted-foreground';
                            return (
                              <TableRow key={item.id ?? `${item.paymentId}-${idx}`} className="hover:bg-muted/40">
                                <TableCell className="text-xs text-muted-foreground whitespace-nowrap py-3">
                                  {item.createdAt
                                    ? new Date(item.createdAt).toLocaleDateString(undefined, {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : '—'}
                                </TableCell>
                                <TableCell className="text-xs font-medium py-3">
                                  {item.description || item.eventType}
                                </TableCell>
                                <TableCell className="py-3">
                                  {item.orderStatus ? (
                                    <Badge
                                      variant="secondary"
                                      className="gap-1.5 text-[11px] font-medium capitalize py-0.5 px-2 rounded-full border-0"
                                    >
                                      <span className={cn('size-1.5 rounded-full', dotClass)} />
                                      {item.orderStatus.replace('_', ' ')}
                                    </Badge>
                                  ) : (
                                    <StatusBadge status="completed" label="Succeeded" />
                                  )}
                                </TableCell>
                                <TableCell className="font-mono text-xs font-semibold text-right py-3">
                                  {formatCurrency(item.amount, item.currency)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    {totalPayments > paymentPageSize && (
                      <PaginationBar
                        page={paymentPage}
                        totalPages={Math.max(1, Math.ceil(totalPayments / paymentPageSize))}
                        total={totalPayments}
                        pageSize={paymentPageSize}
                        onPageChange={setPaymentPage}
                      />
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── SECTION 4: BILLING ACTIVITY & NOTES (DEDICATED ACTIVITY TIMELINE) ─ */}
        {activeSection === 'activity' && (
          <div className="space-y-6">
            {/* The Dedicated Billing Activity Timeline Tree */}
            <BillingHistorySection
              organisationId={organisationId}
              onOpenDetail={openInvoiceDetail}
            />

            {/* Enhanced Billing Notes Card for internal staff notes */}
            <BillingNotesCard organisationId={organisationId} />
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
