import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

// A small "i" that holds helper text, so long descriptions don't crowd a form.
// Click events stop here, so it can sit inside a clickable header or label.
export default function InfoTip({
  children,
  label = 'More information',
  side = 'top',
  className,
  as = 'button',
}: {
  children: ReactNode;
  label?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
  /**
   * `span` for use inside an existing button or label: a <button> there would
   * be an invalid nested interactive element, and a tabindex is not allowed
   * inside a <button> either. The span opens on hover only and is hidden from
   * assistive tech, so the caller must still expose the same text another way
   * (the enclosing control's own accessible name, or sr-only copy).
   */
  as?: 'button' | 'span';
}) {
  const triggerClassName = cn(
    'text-muted-foreground/70 hover:text-foreground focus-visible:ring-ring/50 inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full outline-none focus-visible:ring-2',
    className,
  );

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          {as === 'span' ? (
            <span aria-hidden="true" className={triggerClassName}>
              <Info className="size-3.5" />
            </span>
          ) : (
            <button
              type="button"
              aria-label={label}
              className={triggerClassName}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              <Info className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </TooltipTrigger>
        <TooltipContent
          side={side}
          /* `block` overrides TooltipContent's inline-flex: with flex, each
             paragraph becomes a flex child and the text stacks into narrow
             columns instead of wrapping normally. */
          className="block max-w-xs text-xs leading-snug font-normal text-pretty"
        >
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
