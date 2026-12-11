import { Search } from 'lucide-react';
import { cn } from '@/lib/cn';

export function SearchInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cn('flex h-11 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 focus-within:border-primary', className)}>
      <Search className="size-4 text-subtle" aria-hidden />
      <input {...rest} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-subtle" />
    </label>
  );
}

export function Field({
  label,
  error,
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold">{label}</span>
      <input
        {...rest}
        aria-invalid={!!error}
        className={cn(
          'h-12 w-full rounded-xl border bg-surface px-4 text-[15px] outline-none transition-colors placeholder:text-subtle focus:border-primary',
          error ? 'border-danger' : 'border-line',
          className,
        )}
      />
      {error ? <span className="mt-1.5 block text-sm text-danger">{error}</span> : null}
    </label>
  );
}

export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T | '';
  onChange: (v: T | '') => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T | '')}
      className="h-11 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink outline-none focus:border-primary">
      <option value="">{label}: All</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {label}: {o.label}
        </option>
      ))}
    </select>
  );
}
