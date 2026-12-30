'use client';

import { useQuery } from '@tanstack/react-query';

import type { Project } from '~/lib/services/projects';
import { apiFetch } from '~/lib/utils/csrf';

export type Bucket = Record<string, number>;
type Session = {
  revision: string;
  started: number;
  confirmed: number;
  state: 'running' | 'paused' | 'stopped';
  timezone: string;
  bucket?: Bucket;
  projects?: Project[];
  tracked?: number;
};
export const pollMs = 10000;

export function duration(ms = 0) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}
export function AppTimes({ bucket }: { bucket: Bucket }) {
  const apps = Object.entries(bucket)
    .filter(([key]) => key.startsWith('app:'))
    .sort((a, b) => b[1] - a[1]);
  const foreground = apps.reduce((total, [, ms]) => total + ms, 0);
  return (
    <div className="space-y-3">
      {apps.map(([key, ms]) => (
        <div key={key}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="min-w-0 font-medium break-words">
              {key.slice(4)}
            </span>
            <span className="font-mono text-sm">
              {duration(ms)} · {((ms * 100) / foreground).toFixed(1)}%
            </span>
          </div>
          <div className="bg-muted mt-1 h-1.5 overflow-hidden rounded">
            <div
              className="h-full min-w-px rounded bg-teal-600"
              style={{ width: (ms * 100) / foreground + '%' }}
            />
          </div>
        </div>
      ))}
      {!apps.length && <p>No named applications recorded.</p>}
      <div className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-sm tabular-nums">
        <span>Idle {duration(bucket.idle)}</span>
        <span>Paused {duration(bucket.paused)}</span>
        {!!bucket.unknown && <span>Unknown {duration(bucket.unknown)}</span>}
        {!!bucket.gap && <span>Unobserved {duration(bucket.gap)}</span>}
      </div>
    </div>
  );
}
export function LatestSession({
  org,
  member,
  admin,
  home = false,
}: {
  org: string;
  member: string;
  admin: boolean;
  home?: boolean;
}) {
  const { data, error, dataUpdatedAt } = useQuery({
    queryKey: ['activity', org, 'latest', member, admin],
    gcTime: 0,
    staleTime: 0,
    refetchInterval: pollMs,
    queryFn: async ({ client, queryKey }): Promise<Session | null> => {
      const current = client.getQueryData<Session | null>(queryKey);
      const res = await apiFetch<
        { session: Session | null } | { unchanged: true }
      >('/api/activity', {
        method: 'POST',
        body: JSON.stringify({
          org,
          action: 'latest',
          known: current?.revision,
        }),
      });
      if (!res.data)
        throw new Error(res.error || 'Unable to load desktop activity');
      if ('unchanged' in res.data) return current ?? null;
      return res.data.session;
    },
    retry: false,
  });
  const href = '/home/activity?org=' + encodeURIComponent(org);
  if (error)
    return <p role="alert">Could not refresh app activity. {error.message}</p>;
  if (!data)
    return home ? (
      <a
        className="hover:bg-muted rounded-xl border p-4 text-sm font-medium"
        href={href}
      >
        {data === null
          ? 'Connect your desktop to see tracked time here'
          : 'Loading app activity…'}{' '}
        →
      </a>
    ) : null;
  const { started, confirmed, state, timezone: timeZone } = data;
  const bucket = admin ? data.bucket : undefined;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const apps = Object.entries(bucket ?? {}).filter(([k]) =>
    k.startsWith('app:'),
  );
  const appMs = apps.reduce((n, [, ms]) => n + ms, 0);
  const stopped = state === 'stopped';
  const pending = !stopped && dataUpdatedAt - confirmed > 120000;
  const status = pending
    ? 'Waiting for sync'
    : stopped
      ? 'Stopped'
      : state === 'paused'
        ? 'Paused'
        : 'Recording';
  return (
    <section
      aria-label="Your latest desktop session"
      className="bg-background min-w-0 space-y-4 rounded-2xl border p-5 text-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">
              {stopped ? 'Your last session' : 'Your current session'}
            </h2>
            <span
              role="status"
              className={
                'rounded-full px-2.5 py-1 text-xs font-medium ' +
                (pending
                  ? 'bg-amber-100 text-amber-900'
                  : state === 'running'
                    ? 'bg-teal-100 text-teal-900'
                    : 'bg-muted text-foreground')
              }
            >
              {status}
            </span>
          </div>
          <p className="text-muted-foreground mt-1">
            {day.format(started)} · {time.format(started)}{' '}
            {stopped ? '–' : '· Synced through'}{' '}
            {day.format(confirmed) !== day.format(started)
              ? day.format(confirmed)
              : ''}{' '}
            {time.format(confirmed)} · {timeZone}
          </p>
        </div>
        {home && (
          <a className="font-medium underline underline-offset-4" href={href}>
            {bucket ? 'Daily app reports' : 'Activity settings'} →
          </a>
        )}
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        {(bucket
          ? [
              [duration(appMs), 'Time in apps'],
              [String(apps.length), 'Apps'],
              [
                duration(appMs + (bucket.idle || 0) + (bucket.unknown || 0)),
                'Tracked time',
              ],
            ]
          : [[duration(data.tracked), 'Tracked time']]
        ).map(([value, label]) => (
          <div key={label}>
            <div className="text-xl font-semibold tabular-nums">{value}</div>
            <div className="text-muted-foreground">{label}</div>
          </div>
        ))}
      </div>
      {confirmed > started ? (
        bucket ? (
          <>
            <AppTimes bucket={bucket} />
            {!!data.projects?.length && (
              <>
                <h3 className="font-semibold">Project time in this session</h3>
                <ProjectTimes projects={data.projects} />
              </>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">
            Only organization admins can see the apps used and time per app.
          </p>
        )
      ) : (
        <p>
          {stopped
            ? 'No activity was recorded.'
            : 'Waiting for the first upload.'}
        </p>
      )}
      <p className="text-muted-foreground text-xs leading-relaxed">
        {pending
          ? 'Check that the desktop app is open and online. Showing the last confirmed activity.'
          : 'This page checks every 10 seconds. Desktop 0.3 and later sync about every 10 seconds, earlier versions about every minute. Pause and Stop queue an immediate sync.'}
      </p>
    </section>
  );
}

export function ProjectTimes({
  projects,
  people,
  assign,
}: {
  projects: Project[];
  people?: { name: string; id: string }[];
  assign?: (file: string) => void;
}) {
  const total = projects.reduce((s, p) => s + p.ms, 0);
  return (
    <div className="space-y-3">
      {projects.map((p) => (
        <details className="border-t pt-3" key={JSON.stringify(p.name)}>
          <summary className="cursor-pointer break-words">
            <span className="font-semibold">
              {p.name ?? 'Unassigned files'}
            </span>{' '}
            ·{' '}
            <span className="tabular-nums">
              {duration(p.ms)} · {((100 * p.ms) / total).toFixed(1)}%
            </span>
            <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded">
              <div
                className={
                  p.name ? 'h-full bg-teal-600' : 'h-full bg-slate-400'
                }
                style={{ width: (100 * p.ms) / total + '%' }}
              />
            </div>
          </summary>
          {p.files.map((f) => (
            <div
              key={JSON.stringify([f.member, f.app, f.file])}
              className="mt-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-medium break-all">{f.file}</p>
                <p className="text-muted-foreground break-words">
                  {f.app}
                  {people
                    ? ' · ' +
                      (people.find((m) => m.id === f.member)?.name ??
                        'Team member')
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono">{duration(f.ms)}</span>
                {!p.name && assign && f.file.length <= 80 && (
                  <button onClick={() => assign(f.file)} className="underline">
                    Assign project
                  </button>
                )}
              </div>
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
