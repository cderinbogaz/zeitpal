import { requireOnboardingComplete } from '~/lib/server/check-onboarding';

import Activity from './activity';

export default async function ActivityPage() {
  await requireOnboardingComplete();
  return <Activity />;
}
