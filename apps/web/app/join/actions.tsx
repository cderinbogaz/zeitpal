'use client';

import { useState } from 'react';

import { signOut } from 'next-auth/react';

import { Button } from '@kit/ui/button';

import { apiFetch } from '~/lib/utils/csrf';

export function JoinActions({
  path,
  canJoin,
}: {
  path: string;
  canJoin: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(join: boolean) {
    setBusy(true);
    setError('');
    try {
      if (!join) {
        await signOut({ redirectTo: path });
        return;
      }
      const result = await apiFetch<{ next: string }>('/api' + path, {
        method: 'POST',
        body: '{}',
      });
      if (result.status === 401) {
        window.location.reload();
        return;
      }
      if (!result.data?.next)
        throw new Error(result.error || 'Could not join. Try again.');
      window.location.replace(result.data.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {canJoin && (
        <Button
          className="w-full"
          disabled={busy}
          size="lg"
          onClick={() => act(true)}
        >
          Join organization
        </Button>
      )}
      <Button
        className="w-full"
        variant={canJoin ? 'outline' : 'default'}
        disabled={busy}
        onClick={() => act(false)}
      >
        Use a different account
      </Button>
    </div>
  );
}
