import type * as React from 'react';
import { cn } from './cn';

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-md border border-border bg-surface p-6 shadow-sm', className)} {...p} />
);
