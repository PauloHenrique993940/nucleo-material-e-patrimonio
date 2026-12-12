import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { GetObjectCommand, paginateListObjectsV2, S3Client } from '@aws-sdk/client-s3';

dotenv.config({ path: 'backend/.env', quiet: true });

const required = (env, name) => {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Configure ${name}.`);
  return value;
};

function run(command, args, env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
    child.stderr.resume();
    child.once('error', (error) => reject(Object.assign(new Error(`${command} could not start.`), { code: error.code })));
    child.once('close', (code) => code === 0
      ? resolveRun(output.trim())
      : reject(Object.assign(new Error(`${command} failed.`), { code: `${command.toUpperCase()}_${code}` })));
  });
}

export async function restoreLatestBackup({ env = process.env, client } = {}) {
  if (env.RESTORE_CONFIRM !== 'RESTORE_TO_DISPOSABLE_DATABASE')
    throw new Error('Defina RESTORE_CONFIRM=RESTORE_TO_DISPOSABLE_DATABASE para proteger o destino.');
  const destination = new URL(required(env, 'RESTORE_DATABASE_URL'));
  if (!['postgres:', 'postgresql:'].includes(destination.protocol))
    throw new Error('RESTORE_DATABASE_URL precisa usar PostgreSQL.');
  const databaseName = decodeURIComponent(destination.pathname.slice(1));
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(destination.hostname) || !/_restore(_test)?$/i.test(databaseName))
    throw new Error('A restauração de verificação só aceita um banco descartável local com sufixo _restore ou _restore_test.');
  const bucket = required(env, 'BACKUP_S3_BUCKET');
  const region = env.AWS_REGION || 'us-east-1';
  const endpoint = env.BACKUP_S3_ENDPOINT?.trim() || undefined;
  const prefix = (env.BACKUP_S3_PREFIX || 'nucleo-postgres/').replace(/^\/+|\/+$/g, '');
  const storagePrefix = prefix ? `${prefix}/dumps/` : 'dumps/';
  const s3 = client || new S3Client({
    region,
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    ...(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, ...(env.AWS_SESSION_TOKEN ? { sessionToken: env.AWS_SESSION_TOKEN } : {}) } }
      : {}),
  });
  let latest;
  for await (const page of paginateListObjectsV2({ client: s3 }, { Bucket: bucket, Prefix: storagePrefix })) {
    for (const object of page.Contents || [])
      if (object.Key?.endsWith('.dump') && object.LastModified && (!latest || object.LastModified > latest.LastModified)) latest = object;
  }
  if (!latest?.Key) throw new Error('Nenhum backup PostgreSQL encontrado no prefixo configurado.');
  const stored = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: latest.Key }));
  const expectedHash = stored.Metadata?.sha256;
  if (!expectedHash || !stored.Body) throw new Error('Backup sem metadados SHA-256 ou sem conteúdo.');
  const tempDir = await mkdtemp(join(tmpdir(), 'nucleo-restore-test-'));
  const dumpPath = join(tempDir, 'backup.dump');
  try {
    await pipeline(stored.Body, createWriteStream(dumpPath, { mode: 0o600 }));
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(dumpPath)) hash.update(chunk);
    if (hash.digest('hex') !== expectedHash) throw new Error('O checksum do backup não confere.');
    const password = decodeURIComponent(destination.password);
    const pgEnv = { ...env, ...(password ? { PGPASSWORD: password } : {}) };
    const sslmode = destination.searchParams.get('sslmode');
    if (sslmode) pgEnv.PGSSLMODE = sslmode;
    const args = [
      '--exit-on-error', '--clean', '--if-exists', '--no-owner', '--no-acl',
      `--host=${destination.hostname}`, `--port=${destination.port || '5432'}`,
      `--username=${decodeURIComponent(destination.username)}`,
      `--dbname=${databaseName}`, dumpPath,
    ];
    await run('pg_restore', args, pgEnv);
    const verified = await run('psql', [
      `--host=${destination.hostname}`, `--port=${destination.port || '5432'}`,
      `--username=${decodeURIComponent(destination.username)}`, `--dbname=${databaseName}`,
      '-tAc', `SELECT to_regclass('public."Material"') IS NOT NULL AND to_regclass('public."StockMovement"') IS NOT NULL AND to_regclass('public."AuditLog"') IS NOT NULL`,
    ], pgEnv);
    if (verified !== 't') throw new Error('A restauração terminou, mas as tabelas essenciais não foram encontradas.');
    const result = { status: 'succeeded', key: latest.Key, checksum: expectedHash, verifiedAt: new Date().toISOString() };
    console.log(JSON.stringify({ event: 'database_restore_test', ...result }));
    return result;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  restoreLatestBackup().catch((error) => {
    console.error(JSON.stringify({ event: 'database_restore_test', status: 'failed', errorCode: error?.code || error?.name || 'RESTORE_FAILED' }));
    process.exitCode = 1;
  });
}
