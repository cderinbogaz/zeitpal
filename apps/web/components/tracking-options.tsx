'use client';

import { CalendarDays, Check, Monitor } from 'lucide-react';

const options = [
  {
    key: 'leave',
    label: 'Holiday tracking',
    icon: CalendarDays,
    member: 'See holidays, check your leave balance and request time off.',
    owner: 'Set up holidays, approve leave requests and see who’s away.',
  },
  {
    key: 'activity',
    label: 'Work time tracking',
    icon: Monitor,
    member:
      'Connect your computer and track work hours with the desktop timer.',
    owner:
      'Invite employees to track work time and get daily reports on app usage.',
  },
] as const;

export type TrackingMode = 'leave' | 'activity' | 'both';
export type Choices = { leave: boolean; activity: boolean };
export function TrackingOptions({
  choice,
  onChange,
  workspace = 'both',
  owner = false,
  needsAssignment = false,
}: {
  choice: Choices;
  onChange: (value: Choices) => void;
  workspace?: TrackingMode;
  owner?: boolean;
  needsAssignment?: boolean;
}) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        What would you like to track?
      </h1>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {workspace === 'both'
          ? owner
            ? 'Choose one or both for your organization.'
            : 'Choose one or both. You can change your choice in Settings.'
          : 'Your organization has enabled one option. Select it to get started.'}
      </p>
      <div className="space-y-3" role="group" aria-label="Tracking options">
        {options.map(
          ({ key, label, member, owner: ownerDetail, icon: Icon }) => {
            const disabled = workspace !== 'both' && workspace !== key;
            const detail = disabled
              ? 'Unavailable in this workspace. Ask your admin for access.'
              : owner
                ? ownerDetail
                : key === 'activity' && needsAssignment
                  ? 'Learn how to get set up. Your admin needs to assign the desktop timer first.'
                  : member;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={choice[key]}
                disabled={disabled}
                className={
                  'flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors disabled:opacity-60 ' +
                  (choice[key]
                    ? 'border-violet-600 bg-violet-500/5 ring-1 ring-violet-600'
                    : 'enabled:hover:bg-muted')
                }
                onClick={() => onChange({ ...choice, [key]: !choice[key] })}
              >
                <Icon
                  className="mt-0.5 size-5 shrink-0 text-violet-600"
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <strong className="font-semibold">{label}</strong>
                  <span className="text-muted-foreground mt-1 block text-sm leading-relaxed">
                    {detail}
                  </span>
                </span>
                <span
                  className={
                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded border ' +
                    (choice[key]
                      ? 'bg-violet-600 text-white'
                      : 'border-muted-foreground/50')
                  }
                >
                  {choice[key] && <Check className="size-4" aria-hidden />}
                </span>
              </button>
            );
          },
        )}
      </div>
    </>
  );
}
