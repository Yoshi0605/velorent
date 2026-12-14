import { checkVehicleAvailability } from '../server/velorentService.ts';
import {
  getQueryParam,
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed. Use GET.' });
    return;
  }
  try {
    const vehicleId = Number(getQueryParam(req, 'vehicleId'));
    const start = getQueryParam(req, 'start') || '';
    const end = getQueryParam(req, 'end') || '';
    const withDriver = getQueryParam(req, 'withDriver') === 'true';
    const result = await checkVehicleAvailability({ vehicleId, start, end, withDriver });
    res.status(200).json(result);
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
