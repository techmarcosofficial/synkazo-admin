import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Copy,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Package,
  PenBoxIcon,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  FEATURE_GROUPS,
  PLAN_FEATURE_FIELDS,
  SYNC_FREQUENCY_OPTIONS,
  defaultFeatureValues,
  deriveObjectsSynced,
  deriveSchedulingModes,
  fromMultiList,
  parseObjectsSynced,
  toMultiList,
  type FeatureFieldDef,
} from './planFeatureFields';

import FormDialog from '@/components/form/FormDialog';
import {
  PlanIcon,
  PLAN_ICON_FEATURE_KEY,
  PLAN_ICON_OPTIONS,
  resolvePlanIconKey,
  type PlanIconKey,
} from '@/components/common/PlanIcon';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import ManagementCardHeader from '@/components/shared/ManagementCardHeader';
import StatusBadge from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Badge,
  badgeToneClasses,
  useBadgeAppearance,
} from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { getUserFriendlyError } from '@/lib/errorMessages';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  useAdminPlansQuery,
  useCreatePlanMutation,
  useUpdatePlanMutation,
  useAddPriceMutation,
  useUpdatePriceMutation,
  useSyncPlanToRazorpayMutation,
  useUpdateFeaturesMutation,
  useResyncPlanMutation,
} from '@/queries/useBilling';
import { usePublicPaymentConfigQuery } from '@/queries/usePaymentGateways';
import type { PaymentGateway } from '@/api/paymentGateways';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { AdminApiPlan, AdminApiPrice, BillingInterval } from '@/types';

/** A price is buyable on Stripe always (it has a Stripe price); on Razorpay only once synced. */
function priceOnGateway(
  price: AdminApiPrice,
  gateway: PaymentGateway,
): boolean {
  return gateway === 'razorpay'
    ? !!price.razorpayPlanId && price.billingInterval !== 'day'
    : !!price.stripePriceId;
}

/** A plan belongs to a gateway's tab if it has an active price buyable on that gateway. */
function planOnGateway(plan: AdminApiPlan, gateway: PaymentGateway): boolean {
  return plan.prices.some((p) => p.isActive && priceOnGateway(p, gateway));
}

/** Active, non-day prices still missing a Razorpay plan — what "Sync to Razorpay" would create. */
function planHasUnsyncedRazorpay(plan: AdminApiPlan): boolean {
  return plan.prices.some(
    (p) => p.isActive && p.billingInterval !== 'day' && !p.razorpayPlanId,
  );
}

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: 0,
  }).format(cents / 100);

/** Renders the right input control for a feature field's type. */
function FeatureFieldControl({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FeatureFieldDef;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  if (field.type === 'checkbox') {
    const trueValue = field.trueValue ?? 'true';
    const falseValue = field.falseValue ?? 'false';
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id={`feat-${field.key}`}
            checked={value === trueValue}
            onCheckedChange={(v) =>
              onChange(v === true ? trueValue : falseValue)
            }
            disabled={disabled}
          />
          <Label htmlFor={`feat-${field.key}`} className="font-normal">
            {field.label}
          </Label>
        </div>
        {field.helperText && (
          <p className="text-muted-foreground text-xs">{field.helperText}</p>
        )}
      </div>
    );
  }

  if (field.type === 'radio') {
    return (
      <div className="space-y-1.5">
        <Label>{field.label}</Label>
        <RadioGroup value={value} onValueChange={onChange} className="gap-1.5">
          {field.options?.map((opt) => (
            <label
              key={opt.value}
              htmlFor={`feat-${field.key}-${opt.value}`}
              className="flex items-center gap-2 text-sm"
            >
              <RadioGroupItem
                id={`feat-${field.key}-${opt.value}`}
                value={opt.value}
                disabled={disabled}
              />
              {opt.label}
            </label>
          ))}
        </RadioGroup>
      </div>
    );
  }

  if (field.type === 'multicheckbox') {
    const selected = new Set(toMultiList(value));
    const toggle = (optionValue: string, checked: boolean) => {
      const next = new Set(selected);
      if (checked) next.add(optionValue);
      else next.delete(optionValue);
      onChange(
        fromMultiList(
          (field.options ?? [])
            .filter((o) => next.has(o.value))
            .map((o) => o.value),
        ),
      );
    };
    return (
      <div className="space-y-1.5">
        <Label>{field.label}</Label>
        <div className="flex flex-wrap gap-3">
          {field.options?.map((opt) => (
            <label
              key={opt.value}
              className="flex items-center gap-1.5 text-sm"
            >
              <Checkbox
                checked={selected.has(opt.value)}
                onCheckedChange={(v) => toggle(opt.value, v === true)}
                disabled={disabled}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>
    );
  }

  // number
  return (
    <NumberOrUnlimitedField
      field={field}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

/** Number input with an optional "Unlimited" toggle that hides the input and stores "-1". */
function NumberOrUnlimitedField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FeatureFieldDef;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const isUnlimited = field.allowUnlimited && value === '-1';
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`feat-${field.key}`}>{field.label}</Label>
      <div className="flex min-h-10 items-center gap-3">
        {field.allowUnlimited && (
          <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Checkbox
              checked={isUnlimited}
              onCheckedChange={(v) => onChange(v === true ? '-1' : '0')}
              disabled={disabled}
            />
            Unlimited
          </label>
        )}
        {!isUnlimited && (
          <Input
            id={`feat-${field.key}`}
            type="number"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder={field.allowBlank ? '—' : undefined}
            className="w-28"
          />
        )}
      </div>
      {field.helperText && (
        <p className="text-muted-foreground text-xs">{field.helperText}</p>
      )}
    </div>
  );
}

/**
 * One feature field, plus its lock affordance. In create mode (`lockable`) shows a "Lock"
 * checkbox that decides whether this key goes into the new plan's permanent lock list. In
 * edit mode, `locked` disables the control and shows a "Locked" badge instead — the field
 * was locked at a prior publish and the backend rejects any attempt to change its value.
 */
function FeatureRow({
  field,
  value,
  onChange,
  locked,
  lockable,
  lockChecked,
  onLockChange,
}: {
  field: FeatureFieldDef;
  value: string;
  onChange: (v: string) => void;
  locked?: boolean;
  lockable?: boolean;
  lockChecked?: boolean;
  onLockChange?: (v: boolean) => void;
}) {
  return (
    <div
      className={cn(
        'rounded-3xl border p-4',
        locked ? 'bg-muted/40' : 'hover:border-primary/40',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <FeatureFieldControl
            field={field}
            value={value}
            onChange={onChange}
            disabled={locked}
          />
        </div>
        {lockable && (
          <label
            className="text-muted-foreground flex shrink-0 items-center gap-1.5 pt-0.5 text-xs"
            title="Lock this field permanently once the plan is published — it can never be edited again."
          >
            <Checkbox
              checked={lockChecked}
              onCheckedChange={(v) => onLockChange?.(v === true)}
            />
            <Lock className="size-3" />
            Lock
          </label>
        )}
        {locked && (
          <span
            className="text-muted-foreground flex shrink-0 items-center gap-1 pt-0.5 text-xs"
            title="Locked at publish — cannot be edited."
          >
            <Lock className="size-3" />
            Locked
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Merged "Sync Schedule" control — replaces the old separate Scheduling modes + Sync
 * frequency checkbox pairs with one multi-select over the 5 cadences. Writes `sync_frequency`
 * directly from what's picked and derives `scheduling_modes` from it (deriveSchedulingModes)
 * so both enforced feature keys stay correct without exposing scheduling_modes as its own
 * control.
 */
function SyncScheduleField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (frequencies: string) => void;
  disabled?: boolean;
}) {
  const selected = new Set(toMultiList(value));
  const toggle = (freq: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(freq);
    else next.delete(freq);
    onChange(
      fromMultiList(
        SYNC_FREQUENCY_OPTIONS.filter((o) => next.has(o.value)).map(
          (o) => o.value,
        ),
      ),
    );
  };
  return (
    <div className="rounded-3xl border p-4">
      <div className="space-y-1.5">
        <Label>Sync Schedule</Label>
        <p className="text-muted-foreground text-xs">
          Which cadences a project on this plan can schedule a job for.
        </p>
        <div className="grid grid-cols-2 gap-3">
          {SYNC_FREQUENCY_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex items-center gap-1.5 text-sm"
            >
              <Checkbox
                checked={selected.has(opt.value)}
                onCheckedChange={(v) => toggle(opt.value, v === true)}
                disabled={disabled}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Two toggles for the `objects_synced` scope — replaces the old 4-option radio. Core objects
 * are always included; these two just add extended and/or custom objects on top.
 */
function ObjectsScopeField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (scope: string) => void;
  disabled?: boolean;
}) {
  const { includeExtended, includeCustom } = parseObjectsSynced(value);
  const set = (extended: boolean, custom: boolean) =>
    onChange(deriveObjectsSynced(extended, custom));
  return (
    <div className="rounded-3xl border p-4">
      <div className="space-y-1.5">
        <Label>Objects synced</Label>
        <p className="text-muted-foreground text-xs">
          Core objects (primary CRM records) are always included.
        </p>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            <Checkbox
              checked={includeExtended}
              onCheckedChange={(v) => set(v === true, includeCustom)}
              disabled={disabled}
            />
            Include extended objects
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <Checkbox
              checked={includeCustom}
              onCheckedChange={(v) => set(includeExtended, v === true)}
              disabled={disabled}
            />
            Include custom objects
          </label>
        </div>
      </div>
    </div>
  );
}

// Feature groups folded into 2 steps after Basics (3 steps total) — grouped by what they're
// about, not just to hit a step count:
//   - Limits + Scheduling + Sync scope: quotas, cadence, and what/how data syncs
//   - Capabilities + Trial + Display: feature flags, trial length, support/pricing display
const CREATE_PLAN_STEP_GROUPS: (typeof FEATURE_GROUPS)[number][][] = [
  ['Limits', 'Scheduling & transforms', 'Sync scope'],
  ['Capabilities', 'Trial', 'Display'],
];

/**
 * Renders one create/edit-plan step's groups — each group's plain fields (FeatureRow) and its
 * composite fields (SyncScheduleField, ObjectsScopeField, in place of the hidden schema fields
 * they replace) share a single 2-up grid, so a group with one plain field and one composite
 * field lands as two side-by-side cards instead of stacking full-width.
 */
function FeatureGroupStep({
  groups,
  features,
  setFeature,
  lockedKeys,
  lockable,
  lockedSet,
  onToggleLock,
}: {
  groups: (typeof FEATURE_GROUPS)[number][];
  features: Record<string, string>;
  setFeature: (key: string, value: string) => void;
  lockedKeys?: Set<string>;
  lockable?: boolean;
  lockedSet?: Set<string>;
  onToggleLock?: (key: string, locked: boolean) => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div key={group} className="space-y-3">
          <h4 className="text-sm font-semibold">{group}</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {PLAN_FEATURE_FIELDS.filter(
              (f) => f.group === group && !f.hidden,
            ).map((f) => (
              <FeatureRow
                key={f.key}
                field={f}
                value={features[f.key] ?? f.defaultValue}
                onChange={(v) => setFeature(f.key, v)}
                locked={lockedKeys?.has(f.key)}
                lockable={lockable}
                lockChecked={lockedSet?.has(f.key)}
                onLockChange={(v) => onToggleLock?.(f.key, v)}
              />
            ))}
            {group === 'Scheduling & transforms' && (
              <SyncScheduleField
                value={features.sync_frequency ?? ''}
                onChange={(freq) => {
                  setFeature('sync_frequency', freq);
                  setFeature(
                    'scheduling_modes',
                    deriveSchedulingModes(toMultiList(freq)),
                  );
                }}
                disabled={lockedKeys?.has('sync_frequency')}
              />
            )}
            {group === 'Sync scope' && (
              <ObjectsScopeField
                value={features.objects_synced ?? 'core'}
                onChange={(v) => setFeature('objects_synced', v)}
                disabled={lockedKeys?.has('objects_synced')}
              />
            )}
          </div>
        </div>
      ))}
    </>
  );
}

// A single popup for adding a price, reused everywhere (plan card, and both the create
// and edit wizards). When `plan` is given it saves the price immediately via Stripe and
// surfaces success/error; without a plan (create wizard — no plan id exists yet) it hands
// the entered values back through `onStage` to be queued and created once the plan is saved.
function AddPriceDialog({
  plan,
  planName,
  gateway = 'stripe',
  onStage,
  disabled,
  triggerLabel = 'Add price',
}: {
  plan?: AdminApiPlan;
  planName?: string;
  gateway?: PaymentGateway;
  onStage?: (staged: {
    amount: string;
    interval: BillingInterval;
    discount: string;
  }) => void;
  disabled?: boolean;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [interval, setInterval] = useState<BillingInterval>('month');
  const [discount, setDiscount] = useState('');
  const add = useAddPriceMutation();
  const syncRazorpay = useSyncPlanToRazorpayMutation();
  const isSubmitting = add.isPending || syncRazorpay.isPending;
  const targetName = plan?.name ?? planName ?? 'plan';

  const onOpenChange = (next: boolean) => {
    if (next) {
      setAmount('');
      setAmountError(null);
      setInterval('month');
      setDiscount('');
    }
    setOpen(next);
  };

  const submit = async () => {
    const dollars = Number(amount);
    if (
      !amount.trim() ||
      !Number.isFinite(dollars) ||
      dollars < 0.1 ||
      Math.round(dollars * 100) < 10
    ) {
      setAmountError('Enter an amount of at least $0.10.');
      return;
    }
    if (plan) {
      try {
        const updatedPlan = await add.mutateAsync({
          id: plan.id,
          body: {
            amount: Math.round(dollars * 100), // dollars → cents
            billingInterval: interval,
            discountPercent: discount.trim() ? Number(discount) : null,
          },
        });
        const needsRazorpaySync =
          gateway === 'razorpay' &&
          plan.isActive &&
          interval !== 'day' &&
          updatedPlan.prices.some(
            (p) =>
              p.isActive && p.billingInterval === interval && !p.razorpayPlanId,
          );
        if (needsRazorpaySync) {
          try {
            await syncRazorpay.mutateAsync(plan.id);
            showToast.success('Price added and synced to Razorpay.');
          } catch (syncErr) {
            showToast.error(
              `Price added, but Razorpay sync failed: ${getUserFriendlyError(syncErr as never)}`,
            );
          }
        } else {
          showToast.success('Price added.');
        }
        setOpen(false);
      } catch (err) {
        showToast.error(getUserFriendlyError(err as never));
      }
    } else if (onStage) {
      onStage({ amount, interval, discount });
      showToast.success('Price queued — it’s created when you save the plan.');
      setOpen(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary" disabled={disabled}>
          <Plus className="size-4" /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)] [&>*]:min-w-0"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Add price to {targetName}</DialogTitle>
          <DialogDescription>
            {plan
              ? gateway === 'razorpay'
                ? interval === 'day'
                  ? 'Creates a recurring price (USD). Daily prices are not supported by Razorpay.'
                  : 'Creates a recurring price (USD) and syncs active Monthly/Yearly prices to Razorpay.'
                : 'Creates a recurring Stripe price (USD).'
              : gateway === 'razorpay'
                ? 'Queued here and synced to Razorpay (Monthly/Yearly) when you save the plan.'
                : 'Queued here and created as a Stripe price when you save the plan.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="price-amount" required>
              Amount (USD / interval)
            </Label>
            <Input
              id="price-amount"
              type="number"
              min="0.1"
              step="0.01"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (amountError) setAmountError(null);
              }}
              placeholder="29"
              aria-invalid={!!amountError}
            />
            {amountError && (
              <p className="text-destructive text-xs">{amountError}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Interval</Label>
              <Select
                value={interval}
                onValueChange={(v) => setInterval(v as BillingInterval)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">Monthly</SelectItem>
                  <SelectItem value="year">Yearly</SelectItem>
                  <SelectItem value="day">Daily</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="price-discount">Discount %</Label>
              <Input
                id="price-discount"
                type="number"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="16.67"
              />
              <p className="text-muted-foreground text-xs">
                Optional, display only.
              </p>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={!!plan && isSubmitting}>
            {!!plan && isSubmitting && (
              <Loader2 className="size-4 animate-spin" />
            )}
            {plan ? 'Add price' : 'Queue price'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const INTERVAL_LABEL: Record<BillingInterval, string> = {
  month: 'Monthly',
  year: 'Yearly',
  day: 'Daily',
};

// Canonical display order for whichever intervals a plan actually has prices in — not a fixed
// month/year tuple, so a plan with only a `day` price (or any future interval) still renders.
const ALL_BILLING_INTERVALS: BillingInterval[] = ['month', 'year', 'day'];

// The handful of feature keys shown directly on the compact plan card — the rest are only
// reachable through the full edit wizard, so the card doesn't have to enumerate all ~25
// feature/limit fields.
const SUMMARY_FEATURE_KEYS = ['sync_direction', 'max_records_monthly'] as const;

const SUMMARY_FEATURE_ICONS: Record<string, typeof ArrowLeftRight> = {
  sync_direction: ArrowLeftRight,
  max_records_monthly: Database,
};

const SUMMARY_FEATURE_LABELS: Record<string, string> = {
  sync_direction: 'Sync Direction',
  max_records_monthly: 'Records / Sync',
};

/** Renders a feature field's raw stored value the way its input type implies. */
function formatFeatureValue(
  field: FeatureFieldDef,
  raw: string | undefined,
): string {
  const value = raw ?? field.defaultValue;
  if (field.type === 'number') {
    if (field.allowUnlimited && value === '-1') return 'Unlimited';
    if (value === '') return '—';
    return Number(value).toLocaleString();
  }
  if (field.type === 'checkbox') {
    return value === (field.trueValue ?? 'true') ? 'Yes' : 'No';
  }
  if (field.type === 'multicheckbox' || field.type === 'radio') {
    const selected =
      field.type === 'multicheckbox' ? toMultiList(value) : [value];
    const labels = selected.map(
      (v) => field.options?.find((o) => o.value === v)?.label ?? v,
    );
    return labels.join(' / ') || '—';
  }
  return value || '—';
}

/** Small icon button showing a price's Stripe id on hover/focus, click-to-copy. */
function CopyPriceIdButton({ priceId }: { priceId: string }) {
  const copy = (e: React.MouseEvent) => {
    e.preventDefault(); // don't select the radio this sits inside
    e.stopPropagation();
    navigator.clipboard.writeText(priceId).then(
      () => showToast.success('Price ID copied.'),
      () => showToast.error('Could not copy — copy it manually.'),
    );
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          onClick={copy}
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground hover:text-foreground"
          aria-label="Copy price ID"
        >
          <Copy className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="font-mono text-xs">
        {priceId} · click to copy
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * One billing interval's prices as a radio group — only one price per interval can be
 * active (it's what customers see and can buy), so picking one archives the rest. The
 * currently-active price can still be turned off directly (e.g. to stop selling an
 * interval) as long as it isn't the plan's last active price overall.
 */
function PriceGroup({
  plan,
  interval,
  prices,
  gateway = 'stripe',
  update,
  loadingPriceId,
  setLoadingPriceId,
}: {
  plan: AdminApiPlan;
  interval: BillingInterval;
  prices: AdminApiPrice[];
  gateway?: PaymentGateway;
  update: ReturnType<typeof useUpdatePriceMutation>;
  loadingPriceId: string | null;
  setLoadingPriceId: (id: string | null) => void;
}) {
  const activeId = prices.find((p) => p.isActive)?.id ?? '';

  const activate = async (priceId: string) => {
    if (priceId === activeId || update.isPending) return;
    setLoadingPriceId(priceId);
    try {
      await update.mutateAsync({
        id: plan.id,
        priceId,
        body: { isActive: true },
      });
      showToast.success('Price activated.');
    } catch (err) {
      showToast.error(getUserFriendlyError(err as never));
    } finally {
      setLoadingPriceId(null);
    }
  };

  const deactivate = async (priceId: string) => {
    if (update.isPending) return;
    setLoadingPriceId(priceId);
    try {
      await update.mutateAsync({
        id: plan.id,
        priceId,
        body: { isActive: false },
      });
      showToast.success('Price archived.');
    } catch (err) {
      showToast.error(getUserFriendlyError(err as never));
    } finally {
      setLoadingPriceId(null);
    }
  };

  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
        {INTERVAL_LABEL[interval]}
      </p>
      {/* Compact single-row choice cards — same selectable-card pattern as PlatformSelector /
          SyncModeField, condensed to one line per price so a plan with several archived prices
          doesn't dominate the card. The Stripe price id moves into CopyPriceIdButton's tooltip
          instead of its own always-visible row. */}
      <RadioGroup
        value={activeId}
        onValueChange={activate}
        className="space-y-1.5"
      >
        {prices.map((price) => {
          const selected = price.id === activeId;
          return (
            <label
              key={price.id}
              htmlFor={`price-${price.id}`}
              className={cn(
                'flex cursor-pointer flex-wrap items-center gap-2 rounded-3xl border px-3 py-1.5 transition-all',
                selected
                  ? 'border-primary bg-primary/5'
                  : 'hover:border-primary/40 hover:bg-muted/40',
              )}
            >
              <RadioGroupItem
                id={`price-${price.id}`}
                value={price.id}
                disabled={update.isPending}
              />
              <span className="truncate text-sm font-semibold">
                {money(price.amount, price.currency)}
                <span className="text-muted-foreground font-normal">
                  /{price.billingInterval}
                </span>
              </span>
              {price.discountPercent != null && (
                <Badge
                  variant="secondary"
                  className="shrink-0 px-1.5 text-[10px]"
                >
                  {price.discountPercent}% off
                </Badge>
              )}
              <CopyPriceIdButton
                priceId={
                  gateway === 'razorpay'
                    ? (price.razorpayPlanId ?? price.stripePriceId)
                    : price.stripePriceId
                }
              />
              {gateway === 'razorpay' &&
                price.isActive &&
                price.billingInterval !== 'day' && (
                <Badge
                  size="xs"
                  tone={price.razorpayPlanId ? 'success' : 'warning'}
                  title={
                    price.razorpayPlanId ??
                    'Not synced to Razorpay yet. Use the "Sync to Razorpay" button on this plan.'
                  }
                >
                  {price.razorpayPlanId ? 'Razorpay' : 'Not on Razorpay'}
                </Badge>
              )}
              {gateway === 'razorpay' &&
                price.isActive &&
                price.billingInterval !== 'day' &&
                !!price.razorpayPlanId &&
                price.razorpaySupported === false && (
                  <Badge
                    size="xs"
                    tone="warning"
                    title="Currency is not verified for the active Razorpay account (RAZORPAY_VERIFIED_KEY_ID / RAZORPAY_VERIFIED_CURRENCIES), so this price is hidden from /dashboard and checkout."
                  >
                    Currency unverified
                  </Badge>
                )}
              <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-1 text-xs">
                {!price.isActive && loadingPriceId === price.id && (
                  <Loader2 className="size-3 animate-spin" />
                )}
                {price.isActive ? 'Active' : 'Archived'}
              </span>
              {price.isActive && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={update.isPending}
                    onClick={(e) => {
                      e.preventDefault();
                      void deactivate(price.id);
                    }}
                  >
                    {loadingPriceId === price.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      'Turn off'
                    )}
                  </Button>
                </div>
              )}
            </label>
          );
        })}
      </RadioGroup>
    </div>
  );
}

// Feature key holding the pricing-page purchase-button label (empty = use the default).
const CTA_LABEL_KEY = 'cta_label';
// Marketing-copy feature keys the public pricing page reads (see usePricingPlans). Ride the
// same generic feature map as cta_label — no schema change needed for a plan's marketing copy
// to be admin-editable.
const TAGLINE_KEY = 'tagline';
const HIGHLIGHTED_KEY = 'highlighted';
const SELLABLE_KEY = 'sellable';
// Whether this plan appears on the public pricing/landing pages at all — independent of
// `sellable`, which only picks the CTA (buy button vs. "Contact us") on a card that's already
// showing. Fail-closed: unset means hidden, so an admin has to opt a plan into public display.
const SHOW_ON_PRICING_KEY = 'show_on_pricing';
const MARKETING_FEATURES_KEY = 'marketing_features';

// "a\nb\nc" (textarea, one bullet per line) <-> "a|b|c" (stored feature value).
const linesToValue = (text: string): string =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('|');
const valueToLines = (value: string | undefined): string =>
  value ? value.split('|').join('\n') : '';

/** Two-up selectable card, same bordered-card convention as PriceGroup, for a single boolean flag. */
function ToggleCard({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onCheckedChange(!checked)}
      disabled={disabled}
      className={cn(
        'flex flex-col gap-1 rounded-3xl border p-3 text-left transition-all',
        checked
          ? 'border-primary bg-primary/5'
          : 'hover:border-primary/40 hover:bg-muted/40',
      )}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <span
          className={cn(
            'flex size-4 shrink-0 items-center justify-center rounded-full border',
            checked
              ? 'bg-primary border-primary text-primary-foreground'
              : 'border-muted-foreground/40',
          )}
        >
          {checked && <Check className="size-3" />}
        </span>
        {label}
      </span>
      <span className="text-muted-foreground text-xs">{description}</span>
    </button>
  );
}

// One unified 4-step wizard used for both creating and editing a plan (replaces the old
// CreatePlanDialog / EditPlanDialog / FeaturesDialog split). Create mode is strictly
// sequential; edit mode also allows clicking any step circle to jump directly to it.
const CREATE_PLAN_STEP_LABELS = [
  'Basics & Marketing',
  'Limits & Sync Scope',
  'Capabilities & Trial',
  'Prices',
];
const EDIT_PLAN_STEP_LABELS = [
  'Basics & Marketing',
  'Limits & Sync Scope',
  'Capabilities & Trial',
  'Prices',
];

function PlanFormDialog(
  props:
    | { mode: 'create'; gateway?: PaymentGateway }
    | { mode: 'edit'; plan: AdminApiPlan; gateway?: PaymentGateway },
) {
  const { mode, gateway = 'stripe' } = props;
  const plan = mode === 'edit' ? props.plan : undefined;
  const stepLabels =
    mode === 'create' ? CREATE_PLAN_STEP_LABELS : EDIT_PLAN_STEP_LABELS;
  const totalSteps = stepLabels.length;

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [tagline, setTagline] = useState('');
  const [planIconKey, setPlanIconKey] = useState<PlanIconKey>('general');
  const [ctaLabel, setCtaLabel] = useState('');
  const [highlighted, setHighlighted] = useState(false);
  const [sellable, setSellable] = useState(false);
  const [showOnPricing, setShowOnPricing] = useState(false);
  const [marketingFeatures, setMarketingFeatures] = useState('');
  const [features, setFeatures] = useState<Record<string, string>>(
    defaultFeatureValues(),
  );
  // Create mode: keys the admin picks to lock permanently once the plan is published.
  const [lockedKeys, setLockedKeys] = useState<Set<string>>(new Set());
  // Prices staged in step 4, not yet submitted — entirely optional, any number can be queued.
  const [stagedPrices, setStagedPrices] = useState<
    { amount: string; interval: BillingInterval; discount: string }[]
  >([]);
  const [loadingPriceId, setLoadingPriceId] = useState<string | null>(null);

  const addPrice = useAddPriceMutation();
  const create = useCreatePlanMutation();
  const update = useUpdatePlanMutation();
  const updateFeatures = useUpdateFeaturesMutation();
  const updatePrice = useUpdatePriceMutation();
  const syncRazorpay = useSyncPlanToRazorpayMutation();
  const isPending =
    addPrice.isPending ||
    create.isPending ||
    update.isPending ||
    updateFeatures.isPending ||
    syncRazorpay.isPending;

  // Edit mode: keys already locked at a prior publish — disabled + badged, can't be changed here.
  const existingLockedKeys = useMemo(
    () => new Set(plan?.lockedFields ?? []),
    [plan?.lockedFields],
  );

  const onOpenChange = (next: boolean) => {
    if (next) {
      setStep(1);
      setNameError(null);
      setStagedPrices([]);
      if (mode === 'edit' && plan) {
        setName(plan.name);
        setDescription(plan.description ?? '');
        setSortOrder(String(plan.sortOrder));
        setIsActive(plan.isActive);
        setTagline(plan.features[TAGLINE_KEY] ?? '');
        setPlanIconKey(
          resolvePlanIconKey(plan.features[PLAN_ICON_FEATURE_KEY], plan.name),
        );
        setCtaLabel(plan.features[CTA_LABEL_KEY] ?? '');
        setHighlighted(plan.features[HIGHLIGHTED_KEY] === 'true');
        setSellable(plan.features[SELLABLE_KEY] === 'true');
        setShowOnPricing(plan.features[SHOW_ON_PRICING_KEY] === 'true');
        setMarketingFeatures(
          valueToLines(plan.features[MARKETING_FEATURES_KEY]),
        );
        // Seed every schema field from the plan's stored value, falling back to the schema
        // default for keys the plan doesn't have a row for yet (e.g. an older plan created
        // before a new feature key existed).
        const seeded = defaultFeatureValues();
        for (const f of PLAN_FEATURE_FIELDS) {
          if (plan.features[f.key] != null)
            seeded[f.key] = plan.features[f.key];
        }
        setFeatures(seeded);
        setLockedKeys(new Set());
      } else {
        setName('');
        setDescription('');
        setSortOrder('0');
        setIsActive(true);
        setTagline('');
        setPlanIconKey('general');
        setCtaLabel('');
        setHighlighted(false);
        setSellable(false);
        setShowOnPricing(false);
        setMarketingFeatures('');
        setFeatures(defaultFeatureValues());
        setLockedKeys(new Set());
      }
    }
    setOpen(next);
  };

  const setFeature = (key: string, value: string) => {
    if (mode === 'edit' && existingLockedKeys.has(key)) return;
    setFeatures((prev) => ({ ...prev, [key]: value }));
  };

  const toggleLock = (key: string, locked: boolean) =>
    setLockedKeys((prev) => {
      const next = new Set(prev);
      if (locked) next.add(key);
      else next.delete(key);
      return next;
    });

  const goToStep = (target: number) => {
    if (mode === 'create' && target > step && step === 1 && !name.trim()) {
      setNameError('Plan name is required.');
      return;
    }
    setStep(Math.min(totalSteps, Math.max(1, target)));
  };

  const buildFeaturesPayload = (): Record<string, string> => ({
    ...features,
    [CTA_LABEL_KEY]: ctaLabel.trim(),
    [TAGLINE_KEY]: tagline.trim(),
    [PLAN_ICON_FEATURE_KEY]: planIconKey,
    [HIGHLIGHTED_KEY]: highlighted ? 'true' : 'false',
    [SELLABLE_KEY]: sellable ? 'true' : 'false',
    [SHOW_ON_PRICING_KEY]: showOnPricing ? 'true' : 'false',
    [MARKETING_FEATURES_KEY]: linesToValue(marketingFeatures),
  });

  // Both wizards now add prices through the shared AddPriceDialog popup: edit mode saves
  // immediately (the popup has the plan), create mode has no plan id yet so the popup hands
  // values back via onStage to queue here and create them on the wizard's final Save below.
  const removeStagedPrice = (index: number) =>
    setStagedPrices((prev) => prev.filter((_, i) => i !== index));

  // Create mode only by the time this runs (edit mode's "Add" already saved each price
  // immediately, so stagedPrices stays empty there) — entirely optional either way, an
  // empty staged list submits zero requests.
  const submitStagedPrices = async (planId: string) => {
    for (const staged of stagedPrices) {
      await addPrice.mutateAsync({
        id: planId,
        body: {
          amount: Math.round(Number(staged.amount) * 100), // dollars → cents
          billingInterval: staged.interval,
          discountPercent: staged.discount.trim()
            ? Number(staged.discount)
            : null,
        },
      });
    }
  };

  const submit = async () => {
    if (!name.trim()) {
      setNameError('Plan name is required.');
      setStep(1);
      return;
    }
    try {
      if (mode === 'create') {
        const createdPlan = await create.mutateAsync({
          name: name.trim(),
          description: description.trim() || undefined,
          sortOrder: Number(sortOrder) || 0,
          isActive,
          features: buildFeaturesPayload(),
          lockedFields: Array.from(lockedKeys),
        });
        await submitStagedPrices(createdPlan.id);
        if (
          gateway === 'razorpay' &&
          isActive &&
          stagedPrices.some((p) => p.interval !== 'day')
        ) {
          try {
            await syncRazorpay.mutateAsync(createdPlan.id);
            showToast.success('Plan created and synced to Razorpay.');
          } catch (syncErr) {
            showToast.error(
              `Plan created, but Razorpay sync failed: ${getUserFriendlyError(syncErr as never)}`,
            );
          }
        } else {
          showToast.success('Plan created.');
        }
      } else if (plan) {
        await update.mutateAsync({
          id: plan.id,
          body: {
            name: name.trim() || plan.name,
            description: description.trim(),
            sortOrder: Number(sortOrder) || 0,
            isActive,
          },
        });
        await updateFeatures.mutateAsync({
          id: plan.id,
          features: buildFeaturesPayload(),
        });
        showToast.success('Plan updated.');
      }
      setOpen(false);
    } catch (err) {
      showToast.error(getUserFriendlyError(err as never));
    }
  };

  const isLastStep = step === totalSteps;
  const isDirty =
    mode === 'create'
      ? name.trim() !== '' || description.trim() !== '' || step > 1
      : step > 1;

  const pricesByInterval = plan
    ? ALL_BILLING_INTERVALS.map((interval) => ({
        interval,
        prices: plan.prices.filter((p) => p.billingInterval === interval),
      })).filter((group) => group.prices.length > 0)
    : [];

  return (
    <>
      {mode === 'create' ? (
        <Button onClick={() => onOpenChange(true)}>
          <Plus className="size-4" /> New plan
        </Button>
      ) : (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Edit plan"
          onClick={() => onOpenChange(true)}
        >
          <PenBoxIcon />
        </Button>
      )}
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={mode === 'create' ? 'New plan' : `Edit ${plan?.name}`}
        description={
          mode === 'create'
            ? gateway === 'razorpay'
              ? 'Creates the plan and syncs eligible Monthly/Yearly prices to Razorpay.'
              : 'Creates a Stripe product with these initial feature/limit values.'
            : existingLockedKeys.size > 0
              ? `${existingLockedKeys.size} field(s) were locked when this plan was published and can't be changed.`
              : gateway === 'razorpay'
                ? 'Updates plan details, features, and prices.'
                : 'Changes sync to the Stripe product.'
        }
        size="lg"
        isDirty={isDirty}
        currentStep={step}
        totalSteps={totalSteps}
        stepLabels={stepLabels}
        onStepClick={mode === 'edit' ? goToStep : undefined}
        footer={(requestClose) => (
          <>
            <Button
              variant="outline"
              onClick={() => (step > 1 ? goToStep(step - 1) : requestClose())}
              disabled={isPending}
            >
              {step > 1 ? 'Back' : 'Cancel'}
            </Button>
            {mode === 'edit' ? (
              // Edit mode's steps are freely navigable (clickable step circles), so Save is
              // always available here too — no need to click through to the last step just to
              // save a change made on an earlier one.
              <>
                {!isLastStep && (
                  <Button
                    variant="outline"
                    onClick={() => goToStep(step + 1)}
                    disabled={isPending}
                  >
                    Next
                  </Button>
                )}
                <Button onClick={submit} disabled={isPending}>
                  {isPending && <Loader2 className="size-4 animate-spin" />}
                  Save changes
                </Button>
              </>
            ) : isLastStep ? (
              <Button onClick={submit} disabled={isPending}>
                {isPending && <Loader2 className="size-4 animate-spin" />}
                Create plan
              </Button>
            ) : (
              <Button onClick={() => goToStep(step + 1)}>Next</Button>
            )}
          </>
        )}
      >
        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="plan-name" required>
                Name
              </Label>
              <Input
                id="plan-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="e.g. Growth"
                aria-invalid={!!nameError}
              />
              {nameError && (
                <p className="text-destructive text-xs">{nameError}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-desc">Description</Label>
              <Textarea
                id="plan-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Internal description"
                rows={3}
                className="field-sizing-fixed min-w-0 [overflow-wrap:anywhere]"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="plan-order">Sort order</Label>
                <Input
                  id="plan-order"
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="plan-status">Status</Label>
                <Select
                  value={isActive ? 'active' : 'inactive'}
                  onValueChange={(v) => setIsActive(v === 'active')}
                >
                  <SelectTrigger id="plan-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {mode === 'create' && (
              <p className="text-muted-foreground -mt-4 text-xs">
                Archived plans are hidden from the pricing page and can be
                activated later by editing them.
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="plan-tagline">Pricing page tagline</Label>
              <Input
                id="plan-tagline"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Short subtitle shown under the plan name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-icon">Plan icon</Label>
              <Select
                value={planIconKey}
                disabled={
                  mode === 'edit' &&
                  existingLockedKeys.has(PLAN_ICON_FEATURE_KEY)
                }
                onValueChange={(value) =>
                  setPlanIconKey(resolvePlanIconKey(value, ''))
                }
              >
                <SelectTrigger id="plan-icon" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLAN_ICON_OPTIONS.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      <PlanIcon iconKey={option.key} className="size-4" />
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">
                Shown on the plan card. New plan names use General until you
                choose an icon.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <ToggleCard
                label="Highlighted"
                description='Show a "Most Popular" badge on the pricing page.'
                checked={highlighted}
                onCheckedChange={setHighlighted}
              />
              <ToggleCard
                label="Sellable"
                description='Show a buy button instead of "Contact us".'
                checked={sellable}
                onCheckedChange={setSellable}
              />
              <ToggleCard
                label="Show on pricing page"
                description="Public plans appear on the marketing site; turn off to keep this plan admin/internal-only."
                checked={showOnPricing}
                onCheckedChange={setShowOnPricing}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cta-label">Purchase button label</Label>
              <Input
                id="cta-label"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder='Defaults to "Subscribe"'
              />
              <p className="text-muted-foreground text-xs">
                Shown on the pricing card's buy button. Leave blank to use the
                default.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="marketing-features">
                Pricing card feature list (one per line)
              </Label>
              <Textarea
                id="marketing-features"
                value={marketingFeatures}
                onChange={(e) => setMarketingFeatures(e.target.value)}
                rows={5}
                className="field-sizing-fixed min-w-0 [overflow-wrap:anywhere]"
                placeholder={
                  '2 projects, 10 sync jobs\nUp to 25,000 records/month\n...'
                }
              />
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-5">
            {mode === 'create' && (
              <p className="text-muted-foreground text-xs">
                Check "Lock" next to any field you never want changed again —
                once this plan is created, those fields become permanently
                read-only.
              </p>
            )}
            <FeatureGroupStep
              groups={CREATE_PLAN_STEP_GROUPS[0]}
              features={features}
              setFeature={setFeature}
              lockable={mode === 'create'}
              lockedSet={lockedKeys}
              onToggleLock={toggleLock}
              lockedKeys={mode === 'edit' ? existingLockedKeys : undefined}
            />
          </div>
        )}
        {step === 3 && (
          <div className="space-y-5">
            <FeatureGroupStep
              groups={CREATE_PLAN_STEP_GROUPS[1]}
              features={features}
              setFeature={setFeature}
              lockable={mode === 'create'}
              lockedSet={lockedKeys}
              onToggleLock={toggleLock}
              lockedKeys={mode === 'edit' ? existingLockedKeys : undefined}
            />
          </div>
        )}
        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-4 rounded-3xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Add a price</p>
                  <p className="text-muted-foreground text-xs">
                    {mode === 'edit'
                      ? gateway === 'razorpay'
                        ? 'Opens the add-price dialog and syncs active Monthly/Yearly prices to Razorpay.'
                        : 'Opens the add-price dialog and saves to Stripe immediately.'
                      : gateway === 'razorpay'
                        ? 'Add Monthly or Yearly prices to sync this plan to Razorpay on save. Daily prices are Stripe-only.'
                        : 'Opens the add-price dialog; queued prices are created once you save the plan.'}
                  </p>
                </div>
                {mode === 'edit' && plan ? (
                  <AddPriceDialog plan={plan} gateway={gateway} />
                ) : (
                  <AddPriceDialog
                    planName={name.trim() || 'new plan'}
                    gateway={gateway}
                    onStage={(staged) =>
                      setStagedPrices((prev) => [...prev, staged])
                    }
                  />
                )}
              </div>
              {stagedPrices.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {stagedPrices.map((staged, i) => (
                    <Badge
                      key={i}
                      variant="secondary"
                      className="gap-1.5 rounded-full py-1 pr-1 pl-3 text-xs"
                    >
                      {money(
                        Math.round(Number(staged.amount) * 100) || 0,
                        'usd',
                      )}
                      /{staged.interval}
                      {staged.discount.trim() && ` · ${staged.discount}% off`}
                      <Button
                        type="button"
                        onClick={() => removeStagedPrice(i)}
                        variant="ghost"
                        size="icon-xs"
                        className="hover:text-destructive ml-1 size-5"
                        title="Remove"
                        aria-label={`Remove ${staged.interval} staged price`}
                      >
                        <X className="size-3" />
                      </Button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {mode === 'edit' && plan && pricesByInterval.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Existing prices</p>
                {pricesByInterval.map((group) => (
                  <PriceGroup
                    key={group.interval}
                    plan={plan}
                    interval={group.interval}
                    prices={group.prices}
                    gateway={gateway}
                    update={updatePrice}
                    loadingPriceId={loadingPriceId}
                    setLoadingPriceId={setLoadingPriceId}
                  />
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                No prices exist for this plan yet. Use '+ Add price' on the plan
                card to add prices.
              </p>
            )}
          </div>
        )}
      </FormDialog>
    </>
  );
}

/**
 * Active/Inactive control for a plan, matching the job/project status dropdown: a status pill
 * that opens a menu to switch status, with a confirmation before either change. Deactivating a
 * plan hides it everywhere and strips its features from current subscribers, so the confirm
 * copy spells that out.
 */
function PlanStatusDropdown({ plan }: { plan: AdminApiPlan }) {
  const update = useUpdatePlanMutation();
  const { confirm } = useConfirmDialog();
  const tinted = useBadgeAppearance() === 'tinted';

  const change = (next: boolean) => {
    if (next === plan.isActive || update.isPending) return;
    confirm({
      variant: 'danger',
      title: `${next ? 'Activate' : 'Deactivate'} ${plan.name}?`,
      description:
        'The plan is hidden from the pricing page and its Stripe product is archived. Existing subscribers are not affected. You can re-activate it later by editing it.',
      requireType: 'DELETE',
      confirmLabel: next ? 'Activate' : 'Deactivate',
      onConfirm: () =>
        update.mutate(
          { id: plan.id, body: { isActive: next } },
          {
            onSuccess: () =>
              showToast.success(next ? 'Plan activated.' : 'Plan deactivated.'),
            onError: (err) =>
              showToast.error(getUserFriendlyError(err as never)),
          },
        ),
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={update.isPending}>
        <Button
          variant={tinted ? 'ghost' : 'outline'}
          size="sm"
          shape="pill"
          data-badge-control={tinted ? 'tinted' : undefined}
          className={cn(
            'group transition-all duration-300',
            tinted && 'border-0 shadow-none',
            tinted && badgeToneClasses[plan.isActive ? 'success' : 'muted'],
          )}
          title="Change plan status"
        >
          <StatusBadge
            variant="menu"
            status={plan.isActive ? 'active' : 'inactive'}
          />
          <ChevronDown className="text-muted-foreground size-4 transition-transform group-data-[state=open]:rotate-180" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="start">
        <DropdownMenuLabel>Change plan status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={plan.isActive}
          onSelect={() => change(true)}
        >
          <StatusBadge status="active" variant="menu" />
          {plan.isActive && <Check className="text-primary ml-auto size-4" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!plan.isActive}
          onSelect={() => change(false)}
        >
          <StatusBadge status="inactive" variant="menu" />
          {!plan.isActive && <Check className="text-primary ml-auto size-4" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ResyncPlanButton({ plan }: { plan: AdminApiPlan }) {
  const resync = useResyncPlanMutation();

  const run = async () => {
    try {
      const { relinked } = await resync.mutateAsync(plan.id);
      showToast.success(
        relinked.length
          ? `Re-synced ${relinked.length} price(s).`
          : 'Already in sync.',
      );
    } catch (err) {
      showToast.error(getUserFriendlyError(err as never));
    }
  };

  return (
    <Button
      size="icon-sm"
      variant="ghost"
      onClick={run}
      disabled={!plan.stripeProductId || resync.isPending || !plan.isActive}
      title="Re-sync prices with Stripe"
    >
      {resync.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
    </Button>
  );
}

function SyncToRazorpayButton({ plan }: { plan: AdminApiPlan }) {
  const sync = useSyncPlanToRazorpayMutation();
  const run = async () => {
    try {
      await sync.mutateAsync(plan.id);
      showToast.success('Plan synced to Razorpay.');
    } catch (err) {
      showToast.error(getUserFriendlyError(err as never));
    }
  };
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      onClick={run}
      disabled={sync.isPending}
      title="Create Razorpay plans for this plan's active prices"
    >
      {sync.isPending ? (
        <Loader2 className="size-3 animate-spin" />
      ) : (
        <ArrowLeftRight className="size-3" />
      )}
      Sync to Razorpay
    </Button>
  );
}

function PlanCard({
  plan,
  gateway = 'stripe',
}: {
  plan: AdminApiPlan;
  gateway?: PaymentGateway;
}) {
  const inactive = !plan.isActive;
  // Shared across all of this plan's interval groups (Monthly/Yearly/Daily) so activating or
  // deactivating one price disables every other price-toggle button on this plan card, not
  // just the ones in the same interval — prevents overlapping/duplicate price updates.
  const priceUpdate = useUpdatePriceMutation();
  const [loadingPriceId, setLoadingPriceId] = useState<string | null>(null);
  return (
    <Card className="flex flex-col">
      {/* Content dims when archived, but the header (with the status control) stays crisp so the
          plan can be reactivated from here. Edit also stays outside the dim as a second path. */}
      <div className="flex flex-1 flex-col gap-(--card-spacing)">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 font-semibold">
            {plan.name}
            <PlanStatusDropdown plan={plan} />
            {plan.features[SHOW_ON_PRICING_KEY] === 'true' ? (
              <Badge
                variant="outline"
                className="gap-1 text-[10px] font-normal"
              >
                <Eye className="size-3" /> On pricing page
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-muted-foreground gap-1 text-[10px] font-normal"
              >
                <EyeOff className="size-3" /> Internal only
              </Badge>
            )}
            <span className="text-muted-foreground text-xs font-normal">
              #{plan.sortOrder}
            </span>
          </CardTitle>
          <CardDescription>
            {plan.description ?? 'No description'}
          </CardDescription>
        </CardHeader>

        <CardContent
          className={cn(
            'flex flex-1 flex-col space-y-4',
            inactive && 'opacity-60',
          )}
        >
          {/* Pricing */}
          {plan.prices.length === 0 ? (
            <p className="text-muted-foreground text-sm">No prices yet.</p>
          ) : (
            <div className="space-y-2">
              {ALL_BILLING_INTERVALS.map((interval) => ({
                interval,
                prices: plan.prices.filter(
                  (p) => p.billingInterval === interval,
                ),
              }))
                .filter((group) => group.prices.length > 0)
                .map((group) => (
                  <PriceGroup
                    key={group.interval}
                    plan={plan}
                    interval={group.interval}
                    prices={group.prices}
                    gateway={gateway}
                    update={priceUpdate}
                    loadingPriceId={loadingPriceId}
                    setLoadingPriceId={setLoadingPriceId}
                  />
                ))}
            </div>
          )}
          {/* Features & limits */}
          <div className="bg-muted space-y-2 rounded-3xl p-3">
            <p className="text-xs font-bold tracking-wide uppercase">
              Features & Limits
            </p>
            <div className="space-y-1.5">
              {SUMMARY_FEATURE_KEYS.map((key) => {
                const field = PLAN_FEATURE_FIELDS.find((f) => f.key === key);
                if (!field) return null;
                const Icon = SUMMARY_FEATURE_ICONS[key];
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between border-b py-1 text-sm last:border-b-0"
                  >
                    <span className="text-muted-foreground flex items-center gap-2">
                      <Icon className="text-primary size-3.5" />
                      {SUMMARY_FEATURE_LABELS[key]}
                    </span>
                    <span className="font-semibold">
                      {formatFeatureValue(field, plan.features[key])}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </div>

      {/* Plan actions — Edit is always enabled (it's how an archived plan gets
          reactivated); the rest disable for real (not just fade) once archived. Add price is
          the one labeled action (it's the thing an admin comes to a plan card to do most), the
          rest are compact icon buttons so the footer stays a single tidy row. */}
      <CardFooter className="justify-between gap-2 border-t">
        <AddPriceDialog plan={plan} gateway={gateway} disabled={inactive} />
        <div className="flex flex-wrap items-center justify-end gap-1">
          {plan.isActive && planHasUnsyncedRazorpay(plan) && (
            <SyncToRazorpayButton plan={plan} />
          )}
          <PlanFormDialog mode="edit" plan={plan} gateway={gateway} />
          <ResyncPlanButton plan={plan} />
        </div>
      </CardFooter>
    </Card>
  );
}

export default function PlanManagementPage() {
  const { data, isLoading, isError, refetch } = useAdminPlansQuery();
  const configQuery = usePublicPaymentConfigQuery();
  const activeGateway: PaymentGateway =
    configQuery.data?.activeGateway ?? 'stripe';
  // Default the tab to the gateway currently taking payments; the admin can switch.
  const [selectedGateway, setSelectedGateway] = useState<PaymentGateway | null>(
    null,
  );
  const gateway = selectedGateway ?? activeGateway;

  const gatewayLabel = gateway === 'razorpay' ? 'Razorpay' : 'Stripe';
  const activeGatewayLabel = activeGateway === 'razorpay' ? 'Razorpay' : 'Stripe';
  const visiblePlans =
    !isLoading && !isError && data
      ? data.filter((plan) => planOnGateway(plan, gateway))
      : [];
  const hasUnverifiedRazorpayCurrency =
    gateway === 'razorpay' &&
    visiblePlans.some(
      (plan) =>
        plan.isActive &&
        plan.prices.some(
          (p) =>
            p.isActive &&
            p.billingInterval !== 'day' &&
            !!p.razorpayPlanId &&
            p.razorpaySupported === false,
        ),
    );

  const header = (
    <ManagementCardHeader
      title="Plan Management"
      subtitle="Manage the plan catalogue, pricing, and feature limits. Each gateway shows the plans buyable on it."
      icon={Package}
      count={visiblePlans.length}
      countLabel={visiblePlans.length === 1 ? 'plan' : 'plans'}
      isLoading={isLoading}
      action={<PlanFormDialog mode="create" gateway={gateway} />}
    >
      <div className="bg-muted/40 border-border/70 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs">
        <span className="text-muted-foreground">Active checkout:</span>
        <span className="text-foreground font-medium">
          {activeGatewayLabel}
        </span>
      </div>
    </ManagementCardHeader>
  );

  const gatewayTabs = (
    <Tabs
      value={gateway}
      onValueChange={(v) => setSelectedGateway(v as PaymentGateway)}
    >
      <TabsList aria-label="Payment gateway plans">
        <TabsTrigger value="stripe" className="gap-1.5">
          Stripe
          {activeGateway === 'stripe' && (
            <StatusBadge status="active" size="xs" />
          )}
        </TabsTrigger>
        <TabsTrigger value="razorpay" className="gap-1.5">
          Razorpay
          {activeGateway === 'razorpay' && (
            <StatusBadge status="active" size="xs" />
          )}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  if (isLoading) {
    return (
      <div className="animate-fade-in-up w-full space-y-4">
        {gatewayTabs}
        {header}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-56 w-full rounded-3xl" />
          <Skeleton className="h-56 w-full rounded-3xl" />
          <Skeleton className="h-56 w-full rounded-3xl" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="animate-fade-in-up w-full space-y-4">
        {gatewayTabs}
        {header}
        <ErrorState
          description="We couldn't load the plan catalogue."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="animate-fade-in-up w-full space-y-4">
      {gatewayTabs}
      {header}
      <div className="space-y-4">
        {hasUnverifiedRazorpayCurrency && (
          <Alert>
            <AlertTriangle />
            <AlertTitle>
              Razorpay currency verification required for checkout
            </AlertTitle>
            <AlertDescription>
              Plans synced to Razorpay in unverified currencies are hidden from{' '}
              <code>/dashboard</code> and checkout until that currency is
              attested under{' '}
              <strong>
                Super Admin → System → Payment Gateways → Razorpay → Edit
              </strong>{' '}
              (or via <code>RAZORPAY_VERIFIED_KEY_ID</code> and{' '}
              <code>RAZORPAY_VERIFIED_CURRENCIES</code>).
            </AlertDescription>
          </Alert>
        )}
        {data.length === 0 ? (
          <Card className="py-4">
            <EmptyState
              icon={Package}
              title="No plans yet"
              description="Create a plan to start building your pricing catalogue."
            />
          </Card>
        ) : visiblePlans.length === 0 ? (
          <Card className="py-4">
            <EmptyState
              icon={Package}
              title={`No plans on ${gatewayLabel} yet`}
              description={
                gateway === 'razorpay'
                  ? 'Open a plan on the Stripe tab and use “Sync to Razorpay” to make it available here.'
                  : 'No plans have an active Stripe price yet.'
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visiblePlans.map((plan) => (
              <PlanCard key={plan.id} plan={plan} gateway={gateway} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
