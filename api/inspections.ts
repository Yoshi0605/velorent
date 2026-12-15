import { submitVehicleInspection } from '../server/velorentService.ts';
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
    const result = await submitVehicleInspection(user, body);
    res.status(201).json(result);
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
