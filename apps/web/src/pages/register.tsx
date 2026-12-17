import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field } from '@interviewforge/ui';
import { registerSchema, type RegisterInput } from '@interviewforge/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { AuthShell, FormError } from '../components/auth-shell';
import { api, ApiError } from '../lib/api';

export function RegisterPage() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { register, handleSubmit, formState } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api('/auth/register', { method: 'POST', body: v });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    }
  });

  if (done)
    return (
      <AuthShell title="Check your email">
        <p className="text-sm">If the address can be registered, we sent a verification link. Then you can <Link to="/login" className="text-primary hover:underline">log in</Link>.</p>
      </AuthShell>
    );

  return (
    <AuthShell title="Create your account" subtitle="Free to start. No card needed.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Name" autoComplete="name" error={formState.errors.name?.message} {...register('name')} />
        <Field label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <Field label="Password" type="password" autoComplete="new-password" error={formState.errors.password?.message} {...register('password')} />
        <p className="text-xs text-muted-foreground">At least 10 characters.</p>
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>{formState.isSubmitting ? 'Creating…' : 'Create account'}</Button>
      </form>
      <p className="text-sm">Already registered? <Link to="/login" className="text-primary hover:underline">Log in</Link></p>
    </AuthShell>
  );
}
