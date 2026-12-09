export function extractFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err && 'code' in err) {
    return String((err as { code?: string }).code || '');
  }
  return '';
}

export function formatEmailAuthError(err: unknown): string {
  const code = extractFirebaseErrorCode(err);

  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password in Firebase Authentication Providers to sync across devices.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This email is already registered. Please log in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 8 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Firebase. Check your connection and try again.';
  }
  return 'Unable to complete authentication right now. Please try again.';
}
