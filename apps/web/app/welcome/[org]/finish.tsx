'use client';

import { useState } from 'react';

import { Button } from '@kit/ui/button';

import { apiFetch } from '~/lib/utils/csrf';

export function Finish({
  org,
  activityOnly,
}: {
  org: string;
  activityOnly: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function finish() {
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch<{ next: string }>('/api/welcome', {
        method: 'POST',
        body: JSON.stringify({ org, action: 'finish' }),
      });
      if (result.status === 401) {
        window.location.reload();
        return;
      }
      if (!result.data?.next) throw new Error(result.error);
      window.location.replace(result.data.next);
    } catch {
      setBusy(false);
      setError(
        'Could not save your progress. Check your connection and try again.',
      );
    }
  }
  return (
    <div className="space-y-2">
      <Button className="w-full" size="lg" onClick={finish} disabled={busy}>
        {busy
          ? 'Opening…'
          : activityOnly
            ? 'Open App activity'
            : 'Open my dashboard'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
