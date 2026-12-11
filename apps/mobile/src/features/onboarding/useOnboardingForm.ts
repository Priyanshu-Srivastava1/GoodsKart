import { fieldErrors, type z } from '@goodskart/validation';
import { router } from 'expo-router';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';

/** Shared form state + submit flow for both onboarding screens. */
export function useOnboardingForm<S extends z.ZodType, F extends Record<string, unknown>>(
  schema: S,
  initial: F,
  submit: (data: z.infer<S>) => Promise<unknown>,
) {
  const { reload } = useAuth();
  const [form, setForm] = useState<F>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string>();
  const [loading, setLoading] = useState(false);

  const set = <K extends keyof F>(k: K, v: F[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k as string]: '' }));
  };

  const onSubmit = async () => {
    setServerError(undefined);
    const parsed = schema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setLoading(true);
    try {
      await submit(parsed.data);
      // Re-read the user from the API so the app shows exactly what the database now holds.
      await reload();
      router.replace('/home');
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return { form, set, errors, serverError, loading, onSubmit };
}
