import { markNotificationRead } from '../server/velorentService.ts';
import {
  parseJsonBody,
  requireAuthorizedUser,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  if (req.method !== 'PATCH') {
    res.status(405).json({ error: 'Method not allowed. Use PATCH.' });
    return;
  }

  try {
    const { user } = await requireAuthorizedUser(req, {
      allowedRoles: ['renter', 'staff'],
    });
    const body = parseJsonBody(req);
    const id = typeof body.id === 'string' ? body.id : undefined;
    const markAll = Boolean(body.markAll);
    await markNotificationRead(user, id, markAll);
    res.status(200).json({ ok: true });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
