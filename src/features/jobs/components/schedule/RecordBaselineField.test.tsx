import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RecordBaselineField from './RecordBaselineField';

afterEach(() => cleanup());

describe('RecordBaselineField', () => {
  it('shows Dataforma customer baseline selector with high-watermark ID and custom ID input', () => {
    const onChangeStartingCustomerId = vi.fn();
    const { rerender } = render(
      <RecordBaselineField
        isDataformaCustomers
        baselineMode={null}
        baselineCustomAt=""
        baselineTimezone="UTC"
        dataformaStartingCustomerId={null}
        dataformaCustomerIdCursor={6200}
        onChangeBaselineMode={vi.fn()}
        onChangeBaselineCustomAt={vi.fn()}
        onChangeBaselineTimezone={vi.fn()}
        onChangeStartingCustomerId={onChangeStartingCustomerId}
      />,
    );

    expect(
      screen.getByText(/Using latest synced customer ID \(6200\)/i),
    ).toBeInTheDocument();

    rerender(
      <RecordBaselineField
        isDataformaCustomers
        baselineMode={null}
        baselineCustomAt=""
        baselineTimezone="UTC"
        dataformaStartingCustomerId={5365}
        dataformaCustomerIdCursor={6200}
        onChangeBaselineMode={vi.fn()}
        onChangeBaselineCustomAt={vi.fn()}
        onChangeBaselineTimezone={vi.fn()}
        onChangeStartingCustomerId={onChangeStartingCustomerId}
      />,
    );

    const input = screen.getByLabelText('Starting customer ID');
    expect(input).toHaveValue(5365);
    fireEvent.change(input, { target: { value: '5400' } });
    expect(onChangeStartingCustomerId).toHaveBeenCalledWith(5400);
  });

  it('shows custom date & timezone inputs when standard baselineMode is custom', () => {
    const onChangeCustomAt = vi.fn();
    render(
      <RecordBaselineField
        isDataformaCustomers={false}
        baselineMode="custom"
        baselineCustomAt="2026-12-01T09:00"
        baselineTimezone="UTC"
        dataformaStartingCustomerId={null}
        onChangeBaselineMode={vi.fn()}
        onChangeBaselineCustomAt={onChangeCustomAt}
        onChangeBaselineTimezone={vi.fn()}
        onChangeStartingCustomerId={vi.fn()}
      />,
    );

    const dt = screen.getByLabelText('Custom baseline date and time');
    expect(dt).toHaveValue('2026-12-01T09:00');
    expect(screen.getByLabelText('Baseline timezone')).toBeInTheDocument();
  });
});
