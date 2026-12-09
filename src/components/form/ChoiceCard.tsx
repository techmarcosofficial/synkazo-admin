import { useRef, type MouseEvent, type ReactNode } from 'react';

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

// The shadcn/ui "Choice Card" pattern: FieldLabel's own styling turns the
// whole label into a bordered, selectable card when it wraps a Field
// containing a checked control (see field.tsx's has-data-checked classes) —
// composition only, no custom visual system. Reused by every RadioGroup in
// the Create Sync Job wizard, so it's pulled out once instead of repeated.
export function ChoiceCardItem({
  value,
  id,
  title,
  description,
  disabled,
  info,
}: {
  value: string;
  id: string;
  title: string;
  description?: string;
  disabled?: boolean;
  /** Optional hint (e.g. an InfoTip) shown beside the title. */
  info?: ReactNode;
}) {
  const radioRef = useRef<HTMLButtonElement>(null);

  const handleCardClick = (e: MouseEvent<HTMLLabelElement>) => {
    if (disabled || radioRef.current?.disabled) return;
    const target = e.target instanceof Element ? e.target : null;
    // Let direct clicks on the radio circle run once natively, and let nested
    // buttons/links (e.g. InfoTip trigger) handle their own interaction.
    if (target && radioRef.current?.contains(target)) return;
    if (target?.closest('button, a')) return;
    e.preventDefault();
    radioRef.current?.click();
    radioRef.current?.focus();
  };

  return (
    <FieldLabel
      htmlFor={id}
      onClick={handleCardClick}
      className={cn(
        'has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 transition-colors',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary/40',
      )}
    >
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>
            {title}
            {info}
          </FieldTitle>
          {description && <FieldDescription>{description}</FieldDescription>}
        </FieldContent>
        <RadioGroupItem
          ref={radioRef}
          value={value}
          id={id}
          disabled={disabled}
        />
      </Field>
    </FieldLabel>
  );
}
