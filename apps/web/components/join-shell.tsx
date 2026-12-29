import type { ReactNode } from 'react';

import { Check } from 'lucide-react';

import { AppLogo } from '~/components/app-logo';

export function JoinShell({
  children,
  step,
}: {
  children: ReactNode;
  step?: 1 | 2 | 3;
}) {
  return (
    <main className="bg-muted/40 flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-8">
      <AppLogo />
      <div className="bg-background w-full max-w-lg space-y-6 rounded-3xl border p-5 shadow-sm sm:p-8">
        {step && (
          <ol
            aria-label="Getting started"
            className="flex items-center justify-between gap-1 text-xs font-medium sm:text-sm"
          >
            {['Sign in', 'Join', 'Get started'].map((label, i) => (
              <li
                key={label}
                aria-current={step === i + 1 ? 'step' : undefined}
                className={
                  'flex items-center gap-1.5 ' +
                  (step < i + 1
                    ? 'text-muted-foreground'
                    : 'text-violet-700 dark:text-violet-300')
                }
              >
                <span
                  className={
                    'grid size-6 shrink-0 place-items-center rounded-full ' +
                    (step === i + 1 ? 'bg-violet-600 text-white' : 'bg-muted')
                  }
                >
                  {step > i + 1 ? (
                    <Check className="size-4" aria-label="Complete" />
                  ) : (
                    i + 1
                  )}
                </span>
                {label}
              </li>
            ))}
          </ol>
        )}
        {children}
      </div>
    </main>
  );
}
