'use client';

import { PARIVAHAN_SOURCE, PARIVAHAN_URL, type RegistryCheck, type VerificationKind } from '@goodskart/shared-types';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

type Result = 'MATCHED' | 'NOT_FOUND' | 'MISMATCH';
interface CheckForm {
  result: Result;
  status?: string;
  /** Truck: insurance till. Licence: valid till. */
  date1?: string;
  /** Truck: fitness till. Licence: transport valid till. */
  date2?: string;
  note?: string;
}

const RESULTS: { value: Result; label: string }[] = [
  { value: 'MATCHED', label: 'Record matches' },
  { value: 'NOT_FOUND', label: 'No record' },
  { value: 'MISMATCH', label: 'Does not match' },
];

const TEXT: Record<VerificationKind, { steps: string; status: string; date1: string; date2: string }> = {
  VEHICLE_RC: {
    steps: 'On Parivahan, sign in and open Know Your Vehicle Details. Look the number up and compare the owner, class and dates with the uploaded RC.',
    status: 'RC status',
    date1: 'Insurance till',
    date2: 'Fitness till',
  },
  DRIVING_LICENCE: {
    steps: 'On Parivahan, open Driving Licence Related Services and look up the licence. It asks for the date of birth, which is on the uploaded licence. Compare the name and dates.',
    status: 'Licence status',
    date1: 'Valid till',
    date2: 'Transport valid till',
  },
};

const input = 'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-primary';

/**
 * Look a truck or licence up by hand on the official Parivahan website, then store what it showed.
 * The site needs a person (login, CAPTCHA), so we only copy the number and open it.
 */
export function ParivahanCheck({
  kind,
  number,
  check,
  source,
  save,
  onSaved,
}: {
  kind: VerificationKind;
  number: string;
  check: RegistryCheck;
  source: string | null;
  save: (form: CheckForm) => Promise<unknown>;
  onSaved: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState<Partial<CheckForm>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const text = TEXT[kind];

  // The driver already shared this record from DigiLocker.
  if (check === 'MATCHED' && source !== PARIVAHAN_SOURCE) return null;

  const start = () => {
    setOpen(true);
    // Start the copy before the new tab takes the focus: browsers refuse clipboard writes from an unfocused page.
    navigator.clipboard?.writeText(number).then(() => setCopied(true), () => setCopied(false));
    window.open(PARIVAHAN_URL, '_blank', 'noopener');
  };

  const submit = async () => {
    if (!form.result) return setErr('Choose what Parivahan showed.');
    if (form.result === 'MATCHED' && !(form.status?.trim() && (form.date1 || form.date2))) return setErr('Copy the status and at least one date from Parivahan. If it showed no record, choose "No record".');
    setErr(null);
    setBusy(true);
    try {
      const matched = form.result === 'MATCHED';
      await save({ result: form.result, note: form.note, ...(matched ? { status: form.status, date1: form.date1, date2: form.date2 } : {}) });
      await onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const field = (key: 'status' | 'date1' | 'date2', label: string, type: 'text' | 'date') => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input type={type} maxLength={30} className={input} value={form[key] ?? ''} placeholder={type === 'text' ? 'e.g. ACTIVE' : undefined} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
    </label>
  );

  return (
    <div className="space-y-3">
      <Button variant="secondary" className="h-10" onClick={start}>
        <ExternalLink className="size-4" /> {open ? 'Open Parivahan again' : source === PARIVAHAN_SOURCE ? 'Check on Parivahan again' : 'Check on Parivahan'}
      </Button>
      {open ? (
        <div className="space-y-4 rounded-xl border border-line p-4">
          <p className="text-sm text-muted">
            <span className="font-mono font-semibold text-ink">{number}</span>
            {copied ? ' is copied, so you can paste it. ' : '. '}
            {text.steps}
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What Parivahan showed">
            {RESULTS.map((r) => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={form.result === r.value}
                onClick={() => setForm((f) => ({ ...f, result: r.value }))}
                className={cn('h-10 rounded-full px-4 text-sm font-semibold transition-colors', form.result === r.value ? 'bg-navy text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink')}>
                {r.label}
              </button>
            ))}
          </div>
          {form.result === 'MATCHED' ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {field('status', text.status, 'text')}
              {field('date1', text.date1, 'date')}
              {field('date2', text.date2, 'date')}
            </div>
          ) : null}
          <input className={input} maxLength={200} aria-label="Note for the history" placeholder="Note for the history (optional)" value={form.note ?? ''} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          <div className="flex gap-2">
            <Button className="h-10" loading={busy} onClick={submit}>
              Save result
            </Button>
            <Button variant="ghost" className="h-10" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
          {err ? <p className="text-sm text-danger">{err}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
