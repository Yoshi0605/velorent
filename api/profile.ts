import { buildClearSessionCookie } from '../server/auth.ts';
import {
  changeUserPassword,
  deleteOwnAccount,
  updateUserProfile,
} from '../server/velorentService.ts';
import {
  parseJsonBody,
  requireAuthorizedUser,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  try {
    const { user } = await requireAuthorizedUser(req, {
      allowedRoles: ['renter', 'staff'],
    });

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const updated = await updateUserProfile(user, body);
      res.status(200).json({ user: updated });
      return;
    }

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      if (body.action === 'delete_account') {
        const confirmEmail = typeof body.confirmEmail === 'string' ? body.confirmEmail : '';
        await deleteOwnAccount(user, confirmEmail);
        res.setHeader('Set-Cookie', buildClearSessionCookie(req));
        res.status(200).json({ ok: true });
        return;
      }
      await changeUserPassword(user.id, body);
      res.status(200).json({ ok: true });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const confirmEmail = typeof body.confirmEmail === 'string' ? body.confirmEmail : '';
      await deleteOwnAccount(user, confirmEmail);
      res.setHeader('Set-Cookie', buildClearSessionCookie(req));
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
