import { auth } from '~/lib/auth/auth';

import { Setup } from './setup';

export default async function Welcome() {
  const session = await auth();
  return (
    <Setup
      name={session?.user?.name || ''}
      email={session?.user?.email || ''}
    />
  );
}
