import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    ref={ref}
    className={cn(
      'flex h-11 w-full rounded-xl border border-[var(--input)] bg-transparent px-4 py-2',
      // 16px prevents iOS Safari from zooming the viewport on focus.
      'text-base md:text-sm',
      'placeholder:text-muted-foreground',
      'transition-[border-color,box-shadow] duration-200',
      'focus-visible:border-[var(--ring)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ring)]/15',
      'disabled:cursor-not-allowed disabled:opacity-50',
      'file:border-0 file:bg-transparent file:text-sm file:font-medium',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export { Input };
