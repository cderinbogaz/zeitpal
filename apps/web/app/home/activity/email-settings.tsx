'use client';

import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button } from '@kit/ui/button';

import {
  type Digest,
  digestSchema,
  message,
} from '~/lib/services/digest-model';
import { apiFetch } from '~/lib/utils/csrf';

type Prefs = {
  config: Digest;
  canEdit: boolean;
  owner?: string;
  optedOut: boolean;
};
const field = 'mt-1 block w-full rounded-lg border bg-background p-2';
async function request<T>(org: string, action: string, body = {}) {
  const res = await apiFetch<T>('/api/activity', {
    method: 'POST',
    body: JSON.stringify({ org, action, ...body }),
  });
  if (!res.data) throw new Error(res.error || 'Unable to load settings');
  return res.data;
}
export function usePreferences(
  org: string,
  enabled: boolean,
  member: string,
  role: string,
) {
  return useQuery({
    queryKey: ['activity', org, 'email', member, role],
    gcTime: 0,
    queryFn: () => request<Prefs>(org, 'emailPreferences'),
    enabled,
  });
}
export function EmailSettings({
  prefs,
  org,
  name,
  timezone,
  allowed,
  apps,
}: {
  prefs: Prefs;
  org: string;
  name: string;
  timezone: string;
  allowed: boolean;
  apps: string[];
}) {
  const cache = useQueryClient();
  const [draft, setDraft] = useState(prefs.config);
  const [team, setTeam] = useState(true);
  const mutation = useMutation({
    mutationFn: (edit: boolean) =>
      edit
        ? request(org, 'saveEmail', { digest: draft })
        : request(org, 'personalEmail', { enabled: prefs.optedOut }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['activity', org, 'email'] });
    },
  });
  const validation = digestSchema.safeParse(draft);
  const change = (patch: Partial<Digest>) => {
    mutation.reset();
    setDraft({ ...draft, ...patch });
  };
  const example = message(draft, name, '2026-05-14', timezone, team, [
    {
      name: 'Alex (example)',
      bucket: {
        'app:AutoCAD': 7200000,
        'app:Chrome': 5400000,
        'app:SketchUp': 3600000,
        idle: 900000,
      },
    },
  ]);
  return (
    <details className="space-y-4 rounded-2xl border p-5">
      <summary className="cursor-pointer font-semibold">
        Daily email reports ·{' '}
        {prefs.config.personal || prefs.config.team
          ? String(prefs.config.hour).padStart(2, '0') + ':00 ' + timezone
          : 'Off'}
      </summary>
      {allowed && prefs.config.personal && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>My daily time summary is {prefs.optedOut ? 'off' : 'on'}.</span>
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(false)}
          >
            {prefs.optedOut ? 'Subscribe' : 'Unsubscribe'}
          </Button>
        </div>
      )}
      {prefs.canEdit ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate(true);
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">Recipients</legend>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={draft.personal}
                onChange={(e) => change({ personal: e.target.checked })}
              />
              Personal time totals only for subscribed members
            </label>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={draft.team}
                onChange={(e) => change({ team: e.target.checked })}
              />
              Team breakdown for the owner ({prefs.owner})
            </label>
          </fieldset>
          <label className="block">
            Send daily at · {timezone}
            <select
              className={field}
              value={draft.hour}
              onChange={(e) => change({ hour: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option value={i} key={i}>
                  {String(i).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Subject
            <input
              className={field}
              value={draft.subject}
              required
              maxLength={110}
              onChange={(e) => change({ subject: e.target.value })}
            />
          </label>
          <label className="block">
            Opening message
            <textarea
              className={field}
              rows={3}
              maxLength={700}
              value={draft.intro}
              onChange={(e) => change({ intro: e.target.value })}
            />
          </label>
          <div className="bg-muted/50 space-y-3 rounded-xl p-4">
            <h3 className="font-semibold">Focus time review · optional</h3>
            <p>
              Choose the apps your team uses for focused work. A review means
              the share of named app time fell below your target. It doesn’t
              tell you why. Browser activity, client calls and meetings may also
              be work.
            </p>
            <label className="block">
              Focus apps, separated by commas
              <input
                className={field}
                placeholder="AutoCAD, Revit, SketchUp"
                maxLength={800}
                value={draft.focus}
                onChange={(e) => change({ focus: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {apps
                .filter(
                  (a) =>
                    !draft.focus
                      .toLowerCase()
                      .split(',')
                      .some((k) => k.trim() === a.toLowerCase()),
                )
                .map((a) => (
                  <button
                    type="button"
                    key={a}
                    className="bg-background max-w-full rounded-lg border p-2 break-all"
                    onClick={() =>
                      change({
                        focus: [draft.focus, a].filter(Boolean).join(', '),
                      })
                    }
                  >
                    + {a}
                  </button>
                ))}
            </div>
            <label className="block">
              Target percentage · 0 turns comparisons off
              <input
                type="number"
                min="0"
                max="100"
                className={field}
                value={draft.target || ''}
                placeholder="0"
                onChange={(e) => change({ target: Number(e.target.value) })}
              />
            </label>
            <p className="text-muted-foreground">
              Comparisons start after one hour of named app time. Idle, pauses,
              gaps and unknown time are excluded.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <strong>Preview</strong>
            <select
              aria-label="Email preview"
              className="bg-background rounded-lg border p-2"
              value={team ? 'team' : 'personal'}
              onChange={(e) => setTeam(e.target.value === 'team')}
            >
              <option value="team">Owner</option>
              <option value="personal">Employee</option>
            </select>
          </div>
          <div className="space-y-3 rounded-xl border p-4 [overflow-wrap:anywhere]">
            <strong>{example.subject}</strong>
            <p className="whitespace-pre-line">{example.text}</p>
          </div>
          {!validation.success && (
            <p role="alert">{validation.error.issues[0]?.message}</p>
          )}
          <Button disabled={mutation.isPending || !validation.success}>
            Save report settings
          </Button>
        </form>
      ) : (
        <p>
          Only the workspace owner can edit the schedule and email.{' '}
          {prefs.owner && 'Owner: ' + prefs.owner}
        </p>
      )}
      <p role="status">
        {mutation.error?.message ||
          (mutation.isSuccess ? 'Email preferences saved.' : '')}
      </p>
    </details>
  );
}
