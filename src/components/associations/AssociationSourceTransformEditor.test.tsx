import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AssociationSourceTransformEditor, {
  validateSourceTransformRules,
} from './AssociationSourceTransformEditor';

import type { Rule } from '@/lib/ruleEngine';

afterEach(() => cleanup());

describe('validateSourceTransformRules', () => {
  it('accepts an empty list and disabled rules', () => {
    expect(validateSourceTransformRules([])).toBeNull();
    expect(
      validateSourceTransformRules([
        { type: 'prefix', value: '', enabled: false },
      ]),
    ).toBeNull();
  });

  it('rejects enabled rules missing required parameters', () => {
    expect(
      validateSourceTransformRules([{ type: 'prefix', value: '' }]),
    ).toMatch(/prefix/i);
    expect(
      validateSourceTransformRules([
        { type: 'replace', find: '', replacement: 'x' },
      ]),
    ).toMatch(/find/i);
  });

  it('accepts complete transform rules including empty replacement', () => {
    expect(
      validateSourceTransformRules([
        { type: 'trim' },
        { type: 'uppercase' },
        { type: 'prefix', value: 'WO-' },
        { type: 'replace', find: ' ', replacement: '' },
      ]),
    ).toBeNull();
  });
});

describe('AssociationSourceTransformEditor', () => {
  it('expands on click, adds quick rules, and shows live preview', async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    function Harness() {
      const [rules, setRules] = useState<Rule[]>([]);
      return (
        <AssociationSourceTransformEditor
          projectId="project-1"
          sourceObject="ar-invoices"
          sourceMatchField="prjWoRootId"
          rules={rules}
          onChange={(next) => {
            onChangeSpy(next);
            setRules(next);
          }}
        />
      );
    }

    render(<Harness />);

    await user.click(
      screen.getByRole('button', { name: /Transform source value/i }),
    );
    await user.click(screen.getByRole('button', { name: /Add Prefix/i }));

    expect(onChangeSpy).toHaveBeenCalledWith([
      { type: 'prefix', value: '', enabled: true },
    ]);

    const prefixInput = screen.getByLabelText('Prefix');
    await user.type(prefixInput, 'WO-');

    // Sample defaults to '112' -> 'WO-112'
    expect(
      screen.getByTestId('source-transform-preview-output'),
    ).toHaveTextContent('WO-112');

    // Editing sample input updates live preview immediately
    const sampleInput = screen.getByLabelText('Sample source value');
    await user.clear(sampleInput);
    await user.type(sampleInput, '456');
    expect(
      screen.getByTestId('source-transform-preview-output'),
    ).toHaveTextContent('WO-456');
  });

  it('loads real sample chips via getFieldValueSamples and supports toggle/delete', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const getFieldValueSamples = vi
      .fn()
      .mockResolvedValue(['201', '202']);

    render(
      <AssociationSourceTransformEditor
        projectId="project-1"
        sourceObject="ar-invoices"
        sourceMatchField="prjWoRootId"
        rules={[{ type: 'prefix', value: 'WO-', enabled: true }]}
        onChange={onChange}
        getFieldValueSamples={getFieldValueSamples}
      />,
    );

    expect(await screen.findByRole('button', { name: '201' })).toBeInTheDocument();
    expect(
      screen.getByTestId('source-transform-preview-output'),
    ).toHaveTextContent('WO-201');

    await user.click(screen.getByRole('button', { name: '202' }));
    expect(
      screen.getByTestId('source-transform-preview-output'),
    ).toHaveTextContent('WO-202');

    await user.click(
      screen.getByRole('switch', { name: /Toggle Add Prefix rule/i }),
    );
    expect(onChange).toHaveBeenLastCalledWith([
      { type: 'prefix', value: 'WO-', enabled: false },
    ]);

    await user.click(
      screen.getByRole('button', { name: /Remove Add Prefix rule/i }),
    );
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});
