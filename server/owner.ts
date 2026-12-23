function splitEmails(raw: string | undefined): string[] {
  return (raw || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function adminEmails(env: NodeJS.ProcessEnv = process.env): string[] {
  return Array.from(new Set([
    ...splitEmails(env.ADMIN_EMAILS),
    ...splitEmails(env.OWNER_EMAIL),
    ...splitEmails(env.ADMIN_EMAIL),
  ]));
}

export function ownerEmails(env: NodeJS.ProcessEnv = process.env): string[] {
  return adminEmails(env);
}

export function isAdminEmail(email: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!email) return false;
  return adminEmails(env).includes(email.trim().toLowerCase());
}

export function isOwnerEmail(email: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return isAdminEmail(email, env);
}

export function isAdminUser(user: { email?: string | null } | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return isAdminEmail(user?.email, env);
}

export function isOwnerUser(user: { email?: string | null } | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return isAdminUser(user, env);
}
