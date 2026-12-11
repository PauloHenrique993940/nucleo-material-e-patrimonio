import type { Request, Response } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from '../repositories/db.js';
import { AppError } from '../utils/stock.js';
import { publicUser } from '../utils/session.js';
import { jwtSecret } from '../utils/environment.js';
async function signIn(req: Request, res: Response, area: 'management' | 'portal') {
  const data = z
    .object({ login: z.string().trim().min(1).max(254), password: z.string().min(1).max(200) })
    .parse(req.body);
  const u = await db.user.findFirst({
    where: { OR: [{ email: data.login.toLowerCase() }, { registration: data.login }] },
    include: { role: true },
  });
  // Always perform a password check, including unknown users, to reduce account enumeration.
  const validPassword = await bcrypt.compare(data.password, u?.passwordHash || dummyPasswordHash);
  if (!u?.active || u.deletedAt || !validPassword)
    throw new AppError(401, 'E-mail, matrícula ou senha incorretos.');
  if ((area === 'portal') !== (u.role.name === 'VIEWER'))
    throw new AppError(
      403,
      area === 'portal'
        ? 'Esta conta é da gestão do almoxarifado. Use o usuário e a senha próprios da coordenação.'
        : 'Esta conta é de pedidos de materiais. Entre pelo login de pedidos.',
    );
  const portalSession =
    area === 'portal'
      ? await db.portalSession.create({
          data: {
            userId: u.id,
            departmentId: u.sharedPortalAccess ? null : u.departmentId,
            expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
          },
        })
      : null;
  const token = jwt.sign(
    {
      sub: u.id,
      version: u.sessionVersion,
      area,
      ...(portalSession ? { sid: portalSession.id } : {}),
    },
    jwtSecret,
    {
      expiresIn: '8h',
      algorithm: 'HS256',
    },
  );
  await db.auditLog.create({
    data: {
      userId: u.id,
      operation: area === 'portal' ? 'LOGIN PEDIDOS' : 'LOGIN GESTÃO',
      recordId: u.id,
      ip: req.ip,
    },
  });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `nucleo-${area}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=28800${secure}`,
  );
  res.json(process.env.NODE_ENV === 'test' ? { token, user: publicUser(u) } : { user: publicUser(u) });
}
const dummyPasswordHash = bcrypt.hashSync('unavailable-account-password', 12);

export const login = (req: Request, res: Response) => signIn(req, res, 'management');
export const portalLogin = (req: Request, res: Response) => signIn(req, res, 'portal');
