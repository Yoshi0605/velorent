import { processSignedPaymentWebhook } from '../server/velorentService.ts';
import {
  sendErrorResponse,
  type UnifiedReq,
  type UnifiedRes,
} from '../server/httpAdapter.ts';

export default async function handler(req: UnifiedReq, res: UnifiedRes): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  try {
    const rawBody =
      typeof req.rawBody === 'string'
        ? req.rawBody
        : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? {});
    const pmHeader = req.headers?.['paymongo-signature'] ?? req.headers?.['x-paymongo-signature'];
    const vrHeader = req.headers?.['x-velorent-signature'];
    const rawSig = pmHeader ?? vrHeader;
    const sigHeader = Array.isArray(rawSig) ? rawSig[0] : rawSig;
    const result = await processSignedPaymentWebhook(rawBody, sigHeader);
    res.status(200).json(result);
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
