'use client';

import { useState } from 'react';

import {
  type Project,
  type ProjectSettings,
  type Rule,
  rulesSchema,
} from '~/lib/services/projects';

import type { Person } from './enroll';
import { ProjectTimes, duration } from './latest-session';

const input = 'min-w-0 rounded-lg border px-3 py-2 bg-background max-w-full';
export function ProjectPanel({
  settings,
  projects,
  people,
  save,
  busy,
  error,
}: {
  settings: ProjectSettings;
  projects?: Project[];
  people: Person[];
  save: (rules: Rule[], enabled: boolean) => Promise<unknown>;
  busy: boolean;
  error?: string;
}) {
  const [member, setMember] = useState('');
  const [draft, setDraft] = useState<Rule[] | null>(null);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [saved, setSaved] = useState(false);
  const rows = (projects ?? [])
    .flatMap((project) => {
      const files = project.files.filter((f) => !member || f.member === member);
      return files.length
        ? [{ ...project, files, ms: files.reduce((s, f) => s + f.ms, 0) }]
        : [];
    })
    .sort(
      (a, b) =>
        Number(a.name === null) - Number(b.name === null) || b.ms - a.ms,
    );
  const matched = rows.reduce((s, p) => s + (p.name ? p.ms : 0), 0);
  const total = rows.reduce((s, p) => s + p.ms, 0);
  function edit(rules: Rule[]) {
    setDraft(rules);
    setSaved(false);
    if (!draft) setEnabled(settings.enabled);
  }
  const validated = rulesSchema.safeParse(
    (draft ?? []).filter((r) => r.name.trim() || r.match.trim()),
  );
  return (
    <section
      className="min-w-0 space-y-4 rounded-2xl border p-5"
      aria-label="Project tracking"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Project time</h2>
        <span className="text-muted-foreground text-xs">
          Design filenames · {settings.enabled ? 'On' : 'Off'}
        </span>
      </div>
      {total > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              className={input}
              aria-label="Filter projects by architect"
              value={member}
              onChange={(e) => setMember(e.target.value)}
            >
              <option value="">All team members</option>
              {people
                .filter((p) =>
                  projects?.some((g) => g.files.some((f) => f.member === p.id)),
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
            <span className="font-mono">
              {duration(matched)} matched of {duration(total)}
            </span>
          </div>
          <ProjectTimes
            projects={rows}
            people={people}
            assign={
              draft
                ? undefined
                : (file) => edit([...settings.rules, { match: file, name: '' }])
            }
          />
        </>
      )}
      {total === 0 && member && (
        <button className="underline" onClick={() => setMember('')}>
          No files for this member. Show all members
        </button>
      )}
      <p className="text-muted-foreground leading-relaxed">
        {total
          ? 'File time is already included in application time for the selected day. Percentages use time with a recognized file.'
          : settings.enabled
            ? 'No recognized files for this day yet. Check that the desktop app is up to date and a supported file is active.'
            : 'Group drawings and models across design apps using a project code in their filenames.'}
      </p>
      {draft === null ? (
        <button
          className={input}
          onClick={() =>
            edit(
              settings.rules.length
                ? settings.rules
                : [{ match: '', name: '' }],
            )
          }
        >
          {settings.enabled
            ? 'Manage project tracking'
            : 'Set up project tracking'}
        </button>
      ) : (
        <form
          className="space-y-4 border-t pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!validated.success) return;
            try {
              await save(validated.data, enabled);
              setDraft(null);
              setSaved(true);
            } catch {
              /* mutation error shown below */
            }
          }}
        >
          <label className="flex items-start gap-2 font-semibold">
            <input
              className="mt-1"
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Track design filenames for assigned team members
          </label>
          <p className="leading-relaxed">
            Requires ZeitPal Desktop 0.4 or later and Accessibility permission
            on Mac. While recording, AutoCAD, Blender, Revit, SketchUp, Rhino
            and Archicad can share the active filename when available. No folder
            paths or file contents are saved. Inform your team before enabling
            this.
          </p>
          <p className="text-muted-foreground">
            Only admins see the breakdown. The owner’s team email includes
            project totals. Turning this off stops new filenames. Existing
            activity expires after 30 days.
          </p>
          <h3 className="font-semibold">Match files to projects</h3>
          <p>
            For example, enter <strong>ZP42</strong> and{' '}
            <strong>Courtyard</strong> to group ZP42 Plan.dwg and ZP42
            Render.blend. Matching ignores case. The longest match wins, then
            the first rule. Changes apply to past reports too.
          </p>
          {draft.map((rule, i) => (
            <div
              key={i}
              className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            >
              {(['match', 'name'] as const).map((k) => (
                <label key={k} className="grid min-w-0 gap-1">
                  {k === 'match' ? 'Filename contains' : 'Project name'}
                  <input
                    className={input}
                    maxLength={80}
                    value={rule[k]}
                    placeholder={k === 'match' ? 'ZP42' : 'Courtyard'}
                    onChange={(e) =>
                      edit(
                        draft.map((r, j) =>
                          j === i ? { ...r, [k]: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                className="py-2 text-sm underline"
                onClick={() => edit(draft.filter((_, j) => i !== j))}
              >
                Remove rule
              </button>
            </div>
          ))}
          <button
            type="button"
            className="underline"
            disabled={draft.length >= 100}
            onClick={() => edit([...draft, { match: '', name: '' }])}
          >
            + Add matching rule
          </button>
          {!validated.success && (
            <p role="alert">
              Fill both fields and use a different filename match for each rule
              (up to 80 characters).
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-4">
            <button
              className="bg-primary text-primary-foreground rounded-lg px-4 py-2 disabled:opacity-50"
              disabled={busy || !validated.success}
            >
              Save project settings
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {saved && <p role="status">Project settings saved.</p>}
    </section>
  );
}
