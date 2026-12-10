import { Info, KeyRound, Lock } from 'lucide-react';

import { PlatformIcon } from '@/components/platform';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { ObjectItem } from '@/queries/useConnections';
import { useEntitlements } from '@/queries/useEntitlements';

// Objects outside the plan's `objects_synced` scope stay listed but unselectable, so the
// user can see what upgrading would unlock rather than wondering why an object is missing.
// Same idea for HubSpot objects the connection wasn't granted read scope for (plan §3.2, §3.3) —
// the item stays visible with a KeyRound icon so the user knows a reconnect will unlock it.
function ObjectOption({ obj, allowed }: { obj: ObjectItem; allowed: boolean }) {
  const scopeMissing =
    obj.scopeGranted !== undefined && obj.scopeGranted.read === false;
  const disabled = !allowed || scopeMissing || !!obj.twoWayBlockedReason;
  return (
    <SelectItem value={obj.id} disabled={disabled}>
      <span className="flex w-full items-center gap-2">
        {obj.label}
        {obj.twoWayBlockedReason ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Info
                className="text-muted-foreground size-3"
                aria-label={obj.twoWayBlockedReason}
              />
            </TooltipTrigger>
            <TooltipContent>{obj.twoWayBlockedReason}</TooltipContent>
          </Tooltip>
        ) : scopeMissing ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <KeyRound className="text-muted-foreground size-3" />
            </TooltipTrigger>
            <TooltipContent>
              HubSpot access not granted for this object. Reconnect HubSpot to
              unlock.
            </TooltipContent>
          </Tooltip>
        ) : (
          !allowed && <Lock className="text-muted-foreground size-3" />
        )}
      </span>
    </SelectItem>
  );
}

function renderObjectOptions(
  platformId: string,
  objects: ObjectItem[],
  isAllowed: (obj: ObjectItem) => boolean,
) {
  if (platformId === 'servicetitan') {
    const groups: Record<string, ObjectItem[]> = {};
    for (const obj of objects) {
      const mod = obj.module || 'Other';
      if (!groups[mod]) groups[mod] = [];
      groups[mod].push(obj);
    }
    return Object.entries(groups).map(([mod, objs]) => (
      <SelectGroup key={mod}>
        <SelectLabel>{mod}</SelectLabel>
        {objs.map((o) => (
          <ObjectOption key={o.id} obj={o} allowed={isAllowed(o)} />
        ))}
      </SelectGroup>
    ));
  }
  if (platformId === 'hubspot') {
    const byGroup: Record<string, ObjectItem[]> = {};
    const customObjs: ObjectItem[] = [];
    for (const o of objects) {
      if (o.isCustom) {
        customObjs.push(o);
      } else {
        const g = o.group || 'Standard Objects';
        if (!byGroup[g]) byGroup[g] = [];
        byGroup[g].push(o);
      }
    }
    return (
      <>
        {Object.entries(byGroup).map(([groupName, groupObjs]) => (
          <SelectGroup key={groupName}>
            <SelectLabel>{groupName}</SelectLabel>
            {groupObjs.map((o) => (
              <ObjectOption key={o.id} obj={o} allowed={isAllowed(o)} />
            ))}
          </SelectGroup>
        ))}
        {customObjs.length > 0 && (
          <SelectGroup>
            <SelectLabel>Custom Objects</SelectLabel>
            {customObjs.map((o) => (
              <ObjectOption key={o.id} obj={o} allowed={isAllowed(o)} />
            ))}
          </SelectGroup>
        )}
      </>
    );
  }
  return objects.map((o) => (
    <ObjectOption key={o.id} obj={o} allowed={isAllowed(o)} />
  ));
}

export interface PlatformObjectSelectorProps {
  label: string;
  platformId: string;
  platformLabel: string;
  objects?: ObjectItem[];
  object: string;
  onObjectChange: (val: string) => void;
  error?: string;
  disabled?: boolean;
}

export interface ObjectSelectorPolicy {
  objectTierAllowed: (obj: ObjectItem) => boolean;
}

export function PlatformObjectSelectorView({
  label,
  platformId,
  platformLabel,
  objects = [],
  object,
  onObjectChange,
  error,
  disabled,
  policy,
}: PlatformObjectSelectorProps & { policy: ObjectSelectorPolicy }) {
  const isAllowed = policy.objectTierAllowed;

  return (
    <div className="space-y-2">
      <Field>
        <FieldLabel className="flex h-7 items-center gap-1.5 leading-none">
          <PlatformIcon platformId={platformId} size={16} />
          <span className="flex items-center gap-0.5">
            {label}
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
          </span>
          <span className="text-muted-foreground font-normal">
            · {platformLabel}
          </span>
        </FieldLabel>
      </Field>

      <Field data-invalid={!!error}>
        <Select
          value={object}
          onValueChange={onObjectChange}
          disabled={disabled}
        >
          <SelectTrigger className="w-full" aria-invalid={!!error}>
            <SelectValue placeholder="Select object…" />
          </SelectTrigger>
          <SelectContent>
            {renderObjectOptions(platformId, objects, isAllowed)}
          </SelectContent>
        </Select>
        {disabled && (
          <p className="text-muted-foreground text-xs">
            Cannot be changed after creation
          </p>
        )}
        {error && <p className="text-destructive text-xs">{error}</p>}
      </Field>

    </div>
  );
}

export default function PlatformObjectSelector(
  props: PlatformObjectSelectorProps,
) {
  const entitlements = useEntitlements();
  return (
    <PlatformObjectSelectorView
      {...props}
      policy={{
        objectTierAllowed: (obj) =>
          obj.tier === undefined || entitlements.objectTier(obj.tier),
      }}
    />
  );
}
