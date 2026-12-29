import { activityRequest } from '~/lib/services/activity-request';

export function POST(request: Request) {
  return activityRequest(request);
}
