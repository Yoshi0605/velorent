import {
  buildClearSessionCookie,
  buildSessionCookie,
  extractSessionAuth,
} from '../server/auth.ts';
import {
  confirmPasswordReset,
  loginUser,
  logoutToken,
  requestEmailVerification,
  requestPasswordReset,
  signupUser,
  verifyEmailCode,
} from '../server/velorentService.ts';
import {
  parseJsonBody,
  requireAuthenticatedUser,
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
    const body = parseJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'signup') {
      const rememberMe = body.rememberMe !== false;
      const result = await signupUser(body);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookie(result.token, rememberMe ? result.maxAgeSeconds : 60 * 60 * 24, req),
      );
      res.status(201).json({ user: result.user, token: result.token });
      return;
    }

    if (action === 'login') {
      const rememberMe = body.rememberMe !== false;
      const result = await loginUser(body);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookie(result.token, rememberMe ? result.maxAgeSeconds : 60 * 60 * 24, req),
      );
      res.status(200).json({ user: result.user, token: result.token });
      return;
    }

    if (action === 'logout') {
      const { token } = extractSessionAuth(req);
      await logoutToken(token);
      res.setHeader('Set-Cookie', buildClearSessionCookie(req));
      res.status(200).json({ ok: true });
      return;
    }

    if (action === 'request_email_verification') {
      const { user } = await requireAuthenticatedUser(req, true);
      const result = await requestEmailVerification(user);
      res.status(200).json(result);
      return;
    }

    if (action === 'verify_email') {
      const { user } = await requireAuthenticatedUser(req, true);
      const code = typeof body.code === 'string' ? body.code : '';
      const updatedUser = await verifyEmailCode(user, code);
      res.status(200).json({ user: updatedUser });
      return;
    }

    if (action === 'request_password_reset') {
      const email = typeof body.email === 'string' ? body.email : '';
      const result = await requestPasswordReset(email);
      res.status(200).json(result);
      return;
    }

    if (action === 'confirm_password_reset') {
      await confirmPasswordReset(body);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(400).json({ error: 'Invalid auth action.' });
  } catch (err) {
    sendErrorResponse(res, err);
  }
}
