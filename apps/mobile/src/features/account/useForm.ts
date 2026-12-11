import { fieldErrors, type z } from '@goodskart/validation';
import { useState } from 'react';
import { errorMessage } from '@/lib/use-api';

/** Form state + zod validation + submit with server error, for the account screens. */
export function useForm<S extends z.ZodType, F extends Record<string, unknown>>(schema: S, initial: F, submit: (data: z.infer<S>) => Promise<unknown>) {
  const [form, setForm] = useState<F>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof F>(k: K, v: F[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k as string]: '' }));
    setSaved(false);
  };

  const onSubmit = async () => {
    setServerError(undefined);
    const parsed = schema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setSaving(true);
    try {
      await submit(parsed.data);
      setSaved(true);
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return { form, setForm, set, errors, serverError, saving, saved, onSubmit };
}
