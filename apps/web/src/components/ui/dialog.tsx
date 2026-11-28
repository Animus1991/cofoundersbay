import * as React from 'react';
import type { ElementType } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { bilingualAria } from '@/lib/i18n/format';
import { useReturnFocus } from './use-return-focus';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-modal bg-black/40 backdrop-blur-[2px]',
      'data-[state=open]:animate-in data-[state=closed]:animate-out motion-reduce:animate-none',
      'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    hideClose?: boolean;
  }
>(({ className, children, hideClose = false, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  const returnFocus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      data-surface="overlay"
      className={cn(
        'fixed left-[50%] z-modal grid grid-cols-1 w-[calc(100vw-1.5rem)] max-w-lg translate-x-[-50%]',
        'top-[max(0.75rem,env(safe-area-inset-top))] translate-y-0',
        'md:top-[50%] md:translate-y-[-50%]',
        'max-h-[min(92dvh,720px)] overflow-y-auto overscroll-contain',
        'rounded-3xl border border-border/60 bg-card p-5 sm:p-6 text-card-foreground shadow-xl',
        'data-[state=open]:animate-in data-[state=closed]:animate-out motion-reduce:animate-none',
        'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
        'data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%]',
        'data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]',
        'duration-200',
        className,
      )}
      {...props}
      {...returnFocus}
    >
      {children}
      {!hideClose && (
        <DialogPrimitive.Close
          // 44px tap target (WCAG 2.5.8) from the incoming branch, kept with our
          // colour-based hover and bilingual label — theirs had regressed the
          // accessible name to English-only.
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-ring disabled:pointer-events-none"
          aria-label={bilingualAria('Close dialog', 'Κλείσιμο παραθύρου')}
        >
          <X className="icon-sm" aria-hidden="true" />
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

/* The verb's tinted well left of the title (B1.5): every dialog names what
   it does by icon and tone, the way the page header names its section. */
export type DialogTone = 'primary' | 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';

const DIALOG_TONE: Record<DialogTone, string> = {
  primary: 'bg-primary/10 text-primary-accessible',
  accent: 'bg-status-accent-bg text-status-accent',
  info: 'bg-status-info-bg text-status-info',
  success: 'bg-status-success-bg text-status-success',
  warning: 'bg-status-warning-bg text-status-warning',
  danger: 'bg-status-danger-bg text-status-danger',
  neutral: 'bg-status-neutral-bg text-status-neutral',
};

const DialogHeader = ({
  className,
  icon: Icon,
  tone = 'neutral',
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  icon?: ElementType;
  tone?: DialogTone;
}) => (
  <div className={cn('flex min-w-0 items-start gap-3 pr-12 sm:pr-10', className)} {...props}>
    {Icon ? (
      <span
        data-keep-icon=""
        aria-hidden="true"
        className={cn('mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', DIALOG_TONE[tone])}
      >
        <Icon className="icon-md" />
      </span>
    ) : null}
    <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
  </div>
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-balance break-words text-lg font-semibold leading-snug tracking-tight', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
