import * as LabelPrimitive from '@radix-ui/react-label';
import * as React from 'react';
import { cn } from './cn';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-10 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 aria-[invalid=true]:border-danger',
      className,
    )}
    {...p}
  />
));
Input.displayName = 'Input';

export const Label = (p: React.ComponentProps<typeof LabelPrimitive.Root>) => (
  <LabelPrimitive.Root {...p} className={cn('text-sm font-medium', p.className)} />
);

/** Label + input + error, wired for accessibility (aria-describedby / aria-invalid). */
export const Field = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }>(
  ({ label, error, id, ...p }, ref) => {
    const uid = React.useId();
    const fid = id ?? uid;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={fid}>{label}</Label>
        <Input ref={ref} id={fid} aria-invalid={!!error} aria-describedby={error ? `${fid}-err` : undefined} {...p} />
        {error && <p id={`${fid}-err`} role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    );
  },
);
Field.displayName = 'Field';
