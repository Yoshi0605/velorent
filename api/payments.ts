import {
  createGatewayCheckout,
  deletePayment,
  simulateSandboxWebhook,
  submitPayment,
  superAdminUpdatePayment,
  updatePaymentStatus,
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
    const allowedRoles =
      req.method === 'PUT' || req.method === 'DELETE'
        ? (['super_admin'] as const)
        : req.method === 'PATCH'
        ? (['staff'] as const)
        : (['renter', 'staff'] as const);
    const { user } = await requireAuthorizedUser(req, {
      allowedRoles: [...allowedRoles],
    });

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      if (body.action === 'create_gateway_checkout') {
        const result = await createGatewayCheckout(user, body);
        res.status(201).json(result);
        return;
      }
      if (body.action === 'simulate_webhook') {
        const resId = Number(body.resId);
        const outcome = body.outcome === 'failed' ? 'failed' : 'paid';
        const result = await simulateSandboxWebhook(user, resId, outcome);
        res.status(200).json(result);
        return;
      }
      const payment = await submitPayment(user, body);
      res.status(201).json({ payment });
      return;
    }

    if (req.method === 'PATCH') {
      const body = parseJsonBody(req);
      const payment = await updatePaymentStatus(user, body);
      res.status(200).json({ payment });
      return;
    }

    if (req.method === 'PUT') {
      const body = parseJsonBody(req);
      const payment = await superAdminUpdatePayment(user, body);
      res.status(200).json({ payment });
      return;
    }

    if (req.method === 'DELETE') {
      const body = parseJsonBody(req);
      const payId = Number(getQueryParam(req, 'id') || body.id);
      if (!Number.isInteger(payId) || payId <= 0) {
        res.status(400).json({ error: 'Valid payment id is required.' });
        return;
      }
      await deletePayment(user, payId);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
