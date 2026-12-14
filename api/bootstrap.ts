import { getBootstrapState } from '../server/velorentService.ts';
import {
  getOptionalSessionUser,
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
    const session = await getOptionalSessionUser(req, false);
    const state = await getBootstrapState(session?.user ?? null);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(state);
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
