import { adminUpdateCustomer } from '../server/velorentService.ts';
import {
  parseJsonBody,
  requireAuthenticatedUser,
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
    const { user } = await requireAuthenticatedUser(req, true);
    const body = parseJsonBody(req);
    const updatedUser = await adminUpdateCustomer(user, body);
    res.status(200).json({ user: updatedUser });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
