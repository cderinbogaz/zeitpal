'use client';

import { useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { PageBody, PageHeader } from '@kit/ui/page';

import { DesktopDownloads } from '~/components/desktop-downloads';
import { OrganizationLink } from '~/components/organization-link';
import { type Digest, summary } from '~/lib/services/digest-model';
import type { Project, ProjectSettings } from '~/lib/services/projects';
import { apiFetch } from '~/lib/utils/csrf';

import { EmailSettings, usePreferences } from './email-settings';
import { Enroll, Guide, type Pending, type Person } from './enroll';
import {
  AppTimes,
  type Bucket,
  LatestSession,
  duration,
  pollMs,
} from './latest-session';
import { ProjectPanel } from './project-panel';

type Org = {
  id: string;
  org: string;
  name: string;
  enabled: number;
  allowed: number;
  role: string;
  timezone: string;
};

type Device = {
  id: string;
  platform: string;
  seen: number;
  member: string;
  session?: string;
  state?: string;
  confirmed: number;
};

const card = 'min-w-0 rounded-2xl border p-5 space-y-4';
const input = 'bg-background rounded-lg border px-3 py-2 min-w-0 max-w-full';
const button =
  'rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50';
const row = 'flex flex-wrap items-center justify-between gap-3';
async function query<T>(action: string, params = {}) {
  const result = await apiFetch<T>('/api/activity', {
    method: 'POST',
    body: JSON.stringify({ action, ...params }),
  });
  if (!result.data) throw new Error(result.error || 'Unavailable');
  return result.data;
}
export default function Activity({ userId }: { userId: string }) {
  const { t } = useTranslation('common');
  const [id, set] = useState(useSearchParams().get('org') || '');
  const { data, error } = useQuery({
    queryKey: ['activity', 'organizations', userId],
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: pollMs,
    queryFn: () => query<{ orgs: Org[] }>('organizations'),
  });
  const org = error
    ? undefined
    : data?.orgs.find((o) => o.org === id) ||
      (data?.orgs.length === 1 ? data.orgs[0] : undefined);
  return (
    <>
      <PageHeader title={t('routes.activity')} />
      <PageBody>
        <div className="mx-auto w-full max-w-4xl space-y-5 pb-12 text-sm">
          {error?.message}
          {!data && !error && '…'}
          {!error && data && (
            <select
              aria-label="Organization"
              className={input}
              value={org?.org || ''}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">Choose organization</option>
              {data.orgs.map((o) => (
                <option value={o.org} key={o.org}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
          {org && (
            <Workspace
              key={JSON.stringify([org.org, org.id, org.role, org.enabled])}
              me={org}
            />
          )}
        </div>
      </PageBody>
    </>
  );
}
function Workspace({ me }: { me: Org }) {
  const { org } = me,
    admin = me.role === 'admin';
  const welcome = useSearchParams().get('welcome') === '1';
  const prefs = usePreferences(org, !!me.enabled, me.id, me.role);
  const cache = useQueryClient();
  const [day, setDay] = useState('');
  const [tz, setTz] = useState(
    me.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  );

  const info = useQuery({
    queryKey: ['activity', org, 'info', me.id, me.role],
    retry: false,
    gcTime: 0,
    refetchInterval: me.enabled ? pollMs : false,
    staleTime: 0,
    queryFn: () =>
      query<{
        projects?: ProjectSettings;
        people: (Person & { revision: string | null })[];
        pending: Pending[];
        devices: Device[];
        today: string;
      }>('info', {
        org,
      }),
  });
  const date = day || info.data?.today;
  // Reload the daily breakdown only when a member's session changes.
  const revisions = info.data?.people.map((p) => [p.id, p.revision]);
  const report = useQuery({
    queryKey: [
      'activity',
      org,
      date,
      me.id,
      me.role,
      revisions,
      info.data?.projects?.revision,
      me.timezone,
    ],
    placeholderData: (previous, query) =>
      query?.queryKey[1] === org &&
      query.queryKey[2] === date &&
      query.queryKey[3] === me.id &&
      query.queryKey[4] === me.role
        ? previous
        : undefined,
    gcTime: 0,
    retry: false,
    staleTime: 0,
    enabled: !!(date && me.enabled && admin),
    queryFn: () =>
      query<{ totals: Record<string, Bucket>; projects: Project[] }>('team', {
        org,
        date,
        member: me.id,
      }),
  });
  const update = useMutation({
    mutationFn: ({
      action,
      ...rest
    }: {
      action: string;
      [key: string]: unknown;
    }) => query(action, { org, ...rest }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['activity'] });
    },
  });
  const save = update.mutate;
  // React Query retains the last successful result after a failed refresh.
  // Drop the privileged view as soon as membership or report refresh fails.
  if (info.error) return <p role="alert">{info.error.message}</p>;
  const details = admin && !report.error ? report.data : undefined;
  const people = info.data?.people || [];
  const hasSessions = people.some((p) => p.revision);
  return (
    <>
      {admin && welcome && <Guide name={me.name} welcome={welcome} />}
      {!!me.enabled && !!me.allowed && (
        <LatestSession org={org} member={me.id} admin={admin} />
      )}
      {(!welcome || hasSessions) && !!me.enabled && admin && (
        <section className={card}>
          <div className={row}>
            <h2 className="text-lg font-semibold">Team application time</h2>
            <input
              className={input}
              type="date"
              aria-label="Report day"
              value={date || ''}
              onChange={(e) => setDay(e.target.value)}
            />
            <button
              className={input}
              onClick={() =>
                cache.invalidateQueries({ queryKey: ['activity'] })
              }
            >
              Refresh
            </button>
          </div>
          <p className="text-muted-foreground">
            {me.timezone} · Updates automatically after sync. Idle starts after
            five minutes without input. Browser time includes all tabs.
          </p>
          {report.isPending
            ? 'Loading…'
            : details &&
              people
                .filter((p) => p.allowed || details?.totals[p.id])
                .map((p) => (
                  <Breakdown
                    key={p.id}
                    person={p}
                    config={prefs.data?.config}
                    bucket={details.totals[p.id]}
                  />
                ))}
        </section>
      )}
      {admin && !!me.enabled && info.data?.projects && (
        <ProjectPanel
          settings={info.data.projects}
          projects={details?.projects}
          people={people}
          busy={update.isPending}
          error={update.error?.message}
          save={(rules, enabled) =>
            update.mutateAsync({ action: 'saveProjects', rules, enabled })
          }
        />
      )}
      {admin &&
        !welcome &&
        (hasSessions ? (
          <details className={card}>
            <summary className="cursor-pointer font-semibold">
              Set up team tracking
            </summary>
            <Guide name={me.name} welcome={false} />
          </details>
        ) : (
          <Guide name={me.name} welcome={false} />
        ))}
      {admin && <OrganizationLink org={org} name={me.name} />}
      {admin && !!me.enabled && info.data && (
        <Enroll
          org={org}
          people={people}
          pending={info.data.pending}
          devices={info.data.devices}
          busy={update.isPending}
          remove={(member) => save({ action: 'allow', member, enabled: false })}
        />
      )}
      {admin && (
        <details className={card} open={!me.enabled}>
          <summary className="cursor-pointer font-semibold">
            Tracking settings · {me.enabled ? 'Enabled' : 'Off'}
          </summary>
          <p>
            Enable tracking for selected members only. Reports use the time zone
            below. Activity is retained for 30 days.{' '}
            {me.enabled
              ? 'Check the schedule and recipients under Daily email reports.'
              : 'Enabling tracking as owner schedules personal and team emails at 18:00. You can edit or disable them before adding participants.'}
          </p>
          <div className={row}>
            <label>
              Report timezone{' '}
              <input
                className={input}
                value={tz}
                onChange={(e) => setTz(e.target.value)}
              />
            </label>
            <button
              disabled={update.isPending}
              className={button}
              onClick={() =>
                save({ action: 'settings', enabled: true, timezone: tz })
              }
            >
              {me.enabled ? 'Save timezone' : 'Enable tracking'}
            </button>
            {!!me.enabled && (
              <button
                onClick={() =>
                  confirm(
                    'Cancel pending tracking invitations, close all sessions and disconnect every device?',
                  ) &&
                  save({ action: 'settings', enabled: false, timezone: tz })
                }
              >
                Disable
              </button>
            )}
          </div>
        </details>
      )}
      <section className={card}>
        <DesktopDownloads />
        {!!me.enabled && !!me.allowed ? (
          <p>
            Open ZeitPal and select{' '}
            <strong>Sign in &amp; start tracking</strong>. Use your assigned
            work email for {me.name}. Recording starts when you connect. You can
            pause or stop anytime. Only admins see app names, time per app and
            idle time. If project tracking is enabled, admins can also see
            active design filenames.
          </p>
        ) : (
          <p>
            {admin && !me.enabled
              ? 'Enable tracking above to invite your team.'
              : admin
                ? 'Assign yourself above to test the desktop app.'
                : 'Your admin must assign tracking to your account before you can connect.'}
          </p>
        )}
      </section>
      {prefs.error && <p role="alert">{prefs.error.message}</p>}
      {!!me.enabled && !prefs.error && prefs.data && (
        <EmailSettings
          key={me.role + me.id}
          prefs={prefs.data}
          org={org}
          name={me.name}
          timezone={me.timezone}
          allowed={!!me.allowed}
          apps={[
            ...new Set(
              Object.values(details?.totals || {}).flatMap((b) =>
                Object.keys(b)
                  .filter((k) => k.startsWith('app:'))
                  .map((k) => k.slice(4)),
              ),
            ),
          ]}
        />
      )}
      <p role="status">
        {update.error?.message ||
          report.error?.message ||
          (update.isSuccess ? 'Saved' : '')}
      </p>
      {info.data?.devices.map((d) => (
        <section className={card} key={d.id}>
          <h3 className="font-semibold break-all">
            {people.find((p) => p.id === d.member)?.name} · {d.platform} ·{' '}
            {d.id.slice(0, 6)}
          </h3>
          <div className={row}>
            <span>
              Last sync {new Date(d.seen).toLocaleString()} ·{' '}
              {d.state || 'Stopped'}{' '}
              {d.state && Date.now() - d.confirmed > 120000 && '· Pending sync'}
            </span>
            {d.session && (
              <button
                className={input}
                onClick={() =>
                  confirm(
                    'Close at last sync? Pending offline time will be rejected.',
                  ) &&
                  save({ action: 'close', member: d.member, device: d.session })
                }
              >
                Close session
              </button>
            )}
            <button
              className={input}
              onClick={() =>
                confirm('Revoke access and close open sessions?') &&
                save({ action: 'revoke', member: d.member, device: d.id })
              }
            >
              Revoke
            </button>
          </div>
        </section>
      ))}
    </>
  );
}
function Breakdown({
  person,
  bucket,
  config,
}: {
  person: Person;
  bucket?: Bucket;
  config?: Digest;
}) {
  if (!bucket)
    return (
      <div className={row}>
        <span className="break-all">{person.name}</span>
        <span>No synced time</span>
      </div>
    );
  const focus = config ? summary(bucket, config) : undefined;
  const apps = Object.entries(bucket)
    .filter(([key]) => key.startsWith('app:'))
    .sort((a, b) => b[1] - a[1]);
  const foreground = apps.reduce((sum, [, ms]) => sum + ms, 0);
  const total = foreground + (bucket.idle || 0) + (bucket.unknown || 0);
  return (
    <details className="border-t pt-4">
      <summary className="cursor-pointer font-medium break-words">
        {person.name} · {duration(total)} tracked ·{' '}
        {apps[0]?.[0].slice(4) || 'No foreground app'} ·{' '}
        {total ? Math.round((foreground * 100) / total) : 0}% in named apps
        {focus?.review && (
          <span className="ml-2 rounded bg-amber-100 px-2 py-1 text-amber-950">
            Review focus time
          </span>
        )}
      </summary>
      <div className="mt-4 space-y-3">
        {focus?.note && <p>{focus.note}</p>}
        <AppTimes bucket={bucket} />
      </div>
    </details>
  );
}
