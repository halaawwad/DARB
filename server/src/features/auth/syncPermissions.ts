import type { RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import prisma from '../../lib/prisma.js';
import { ADMIN_ROLES, permissionKeys } from './permissions.js';

/**
 * Makes sure a company has every permission key and that its locked roles (manager, admin) hold all of them.
 * Companies created before a key existed would otherwise never get it.
 * Idempotent. Other roles are never touched, so a manager's edits to them are kept.
 */
export async function syncCompanyPermissions(db: PrismaClient, companyId: string) {
  await db.$transaction(async (tx) => {
    // Two syncs of the same company (e.g. two server processes) wait for each other instead of colliding.
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`permission-sync:${companyId}`}))`;

    const permissionIds: string[] = [];
    for (const key of permissionKeys) {
      const permission = await tx.permission.upsert({
        where: { companyId_key: { companyId, key } },
        create: { companyId, key },
        update: {},
        select: { id: true },
      });
      permissionIds.push(permission.id);
    }

    const lockedRoles = await tx.role.findMany({ where: { companyId, name: { in: ADMIN_ROLES } }, select: { id: true } });
    for (const role of lockedRoles) {
      const held = new Set(
        (await tx.rolePermission.findMany({ where: { roleId: role.id }, select: { permissionId: true } })).map((entry) => entry.permissionId),
      );
      const missing = permissionIds.filter((id) => !held.has(id));
      if (missing.length > 0) {
        await tx.rolePermission.createMany({ data: missing.map((permissionId) => ({ roleId: role.id, permissionId })) });
      }
    }
  });
}

/** One failing company is logged and skipped, so it can't block every other company. */
export async function syncAllCompanyPermissions(db: PrismaClient) {
  const companies = await db.company.findMany({ select: { id: true } });
  for (const { id } of companies) {
    try {
      await syncCompanyPermissions(db, id);
    } catch (error) {
      console.error(`Permission sync failed for company ${id}`, error);
    }
  }
}

let ready: Promise<void> | undefined;

/** Runs the sync once per server process; a failed run is retried on the next request. */
export function ensurePermissionsSynced(): Promise<void> {
  ready ??= syncAllCompanyPermissions(prisma).catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

/** Holds admin requests until the sync has finished, so old companies' managers get the new permissions. */
export const waitForPermissionSync: RequestHandler = (_req, _res, next) => {
  ensurePermissionsSynced().then(() => next(), next);
};