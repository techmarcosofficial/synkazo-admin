import { ArrowRight, CircleSlash, Info, Plus, Trash2, Wand2 } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { Rule } from '@/lib/ruleEngine';
import { paramGuide } from '@/lib/ruleGuide';
import {
  VALUE_OPERATORS,
  type PipelineStep,
} from '@/lib/transformRules.shared';
import { cn } from '@/lib/utils';

const CUSTOM = '__custom__';

/** Shows a value the way it will be written: quotes make spaces visible. */
export function ShownValue({ value }: { value: string }) {
  if (value === '') {
    return <span className="text-muted-foreground italic">(empty)</span>;
  }
  return (
    <span className="bg-muted/70 text-foreground rounded px-1 font-mono whitespace-pre">
      {value}
    </span>
  );
}

/** One input of a rule, with its placeholder, hint and fixed or dynamic choices. */
export function RuleParamInput({
  ruleType,
  param,
  label,
  value,
  required,
  invalid,
  onChange,
  choices,
  allowCustomChoice = false,
  idSuffix,
}: {
  ruleType: string;
  param: string;
  label: string;
  value: string;
  required: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
  choices?: { value: string; label?: string }[];
  allowCustomChoice?: boolean;
  idSuffix?: string;
}) {
  const guide = paramGuide(ruleType, param);
  const id = `rule-${ruleType}-${param}${idSuffix ? `-${idSuffix}` : ''}`;
  const hasChoices = Boolean(choices?.length);
  const selectOptions = hasChoices ? choices : guide.options;
  const canUseCustom = hasChoices ? allowCustomChoice : Boolean(guide.allowCustom);
  const inList = selectOptions?.some((o) => o.value === value);
  const [custom, setCustom] = useState(
    Boolean(canUseCustom && value && !inList),
  );

  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="text-muted-foreground block text-[11px] font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      {selectOptions && !custom ? (
        <Select
          value={inList ? value : ''}
          onValueChange={(next) => {
            if (next === CUSTOM) {
              setCustom(true);
              return;
            }
            onChange(next);
          }}
        >
          <SelectTrigger
            id={id}
            size="sm"
            className="h-8 w-full text-xs"
            aria-invalid={invalid}
          >
            <SelectValue
              placeholder={
                hasChoices ? 'Choose destination option…' : 'Choose…'
              }
            />
          </SelectTrigger>
          <SelectContent>
            {selectOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label || option.value}
              </SelectItem>
            ))}
            {canUseCustom && (
              <SelectItem value={CUSTOM}>Custom value…</SelectItem>
            )}
          </SelectContent>
        </Select>
      ) : (
        <div className="flex items-center gap-1.5">
          <Input
            id={id}
            value={value}
            onChange={(e) =>
              onChange(
                guide.numeric
                  ? e.target.value.replace(/[^0-9.\-]/g, '')
                  : e.target.value,
              )
            }
            placeholder={
              guide.placeholder
                ? `e.g. ${guide.placeholder}`
                : required
                  ? 'Required'
                  : undefined
            }
            inputMode={guide.numeric ? 'decimal' : 'text'}
            className="h-8 font-mono text-xs"
            aria-invalid={invalid}
          />
          {custom && selectOptions && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 shrink-0 px-2 text-[11px]"
              onClick={() => setCustom(false)}
            >
              {hasChoices ? 'Options' : 'Presets'}
            </Button>
          )}
        </div>
      )}
      {guide.hint && (
        <p className="text-muted-foreground text-[11px] leading-snug">
          {guide.hint}
        </p>
      )}
    </div>
  );
}

const OPERATORS: Array<{ value: string; label: string }> = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'does not equal' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'ends_with', label: 'ends with' },
  { value: 'is_empty', label: 'is empty' },
  { value: 'is_not_empty', label: 'is not empty' },
  { value: 'gt', label: 'is greater than' },
  { value: 'lt', label: 'is less than' },
  { value: 'matches', label: 'matches pattern' },
];

const THEN_ACTIONS = [
  { value: 'set', label: 'set it to' },
  { value: 'skip_field', label: 'skip this field' },
  { value: 'skip_record', label: 'skip the whole record' },
];

const ELSE_ACTIONS = [
  { value: 'keep', label: 'keep the value' },
  { value: 'set', label: 'set it to' },
  { value: 'skip_field', label: 'skip this field' },
];

/** If → then, written as a sentence: If value [equals] [Yes] then [set it to] [true]. */
export function IfConditionEditor({
  rule,
  onUpdate,
  errors,
}: {
  rule: Rule;
  onUpdate: (rule: Rule) => void;
  errors: string[];
}) {
  const operator = String(rule.operator ?? '');
  const thenAction = String(rule.thenAction ?? '');
  const elseAction = String(rule.elseAction ?? 'keep');
  const needsValue = VALUE_OPERATORS.has(operator);
  const set = (patch: Partial<Rule>) => onUpdate({ ...rule, ...patch });
  const field = 'h-8 text-xs';

  return (
    <div className="space-y-2 px-8 pt-1 pb-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground w-16 shrink-0 font-medium">If value</span>
        <Select value={operator} onValueChange={(v) => set({ operator: v })}>
          <SelectTrigger
            size="sm"
            className={cn(field, 'w-40')}
            aria-label="Condition"
            aria-invalid={errors.includes('operator')}
          >
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {OPERATORS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {needsValue && (
          <Input
            value={String(rule.value ?? '')}
            onChange={(e) => set({ value: e.target.value })}
            placeholder={
              operator === 'matches'
                ? 'e.g. ^\\d{5}$'
                : operator === 'gt' || operator === 'lt'
                  ? 'e.g. 1000'
                  : 'e.g. test'
            }
            aria-label="Compare to"
            aria-invalid={errors.includes('value')}
            className={cn(field, 'w-40 font-mono')}
          />
        )}
        {needsValue && operator !== 'gt' && operator !== 'lt' && (
          <label className="text-muted-foreground flex items-center gap-1.5">
            <Checkbox
              checked={rule.ignoreCase === true}
              onCheckedChange={(c) => set({ ignoreCase: c === true })}
            />
            Ignore case
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground w-16 shrink-0 font-medium">then</span>
        <Select value={thenAction} onValueChange={(v) => set({ thenAction: v })}>
          <SelectTrigger
            size="sm"
            className={cn(field, 'w-44')}
            aria-label="Then"
            aria-invalid={errors.includes('thenAction')}
          >
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {THEN_ACTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {thenAction === 'set' && (
          <Input
            value={String(rule.thenValue ?? '')}
            onChange={(e) => set({ thenValue: e.target.value })}
            placeholder="e.g. true"
            aria-label="Then set it to"
            className={cn(field, 'w-40 font-mono')}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground w-16 shrink-0 font-medium">otherwise</span>
        <Select value={elseAction} onValueChange={(v) => set({ elseAction: v })}>
          <SelectTrigger size="sm" className={cn(field, 'w-44')} aria-label="Otherwise">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ELSE_ACTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {elseAction === 'set' && (
          <Input
            value={String(rule.elseValue ?? '')}
            onChange={(e) => set({ elseValue: e.target.value })}
            placeholder="e.g. false"
            aria-label="Otherwise set it to"
            className={cn(field, 'w-40 font-mono')}
          />
        )}
      </div>
    </div>
  );
}

const LEGACY_TO_OPERATOR: Record<string, string> = {
  if_starts_with: 'starts_with',
  if_ends_with: 'ends_with',
  if_matches_regex: 'matches',
};

export function isLegacyCondition(type: string) {
  return type in LEGACY_TO_OPERATOR;
}

/** The working If → Then version of an older If Starts With / Ends With / Matches rule. */
export function convertLegacyCondition(rule: Rule): Rule {
  const action = String(rule.action ?? '');
  return {
    type: 'if_condition',
    enabled: rule.enabled,
    operator: LEGACY_TO_OPERATOR[rule.type],
    value: String(
      (rule.type === 'if_matches_regex' ? rule.pattern : rule.value) ?? '',
    ),
    thenAction: action ? 'set' : '',
    thenValue: action,
    elseAction: 'keep',
  };
}

export function LegacyConditionNotice({ onConvert }: { onConvert: () => void }) {
  return (
    <div className="border-warning/30 bg-warning/10 mx-8 mb-3 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-[11px]">
      <Info className="text-warning size-3.5 shrink-0" aria-hidden="true" />
      <span className="text-foreground min-w-0 flex-1">
        This older rule never changed values during a sync. Convert it to If →
        Then to make it work.
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        onClick={onConvert}
      >
        <Wand2 className="size-3" aria-hidden="true" />
        Convert
      </Button>
    </div>
  );
}

/** "before → after" for one rule, shown as a subtle footer strip on the card. */
export function StepResult({
  step,
  className,
}: {
  step?: PipelineStep;
  className?: string;
}) {
  if (!step || !step.enabled) return null;
  return (
    <div
      className={cn(
        'border-border/60 bg-muted/25 text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5 rounded-b-xl border-t px-3.5 py-2 text-[11px]',
        className,
      )}
    >
      <span className="text-foreground/75 font-medium">Result:</span>
      {step.notReached ? (
        <span className="italic">Not reached: an earlier rule stopped the value.</span>
      ) : step.skip ? (
        <>
          <ShownValue value={step.input} />
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          <span className="text-destructive flex items-center gap-1 font-medium">
            <CircleSlash className="size-3" aria-hidden="true" />
            {step.skip.skip === 'record'
              ? 'Record not synced'
              : 'Field not sent'}
          </span>
          <span>· {step.skip.reason}</span>
        </>
      ) : step.input === step.output ? (
        <>
          <ShownValue value={step.input} />
          <span>· no change for this value</span>
        </>
      ) : (
        <>
          <ShownValue value={step.input} />
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          <ShownValue value={step.output} />
        </>
      )}
    </div>
  );
}

/** Checkbox toggle for sending unmapped values verbatim & auto-creating HubSpot options. */
export function ValueMapPassThroughToggle({
  checked,
  onCheckedChange,
  paddingClass = '',
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  paddingClass?: string;
}) {
  return (
    <div className={paddingClass || undefined}>
      <label
        className="border-border/70 bg-muted/30 hover:bg-muted/45 flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        <Checkbox
          checked={checked}
          onCheckedChange={(state) => onCheckedChange(state === true)}
          className="mt-0.5"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-foreground font-medium">
            Pass source values as-is & auto-create missing HubSpot options
          </span>
          <span className="text-muted-foreground text-[11px] leading-4">
            Unmapped source values are sent verbatim instead of falling back, and
            Synkazo will try adding missing options to the HubSpot dropdown before
            writing.
          </span>
        </span>
      </label>
    </div>
  );
}

const MAX_VISIBLE_DEST_OPTIONS = 10;

function DestinationOptionsSummary({
  destOptions,
}: {
  destOptions?: { value: string; label: string }[];
}) {
  if (!destOptions?.length) return null;
  const visible = destOptions.slice(0, MAX_VISIBLE_DEST_OPTIONS);
  const hiddenCount = destOptions.length - visible.length;
  return (
    <div className="bg-muted/20 border-border/60 space-y-1.5 rounded-lg border px-3 py-2">
      <p className="text-muted-foreground text-[11px] font-medium">
        Available destination options ({destOptions.length})
      </p>
      <div className="flex flex-wrap gap-1">
        {visible.map((option) => (
          <Badge
            key={option.value}
            variant="secondary"
            className="h-5 px-1.5 text-[11px] font-normal"
            title={
              option.label && option.label !== option.value
                ? `${option.label} (${option.value})`
                : option.value
            }
          >
            {option.label || option.value}
          </Badge>
        ))}
        {hiddenCount > 0 && (
          <Badge
            variant="outline"
            className="text-muted-foreground h-5 px-1.5 text-[11px] font-normal"
            title={destOptions
              .slice(MAX_VISIBLE_DEST_OPTIONS)
              .map((o) => o.label || o.value)
              .join(', ')}
          >
            +{hiddenCount} more
          </Badge>
        )}
      </div>
    </div>
  );
}

/** Shared source → destination pair table used by both ValueMapEditor and ValueMappingEditor. */
function ValuePairEditorCore({
  rule,
  destOptions,
  onUpdate,
  showErrors,
  requireDestination,
  emptyMessage,
  subtitle,
  headerSlot,
}: {
  rule: Rule;
  destOptions?: { value: string; label: string }[];
  onUpdate: (rule: Rule) => void;
  showErrors: boolean;
  requireDestination: boolean;
  emptyMessage: string;
  subtitle: string;
  headerSlot?: React.ReactNode;
}) {
  const map = (rule.map ?? {}) as Record<string, string>;
  const entries = Object.entries(map);

  const writeEntries = (next: [string, string][]) =>
    onUpdate({ ...rule, map: Object.fromEntries(next) });

  const renameKey = (index: number, key: string) => {
    const next = entries.map((e, i) => (i === index ? [key, e[1]] : e)) as [
      string,
      string,
    ][];
    writeEntries(next);
  };

  const setValue = (index: number, value: string) => {
    const next = entries.map((e, i) => (i === index ? [e[0], value] : e)) as [
      string,
      string,
    ][];
    writeEntries(next);
  };

  return (
    <div className="space-y-2.5">
      {headerSlot}
      <DestinationOptionsSummary destOptions={destOptions} />
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-foreground text-xs font-medium">
            Explicit value pairs
          </span>
          {entries.length > 0 && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {entries.length}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground text-[11px] leading-4">
          {subtitle}
        </p>
      </div>

      {entries.length === 0 ? (
        <p className="border-border/70 bg-muted/20 text-muted-foreground rounded-lg border border-dashed px-3 py-2.5 text-xs">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-1.5">
          <div className="text-muted-foreground grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_28px] items-center gap-2 text-[11px] font-medium">
            <span>
              Source value <span className="text-destructive">*</span>
            </span>
            <span />
            <span>
              Destination value{' '}
              {requireDestination ? (
                <span className="text-destructive">*</span>
              ) : (
                <span className="font-normal">(optional)</span>
              )}
            </span>
            <span />
          </div>
          {entries.map(([from, to], i) => {
            const hasUnknownDestValue =
              Boolean(to) &&
              Boolean(destOptions?.length) &&
              !destOptions?.some((o) => o.value === to);
            return (
              <div
                key={i}
                className="grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_28px] items-center gap-2"
              >
                <Input
                  value={from}
                  onChange={(e) => renameKey(i, e.target.value)}
                  placeholder="Source value"
                  className="h-8 font-mono text-xs"
                  aria-invalid={showErrors && !from.trim()}
                />
                <ArrowRight
                  className="text-muted-foreground size-3.5 justify-self-center"
                  aria-hidden="true"
                />
                {destOptions?.length ? (
                  <Select value={to} onValueChange={(v) => setValue(i, v)}>
                    <SelectTrigger
                      size="sm"
                      className="h-8 w-full text-xs"
                      aria-invalid={
                        requireDestination && showErrors && !to.trim()
                      }
                    >
                      <SelectValue
                        placeholder={
                          requireDestination
                            ? 'Destination value'
                            : 'Destination option'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {hasUnknownDestValue && (
                        <SelectItem value={to}>{to}</SelectItem>
                      )}
                      {destOptions.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label || o.value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={to}
                    onChange={(e) => setValue(i, e.target.value)}
                    placeholder="Destination value"
                    className="h-8 font-mono text-xs"
                    aria-invalid={
                      requireDestination && showErrors && !to.trim()
                    }
                  />
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Remove value mapping"
                  className="text-muted-foreground hover:text-destructive size-7"
                  onClick={() =>
                    writeEntries(
                      entries.filter((_, j) => j !== i) as [string, string][],
                    )
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        size="xs"
        className="h-7 self-start text-xs"
        onClick={() =>
          writeEntries([...entries, ['', '']] as [string, string][])
        }
      >
        <Plus className="mr-1 size-3" /> Add Value Pair
      </Button>
    </div>
  );
}

/** Editor for `value_map` rules, shared between Data Cleaning drawer and Rule Builder modal. */
export function ValueMapEditor({
  rule,
  destOptions,
  onUpdate,
  showErrors,
}: {
  rule: Rule;
  destOptions?: { value: string; label: string }[];
  onUpdate: (rule: Rule) => void;
  showErrors: boolean;
}) {
  return (
    <ValuePairEditorCore
      rule={rule}
      destOptions={destOptions}
      onUpdate={onUpdate}
      showErrors={showErrors}
      requireDestination={false}
      subtitle={
        rule.passThrough
          ? 'Optional — add pairs only to rename specific source values.'
          : 'Map each source value to its target destination value.'
      }
      emptyMessage={
        rule.passThrough
          ? 'Unmapped values will pass through as-is. Add pairs below only to rename specific values.'
          : 'No values mapped yet. Add a pair for each source value to convert.'
      }
    />
  );
}

/** Editor for `value_mapping` (normalized) rules, shared across rule editors. */
export function ValueMappingEditor({
  rule,
  destOptions,
  onUpdate,
  showErrors,
}: {
  rule: Rule;
  destOptions?: { value: string; label: string }[];
  onUpdate: (rule: Rule) => void;
  showErrors: boolean;
}) {
  const norm = rule.normalization ?? {};
  const setNorm = (patch: Partial<typeof norm>) =>
    onUpdate({ ...rule, normalization: { ...norm, ...patch } });

  return (
    <ValuePairEditorCore
      rule={rule}
      destOptions={destOptions}
      onUpdate={onUpdate}
      showErrors={showErrors}
      requireDestination
      subtitle="Normalize input and lookup keys before matching each pair."
      emptyMessage="No values mapped yet — add one for each source value this field can hold."
      headerSlot={
        <div className="bg-muted/25 border-border/60 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5">
            <Switch
              checked={!!norm.trim}
              onCheckedChange={(v) => setNorm({ trim: v })}
              className="scale-90"
            />
            <span className="text-muted-foreground text-[11px]">Trim</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <Switch
              checked={!!norm.lowercase}
              onCheckedChange={(v) => setNorm({ lowercase: v })}
              className="scale-90"
            />
            <span className="text-muted-foreground text-[11px]">Lowercase</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <Switch
              checked={!!norm.replaceUnderscoreAndHyphenWithSpace}
              onCheckedChange={(v) =>
                setNorm({ replaceUnderscoreAndHyphenWithSpace: v })
              }
              className="scale-90"
            />
            <span className="text-muted-foreground text-[11px]">
              _ / - to space
            </span>
          </label>
        </div>
      }
    />
  );
}
