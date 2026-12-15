import {
  deleteVehicle,
  saveVehicle,
  toggleVehicleAvailability,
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
    const { user } = await requireAuthorizedUser(req, { allowedRoles: ['staff'] });

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      const vehicle = await saveVehicle(user, body);
      res.status(body.id ? 200 : 201).json({ vehicle });
      return;
    }

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const vehicleId = Number(body.id || getQueryParam(req, 'id'));
      if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
        res.status(400).json({ error: 'Valid vehicle id is required.' });
        return;
      }
      const vehicle = await toggleVehicleAvailability(user, vehicleId);
      res.status(200).json({ vehicle });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const vehicleId = Number(getQueryParam(req, 'id') || body.id);
      if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
        res.status(400).json({ error: 'Valid vehicle id is required.' });
        return;
      }
      await deleteVehicle(user, vehicleId);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
