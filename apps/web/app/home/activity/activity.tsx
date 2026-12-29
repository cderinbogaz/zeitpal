'use client';

import { useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { PageBody, PageHeader } from '@kit/ui/page';

import { DesktopDownloads } from '~/components/desktop-downloads';
import { type Digest, summary } from '~/lib/services/digest-model';
import { apiFetch } from '~/lib/utils/csrf';

import { EmailSettings, usePreferences } from './email-settings';

type Org = {
  id: string;
  org: string;
  name: string;
  enabled: number;
  allowed: number;
  role: string;
  timezone: string;
};
type Person = { id: string; name: string; allowed: number };
type Device = {
  id: string;
  platform: string;
  seen: number;
  member: string;
  session?: string;
  state?: string;
  confirmed: number;
};
type Bucket = Record<string, number>;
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
function duration(ms = 0) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}
export default function Activity() {
  const { t } = useTranslation('common');
  const [id, set] = useState('');
  const { data, error } = useQuery({
    queryKey: ['activity', 'organizations'],
    queryFn: () => query<{ orgs: Org[] }>('organizations'),
  });
  const org =
    data?.orgs.find((o) => o.org === id) ||
    (data?.orgs.length === 1 ? data.orgs[0] : undefined);
  return (
    <>
      <PageHeader title={t('routes.activity')} />
      <PageBody>
        <div className="mx-auto w-full max-w-4xl space-y-5 pb-12 text-sm">
          {error?.message}
          {!data && !error && '…'}
          {data && (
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
          {org && <Workspace key={org.org} me={org} />}
        </div>
      </PageBody>
    </>
  );
}
function Workspace({ me }: { me: Org }) {
  const { org } = me,
    admin = me.role === 'admin';
  const welcome = useSearchParams().get('welcome') === '1';
  const prefs = usePreferences(org, !!me.enabled);
  const cache = useQueryClient();
  const [day, setDay] = useState('');
  const [tz, setTz] = useState(
    me.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [code, setCode] = useState('');
  const info = useQuery({
    queryKey: ['activity', org],
    queryFn: () =>
      query<{ people: Person[]; devices: Device[]; today: string }>('info', {
        org,
      }),
  });
  const date = day || info.data?.today;
  const report = useQuery({
    queryKey: ['activity', org, date],
    enabled: !!(date && me.enabled && (admin || me.allowed)),
    queryFn: () =>
      query<{ totals: Record<string, Bucket> }>(admin ? 'team' : 'report', {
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
      setCode('');
      await cache.invalidateQueries({ queryKey: ['activity'] });
    },
  });
  const save = update.mutate;
  const people = info.data?.people || [];
  return (
    <>
      {welcome && (
        <section className="space-y-2 rounded-2xl bg-teal-500/10 p-5">
          <h2 className="text-xl font-semibold">{me.name} is ready</h2>
          <p>
            1. Install ZeitPal. Choose Connect in the app, then enter its
            eight-character code under Connect a computer on this page.
          </p>
          <p>
            2. Press Play in the app, work for a few minutes, then press Stop
            and refresh your report.
          </p>
          <p>
            3.{' '}
            <a href="/home/admin/members" className="underline">
              Invite your team
            </a>
            . After they join, select their names under Tracking settings.
          </p>
        </section>
      )}
      <section className={card}>
        <DesktopDownloads />
      </section>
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
              : 'Enabling the pilot as owner schedules personal and team emails at 18:00. You can edit or disable them before adding participants.'}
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
              {me.enabled ? 'Save timezone' : 'Enable pilot'}
            </button>
            {!!me.enabled && (
              <button
                onClick={() =>
                  confirm('Close all sessions and disconnect every device?') &&
                  save({ action: 'settings', enabled: false, timezone: tz })
                }
              >
                Disable
              </button>
            )}
          </div>
          {!!me.enabled &&
            people.map((p) => (
              <label key={p.id} className="flex gap-3 break-all">
                <input
                  type="checkbox"
                  disabled={update.isPending}
                  checked={!!p.allowed}
                  onChange={(e) => {
                    if (
                      e.target.checked ||
                      confirm('Disconnect this member and close open sessions?')
                    )
                      save({
                        action: 'allow',
                        member: p.id,
                        enabled: e.target.checked,
                      });
                  }}
                />
                {p.name}
              </label>
            ))}
        </details>
      )}
      {prefs.error && <p role="alert">{prefs.error.message}</p>}
      {!!me.enabled && prefs.data && (
        <EmailSettings
          prefs={prefs.data}
          org={org}
          name={me.name}
          timezone={me.timezone}
          allowed={!!me.allowed}
          apps={[
            ...new Set(
              Object.values(report.data?.totals || {}).flatMap((b) =>
                Object.keys(b)
                  .filter((k) => k.startsWith('app:'))
                  .map((k) => k.slice(4)),
              ),
            ),
          ]}
        />
      )}
      {(!me.enabled || !me.allowed) && (
        <p>
          Desktop tracking is off for you. An admin can enable it in Tracking
          settings by selecting your name.
        </p>
      )}
      {!!me.enabled && !!me.allowed && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Connect a computer</h2>
          <p>
            Only enter a code shown on your own ZeitPal app. While you run the
            timer, {me.name} admins can see app names, durations and idle time.
            No screenshots or browsing history. Offline records sync when you
            reconnect.
          </p>
          <div className="flex flex-wrap gap-3">
            <input
              className={input}
              aria-label="Device code"
              placeholder="8-character code"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
            />
            {['approve', 'deny'].map((action) => (
              <button
                key={action}
                className={action === 'approve' ? button : input}
                disabled={update.isPending || code.length !== 8}
                onClick={() => save({ action, code })}
              >
                {action === 'approve' ? 'Connect device' : 'Deny'}
              </button>
            ))}
          </div>
        </section>
      )}
      <p role="status">
        {update.error?.message ||
          info.error?.message ||
          report.error?.message ||
          (update.isSuccess ? 'Saved' : '')}
      </p>
      {!!me.enabled && !!(admin || me.allowed) && (
        <section className={card}>
          <div className={row}>
            <h2 className="text-lg font-semibold">
              {admin ? 'Team' : 'My'} application time
            </h2>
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
            {me.timezone} · Confirmed time only. Idle starts after five minutes
            without input. Browser time includes all tabs.
          </p>
          {report.isFetching
            ? 'Loading…'
            : report.data &&
              people.map((p) => (
                <Breakdown
                  key={p.id}
                  person={p}
                  config={prefs.data?.config}
                  bucket={report.data.totals[p.id]}
                />
              ))}
        </section>
      )}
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
        {apps.map(([key, ms]) => (
          <div key={key}>
            <div className={row}>
              <span className="break-all">{key.slice(4)}</span>
              <span className="font-mono">
                {duration(ms)} · {((ms * 100) / foreground).toFixed(1)}%
              </span>
            </div>
            <div className="bg-muted mt-1 h-2 rounded">
              <div
                className="h-full rounded bg-teal-600"
                style={{ width: (ms * 100) / foreground + '%' }}
              />
            </div>
          </div>
        ))}
        <p>
          Idle {duration(bucket.idle)} · Paused {duration(bucket.paused)} ·
          Unknown {duration(bucket.unknown)} · Unobserved {duration(bucket.gap)}
        </p>
      </div>
    </details>
  );
}
