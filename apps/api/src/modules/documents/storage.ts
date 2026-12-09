import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BadRequestError } from '../../lib/http.js';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'documents');

export function resolveSafeStoragePath(storageKey: string): string {
  const normalized = storageKey.replace(/\\/g, '/');
  if (normalized.includes('..') || path.isAbsolute(normalized)) {
    throw new BadRequestError('Invalid storage key.');
  }
  const resolved = path.resolve(STORAGE_ROOT, normalized);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    throw new BadRequestError('Invalid storage path.');
  }
  return resolved;
}

export async function saveDocumentBytes(storageKey: string, data: Buffer): Promise<void> {
  const target = resolveSafeStoragePath(storageKey);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
}

export async function readDocumentBytes(storageKey: string): Promise<Buffer> {
  const target = resolveSafeStoragePath(storageKey);
  return readFile(target);
}
