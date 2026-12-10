// features/projects/components/create/PlatformPairField.tsx
//
// Source/destination platform pickers with the animated "rope" connector
// between them. Shared by CreateProjectForm and GeneralSettingsCard so the
// visualization behaves identically in create and edit.

import { ArrowLeftRight, ArrowRight, CloudSync } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import type { ProjectSyncMode } from '@/types/project';

import PlatformSelector, { type PlatformListItem } from './PlatformSelector';

import type { PlatformId } from '@/types/connection';

interface PlatformPairFieldProps {
  sourceValue: PlatformId | '';
  destValue: PlatformId | '';
  onSourceChange: (value: PlatformId) => void;
  onDestChange: (value: PlatformId) => void;
  platforms: PlatformListItem[];
  // Optional per-side overrides — when omitted, both sides fall back to
  // `platforms` filtered to exclude whatever is picked on the other side.
  // Both CreateProjectForm and GeneralSettingsCard pass these to restrict the
  // destination side to HubSpot only (many sources -> one destination).
  sourcePlatforms?: PlatformListItem[];
  destPlatforms?: PlatformListItem[];
  disabled?: boolean;
  // Per-side disable on top of `disabled` — used once a platform side has a
  // live connection and switching it would orphan that connection.
  sourceDisabled?: boolean;
  destDisabled?: boolean;
  sourceError?: string;
  destError?: string;
  /** Current sync mode selection — drives the connector icon between platforms. */
  syncMode?: ProjectSyncMode | '';
  /** Uses stacked, compact platform cards for space-constrained forms. */
  compact?: boolean;
  /** Stack the platform pickers on narrow screens instead of squeezing their labels. */
  stackOnMobile?: boolean;
  /** Extra classes for the destination card (e.g. green border when pre-connected). */
  destCardClassName?: string;
}

export default function PlatformPairField({
  sourceValue,
  destValue,
  onSourceChange,
  onDestChange,
  platforms,
  sourcePlatforms: sourcePlatformsOverride,
  destPlatforms: destPlatformsOverride,
  disabled = false,
  sourceDisabled = false,
  destDisabled = false,
  sourceError,
  destError,
  syncMode,
  compact = false,
  stackOnMobile = false,
  destCardClassName,
}: PlatformPairFieldProps) {
  const connectorRef = useRef<HTMLDivElement | null>(null);
  const sourceRefs = useRef<Partial<Record<PlatformId, HTMLDivElement | null>>>(
    {},
  );
  const destRefs = useRef<Partial<Record<PlatformId, HTMLDivElement | null>>>(
    {},
  );

  // Any platform can be either side of the pair — a project just names two
  // fixed platforms; per-job sync direction (one-way, and which way, or
  // two-way) is chosen when creating a job, not here. The only constraint is
  // a platform can't be synced with itself.
  const sourcePlatforms =
    sourcePlatformsOverride ??
    platforms.filter((p) => p.platformId !== destValue);
  const destPlatforms =
    destPlatformsOverride ??
    platforms.filter((p) => p.platformId !== sourceValue);

  const [rope, setRope] = useState<{
    width: number;
    height: number;
    sourceY: number | null;
    destY: number | null;
  } | null>(null);

  useLayoutEffect(() => {
    const computeRope = () => {
      const container = connectorRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();

      const getCenterY = (
        refs: React.MutableRefObject<
          Partial<Record<PlatformId, HTMLDivElement | null>>
        >,
        id: string,
      ) => {
        const el = refs.current[id as PlatformId];
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return rect.top - containerRect.top + rect.height / 2;
      };

      setRope({
        width: containerRect.width,
        height: containerRect.height,
        sourceY: sourceValue ? getCenterY(sourceRefs, sourceValue) : null,
        destY: destValue ? getCenterY(destRefs, destValue) : null,
      });
    };

    computeRope();

    const resizeObserver = new ResizeObserver(computeRope);
    if (connectorRef.current) resizeObserver.observe(connectorRef.current);
    window.addEventListener('resize', computeRope);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', computeRope);
    };
  }, [sourceValue, destValue]);

  const iconY =
    rope == null
      ? null
      : rope.sourceY != null && rope.destY != null
        ? (rope.sourceY + rope.destY) / 2
        : rope.sourceY != null
          ? rope.sourceY
          : rope.destY != null
            ? rope.destY
            : rope.height / 2;
  const iconX = rope ? rope.width / 2 : null;
  const iconLeft = iconX == null ? null : iconX - 22;
  const iconRight = iconX == null ? null : iconX + 22;

  return (
    <div
      className={
        compact
          ? stackOnMobile
            ? 'relative grid w-full grid-cols-1 items-stretch gap-4 sm:grid-cols-[minmax(0,13rem)_minmax(6rem,1fr)_minmax(0,13rem)] sm:gap-0'
            : 'relative grid w-full grid-cols-[minmax(0,13rem)_minmax(6rem,1fr)_minmax(0,13rem)] items-stretch'
          : 'relative grid grid-cols-[20%_20%_20%_auto_25%] items-stretch'
      }
    >
      <PlatformSelector
        className={compact ? 'w-full min-w-0' : 'col-span-3'}
        label="Source Platform"
        description="Where records will be read from."
        value={sourceValue}
        platforms={sourcePlatforms}
        cardClassName={compact ? 'w-full min-w-0 max-w-none' : 'min-w-0 flex-1'}
        compact={compact}
        disabled={disabled || sourceDisabled}
        onChange={onSourceChange}
        registerItemRef={(platformId, el) => {
          sourceRefs.current[platformId] = el;
        }}
      />

      {/* Rope connector between source and destination */}
      <div className={stackOnMobile ? 'hidden sm:flex' : 'flex'}>
        <div ref={connectorRef} className="relative h-full min-w-20 flex-1">
          {rope &&
            rope.height > 0 &&
            (rope.destY != null || rope.sourceY != null) && (
              <svg
                className="text-primary/40 pointer-events-none absolute inset-0 h-full w-full"
                viewBox={`0 0 ${rope.width} ${rope.height}`}
                preserveAspectRatio="none"
                fill="none"
              >
                {/* neutral state: nothing picked yet */}
                {rope.sourceY == null && rope.destY == null && (
                  <path
                    d={`M ${iconX} 0 L ${iconX} ${rope.height}`}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeDasharray="7 6"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}

                {/* source -> icon */}
                {rope.sourceY != null && iconY != null && iconLeft != null && (
                  <path
                    d={`M 0 ${rope.sourceY} C ${iconLeft / 2} ${rope.sourceY}, ${iconLeft / 2} ${iconY}, ${iconLeft} ${iconY}`}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeDasharray="7 6"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}

                {/* icon -> destination */}
                {rope.destY != null && iconY != null && iconRight != null && (
                  <path
                    d={`M ${iconRight} ${iconY} C ${iconRight + (rope.width - iconRight) / 2} ${iconY}, ${iconRight + (rope.width - iconRight) / 2} ${rope.destY}, ${rope.width} ${rope.destY}`}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeDasharray="7 6"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
            )}
          <div
            className={`bg-background absolute z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-sm transition-colors ${syncMode ? 'border-primary/50 border-solid' : 'border-primary/30 border-dashed'}`}
            style={{
              top: iconY != null ? `${iconY}px` : '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
            }}
          >
            {syncMode === 'one_way' ? (
              <ArrowRight className="text-primary h-5 w-5" />
            ) : syncMode === 'two_way' ? (
              <ArrowLeftRight className="text-primary h-5 w-5" />
            ) : (
              <CloudSync className="text-primary/40 h-5 w-5" />
            )}
          </div>
        </div>
      </div>

      <PlatformSelector
        className={
          compact
            ? stackOnMobile
              ? 'w-full min-w-0 sm:col-start-3'
              : 'col-start-3 w-full min-w-0'
            : 'col-start-5'
        }
        label="Destination Platform"
        description="Where records will be synced to."
        value={destValue}
        platforms={destPlatforms}
        disabled={disabled || destDisabled}
        centerItems={destPlatformsOverride != null}
        readOnly={destPlatformsOverride != null}
        note={
          destPlatformsOverride != null
            ? 'Your records sync into HubSpot.'
            : undefined
        }
        cardClassName={cn(
          compact ? 'w-full min-w-0 max-w-none' : 'min-w-0 w-full',
          destCardClassName,
        )}
        compact={compact}
        onChange={onDestChange}
        registerItemRef={(platformId, el) => {
          destRefs.current[platformId] = el;
        }}
      />

      {(sourceError || destError) && (
        <div
          className={`${compact ? (stackOnMobile ? 'sm:col-span-3' : 'col-span-3') : 'col-span-5'} mt-4 space-y-2`}
        >
          {sourceError && (
            <p className="text-destructive text-sm">{sourceError}</p>
          )}
          {destError && <p className="text-destructive text-sm">{destError}</p>}
        </div>
      )}
    </div>
  );
}
