'use client';

import { Check, Copy, Eye, EyeOff, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { TextField } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { generateTemporaryPassword } from '@/lib/password-policy';

/**
 * Password input for a temporary password an admin hands to an employee (create employee, reset).
 * "Generate" fills in a random policy-compliant password and shows it, so the admin can copy it.
 * The employee must replace it at first sign-in (FR-AUTH-07).
 */
export function TemporaryPasswordField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const update = (next: string) => {
    setCopied(false);
    onChange(next);
  };

  const generate = () => {
    update(generateTemporaryPassword());
    setVisible(true);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard blocked (permissions, insecure context): the password is visible to copy by hand.
      setVisible(true);
    }
  };

  return (
    <div className="grid content-start gap-2">
      <TextField
        id={id}
        label={label}
        type={visible ? 'text' : 'password'}
        required={required}
        maxLength={72}
        value={value}
        onChange={(e) => update(e.target.value)}
        error={error}
        hint={hint}
        disabled={disabled}
        autoComplete="new-password"
        spellCheck={false}
        className="bg-card font-mono"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={generate} disabled={disabled}>
          <WandSparkles aria-hidden="true" />
          Generate
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-pressed={visible}
          aria-controls={id}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {visible ? 'Hide' : 'Show'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={copy} disabled={disabled}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        )}
      </div>
    </div>
  );
}
