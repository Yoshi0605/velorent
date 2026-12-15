import {
  createReservation,
  deleteReservation,
  superAdminUpdateReservation,
  updateReservationStatus,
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
        req.method === 'PUT' || req.method === 'DELETE'
          ? ['super_admin']
          : ['renter', 'staff'],
    });

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      const reservation = await createReservation(user, body);
      res.status(201).json({ reservation });
      return;
    }

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const reservation = await updateReservationStatus(user, body);
      res.status(200).json({ reservation });
      return;
    }

    if (req.method === 'PUT') {
      const body = parseJsonBody(req);
      const reservation = await superAdminUpdateReservation(user, body);
      res.status(200).json({ reservation });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const resId = Number(getQueryParam(req, 'id') || body.id);
      if (!Number.isInteger(resId) || resId <= 0) {
        res.status(400).json({ error: 'Valid reservation id is required.' });
        return;
      }
      await deleteReservation(user, resId);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
