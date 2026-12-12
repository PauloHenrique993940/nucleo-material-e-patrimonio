import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

dotenv.config({ path: 'backend/.env', quiet: true });

const required = (env, name) => {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Configure ${name}.`);
  return value;
};

export function getBackupConfig(env = process.env) {
  const database = new URL(required(env, 'DATABASE_URL'));
  if (!['postgres:', 'postgresql:'].includes(database.protocol))
    throw new Error('DATABASE_URL precisa usar PostgreSQL.');
  const endpoint = env.BACKUP_S3_ENDPOINT?.trim() || undefined;
  const retentionDays = Number(env.BACKUP_RETENTION_DAYS || 30);
  if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650)
    throw new Error('BACKUP_RETENTION_DAYS deve ser um número inteiro entre 1 e 3650.');
  const prefix = (env.BACKUP_S3_PREFIX || 'nucleo-postgres/').replace(/^\/+|\/+$/g, '');
  return {
    database,
    bucket: required(env, 'BACKUP_S3_BUCKET'),
    region: env.AWS_REGION || 'us-east-1',
    endpoint,
    prefix: prefix ? `${prefix}/` : '',
    retentionDays,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    sessionToken: env.AWS_SESSION_TOKEN,
  };
}

export function objectKeys(prefix, date, runId) {
  const day = date.toISOString().slice(0, 10).replaceAll('-', '/');
  return {
    dump: `${prefix}dumps/${day}/nucleo-${date.toISOString().replaceAll(':', '').replaceAll('.', '-')}-${runId}.dump`,
    manifest: `${prefix}runs/${day}/${runId}.json`,
  };
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function runPgDump(database, outputPath, env) {
  return new Promise((resolve, reject) => {
    const childEnv = { ...env };
    const password = decodeURIComponent(database.password);
    if (password) childEnv.PGPASSWORD = password;
    const sslmode = database.searchParams.get('sslmode');
    if (sslmode) childEnv.PGSSLMODE = sslmode;
    const args = [
      '--format=custom', '--no-owner', '--no-acl', `--file=${outputPath}`,
      `--host=${database.hostname}`, `--port=${database.port || '5432'}`,
      `--username=${decodeURIComponent(database.username)}`,
      `--dbname=${decodeURIComponent(database.pathname.slice(1))}`,
    ];
    const child = spawn('pg_dump', args, { env: childEnv, stdio: ['ignore', 'ignore', 'pipe'] });
    child.stderr.resume();
    child.once('error', (error) => reject(Object.assign(new Error('pg_dump could not start.'), { code: error.code })));
    child.once('close', (code) => code === 0 ? resolve() : reject(Object.assign(new Error('pg_dump failed.'), { code: `PG_DUMP_${code}` })));
  });
}

export async function applyRetention(client, bucket, prefix, retentionDays, now) {
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const removed = [];
  let continuationToken;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken }));
    for (const object of page.Contents || []) {
      if (object.Key && object.LastModified && object.LastModified.getTime() < cutoff)
        removed.push(object.Key);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  for (let offset = 0; offset < removed.length; offset += 1000) {
    await Promise.all(removed.slice(offset, offset + 1000).map((Key) =>
      client.send(new DeleteObjectCommand({ Bucket: bucket, Key })),
    ));
  }
  return removed.length;
}

export async function runBackup({ env = process.env, now = new Date(), client } = {}) {
  const config = getBackupConfig(env);
  const runId = randomUUID();
  const keys = objectKeys(config.prefix, now, runId);
  const s3 = client || new S3Client({
    region: config.region,
    ...(config.endpoint ? { endpoint: config.endpoint, forcePathStyle: true } : {}),
    ...(config.accessKeyId && config.secretAccessKey
      ? { credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey, ...(config.sessionToken ? { sessionToken: config.sessionToken } : {}) } }
      : {}),
  });
  const tempDir = await mkdtemp(join(tmpdir(), 'nucleo-backup-'));
  const dumpPath = join(tempDir, `${runId}.dump`);
  const startedAt = now.toISOString();
  const manifest = { runId, startedAt, finishedAt: null, status: 'failed', dumpKey: null, bytes: null, sha256: null, deletedByRetention: null, errorCode: null };
  try {
    await runPgDump(config.database, dumpPath, env);
    const file = await stat(dumpPath);
    const sha256 = await hashFile(dumpPath);
    await s3.send(new PutObjectCommand({
      Bucket: config.bucket,
      Key: keys.dump,
      Body: createReadStream(dumpPath),
      ContentLength: file.size,
      ContentType: 'application/octet-stream',
      Metadata: { sha256, 'run-id': runId },
    }));
    manifest.dumpKey = keys.dump;
    manifest.bytes = file.size;
    manifest.sha256 = sha256;
    manifest.deletedByRetention = await applyRetention(s3, config.bucket, config.prefix, config.retentionDays, now);
    manifest.status = 'succeeded';
    manifest.finishedAt = new Date().toISOString();
    await s3.send(new PutObjectCommand({
      Bucket: config.bucket,
      Key: keys.manifest,
      Body: JSON.stringify(manifest),
      ContentType: 'application/json',
    }));
    console.log(JSON.stringify({ event: 'database_backup', status: manifest.status, runId, bytes: file.size, sha256, deletedByRetention: manifest.deletedByRetention }));
    return manifest;
  } catch (error) {
    manifest.finishedAt = new Date().toISOString();
    manifest.errorCode = error?.code || error?.name || 'BACKUP_FAILED';
    try {
      await s3.send(new PutObjectCommand({
        Bucket: config.bucket,
        Key: keys.manifest,
        Body: JSON.stringify(manifest),
        ContentType: 'application/json',
      }));
    } catch {
      // The scheduled workflow captures this failure when the manifest store is unavailable.
    }
    console.error(JSON.stringify({ event: 'database_backup', status: manifest.status, runId, errorCode: manifest.errorCode }));
    throw error;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runBackup().catch(() => { process.exitCode = 1; });
}
