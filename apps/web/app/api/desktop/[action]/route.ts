import { activityRequest } from '~/lib/services/activity-request';

export async function POST(
  request: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  return activityRequest(request, (await ctx.params).action);
}
