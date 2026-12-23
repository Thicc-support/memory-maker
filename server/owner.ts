export function ownerEmails(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = `${env.OWNER_EMAIL || ""},${env.ADMIN_EMAIL || ""}`;
  return raw
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isOwnerEmail(email: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!email) return false;
  return ownerEmails(env).includes(email.trim().toLowerCase());
}

export function isOwnerUser(user: { email?: string | null } | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return isOwnerEmail(user?.email, env);
}
