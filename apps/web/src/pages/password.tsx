import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field } from '@interviewforge/ui';
import { forgotPasswordSchema, resetPasswordSchema } from '@interviewforge/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { AuthShell, FormError } from '../components/auth-shell';
import { api, ApiError } from '../lib/api';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(forgotPasswordSchema) });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try { await api('/auth/forgot-password', { method: 'POST', body: v }); setSent(true); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong.'); }
  });
  if (sent) return <AuthShell title="Check your email"><p className="text-sm">If the account exists, a reset link is on its way.</p></AuthShell>;
  return (
    <AuthShell title="Reset your password">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>Send reset link</Button>
      </form>
      <Link to="/login" className="text-sm text-primary hover:underline">Back to login</Link>
    </AuthShell>
  );
}

const formSchema = resetPasswordSchema.pick({ password: true });

export function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token') ?? '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof formSchema>>({ resolver: zodResolver(formSchema) });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try { await api('/auth/reset-password', { method: 'POST', body: { token, password: v.password } }); setDone(true); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong.'); }
  });
  if (!token) return <AuthShell title="Invalid link"><p className="text-sm">This reset link is missing its token. <Link to="/forgot-password" className="text-primary hover:underline">Request a new one</Link>.</p></AuthShell>;
  if (done) return <AuthShell title="Password updated"><p className="text-sm">You can now <Link to="/login" className="text-primary hover:underline">log in</Link>.</p></AuthShell>;
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="New password" type="password" autoComplete="new-password" error={formState.errors.password?.message} {...register('password')} />
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>Update password</Button>
      </form>
    </AuthShell>
  );
}
