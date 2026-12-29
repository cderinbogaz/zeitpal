'use client';

import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2 } from 'lucide-react';

import { Button } from '@kit/ui/button';

import type { LinkAction } from '~/lib/services/join';
import { apiFetch } from '~/lib/utils/csrf';

export function OrganizationLink({ org, name }: { org: string; name: string }) {
  const cache = useQueryClient();
  const key = ['organization-link', org];
  const [copied, setCopied] = useState('');
  async function request(action: LinkAction) {
    const res = await apiFetch<{ path: string | null; enabled: boolean }>(
      '/api/members/link',
      { method: 'POST', body: JSON.stringify({ action, org }) },
    );
    if (!res.data) throw new Error(res.error || 'Could not load the link.');
    const origin =
      window.location.protocol === 'https:'
        ? process.env.NEXT_PUBLIC_SITE_URL || window.location.origin
        : window.location.origin;
    return {
      ...res.data,
      url: res.data.path ? new URL(res.data.path, origin).href : '',
    };
  }
  const link = useQuery({
    queryKey: key,
    queryFn: () => request('read'),
    staleTime: 0,
  });
  const change = useMutation({
    mutationFn: request,
    onSuccess: (data) => {
      cache.setQueryData(key, data);
      setCopied('');
    },
  });
  const data = link.data;
  async function copy() {
    if (!data?.url) return;
    try {
      await navigator.clipboard.writeText(data.url);
      setCopied('Copied. Share this link privately with your team.');
    } catch {
      setCopied('Select the address above and copy it with Ctrl+C or ⌘C.');
    }
  }
  return (
    <section
      aria-label="Organization invite link"
      className="bg-background min-w-0 space-y-3 rounded-2xl border p-5 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link2 aria-hidden className="size-5 text-violet-600" />
        <h2 className="text-lg font-semibold">Organization invite link</h2>
        {!!data?.url && (
          <span className="bg-muted rounded-full px-2 py-1 text-xs font-medium">
            {data.enabled ? 'Active' : 'Paused'}
          </span>
        )}
      </div>
      <p className="text-muted-foreground leading-relaxed break-words">
        One permanent link for <strong>{name}</strong>. Anyone with the active
        link can sign in and join as a member. Share it privately. Existing
        members can use it to sign in again.
      </p>
      <p className="text-muted-foreground">
        Use email invites for specific roles or teams. Assign desktop tracking
        separately in App activity.
      </p>
      {link.isLoading && <p>Checking your link…</p>}
      {link.error ? (
        <button className="underline" onClick={() => link.refetch()}>
          Could not load link. Try again
        </button>
      ) : (
        data &&
        (!data.url ? (
          <Button
            disabled={change.isPending}
            onClick={() => change.mutate('create')}
          >
            Create invite link
          </Button>
        ) : (
          <>
            {data.enabled ? (
              <div className="flex flex-wrap gap-2">
                <input
                  className="bg-muted/40 min-w-0 flex-auto rounded-lg border px-3 py-2"
                  aria-label="Shareable invite address"
                  readOnly
                  value={data.url}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button onClick={copy}>
                  {copied.startsWith('Copied') ? (
                    <Check className="size-4" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                  Copy link
                </Button>
              </div>
            ) : (
              <p>New members cannot join. Resuming keeps the same address.</p>
            )}
            <button
              className="font-medium underline underline-offset-4"
              disabled={change.isPending}
              onClick={() => change.mutate(data.enabled ? 'pause' : 'resume')}
            >
              {data.enabled ? 'Pause new joins' : 'Resume invite link'}
            </button>
          </>
        ))
      )}
      <p role="status">{change.error?.message || copied}</p>
    </section>
  );
}
