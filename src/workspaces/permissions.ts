export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

const MEMBER = ["workspace:view", "workspace:leave"] as const;
const ADMIN = [
  ...MEMBER,
  "invites:manage", // see, send and cancel invites
  "members:manage", // change roles and remove people, except owners
  "settings:manage", // see and change invoice details and defaults
  "clients:manage", // see and change clients, including contact details
  "projects:manage", // see and change all projects, money and assignments
  "invoices:manage", // see and change all invoices
  "time:manage", // see, change and delete everyone's time, and stop timers
] as const;
const OWNER = [
  ...ADMIN,
  "owners:manage", // invite, promote, demote and remove owners
] as const;

export type Permission = (typeof OWNER)[number];

/** The only place that says what each role may do. */
const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: OWNER,
  admin: ADMIN,
  member: MEMBER,
};

export function can(role: Role, permission: Permission) {
  return PERMISSIONS[role].includes(permission);
}

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}

/** Roles this person may hand out, or change someone to. */
export function assignableRoles(role: Role): Role[] {
  if (!can(role, "members:manage")) return [];
  return ROLES.filter((r) => r !== "owner" || can(role, "owners:manage"));
}
