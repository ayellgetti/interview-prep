import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field } from '@interviewforge/ui';
import { loginSchema, type LoginInput } from '@interviewforge/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import { AuthShell, FormError } from '../components/auth-shell';
import { ApiError } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/dashboard';
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await login(v);
      navigate(from, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    }
  });

  return (
    <AuthShell title="Log in" subtitle="Welcome back.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <Field label="Password" type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>{formState.isSubmitting ? 'Logging in…' : 'Log in'}</Button>
      </form>
      <div className="flex justify-between text-sm">
        <Link to="/forgot-password" className="text-primary hover:underline">Forgot password?</Link>
        <Link to="/register" className="text-primary hover:underline">Create account</Link>
      </div>
    </AuthShell>
  );
}
