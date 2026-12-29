import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChartNoAxesColumn, MailPlus, MonitorCheck } from 'lucide-react';

import { apiFetch } from '~/lib/utils/csrf';

type Address = { email: string; status: string | null };
export type Pending = Address & { expires_at: string };
export type Person = Address & { id: string; name: string; allowed: number };
const steps = [
  [
    MailPlus,
    'Add your team',
    'Enter work emails. Each person gets a private installation email.',
  ],
  [
    MonitorCheck,
    'Install and sign in',
    'They open ZeitPal on Mac or Windows and sign in with the same address. Tracking starts automatically.',
  ],
  [
    ChartNoAxesColumn,
    'See time by app',
    'Review synced time here. Choose when employees and the owner receive daily reports.',
  ],
] as const;
export function Guide({ name, welcome }: { name: string; welcome: boolean }) {
  return (
    <section className="space-y-4 rounded-2xl border border-teal-600/20 bg-teal-500/5 p-5">
      <div>
        <p className="mb-1 font-medium text-teal-700 dark:text-teal-300">
          {welcome ? 'Welcome to ' : ''}
          {name}
        </p>
        <h2 className="text-2xl font-semibold tracking-tight">
          Set up team tracking
        </h2>
      </div>
      <ol className="grid gap-5 sm:grid-cols-3">
        {steps.map(([Icon, title, text], i) => (
          <li key={title}>
            <Icon
              className="mb-2 size-6 text-teal-700 dark:text-teal-300"
              aria-hidden
            />
            <h3 className="font-semibold">
              {i + 1}. {title}
            </h3>
            <p className="text-muted-foreground mt-1">{text}</p>
          </li>
        ))}
      </ol>
      <p className="border-t pt-3">
        Employees can pause or stop recording. Admins see app names, durations
        and idle time. Optional project tracking uses design filenames. No
        screenshots, keystrokes or website addresses.
      </p>
    </section>
  );
}

export function Enroll({
  org,
  people,
  pending,
  devices,
  remove,
  busy,
}: {
  org: string;
  people: Person[];
  pending: Pending[];
  devices: { member: string }[];
  remove: (member: string) => void;
  busy: boolean;
}) {
  const [text, setText] = useState('');
  const cache = useQueryClient();
  const send = useMutation({
    mutationFn: async ({
      emails,
      action = 'assign',
    }: {
      emails: string[];
      action?: string;
      clear?: boolean;
    }) => {
      if (
        !emails.length ||
        emails.length > 10 ||
        emails.some((e) => !/^\S+@[^@\s]+\.[^@\s]+$/.test(e))
      )
        throw new Error(
          'Enter up to 10 work email addresses separated by commas or new lines.',
        );
      const res = await apiFetch<{ results: Address[] }>('/api/activity', {
        method: 'POST',
        body: JSON.stringify({ org, action, emails }),
      });
      if (!res.data)
        throw new Error(res.error || 'Unable to update assignments.');
      return res.data.results;
    },
    onSuccess: async (_, args) => {
      if (args.clear) setText('');
      await cache.invalidateQueries({ queryKey: ['activity'] });
    },
  });
  const disabled = busy || send.isPending;
  function entry(p: Pending | Person) {
    const member = 'id' in p;
    const assigned = !member || !!p.allowed;
    const connected = member && devices.some((d) => d.member === p.id);
    const label = connected
      ? 'Connected'
      : !assigned
        ? 'Unassigned'
        : !member && Date.parse(p.expires_at) < Date.now()
          ? 'Invitation expired'
          : p.status === 'failed'
            ? 'Email failed'
            : p.status === 'sent'
              ? 'Email sent · Waiting for sign-in'
              : p.status === 'sending'
                ? 'Sending…'
                : 'Waiting for sign-in';
    return (
      <li
        key={p.email}
        className="flex flex-wrap items-center justify-between gap-3 border-t py-3"
      >
        <div className="min-w-0 break-words">
          <p className="font-medium">{member ? p.name : p.email}</p>
          {member && p.name !== p.email && (
            <p className="text-muted-foreground">{p.email}</p>
          )}
          <p
            className={
              connected
                ? 'text-teal-700 dark:text-teal-300'
                : label === 'Email failed'
                  ? 'text-destructive'
                  : 'text-muted-foreground'
            }
          >
            {label}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button
            disabled={disabled}
            className="hover:bg-muted rounded-lg border px-3 py-2 font-medium"
            onClick={() => send.mutate({ emails: [p.email] })}
          >
            {!assigned
              ? 'Assign & email'
              : p.status
                ? 'Resend email'
                : 'Send install email'}
          </button>
          {assigned && (
            <button
              disabled={disabled}
              onClick={() => {
                if (member) {
                  if (
                    confirm(
                      'Stop tracking for ' +
                        p.email +
                        ' and disconnect their devices?',
                    )
                  )
                    remove(p.id);
                } else if (
                  confirm('Cancel the tracking invitation for ' + p.email + '?')
                )
                  send.mutate({ action: 'cancelInvite', emails: [p.email] });
              }}
            >
              {member ? 'Remove tracking' : 'Cancel invitation'}
            </button>
          )}
        </div>
      </li>
    );
  }
  return (
    <section className="min-w-0 space-y-4 rounded-2xl border p-5">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate({
            emails: [
              ...new Set(
                text
                  .trim()
                  .toLowerCase()
                  .split(/[\s,;]+/)
                  .filter(Boolean),
              ),
            ],
            clear: true,
          });
        }}
      >
        <label htmlFor="tracking-emails" className="text-lg font-semibold">
          Invite people to track app time
        </label>
        <p className="text-muted-foreground">
          Enter up to 10 work emails. New employees can join this workspace when
          they sign in. Invitations expire in 7 days.
        </p>
        <textarea
          id="tracking-emails"
          className="bg-background w-full rounded-lg border p-3"
          placeholder="alex@example.com, sam@example.com"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          required
          rows={2}
        />
        <button
          className="bg-primary text-primary-foreground rounded-lg px-4 py-2 disabled:opacity-50"
          disabled={disabled || !text.trim()}
        >
          Assign & send installation email
        </button>
      </form>
      <div role="status" className="break-words">
        {send.isPending
          ? 'Updating assignments…'
          : send.error?.message ||
            send.data?.map((r) => (
              <p key={r.email}>
                {r.email} · {r.status}
              </p>
            ))}
      </div>
      <ul>
        {pending.map(entry)}
        {people.map(entry)}
      </ul>
    </section>
  );
}
