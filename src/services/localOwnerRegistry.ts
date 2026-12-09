const LOCAL_OWNER_EMAILS_KEY = 'velorent_owner_emails_v5';

export function loadLocalOwnerEmails(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_OWNER_EMAILS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.map((s) => String(s).toLowerCase()) : [];
  } catch {
    return [];
  }
}

export function rememberLocalOwnerEmail(email: string): void {
  try {
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    const existing = loadLocalOwnerEmails();
    if (!existing.includes(clean)) {
      localStorage.setItem(LOCAL_OWNER_EMAILS_KEY, JSON.stringify([...existing, clean]));
    }
  } catch {
    // ignore storage failure
  }
}

export function isRememberedLocalOwnerEmail(email: string | null | undefined): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  return clean === 'owner.demo@velorent.ph' || loadLocalOwnerEmails().includes(clean);
}
