'use client';

import { useEffect, useState } from 'react';

import { ArrowRight, Users } from 'lucide-react';

import { Button } from '@kit/ui/button';

import { TrackingOptions } from '~/components/tracking-options';
import { pastedInvitation } from '~/lib/invitation-path';
import { COUNTRIES, type CountryCode, REGIONS_BY_COUNTRY } from '~/lib/types';
import { apiFetch } from '~/lib/utils/csrf';

const field =
  'mt-1.5 block w-full rounded-lg border bg-background p-3 text-base font-normal';
export function Setup({ name, email }: { name: string; email: string }) {
  const [step, setStep] = useState(0);
  const [link, setLink] = useState('');
  const [choice, setChoice] = useState({ activity: false, leave: false });
  const [company, setCompany] = useState('');
  const [zone, setZone] = useState('UTC');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const regions = REGIONS_BY_COUNTRY[country as CountryCode] || [];
  const [days, setDays] = useState('25');
  const [personal, setPersonal] = useState(true);
  const [team, setTeam] = useState(true);
  const [hour, setHour] = useState(18);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [zones, setZones] = useState(['UTC']);
  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setZone(local);
    setZones([
      ...new Set([local, 'UTC', ...Intl.supportedValuesOf('timeZone')]),
    ]);
  }, []);
  const { leave, activity } = choice;
  async function finish() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const slug =
        (company
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 42) || 'workspace') +
        '-' +
        crypto.randomUUID().slice(0, 8);
      const result = await apiFetch('/api/onboarding/complete', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'create',
          organizationName: company.trim(),
          organizationSlug: slug,
          timezone: zone,
          country: leave ? country : 'OTHER',
          region: leave && region ? region : null,
          defaultVacationDays: leave ? Number(days) : 30,
          mode: activity ? (leave ? 'both' : 'activity') : 'leave',
          personal,
          teamReport: team,
          hour,
        }),
      });
      if (result.error) throw new Error(result.error);
      window.location.replace(
        activity ? '/home/activity?welcome=1' : '/home?welcome=1',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save. Try again.',
      );
      setBusy(false);
    }
  }
  if (step === 0) {
    return (
      <main className="bg-muted/40 min-h-screen px-4 py-10 sm:py-16">
        <div className="mx-auto max-w-xl">
          <strong className="text-xl tracking-tight">ZeitPal</strong>
          <div className="bg-background mt-6 space-y-6 rounded-2xl border p-6 shadow-sm sm:p-9">
            <div className="space-y-2">
              <Users className="mb-4 size-7 text-teal-600" aria-hidden />
              <h1 className="text-2xl font-semibold">Join your team</h1>
              <p className="text-muted-foreground text-sm break-words">
                Signed in as {email}
              </p>
            </div>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const path = pastedInvitation(link, window.location.origin);
                if (path) window.location.assign(path);
                else
                  setError(
                    'Paste the full ZeitPal link your admin shared. It should contain /join/ or /invite/.',
                  );
              }}
            >
              <p>
                Open the invitation your admin sent you, or paste it here to
                confirm your organization.
              </p>
              <label className="block font-medium">
                Organization invite link
                <input
                  className={field}
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://zeitpal.com/join/…"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setError('');
                  }}
                />
              </label>
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={!link.trim()}
              >
                Review invitation <ArrowRight className="ml-2 size-4" />
              </Button>
            </form>
            <div className="space-y-3 border-t pt-5">
              <p className="text-muted-foreground text-sm">
                Setting up ZeitPal for a new organization? You’ll become its
                owner.
              </p>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
              >
                Create a new workspace
              </Button>
            </div>
          </div>
        </div>
      </main>
    );
  }
  return (
    <main className="bg-muted/40 min-h-screen px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <strong className="text-xl tracking-tight">ZeitPal</strong>
          <span className="text-muted-foreground text-sm">
            Step {step} of 2
          </span>
        </div>
        <div className="bg-background rounded-2xl border p-6 shadow-sm sm:p-9">
          <div className="mb-7 flex gap-2" aria-hidden>
            {[1, 2].map((n) => (
              <div
                key={n}
                className={
                  'h-1 flex-1 rounded-full ' +
                  (step >= n ? 'bg-teal-600' : 'bg-muted')
                }
              />
            ))}
          </div>
          {step === 1 ? (
            <div className="space-y-5">
              <p className="text-muted-foreground break-words">
                Welcome{name ? ', ' + name.split(' ')[0] : ''}
              </p>
              <TrackingOptions choice={choice} onChange={setChoice} owner />
              <Button
                className="w-full"
                size="lg"
                disabled={!activity && !leave}
                onClick={() => setStep(2)}
              >
                Continue <ArrowRight className="ml-2 size-4" />
              </Button>
              <Button
                className="w-full"
                variant="ghost"
                onClick={() => setStep(0)}
              >
                Join an existing team
              </Button>
            </div>
          ) : (
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void finish();
              }}
            >
              <h1 className="text-2xl font-semibold">Set up your workspace</h1>
              <p className="text-muted-foreground text-sm break-words">
                You’ll be the owner · {email}
              </p>
              <label className="block font-medium">
                Company or team name
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  className={field}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Studio North"
                />
              </label>
              <label className="block font-medium">
                Workspace time zone
                <select
                  className={field}
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                >
                  {zones.map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              {leave && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>
                    Holiday calendar
                    <select
                      required
                      className={field}
                      value={country}
                      onChange={(e) => {
                        setCountry(e.target.value);
                        setRegion('');
                      }}
                    >
                      <option value="">Choose country</option>
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.nameEn}
                        </option>
                      ))}
                    </select>
                  </label>
                  {regions.length > 0 && (
                    <label>
                      State or region
                      <select
                        required
                        className={field}
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                      >
                        <option value="">Choose region</option>
                        {regions.map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Annual leave days
                    <input
                      className={field}
                      required
                      type="number"
                      min={1}
                      max={60}
                      value={days}
                      onChange={(e) => setDays(e.target.value)}
                    />
                  </label>
                </div>
              )}
              {activity && (
                <fieldset className="bg-muted/60 space-y-3 rounded-xl p-4 text-sm">
                  <legend className="px-1 text-base font-semibold">
                    Who gets a daily email?
                  </legend>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={personal}
                      onChange={(e) => setPersonal(e.target.checked)}
                    />
                    Each enabled member gets their total tracked time, without
                    app details
                  </label>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={team}
                      onChange={(e) => setTeam(e.target.checked)}
                    />
                    I get the team’s app breakdown as owner
                  </label>
                  {(personal || team) && (
                    <label className="block">
                      Send daily at local time
                      <select
                        className={field}
                        value={hour}
                        onChange={(e) => setHour(Number(e.target.value))}
                      >
                        {Array.from({ length: 24 }, (_, i) => (
                          <option value={i} key={i}>
                            {String(i).padStart(2, '0')}:00
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <p className="text-muted-foreground">
                    Only your account is enabled to start. Choose employees and
                    edit emails after setup. Employees can pause or stop at any
                    time. You can enable design filename tracking later in App
                    activity. No screenshots or URLs.
                  </p>
                </fieldset>
              )}
              {error && (
                <p role="alert" className="text-destructive">
                  {error}{' '}
                  <a className="underline" href="/home">
                    Check dashboard
                  </a>
                </p>
              )}
              <div className="flex flex-wrap justify-between gap-3">
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => setStep(1)}
                >
                  Back
                </Button>
                <Button
                  disabled={busy || company.trim().length < 2}
                  type="submit"
                >
                  {busy ? 'Creating…' : 'Create workspace'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
