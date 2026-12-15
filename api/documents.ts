import {
  accessDocumentBySignedToken,
  issueSignedDocumentUrl,
} from '../server/velorentService.ts';
import {
  getQueryParam,
  requireAuthorizedUser,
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
    const { user } = await requireAuthorizedUser(req, {
      allowedRoles: ['renter', 'staff'],
      requireCsrfCheck: false,
    });
    const action = getQueryParam(req, 'action') || '';

    if (action === 'signed-url') {
      const targetUserId = Number(getQueryParam(req, 'userId') || user.id);
      const docTypeParam = getQueryParam(req, 'docType');
      const docType: 'license' | 'gov_id' = docTypeParam === 'gov_id' ? 'gov_id' : 'license';
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Valid userId is required.' });
        return;
      }
      const signed = await issueSignedDocumentUrl(user, targetUserId, docType);
      res.setHeader('Cache-Control', 'no-store, private');
      res.status(200).json(signed);
      return;
    }

    if (action === 'view') {
      const token = getQueryParam(req, 'token') || '';
      const format = getQueryParam(req, 'format') || '';
      const doc = await accessDocumentBySignedToken(user, token);
      res.setHeader('Cache-Control', 'no-store, private');
      if (format === 'json') {
        res.status(200).json({ dataUrl: doc.dataUrl, fileName: doc.fileName });
        return;
      }
      res.setHeader('Content-Type', doc.contentType);
      res.setHeader('Content-Disposition', `inline; filename="${doc.fileName.replace(/"/g, '')}"`);
      if (res.send) {
        res.status(200);
        res.send(doc.buffer);
      } else {
        res.status(200).json({ dataUrl: doc.dataUrl, fileName: doc.fileName });
      }
      return;
    }

    res.status(400).json({ error: 'Invalid document action.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
