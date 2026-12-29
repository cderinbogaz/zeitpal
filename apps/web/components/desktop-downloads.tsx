import { Download } from 'lucide-react';

const base =
  'https://github.com/cderinbogaz/zeitpal/releases/download/desktop-v0.1.0/';
export function DesktopDownloads({ language = 'en' }: { language?: string }) {
  const [title, notice, verify] =
    language === 'de'
      ? [
          'Desktop-App herunterladen',
          'Testversion · Windows ohne Signatur, macOS nicht notarisiert. Die Installation kann blockiert werden.',
          'Prüfsummen',
        ]
      : language === 'es'
        ? [
            'Descarga la aplicación',
            'Versión piloto · Windows sin firma y macOS sin notarizar. La instalación puede estar bloqueada.',
            'Sumas de verificación',
          ]
        : [
            'Download the desktop app',
            'Pilot builds · Windows is unsigned. macOS is not notarized. Your system may block installation.',
            'Checksums',
          ];
  return (
    <div className="min-w-0 space-y-3">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="flex flex-wrap gap-2">
        {[
          ['Windows · x64', 'ZeitPal-Windows-x64.exe'],
          ['Mac · Apple silicon', 'ZeitPal-macOS-arm64.zip'],
        ].map(([label, file]) => (
          <a
            key={file}
            className="inline-flex max-w-full items-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
            href={base + file}
          >
            <Download className="size-4 shrink-0" />
            {label}
          </a>
        ))}
      </div>
      <p className="max-w-lg text-xs leading-relaxed opacity-85">
        {notice}{' '}
        <a className="underline" href={base + 'SHA256SUMS.txt'}>
          {verify}
        </a>
      </p>
    </div>
  );
}
