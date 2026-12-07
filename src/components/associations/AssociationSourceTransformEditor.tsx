import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  RULE_DEFINITIONS,
  executeRulePipeline,
  type Rule,
  type RuleDefinition,
} from '@/lib/ruleEngine';
import { cn } from '@/lib/utils';

const QUICK_RULES: Array<{
  type: string;
  label: string;
  defaults: Rule;
}> = [
  {
    type: 'prefix',
    label: 'Add Prefix',
    defaults: { type: 'prefix', value: '', enabled: true },
  },
  {
    type: 'suffix',
    label: 'Add Postfix',
    defaults: { type: 'suffix', value: '', enabled: true },
  },
  {
    type: 'uppercase',
    label: 'UPPERCASE',
    defaults: { type: 'uppercase', enabled: true },
  },
  {
    type: 'lowercase',
    label: 'lowercase',
    defaults: { type: 'lowercase', enabled: true },
  },
  {
    type: 'trim',
    label: 'Trim',
    defaults: { type: 'trim', enabled: true },
  },
  {
    type: 'replace',
    label: 'Find & Replace',
    defaults: { type: 'replace', find: '', replacement: '', enabled: true },
  },
];

const UNSUPPORTED_COMPLEX_TYPES = new Set([
  'if_condition',
  'value_map',
  'value_mapping',
]);

const AVAILABLE_RULES: RuleDefinition[] = RULE_DEFINITIONS.filter(
  (r) => !r.legacy && !UNSUPPORTED_COMPLEX_TYPES.has(r.type),
);

const REQUIRED_PARAMS: Record<string, string[]> = {
  prefix: ['value'],
  suffix: ['value'],
  replace: ['find'],
  remove_text: ['find'],
  regex_replace: ['pattern'],
  char_limit: ['value'],
  word_limit: ['value'],
  min_length: ['value'],
  max_length: ['value'],
  skip_if_equals: ['value'],
  skip_if_contains: ['find'],
  default_if_empty: ['value'],
  replace_if_contains: ['find'],
  if_starts_with: ['value', 'action'],
  if_ends_with: ['value', 'action'],
  if_matches_regex: ['pattern', 'action'],
  round: ['decimals'],
  decimal_format: ['decimals'],
  currency_format: ['currency'],
  math_add: ['value'],
  math_subtract: ['value'],
  math_multiply: ['value'],
  math_divide: ['value'],
  date_format: ['format'],
  timezone: ['tz'],
  date_add: ['days'],
  date_subtract: ['days'],
  split_by_space: ['index'],
  split_by_delimiter: ['delimiter', 'index'],
};

const PARAM_LABELS: Record<
  string,
  { label: string; placeholder: string; type?: 'text' | 'number' }
> = {
  value: { label: 'Value', placeholder: 'e.g. WO-' },
  find: { label: 'Find', placeholder: 'Text to find' },
  replacement: { label: 'Replace with', placeholder: 'Replacement (optional)' },
  pattern: { label: 'Regex pattern', placeholder: 'e.g. ^0+' },
  delimiter: { label: 'Delimiter', placeholder: 'e.g. -' },
  index: { label: 'Part index', placeholder: '0', type: 'number' },
  decimals: { label: 'Decimals', placeholder: '2', type: 'number' },
  currency: { label: 'Currency', placeholder: 'USD' },
  format: { label: 'Date format', placeholder: 'YYYY-MM-DD' },
  tz: { label: 'Timezone', placeholder: 'UTC' },
  days: { label: 'Days', placeholder: '7', type: 'number' },
  action: { label: 'Action', placeholder: 'skip_field' },
};

function paramMeta(ruleType: string, param: string) {
  if (param === 'value') {
    if (ruleType === 'prefix') {
      return { label: 'Prefix', placeholder: 'e.g. WO-' };
    }
    if (ruleType === 'suffix') {
      return { label: 'Postfix / Suffix', placeholder: 'e.g. -EXT' };
    }
    if (
      ruleType === 'char_limit' ||
      ruleType === 'word_limit' ||
      ruleType === 'min_length' ||
      ruleType === 'max_length'
    ) {
      return { label: 'Length', placeholder: '10', type: 'number' as const };
    }
  }
  return (
    PARAM_LABELS[param] ?? {
      label: param,
      placeholder: `Enter ${param}`,
    }
  );
}

/** Returns a human-readable error, or null if every transform rule is complete. */
export function validateSourceTransformRules(rules: Rule[]): string | null {
  for (const rule of rules) {
    if (rule.enabled === false) continue;
    const def = RULE_DEFINITIONS.find((d) => d.type === rule.type);
    const label = def?.label ?? rule.type;
    const req = REQUIRED_PARAMS[rule.type] ?? [];
    for (const key of req) {
      const raw = rule[key];
      if (raw === undefined || raw === null || String(raw) === '') {
        return `"${label}" requires a ${paramMeta(rule.type, key).label.toLowerCase()} value.`;
      }
    }
  }
  return null;
}

function makeDefaultRule(type: string): Rule {
  const quick = QUICK_RULES.find((q) => q.type === type);
  if (quick) return { ...quick.defaults };
  const def = AVAILABLE_RULES.find((r) => r.type === type);
  const next: Rule = { type, enabled: true };
  for (const param of def?.params ?? []) {
    next[param] = param === 'index' ? '0' : '';
  }
  return next;
}

interface AssociationSourceTransformEditorProps {
  projectId: string;
  sourceObject: string;
  sourceMatchField: string;
  rules: Rule[];
  onChange: (next: Rule[]) => void;
  getFieldValueSamples?: (
    projectId: string,
    sourceObject: string,
    field: string,
    limit?: number,
  ) => Promise<string[]>;
  defaultExpanded?: boolean;
}

export default function AssociationSourceTransformEditor({
  projectId,
  sourceObject,
  sourceMatchField,
  rules,
  onChange,
  getFieldValueSamples,
  defaultExpanded = false,
}: AssociationSourceTransformEditorProps) {
  const [expanded, setExpanded] = useState(
    defaultExpanded || rules.length > 0,
  );
  const [samples, setSamples] = useState<string[]>([]);
  const [testInput, setTestInput] = useState('112');
  const [userEditedTestInput, setUserEditedTestInput] = useState(false);

  useEffect(() => {
    if (rules.length > 0) setExpanded(true);
  }, [rules.length]);

  useEffect(() => {
    if (!expanded || !sourceObject || !sourceMatchField || !getFieldValueSamples)
      return;
    let active = true;
    getFieldValueSamples(projectId, sourceObject, sourceMatchField, 8)
      .then((list) => {
        if (!active) return;
        const clean = list.map(String).filter((v) => v.trim() !== '');
        setSamples(clean);
        if (!userEditedTestInput && clean.length > 0) {
          setTestInput(clean[0]);
        }
      })
      .catch(() => {
        if (active) setSamples([]);
      });
    return () => {
      active = false;
    };
  }, [
    expanded,
    projectId,
    sourceObject,
    sourceMatchField,
    getFieldValueSamples,
    userEditedTestInput,
  ]);

  const addRule = (type: string) => {
    if (!type) return;
    setExpanded(true);
    onChange([...rules, makeDefaultRule(type)]);
  };

  const updateRule = (index: number, patch: Partial<Rule>) => {
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const moveRule = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= rules.length) return;
    const copy = [...rules];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChange(copy);
  };

  const removeRule = (index: number) => {
    onChange(rules.filter((_, i) => i !== index));
  };

  const enabledCount = rules.filter((r) => r.enabled !== false).length;
  const previewResult = executeRulePipeline(testInput, rules);
  const isSkipped = previewResult.startsWith('__SKIPPED__:');

  return (
    <div className="bg-muted/10 overflow-hidden rounded-2xl border">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 items-center gap-2 text-left"
          aria-expanded={expanded}
        >
          <Sparkles className="text-primary size-3.5 shrink-0" />
          <span className="text-sm font-semibold">
            Transform source value
          </span>
          <Badge variant={rules.length > 0 ? 'secondary' : 'outline'}>
            {rules.length > 0
              ? `${enabledCount}/${rules.length} active`
              : 'Optional'}
          </Badge>
          {expanded ? (
            <ChevronUp className="text-muted-foreground size-4" />
          ) : (
            <ChevronDown className="text-muted-foreground size-4" />
          )}
        </button>

        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground rounded-full"
                aria-label="About source value transform"
              >
                <CircleHelp className="size-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-72">
              Formats the extracted{' '}
              <span className="font-mono">{sourceMatchField || 'source'}</span>{' '}
              value in memory (e.g. add prefix <code>WO-</code>, uppercase,
              trim) right before comparing it against the target field.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {expanded && (
        <div className="space-y-3 border-t px-4 py-3">
          {/* Quick-add transform pills + full library selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground mr-1 text-xs">
              Quick add:
            </span>
            {QUICK_RULES.map((quick) => (
              <Button
                key={quick.type}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => addRule(quick.type)}
              >
                <Plus className="size-3" />
                {quick.label}
              </Button>
            ))}

            <Select value="" onValueChange={(type) => addRule(type)}>
              <SelectTrigger
                size="sm"
                className="h-7 w-40 text-xs"
                aria-label="Add another transform rule"
              >
                <SelectValue placeholder="More transforms…" />
              </SelectTrigger>
              <SelectContent>
                {AVAILABLE_RULES.map((def) => (
                  <SelectItem key={def.type} value={def.type}>
                    {def.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Pipeline rows */}
          {rules.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No transforms configured — source values are matched as-is (for
              example, click <strong>+ Add Prefix</strong> above to turn{' '}
              <code>112</code> into <code>WO-112</code>).
            </p>
          ) : (
            <div className="space-y-2">
              {rules.map((rule, index) => {
                const def = RULE_DEFINITIONS.find((d) => d.type === rule.type);
                const params = def?.params ?? [];
                const reqParams = REQUIRED_PARAMS[rule.type] ?? [];
                const isDisabled = rule.enabled === false;

                return (
                  <div
                    key={`${rule.type}-${index}`}
                    className={cn(
                      'bg-background/60 flex flex-wrap items-end justify-between gap-2 rounded-xl border px-3 py-2.5',
                      isDisabled && 'opacity-55',
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2.5">
                      <div className="flex items-center gap-2 self-center">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {index + 1}
                        </Badge>
                        <div className="min-w-28">
                          <div className="text-xs font-semibold">
                            {def?.label ?? rule.type}
                          </div>
                          {def?.description && (
                            <div className="text-muted-foreground text-[11px]">
                              {def.description}
                            </div>
                          )}
                        </div>
                      </div>

                      {params.map((param) => {
                        const meta = paramMeta(rule.type, param);
                        const val = rule[param];
                        const isRequired = reqParams.includes(param);
                        const isInvalid =
                          !isDisabled &&
                          isRequired &&
                          (val === undefined ||
                            val === null ||
                            String(val) === '');

                        return (
                          <div key={param} className="min-w-36 flex-1">
                            <label
                              htmlFor={`transform-${index}-${param}`}
                              className="text-muted-foreground mb-1 block text-[11px] font-medium"
                            >
                              {meta.label}
                            </label>
                            <Input
                              id={`transform-${index}-${param}`}
                              type={meta.type ?? 'text'}
                              value={val === undefined || val === null ? '' : String(val)}
                              placeholder={meta.placeholder}
                              aria-invalid={isInvalid}
                              onChange={(e) =>
                                updateRule(index, { [param]: e.target.value })
                              }
                              className="h-8 font-mono text-xs"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1 self-center">
                      <Switch
                        checked={!isDisabled}
                        onCheckedChange={(checked) =>
                          updateRule(index, { enabled: checked })
                        }
                        aria-label={`Toggle ${def?.label ?? rule.type} rule`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={index === 0}
                        onClick={() => moveRule(index, -1)}
                        aria-label="Move rule up"
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={index === rules.length - 1}
                        onClick={() => moveRule(index, 1)}
                        aria-label="Move rule down"
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => removeRule(index)}
                        aria-label={`Remove ${def?.label ?? rule.type} rule`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Try-it Preview */}
          <div className="bg-muted/30 space-y-2 rounded-xl border px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground text-[11px] font-medium uppercase tracking-wide">
                Live preview before comparing
              </span>
              {samples.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-muted-foreground text-[11px]">
                    Samples:
                  </span>
                  {samples.slice(0, 4).map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setUserEditedTestInput(true);
                        setTestInput(sample);
                      }}
                      className={cn(
                        'hover:bg-muted rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors',
                        testInput === sample
                          ? 'bg-primary/15 text-primary'
                          : 'bg-background/60 text-muted-foreground',
                      )}
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-36 flex-1">
                <Input
                  value={testInput}
                  onChange={(e) => {
                    setUserEditedTestInput(true);
                    setTestInput(e.target.value);
                  }}
                  placeholder="Enter sample source value…"
                  aria-label="Sample source value"
                  className="h-8 font-mono text-xs"
                />
              </div>
              <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              <div
                className={cn(
                  'min-w-36 flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs',
                  isSkipped
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : 'bg-background/70 text-foreground',
                )}
                data-testid="source-transform-preview-output"
              >
                {isSkipped
                  ? `Skipped (${previewResult.replace('__SKIPPED__:', '')})`
                  : previewResult || <span className="text-muted-foreground italic">(empty)</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
