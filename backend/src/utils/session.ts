import type { Prisma } from '@prisma/client';
export type Session = {
  id: string;
  role: string;
  area?: 'management' | 'portal';
  portalSessionId?: string;
  portalDepartmentId?: string | null;
};
declare global {
  namespace Express {
    interface Request {
      session: Session;
    }
  }
}
export const publicUser = (
  u: Prisma.UserGetPayload<{ include: { role: true } }>,
  portalDepartmentId?: string | null,
) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  registration: u.registration,
  phone: u.phone,
  position: u.position,
  departmentId: u.sharedPortalAccess ? (portalDepartmentId ?? null) : u.departmentId,
  sharedPortalAccess: u.sharedPortalAccess,
  photo: u.photo,
  notes: u.notes,
  active: u.active,
  role: u.role.name,
});
