/**
 * Tasks through the API (#8). The screens keep the mock `Task` shape, so this
 * module adapts both ways:
 * - member ids: as in apiBase;
 * - comments: `at` becomes the `ago` the screens show;
 * - dates: a task with no due date has `due: ''`.
 */
import { must, type Schemas } from '@api/client';
import type { Task } from '@mock';
import { api, memberId, slug } from './apiBase';


type ApiTask = Schemas['Task'];
export type TaskFields = Schemas['TaskInput'];

export function ago(at: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - Date.parse(at)) / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / (60 * 24))}d`;
}

export function fromApi(t: ApiTask): Task {
  return {
    id: t.id,
    title: t.title ?? '',
    description: t.description ?? undefined,
    owners: (t.owners ?? []).map(slug),
    functionId: t.functionId ?? undefined,
    due: t.due ?? '',
    status: t.status ?? 'todo',
    priority: t.priority ?? 'medium',
    bucket: t.bucket,
    module: t.module ?? 'Planning',
    visibility: t.visibility ?? 'shared',
    subtasks: t.subtasks.map(s => ({ id: s.id, title: s.title ?? '', done: s.done ?? false })),
    comments: t.comments.map(c => ({ id: c.id, by: slug(c.by), text: c.text, ago: ago(c.at) })),
    activity: [],
    completedAt: t.completedAt ?? undefined,
  };
}

/** The fields of a screen-side patch that the API stores, in its terms. */
export function toApi(p: Partial<Task>): TaskFields {
  const out: TaskFields = {};
  if (p.title !== undefined) out.title = p.title;
  if ('description' in p) out.description = p.description ?? null;
  if (p.owners !== undefined) out.owners = p.owners.map(memberId);
  if ('functionId' in p) out.functionId = p.functionId ?? null;
  if (p.due !== undefined) out.due = p.due || null;
  if (p.status !== undefined) out.status = p.status;
  if (p.priority !== undefined) out.priority = p.priority;
  if (p.bucket !== undefined) out.bucket = p.bucket;
  if (p.module !== undefined) out.module = p.module;
  if (p.visibility === 'shared' || p.visibility === 'private') out.visibility = p.visibility;
  return out;
}

export async function loadTasks(): Promise<Task[]> {
  return (await must(api.GET('/tasks'))).map(fromApi);
}

export async function createTask(p: Partial<Task> & { title: string }): Promise<Task> {
  return fromApi(await must(api.POST('/tasks', { body: { ...toApi(p), title: p.title } })));
}

/** Outlives the page, so an edit made just before leaving or reloading is still saved. */
export async function updateTask(id: string, p: Partial<Task>): Promise<Task> {
  return fromApi(await must(api.PATCH('/tasks/{taskId}', { params: { path: { taskId: id } }, body: toApi(p), keepalive: true })));
}

export async function deleteTask(id: string): Promise<void> {
  await must(api.DELETE('/tasks/{taskId}', { params: { path: { taskId: id } } }));
}

/** Returns the new subtask's id. */
export async function addSubtask(taskId: string, title: string): Promise<string> {
  return (await must(api.POST('/tasks/{taskId}/subtasks', { params: { path: { taskId } }, body: { title } }))).id;
}

export async function setSubtaskDone(taskId: string, subtaskId: string, done: boolean): Promise<void> {
  await must(api.PATCH('/tasks/{taskId}/subtasks/{subtaskId}', { params: { path: { taskId, subtaskId } }, body: { done } }));
}

export async function addComment(taskId: string, text: string): Promise<void> {
  await must(api.POST('/tasks/{taskId}/comments', { params: { path: { taskId } }, body: { text } }));
}

export async function getTask(id: string): Promise<Task> {
  return fromApi(await must(api.GET('/tasks/{taskId}', { params: { path: { taskId: id } } })));
}
