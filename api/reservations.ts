import {
  createReservation,
  updateReservationStatus,
} from '../server/velorentService.ts';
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

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
