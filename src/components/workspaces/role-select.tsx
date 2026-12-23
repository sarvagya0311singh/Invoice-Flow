import { ROLE_LABELS, type Role } from "@/workspaces/permissions";

export function RoleSelect(props: {
  id: string;
  label: string;
  roles: Role[];
  defaultValue: Role;
}) {
  return (
    <select
      // Shows the saved role again after it changes on the server.
      key={props.defaultValue}
      id={props.id}
      name="role"
      aria-label={props.label}
      defaultValue={props.defaultValue}
      className="h-8 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
    >
      {props.roles.map((role) => (
        <option key={role} value={role}>
          {ROLE_LABELS[role]}
        </option>
      ))}
    </select>
  );
}
