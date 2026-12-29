'use client';

import { useState } from 'react';

import { signOut } from 'next-auth/react';

import { Button } from '@kit/ui/button';

import { apiFetch } from '~/lib/utils/csrf';

export type Assignment = { org: string; name: string; token: string | null };
export function Connect({
  options,
  email,
  port,
  challenge,
  platform,
}: {
  options: Assignment[];
  email: string;
  port: number;
  challenge: string;
  platform: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function finish(item: Assignment) {
    setBusy(true);
    try {
      if (item.token) {
        const join = await apiFetch(
          '/api/invite/' + encodeURIComponent(item.token),
          { method: 'POST', body: '{}' },
        );
        if (join.error) throw new Error(join.error);
      }
      const res = await apiFetch<{ grant: string }>('/api/activity', {
        method: 'POST',
        body: JSON.stringify({
          action: 'connect',
          org: item.org,
          platform,
          challenge,
        }),
      });
      if (!res.data?.grant)
        throw new Error(res.error || 'Start sign-in again in the app.');
      window.location.replace(
        'http://127.0.0.1:' +
          port +
          '/finish/' +
          challenge +
          '?grant=' +
          encodeURIComponent(res.data.grant),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try signing in again.');
      setBusy(false);
    }
  }
  return (
    <main className="bg-muted/40 flex min-h-screen items-center justify-center p-5">
      <section className="bg-background w-full max-w-md space-y-5 rounded-2xl border p-7 shadow-sm">
        <strong className="text-teal-700">ZeitPal Desktop</strong>
        <h1 className="text-2xl font-semibold">
          {options.length
            ? 'Sign in to your work computer'
            : 'No tracking assignment found'}
        </h1>
        <p className="break-all">{email}</p>
        {options.length ? (
          <>
            <p>
              Signing in starts tracking on this computer. Your workspace admins
              can see app names, time and idle periods. If project tracking is
              enabled, they can also see active design filenames. Pause or stop
              in the desktop app.
            </p>
            {options.map((item) => (
              <Button
                className="h-auto w-full py-3 break-all whitespace-normal"
                key={item.org}
                disabled={busy}
                onClick={() => finish(item)}
              >
                {item.token ? 'Join' : 'Continue with'} {item.name} & start
                tracking
              </Button>
            ))}
          </>
        ) : (
          <p>
            Use the address from the installation email. If it’s correct, ask
            your admin to assign you under App activity.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="text-sm underline"
          onClick={() =>
            signOut({
              redirectTo:
                '/auth/sign-in?callbackUrl=' +
                encodeURIComponent(location.pathname + location.search),
            })
          }
        >
          Use a different account
        </button>
      </section>
    </main>
  );
}
