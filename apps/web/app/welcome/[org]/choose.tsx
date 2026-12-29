'use client';

import { useState } from 'react';

import { ArrowRight } from 'lucide-react';

import { Button } from '@kit/ui/button';

import {
  type TrackingMode,
  TrackingOptions,
} from '~/components/tracking-options';
import { apiFetch } from '~/lib/utils/csrf';

export function Choose({
  org,
  selected,
  workspace,
  assigned,
  admin,
}: {
  org: string;
  selected: TrackingMode | null;
  workspace: TrackingMode;
  assigned: boolean;
  admin: boolean;
}) {
  const [choice, setChoice] = useState({
    leave: selected === 'leave' || selected === 'both',
    activity: selected === 'activity' || selected === 'both',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function proceed() {
    if (!choice.activity && !choice.leave) return;
    setBusy(true);
    setError('');
    const mode = choice.activity
      ? choice.leave
        ? 'both'
        : 'activity'
      : 'leave';
    try {
      const result = await apiFetch<{ next: string }>('/api/welcome', {
        method: 'POST',
        body: JSON.stringify({ org, action: 'choose', mode }),
      });
      if (result.status === 401) {
        window.location.reload();
        return;
      }
      if (result.data?.next) {
        window.location.replace(result.data.next);
        return;
      }
      setError(result.error || 'Could not save your choice. Please try again.');
    } catch {
      setError('Check your connection and try again.');
    }
    setBusy(false);
  }
  return (
    <div className="space-y-4">
      <TrackingOptions
        choice={choice}
        onChange={setChoice}
        workspace={workspace}
        needsAssignment={!assigned && !admin}
      />
      {assigned && (
        <p className="text-muted-foreground text-sm">
          Your admin has assigned work time tracking. This choice only changes
          your guide and start page. It won’t start or stop the timer.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <Button
        size="lg"
        className="w-full"
        disabled={busy || (!choice.leave && !choice.activity)}
        onClick={proceed}
      >
        {busy ? 'Saving…' : 'Continue'}
        <ArrowRight className="ml-2 size-4" />
      </Button>
    </div>
  );
}
