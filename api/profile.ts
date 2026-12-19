import { changeUserPassword, updateUserProfile } from '../server/velorentService.ts';
import {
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
      const updated = await updateUserProfile(user, body);
      res.status(200).json({ user: updated });
      return;
    }

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      await changeUserPassword(user.id, body);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
