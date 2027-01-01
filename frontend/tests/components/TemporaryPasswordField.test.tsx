import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { TemporaryPasswordField } from '@/features/employees/TemporaryPasswordField';
import { meetsPasswordPolicy } from '@/lib/password-policy';

function Harness() {
  const [value, setValue] = useState('');
  return (
    <TemporaryPasswordField id="pw" label="Temporary password" value={value} onChange={setValue} />
  );
}

const input = () => screen.getByLabelText('Temporary password') as HTMLInputElement;

describe('<TemporaryPasswordField>', () => {
  it('starts hidden and empty, with no Copy button', () => {
    render(<Harness />);
    expect(input().type).toBe('password');
    expect(input().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('Generate fills in a policy-compliant password and shows it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(meetsPasswordPolicy(input().value)).toBe(true);
    expect(input().type).toBe('text');
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('Generate again gives a different password', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const first = input().value;
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(input().value).not.toBe(first);
  });

  it('Show / Hide toggles visibility', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(input().type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(input().type).toBe('password');
  });

  it('still accepts a typed password', () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: 'Typed-pass-9' } });
    expect(input().value).toBe('Typed-pass-9');
  });
});
