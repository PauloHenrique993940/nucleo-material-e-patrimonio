import { describe, expect, it, vi } from 'vitest';
import { DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { applyRetention, getBackupConfig, objectKeys } from '../../scripts/backup-s3.mjs';
import { restoreLatestBackup } from '../../scripts/restore-backup-test.mjs';

const backupEnv = {
  DATABASE_URL: 'postgresql://backup-user:password@db.example.test:5432/nucleo?sslmode=require',
  BACKUP_S3_BUCKET: 'private-backups',
  BACKUP_S3_PREFIX: 'institution/nucleo',
  BACKUP_RETENTION_DAYS: '30',
  AWS_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'test-key',
  AWS_SECRET_ACCESS_KEY: 'test-secret',
};

describe('backup PostgreSQL em armazenamento S3 compatível', () => {
  it('exige destino e retenção válidos sem imprimir a URL do banco', () => {
    expect(() => getBackupConfig({ ...backupEnv, BACKUP_S3_BUCKET: '' })).toThrow('BACKUP_S3_BUCKET');
    expect(() => getBackupConfig({ ...backupEnv, BACKUP_RETENTION_DAYS: '0' })).toThrow('BACKUP_RETENTION_DAYS');
  });

  it('cria nomes únicos por execução e conserva a estrutura por data', () => {
    const date = new Date('2026-12-12T07:35:00.000Z');
    const result = objectKeys('institution/nucleo/', date, 'run-1');
    expect(result.dump).toContain('institution/nucleo/dumps/2026/12/12/');
    expect(result.dump).toContain('run-1.dump');
    expect(result.manifest).toBe('institution/nucleo/runs/2026/12/12/run-1.json');
  });

  it('remove objetos expirados e mantém backups dentro da retenção', async () => {
    const now = new Date('2026-12-12T00:00:00.000Z');
    const expired = new Date('2026-10-01T00:00:00.000Z');
    const recent = new Date('2026-12-01T00:00:00.000Z');
    const send = vi.fn(async (command: unknown) => {
      if (command instanceof ListObjectsV2Command)
        return { Contents: [
          { Key: 'backup/old.dump', LastModified: expired },
          { Key: 'backup/old.json', LastModified: expired },
          { Key: 'backup/recent.dump', LastModified: recent },
        ] };
      return {};
    });
    const removed = await applyRetention({ send } as never, 'private-backups', 'backup/', 30, now);
    expect(removed).toBe(2);
    expect(send.mock.calls.filter(([command]) => command instanceof DeleteObjectCommand)).toHaveLength(2);
  });

  it('recusa destino de restauração remoto ou sem confirmação explícita', async () => {
    const client = { send: vi.fn() };
    await expect(restoreLatestBackup({
      env: {
        RESTORE_DATABASE_URL: 'postgresql://user:pass@db.example.test:5432/nucleo',
        RESTORE_CONFIRM: 'RESTORE_TO_DISPOSABLE_DATABASE',
        BACKUP_S3_BUCKET: 'private-backups',
      },
      client: client as never,
    })).rejects.toThrow('banco descartável local');
    expect(client.send).not.toHaveBeenCalled();
  });
});
