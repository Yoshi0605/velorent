import { resetDatabaseRecords } from '../server/velorentService.ts';
import {
  parseJsonBody,
  requireAuthorizedUser,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const { user } = await requireAuthorizedUser(req, { allowedRoles: ['staff'] });
    const body = parseJsonBody(req);
    const scope = body.scope === 'all' ? 'all' : 'bookings';
    const result = await resetDatabaseRecords(user, scope);
    res.status(200).json(result);
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
