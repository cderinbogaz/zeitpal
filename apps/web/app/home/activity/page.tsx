import { requireOnboardingComplete } from '~/lib/server/check-onboarding';

import Activity from './activity';

export default async function ActivityPage() {
  const { userId } = await requireOnboardingComplete();
  return <Activity userId={userId} />;
}
