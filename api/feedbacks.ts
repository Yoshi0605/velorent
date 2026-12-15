import {
  deleteFeedback,
  submitFeedback,
  superAdminUpdateFeedback,
} from '../server/velorentService.ts';
import {
  getQueryParam,
  parseJsonBody,
  requireAuthorizedUser,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  try {
    const { user } = await requireAuthorizedUser(req, {
      allowedRoles:
        req.method === 'PATCH' || req.method === 'DELETE'
          ? ['super_admin']
          : ['renter', 'staff'],
    });

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      const feedback = await submitFeedback(user, body);
      res.status(201).json({ feedback });
      return;
    }

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const feedback = await superAdminUpdateFeedback(user, body);
      res.status(200).json({ feedback });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const fbId = Number(getQueryParam(req, 'id') || body.id);
      if (!Number.isInteger(fbId) || fbId <= 0) {
        res.status(400).json({ error: 'Valid review id is required.' });
        return;
      }
      await deleteFeedback(user, fbId);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
