import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import DateTimeFieldControl from './DateTimeFieldControl';

afterEach(cleanup);

function Harness() {
  const [date, setDate] = useState<Date | undefined>(new Date(2024, 5, 15));
  const [time, setTime] = useState('09:30');
  return (
    <DateTimeFieldControl
      idPrefix="test-start"
      label="Start Date"
      buttonPlaceholder="Start date"
      timePickerLabel="Start time"
      date={date}
      time={time}
      onDateChange={setDate}
      onTimeChange={setTime}
      helperText="Leave empty to include all earlier records"
    />
  );
}

describe('DateTimeFieldControl', () => {
  it('omits text date/time inputs and format text, hides native clock indicator, and navigates calendar via month/year dropdowns', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(
      screen.queryByLabelText('Start Date (YYYY-MM-DD)'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Start time (HH:mm)'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Format: YYYY-MM-DD/i)).not.toBeInTheDocument();
    expect(
      screen.getByText('Leave empty to include all earlier records'),
    ).toBeInTheDocument();

    const timeInput = screen.getByLabelText('Start time');
    expect(timeInput.className).toContain(
      '[&::-webkit-calendar-picker-indicator]:hidden',
    );
    expect(timeInput.parentElement?.className).toContain('overflow-hidden');

    await user.click(screen.getByRole('button', { name: /jun 15, 2024/i }));
    expect(screen.getByRole('grid')).toHaveAttribute('aria-label', 'June 2024');

    await user.selectOptions(screen.getByLabelText(/choose the year/i), '2023');
    expect(screen.getByRole('grid')).toHaveAttribute('aria-label', 'June 2023');

    await user.selectOptions(screen.getByLabelText(/choose the month/i), '2');
    expect(screen.getByRole('grid')).toHaveAttribute('aria-label', 'March 2023');

    await user.click(screen.getByRole('button', { name: /next month/i }));
    expect(screen.getByRole('grid')).toHaveAttribute('aria-label', 'April 2023');

    const dayBtn = Array.from(
      within(screen.getByRole('grid')).getAllByRole('button'),
    ).find((b) => b.hasAttribute('data-day') && b.textContent === '10');
    expect(dayBtn).toBeDefined();
    await user.click(dayBtn!);
    expect(
      screen.getByRole('button', { name: /apr 10, 2023/i }),
    ).toBeInTheDocument();
  });
});
