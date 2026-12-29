import { z } from 'zod';

export const digestSchema = z
  .object({
    personal: z.boolean(),
    team: z.boolean(),
    hour: z.number().int().min(0).max(23),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(110)
      .regex(/^[^\r\n]+$/),
    intro: z.string().trim().max(700),
    focus: z.string().trim().max(800),
    target: z.number().int().min(0).max(100),
  })
  .refine(
    (d) => !d.target || d.focus.split(',').some((x) => x.trim()),
    'List at least one focus app for this target.',
  );
export type Digest = z.infer<typeof digestSchema>;
export const defaults: Digest = {
  personal: true,
  team: true,
  hour: 18,
  subject: 'Daily app activity',
  intro: 'Here is the time recorded by the desktop timer.',
  focus: '',
  target: 0,
};
export type Totals = Record<string, number>;
export function time(ms = 0) {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}
export function summary(bucket: Totals, config: Digest) {
  const apps = Object.entries(bucket)
    .filter(([k]) => k.startsWith('app:'))
    .sort((a, b) => b[1] - a[1]);
  const focus = new Set(
    config.focus
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean),
  );
  let total = 0,
    selected = 0;
  const lines = apps.map(([key, ms]) => {
    const app = key.slice(4),
      match = focus.has(app.toLowerCase());
    total += ms;
    if (match) selected += ms;
    return (
      time(ms) +
      '  ' +
      app +
      (focus.size ? (match ? ' · Focus' : ' · Other') : '')
    );
  });
  const percent = total ? (selected * 100) / total : 0;
  const review = !!config.target && total >= 3600000 && percent < config.target;
  const note =
    !focus.size || !total
      ? ''
      : time(selected) +
        ' in focus apps (' +
        percent.toFixed(1) +
        '% of named app time) · ' +
        time(total - selected) +
        ' in other apps' +
        (!config.target
          ? ''
          : total < 3600000
            ? ' · Under 1h of app data, no comparison'
            : review
              ? ' · Review: below the ' + config.target + '% target'
              : ' · At or above the ' + config.target + '% target');
  return { note, lines, review, total };
}
export function message(
  config: Digest,
  org: string,
  day: string,
  zone: string,
  team: boolean,
  people: {
    name: string;
    bucket?: Totals;
    projects?: { name: string | null; ms: number }[];
  }[],
) {
  const title =
    (team ? 'Team' : 'Personal') + ' · ' + config.subject + ' · ' + day;
  const blocks = people.map(({ name, bucket, projects }) => {
    if (!bucket)
      return (
        name +
        '\nNo synced time. Check for leave, offline work or a stopped timer.'
      );
    if (!team) {
      const tracked = Object.entries(bucket).reduce(
        (ms, [key, n]) =>
          key.startsWith('app:') || key === 'idle' || key === 'unknown'
            ? ms + n
            : ms,
        0,
      );
      return name + ' · ' + time(tracked) + ' tracked';
    }
    const { lines, note, total } = summary(bucket, config);
    return [
      name +
        ' · ' +
        time(total + (bucket.idle || 0) + (bucket.unknown || 0)) +
        ' tracked',
      note,
      ...lines,
      ...(projects?.length
        ? [
            'Design files by project (included in app time)',
            ...projects
              .slice(0, 10)
              .map((p) => (p.name ?? 'Unassigned files') + ' · ' + time(p.ms)),
            'Full report: https://zeitpal.com/home/activity',
          ]
        : []),
      'Idle ' +
        time(bucket.idle) +
        ' · Paused ' +
        time(bucket.paused) +
        ' · Unknown ' +
        time(bucket.unknown) +
        ' · Gaps ' +
        time(bucket.gap),
    ]
      .filter(Boolean)
      .join('\n');
  });
  const missing = people.filter((p) => !p.bucket).length;
  const reviews =
    team &&
    people.filter((p) => p.bucket && summary(p.bucket, config).review).length;
  const overview = team
    ? [
        people.length + ' enabled',
        people.length - missing + ' with synced time',
        missing + ' without data',
        config.target ? reviews + ' below focus target' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const intro =
    !team &&
    config.intro.startsWith(
      'Here is the time recorded by the desktop timer. Check the breakdown',
    )
      ? defaults.intro
      : config.intro;
  const disclaimer = !team
    ? 'Only synced time is included. Application breakdowns are visible only to organization admins.'
    : 'Only synced intervals are included. Browser time covers all sites. Meetings, research and offline work may be missing. App time alone cannot establish quality of work.';
  const text = [
    org + ' · ' + day + ' · ' + zone,
    intro,
    overview,
    ...blocks,
    disclaimer,
    'View details and email settings: https://zeitpal.com/home/activity',
  ]
    .filter(Boolean)
    .join('\n\n');
  const escape = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return {
    subject: title,
    text,
    html: `<div style="font:15px/1.6 Arial,sans-serif;color:#183637;max-width:620px;margin:auto;padding:20px;overflow-wrap:anywhere">
    <strong style="color:#08776b">ZeitPal</strong>
    <h2 style="margin:8px 0">${escape(title)}</h2>
    <div style="color:#526966">${escape(org)} · ${escape(zone)}</div>
    <p>${escape(intro).replaceAll('\n', '<br>')}</p>
    ${overview ? '<p style="background:#e9f7f4;padding:14px">' + escape(overview) + '</p>' : ''}
    ${blocks
      .map((block) => {
        const [heading, ...lines] = block.split('\n');
        return (
          '<div style="border-top:1px solid #cddedc;padding:14px 0"><strong>' +
          escape(heading || '') +
          '</strong>' +
          lines
            .map((line) => {
              if (/^\d+:\d+:\d+ {2}/.test(line)) {
                const [time, ...app] = line.split('  ');
                return (
                  '<div style="padding:4px 0"><span style="font:14px monospace;color:#08776b">' +
                  escape(time || '') +
                  '</span> &nbsp; ' +
                  escape(app.join('  ')) +
                  '</div>'
                );
              }
              return (
                '<div style="padding:6px 0;color:' +
                (line.includes('Review:') ? '#93430b' : '#526966') +
                '">' +
                escape(line) +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        );
      })
      .join('')}
    <a style="display:inline-block;padding:10px 18px;color:white;background:#08776b;border-radius:8px;text-decoration:none" href="https://zeitpal.com/home/activity">Open report and email settings</a>
    <p style="font-size:13px;color:#526966">${disclaimer}</p></div>`,
  };
}
