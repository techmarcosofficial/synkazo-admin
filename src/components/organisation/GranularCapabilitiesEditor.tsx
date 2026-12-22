import { Checkbox } from '@/components/ui/checkbox';
import {
  GRANULAR_CAPABILITY_GROUPS,
  PERMISSION_LABELS,
} from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Permission } from '@/types';

interface PermissionGroup {
  label: string;
  perms: Permission[];
}

interface GranularCapabilitiesEditorProps {
  selected: Permission[];
  onToggle: (perm: Permission) => void;
  groups?: PermissionGroup[];
  columns?: 1 | 3;
  showRawKeys?: boolean;
  idPrefix?: string;
}

/**
 * Shared checkbox-card editor for granular editor capabilities across member
 * editing and invitation flows.
 */
export default function GranularCapabilitiesEditor({
  selected,
  onToggle,
  groups = GRANULAR_CAPABILITY_GROUPS,
  columns = 1,
  showRawKeys = false,
  idPrefix = 'perm',
}: GranularCapabilitiesEditorProps) {
  return (
    <div
      className={cn(
        columns === 3
          ? 'grid grid-cols-1 gap-3 md:grid-cols-3'
          : 'space-y-3',
      )}
    >
      {groups.map((group) => {
        const groupCheckedCount = group.perms.filter((p) =>
          selected.includes(p),
        ).length;

        return (
          <div
            key={group.label}
            className="rounded-lg border border-border/60 bg-muted/10 p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-semibold text-foreground text-xs">
                {group.label}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {groupCheckedCount} / {group.perms.length} enabled
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {group.perms.map((perm) => (
                <label
                  key={perm}
                  htmlFor={`${idPrefix}-${perm}`}
                  className="hover:bg-muted/40 flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors"
                >
                  <Checkbox
                    checked={selected.includes(perm)}
                    onCheckedChange={() => onToggle(perm)}
                    id={`${idPrefix}-${perm}`}
                  />
                  <div className="min-w-0 flex-1 flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {PERMISSION_LABELS[perm] || perm}
                    </span>
                    {showRawKeys && (
                      <span className="text-muted-foreground font-mono text-[10px] shrink-0">
                        {perm}
                      </span>
                    )}
                  </div>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
