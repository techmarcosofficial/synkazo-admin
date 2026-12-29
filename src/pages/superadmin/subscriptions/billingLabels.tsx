import { format } from 'date-fns';

export const ACTIVITY_EVENT_FILTER_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: 'all', label: 'All events' },
  { value: 'subscription_created', label: 'Subscription Created' },
  { value: 'subscription_active', label: 'Subscription Active' },
  { value: 'payment_succeeded', label: 'Payment Succeeded' },
  { value: 'payment_failed', label: 'Payment Failed' },
  { value: 'invoice_paid', label: 'Invoice Paid' },
  { value: 'invoice_created', label: 'Invoice Created' },
  { value: 'invoice_voided', label: 'Invoice Voided' },
  { value: 'invoice_uncollectible', label: 'Invoice Uncollectible' },
  { value: 'charge_retry_requested', label: 'Invoice Retry Requested' },
  { value: 'plan_assigned', label: 'Plan Assigned' },
  { value: 'plan_changed', label: 'Plan Changed' },
  { value: 'payment_hold_imposed', label: 'Payment Hold Imposed' },
  { value: 'payment_hold_cleared', label: 'Payment Hold Cleared' },
  { value: 'cancellation_scheduled', label: 'Cancellation Scheduled' },
  { value: 'subscription_resumed', label: 'Subscription Resumed' },
  { value: 'subscription_cancelled', label: 'Subscription Cancelled' },
  { value: 'refund_processed', label: 'Refund Processed' },
  { value: 'gateway_synced', label: 'Gateway Synced' },
  { value: 'trial_ending', label: 'Trial Ending Soon' },
];

const EVENT_DISPLAY_MAP: Record<string, string> = {
  'subscription.created': 'Subscription Created',
  'subscription.trialing': 'Trial Active',
  'subscription.recovered': 'Subscription Recovered',
  'subscription.recovered_from_webhook': 'Subscription Recovered',
  'subscription.updated': 'Subscription Updated',
  'subscription.active': 'Subscription Active',
  'subscription.activated': 'Subscription Activated',
  'subscription.past_due': 'Subscription Past Due',
  'subscription.incomplete': 'Subscription Incomplete',
  'subscription.incomplete_expired': 'Subscription Incomplete Expired',
  'subscription.paused': 'Subscription Paused',
  'subscription.completed': 'Subscription Completed',
  'subscription.charged': 'Subscription Charged',
  'subscription.cancel_requested': 'Cancellation Scheduled',
  'subscription.canceled': 'Subscription Cancelled',
  'subscription.canceled_immediately': 'Subscription Cancelled',
  'subscription.reactivated': 'Subscription Resumed',
  'subscription.resumed': 'Subscription Resumed',
  trial_started: 'Trial Started',
  trial_ending: 'Trial Ending Soon',
  plan_changed: 'Plan Changed',
  plan_change_scheduled: 'Plan Change Scheduled',
  plan_change_canceled: 'Scheduled Plan Change Cancelled',
  plan_change_undercharged: 'Plan Change Adjusted',
  'invoice.paid': 'Invoice Paid',
  'invoice.created': 'Invoice Created',
  'invoice.voided': 'Invoice Voided',
  'invoice.marked_uncollectible': 'Invoice Uncollectible',
  'invoice.payment_failed': 'Payment Failed',
  payment_succeeded: 'Payment Succeeded',
  payment_failed: 'Payment Failed',
  payment_pending: 'Payment Pending',
  'refund.updated': 'Refund Processed',
  payment_hold_imposed: 'Payment Hold Imposed',
  payment_hold_cleared: 'Payment Hold Cleared',
  'admin.payment_hold_imposed': 'Payment Hold Imposed',
  'admin.payment_hold_cleared': 'Payment Hold Cleared',
  'admin.plan_assigned': 'Plan Assigned',
  'admin.cancel_scheduled': 'Cancellation Scheduled',
  'admin.subscription_resumed': 'Subscription Resumed',
  'admin.subscription_canceled': 'Subscription Cancelled',
  'admin.charge_retry_requested': 'Invoice Retry Requested',
  'admin.refund_requested': 'Refund Requested',
  'admin.gateway_synced': 'Gateway Synced',
  'admin.gateway_sync_failed': 'Gateway Sync Failed',
};

export function formatBillingMoney(
  amount: number | null | undefined,
  currency: string | null | undefined,
): string {
  if (amount == null || !currency) return '—';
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

export function formatBillingDate(value: string | null | undefined): string {
  return value ? format(new Date(value), 'MMM d, yyyy') : '—';
}

export function formatBillingDateTime(
  value: string | null | undefined,
): string {
  return value ? format(new Date(value), 'MMM d, yyyy · HH:mm') : '—';
}

export function getFriendlyEventLabel(value: string): string {
  const mapped = EVENT_DISPLAY_MAP[value];
  if (mapped) return mapped;
  return value
    .replace(/^admin\./, '')
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getBillingDotTone(value: string | null | undefined): string {
  const normalized = (value ?? '').toLowerCase();
  if (
    normalized.includes('paid') ||
    normalized.includes('succeeded') ||
    normalized === 'active' ||
    normalized.includes('resumed') ||
    normalized.includes('reactivated') ||
    normalized.includes('hold_cleared') ||
    normalized === 'subscription.active' ||
    normalized === 'subscription.activated' ||
    normalized === 'subscription.created'
  ) {
    return 'bg-success';
  }
  if (
    normalized.includes('fail') ||
    normalized.includes('cancel') ||
    normalized.includes('unpaid') ||
    normalized.includes('void') ||
    normalized.includes('uncollectible') ||
    normalized.includes('hold_imposed') ||
    normalized === 'payment_hold' ||
    normalized === 'past_due'
  ) {
    return 'bg-destructive';
  }
  return 'bg-warning';
}

export function BillingStatusPill({ value }: { value: string | null }) {
  const label = value
    ? value === 'pending_cancel'
      ? 'Canceling'
      : value === 'payment_hold'
        ? 'Payment Hold'
        : getFriendlyEventLabel(value)
    : 'Manual Override';

  const tone =
    value === 'active' || value === 'paid'
      ? 'bg-success/10 text-foreground before:bg-success'
      : value === 'failed' ||
          value === 'unpaid' ||
          value === 'canceled' ||
          value === 'payment_hold' ||
          value === 'void' ||
          value === 'uncollectible'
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
