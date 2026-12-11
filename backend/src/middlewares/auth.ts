import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../repositories/db.js';
import { AppError } from '../utils/stock.js';
import { jwtSecret } from '../utils/environment.js';
import '../utils/session.js';
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const requestedArea = req.header('X-Access-Area') || 'management';
  const cookieName = requestedArea === 'portal' ? 'nucleo-portal' : 'nucleo-management';
  const cookie = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  const token = header?.startsWith('Bearer ') ? header.slice(7) : cookie;
  if (!token) throw new AppError(401, 'Entre para continuar.');
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    throw new AppError(401, 'Sessão expirada.');
  }
  if (
    !claims ||
    typeof claims !== 'object' ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    !Number.isInteger(claims.version) ||
    claims.version < 0 ||
    typeof claims.exp !== 'number' ||
    !Number.isFinite(claims.exp)
  )
    throw new AppError(401, 'Sessão inválida. Entre novamente.');
  const u = await db.user.findUnique({
    where: { id: String(claims.sub) },
    include: { role: true },
  });
  if (!u?.active || u.deletedAt || claims.version !== u.sessionVersion)
    throw new AppError(401, 'Sessão inválida. Entre novamente.');
  const area = claims.area ?? 'management';
  if (
    !['management', 'portal'].includes(area) ||
    requestedArea !== area ||
    (area === 'portal') !== (u.role.name === 'VIEWER')
  )
    throw new AppError(401, 'Acesso inválido para esta área. Entre com a conta correspondente.');
  let portalSessionId: string | undefined;
  let portalDepartmentId: string | null = null;
  if (area === 'portal') {
    if (typeof claims.sid !== 'string' || !claims.sid)
      throw new AppError(401, 'Entre novamente no portal de pedidos.');
    const session = await db.portalSession.findUnique({ where: { id: claims.sid } });
    if (!session || session.userId !== u.id || session.revokedAt || session.expiresAt <= new Date())
      throw new AppError(401, 'Sessão do portal encerrada. Entre novamente.');
    portalSessionId = session.id;
    portalDepartmentId = session.departmentId;
    if (u.sharedPortalAccess && req.path === '/auth/change-password')
      throw new AppError(403, 'A senha do acesso compartilhado é administrada pelo almoxarifado.');
    const allowed =
      ['/auth/me', '/auth/logout', '/auth/change-password'].includes(req.path) ||
      req.path === '/material-requests' ||
      req.path.startsWith('/material-requests/') ||
      (req.method === 'GET' && req.path === '/materials');
    if (!allowed)
      throw new AppError(403, 'Esta conta permite acesso somente ao portal de pedidos.');
  }
  req.session = { id: u.id, role: u.role.name, area, portalSessionId, portalDepartmentId };
  next();
}
export const allow = (roles: string[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!roles.includes(req.session.role))
    throw new AppError(403, 'Seu perfil não permite esta operação.');
  next();
};
export const writers = ['ADMIN', 'MANAGER', 'OPERATOR'];
