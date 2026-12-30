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
  async function act(action: 'join' | 'switch' | 'dismiss') {
    setBusy(true);
    setError('');
    try {
      if (action === 'dismiss') {
        const result = await apiFetch('/api/join/dismiss', { method: 'POST' });
        if (result.error) throw new Error(result.error);
        window.location.replace('/home');
        return;
      }
      if (action === 'switch') {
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
          onClick={() => act('join')}
        >
          Join organization
        </Button>
      )}
      <Button
        className="w-full"
        variant={canJoin ? 'outline' : 'default'}
        disabled={busy}
        onClick={() => act('switch')}
      >
        Use a different account
      </Button>
      {path.startsWith('/join/') && (
        <Button
          className="w-full"
          variant="ghost"
          disabled={busy}
          onClick={() => act('dismiss')}
        >
          Dismiss this invitation
        </Button>
      )}
    </div>
  );
}
