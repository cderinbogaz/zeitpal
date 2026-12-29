import { JoinPage } from '../../join/join-page';

export const metadata = {
  title: 'Join your organization · ZeitPal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  alternates: null,
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <JoinPage kind="invite" token={(await params).token} />;
}
