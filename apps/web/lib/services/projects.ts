import { z } from 'zod';

const field = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{C}]+$/u);
export const rulesSchema = z
  .array(z.object({ match: field, name: field }).strict())
  .max(100)
  .refine(
    (list) => new Set(list.map((r) => normalize(r.match))).size === list.length,
  );
export type Rule = z.infer<typeof rulesSchema>[number];
export type ProjectSettings = {
  enabled: boolean;
  rules: Rule[];
  revision: string;
};
export type FileTime = {
  member: string;
  file: string;
  app: string;
  ms: number;
};
export type Project = { name: string | null; ms: number; files: FileTime[] };

const formats = new Map([
  ['autocad', ['dwg', 'dxf']],
  ['acad', ['dwg', 'dxf']],
  ['acadlt', ['dwg', 'dxf']],
  ['revit', ['rvt', 'rfa']],
  ['blender', ['blend']],
  ['sketchup', ['skp']],
  ['rhino', ['3dm']],
  ['rhinoceros', ['3dm']],
  ['archicad', ['pln', 'pla']],
]);
export function validFile(app: string | undefined, file: string) {
  const ext = file.split('.').pop()?.toLowerCase();
  return (
    !!app &&
    !!ext &&
    /^[\p{L}\p{N}\p{M} _.,()+&'#@-]+\.[a-zA-Z0-9]+$/u.test(file) &&
    !!file.slice(0, file.lastIndexOf('.')).trim() &&
    !!formats.get(app.toLowerCase().split(' ')[0]!)?.includes(ext)
  );
}
const normalize = (s: string) => s.normalize('NFC').toLowerCase();

// Each foreground interval belongs to at most one project. Rules apply at
// report time so correcting a match also corrects retained history.
export function groupProjects(
  files: Iterable<FileTime>,
  rules: Rule[],
): Project[] {
  const matches = rules
    .map((r) => ({ ...r, match: normalize(r.match) }))
    .sort((a, b) => b.match.length - a.match.length);
  const groups = new Map<string | null, Project>();
  for (const row of files) {
    const file = normalize(row.file);
    const name = matches.find((r) => file.includes(r.match))?.name ?? null;
    const key = name === null ? null : normalize(name);
    const group: Project = groups.get(key) ?? { name, ms: 0, files: [] };
    group.ms += row.ms;
    group.files.push(row);
    groups.set(key, group);
  }
  for (const g of groups.values()) g.files.sort((a, b) => b.ms - a.ms);
  return [...groups.values()].sort(
    (a, b) => Number(a.name === null) - Number(b.name === null) || b.ms - a.ms,
  );
}
