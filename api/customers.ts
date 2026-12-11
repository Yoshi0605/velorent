import { adminUpdateCustomer, deleteUserAccount } from '../server/velorentService.ts';
import {
  getQueryParam,
  parseJsonBody,
  requireAuthenticatedUser,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  try {
    const { user } = await requireAuthenticatedUser(req, true);

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const updatedUser = await adminUpdateCustomer(user, body);
      res.status(200).json({ user: updatedUser });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const targetId = Number(getQueryParam(req, 'id') || body.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Valid user id is required.' });
        return;
      }
      await deleteUserAccount(user, targetId);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
