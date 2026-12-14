/**
 * Uploads through the API (#14). The pickers on screen give a data: or blob:
 * URL; this sends its bytes to POST /files and returns the file's id. A file
 * stays its uploader's until an item takes it.
 */
import { must, type Schemas } from '@api/client';
import { api } from './apiBase';

export type FileRef = Schemas['FileRef'];

/** Whether a URL is a pick not yet uploaded (rather than an API file's URL). */
export const isLocal = (url: string | undefined): url is string => !!url && /^(data|blob):/.test(url);

export async function uploadFromUrl(url: string, name: string): Promise<FileRef> {
  return upload(await (await fetch(url)).blob(), name);
}

export async function upload(blob: Blob, name: string): Promise<FileRef> {
  const form = new FormData();
  form.append('file', blob, name);
  return must(api.POST('/files', { body: form as never, bodySerializer: (b: unknown) => b as FormData }));
}

/** A byte count as people read it: 512 B, 40 KB, 2.5 MB. */
export const prettySize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
