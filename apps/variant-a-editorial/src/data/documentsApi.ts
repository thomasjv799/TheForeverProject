/**
 * The documents vault through the API (#14), in the mock's Doc shape plus the
 * file's URL. Private documents come back only to their owner.
 */
import { must, type Schemas } from '@api/client';
import type { Doc } from '@mock';
import { api, slug } from './apiBase';
import { upload } from './filesApi';
import { prettySize } from '../images';

export type DocX = Doc & { url?: string };

const docFromApi = (d: Schemas['Document']): DocX => ({
  id: d.id, name: d.name ?? '', folder: d.folder ?? 'Other', size: prettySize(d.file?.size ?? 0), added: d.added ?? '',
  owner: slug(d.owner ?? ''), visibility: d.visibility ?? 'shared', url: d.file?.url,
});

export const loadDocuments = async () => (await must(api.GET('/documents'))).map(docFromApi);

/** Uploads the file as it is (the picker would re-encode images), then files it. */
export async function addDocument(file: File, folder: Doc['folder'], visibility: 'shared' | 'private'): Promise<DocX> {
  const stored = await upload(file, file.name);
  return docFromApi(await must(api.POST('/documents', { body: { name: file.name, folder, visibility, fileId: stored.id } })));
}

export async function updateDocument(id: string, body: { name?: string; folder?: Doc['folder']; visibility?: 'shared' | 'private' }): Promise<DocX> {
  return docFromApi(await must(api.PATCH('/documents/{documentId}', { params: { path: { documentId: id } }, body })));
}

export const deleteDocument = (id: string) => must(api.DELETE('/documents/{documentId}', { params: { path: { documentId: id } } }));
