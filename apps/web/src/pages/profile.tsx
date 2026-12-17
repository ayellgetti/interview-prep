import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Card, Field } from '@interviewforge/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormError } from '../components/auth-shell';
import { api, ApiError } from '../lib/api';
import { useProfile, type Profile } from '../lib/profile';

const isTz = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  targetRole: z.string().trim().max(100),
  interviewDate: z.string().refine((v) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), 'Use a valid date'),
  timezone: z.string().refine(isTz, 'Unknown time zone'),
});
type Form = z.infer<typeof schema>;

function ProfileForm({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { register, handleSubmit, reset, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: profile.name, targetRole: profile.targetRole ?? '', interviewDate: profile.interviewDate ?? '', timezone: profile.timezone },
  });
  const timezones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

  const onSubmit = handleSubmit(async (v) => {
    setError(null); setSaved(false);
    try {
      const next = await api<Profile>('/users/me', {
        method: 'PATCH',
        body: { name: v.name, targetRole: v.targetRole || null, interviewDate: v.interviewDate || null, timezone: v.timezone },
      });
      qc.setQueryData(['profile'], next);
      reset({ name: next.name, targetRole: next.targetRole ?? '', interviewDate: next.interviewDate ?? '', timezone: next.timezone });
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save. Try again.');
    }
  });

  return (
    <Card>
      <h2 className="text-lg font-semibold">Profile</h2>
      <p className="text-sm text-muted-foreground">{profile.email}{profile.emailVerified ? '' : ' · not verified'}</p>
      <form onSubmit={onSubmit} className="mt-4 space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Name" autoComplete="name" error={formState.errors.name?.message} {...register('name')} />
        <Field label="Target role" placeholder="e.g. Senior React Developer" error={formState.errors.targetRole?.message} {...register('targetRole')} />
        <Field label="Interview date" type="date" error={formState.errors.interviewDate?.message} {...register('interviewDate')} />
        <Field label="Time zone" list="tz-list" error={formState.errors.timezone?.message} {...register('timezone')} />
        <datalist id="tz-list">{timezones.map((t) => <option key={t} value={t} />)}</datalist>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={formState.isSubmitting || !formState.isDirty}>{formState.isSubmitting ? 'Saving…' : 'Save changes'}</Button>
          {saved && <span role="status" className="text-sm text-success">Saved</span>}
        </div>
      </form>
    </Card>
  );
}

type SessionRow = { handle: string; current: boolean; lastSeenAt: number; createdAt: number; ip?: string; userAgent?: string };

function Sessions() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionRow[]>('/auth/sessions') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['sessions'] });
  const revoke = useMutation({ mutationFn: (h: string) => api<void>(`/auth/sessions/${h}`, { method: 'DELETE' }), onSuccess: refresh, onError: () => setError('Could not sign out that device.') });
  const revokeOthers = useMutation({ mutationFn: () => api<{ revoked: number }>('/auth/sessions', { method: 'DELETE' }), onSuccess: refresh, onError: () => setError('Could not sign out other devices.') });
  const others = (q.data ?? []).filter((s) => !s.current).length;

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Where you're signed in</h2>
          <p className="text-sm text-muted-foreground">Sign out any device you don't recognize.</p>
        </div>
        <Button variant="outline" size="sm" disabled={others === 0 || revokeOthers.isPending} onClick={() => { setError(null); revokeOthers.mutate(); }}>Sign out other devices</Button>
      </div>
      <FormError message={error} />
      {q.isError && <p role="alert" className="mt-4 text-sm text-danger">Could not load sessions.</p>}
      <ul className="mt-4 divide-y divide-border">
        {q.data?.map((s) => (
          <li key={s.handle} className="flex items-center justify-between gap-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{s.userAgent ?? 'Unknown device'}{s.current && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-normal">This device</span>}</p>
              <p className="text-muted-foreground">{s.ip ?? 'unknown IP'} · last active {new Date(s.lastSeenAt).toLocaleString()}</p>
            </div>
            {!s.current && <Button variant="ghost" size="sm" disabled={revoke.isPending} onClick={() => { setError(null); revoke.mutate(s.handle); }} aria-label={`Sign out ${s.userAgent ?? 'device'}`}>Sign out</Button>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ProfilePage() {
  const profile = useProfile();
  useEffect(() => { document.title = 'Profile · InterviewForge'; }, []);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
      {profile.isLoading && <p role="status" className="text-muted-foreground">Loading…</p>}
      {profile.isError && <p role="alert" className="text-danger">Could not load your profile.</p>}
      {profile.data && <ProfileForm profile={profile.data} />}
      <Sessions />
    </div>
  );
}
