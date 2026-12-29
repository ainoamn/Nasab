import type { User } from "@db/tables";

/** Fields safe to send to the browser. */
export function toPublicUser(user: User) {
  return {
    id: user.id,
    unionId: user.unionId,
    bhdSub: user.bhdSub ?? null,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatar: user.avatar,
    role: user.role,
    plan: user.plan,
    username: user.username,
  };
}
