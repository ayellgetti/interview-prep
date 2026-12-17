import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Card, Field } from '@interviewforge/ui';
import { loginSchema, type LoginInput } from '@interviewforge/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import { ApiError } from '../lib/api';

export function LoginPage() {
  const { login, session } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  if (session) return <Navigate to="/" replace />;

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
    <div className="mx-auto mt-24 max-w-sm px-4">
      <Card>
        <h1 className="text-xl font-semibold tracking-tight">Staff sign in</h1>
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {error && <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <Field label="Email" type="email" autoComplete="username" error={formState.errors.email?.message} {...register('email')} />
          <Field label="Password" type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
          <Button type="submit" className="w-full" disabled={formState.isSubmitting}>{formState.isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
        </form>
      </Card>
    </div>
  );
}
