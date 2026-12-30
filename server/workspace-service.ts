export interface GmailMessageSummary {
  id: string;
  threadId?: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
  htmlLink?: string;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export interface GoogleTaskSummary {
  id: string;
  taskListId: string;
  listTitle: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

export interface ContactMatch {
  name: string;
  email: string;
}

export class WorkspaceAuthError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function googleApiFetch(url: string, token: string, init?: RequestInit): Promise<any> {
  if (!token) {
    throw new WorkspaceAuthError('Sessão Google Workspace não conectada.', 401);
  }
  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    const errText = await res.text().catch(() => '');
    throw new WorkspaceAuthError(
      errText.includes('insufficient')
        ? 'Permissões Google insuficientes. Liga novamente a tua conta Google para autorizar este serviço.'
        : 'A ligação à tua conta Google expirou ou foi revogada. Clica em "Ligar Conta Google" para renovar.',
      res.status
    );
  }
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Google API HTTP ${res.status}: ${errBody.slice(0, 260)}`);
  }
  if (res.status === 204) return {};
  return res.json();
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(normalized, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractGmailBody(payload: any): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const text = extractGmailBody(part);
      if (text) return text;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlTags(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return stripHtmlTags(decodeBase64Url(payload.body.data));
  }
  return '';
}

export async function listAndReadGmail(
  token: string,
  options?: { query?: string; maxResults?: number }
): Promise<GmailMessageSummary[]> {
  const maxResults = Math.max(1, Math.min(10, options?.maxResults || 5));
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (options?.query?.trim()) {
    params.set('q', options.query.trim());
  }
  const listData = await googleApiFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    token
  );
  const messageRefs: Array<{ id: string }> = Array.isArray(listData?.messages) ? listData.messages : [];
  if (messageRefs.length === 0) return [];

  const details = await Promise.all(
    messageRefs.slice(0, maxResults).map(async (m) => {
      const msg = await googleApiFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=full`,
        token
      );
      const headers: Array<{ name: string; value: string }> = Array.isArray(msg?.payload?.headers)
        ? msg.payload.headers
        : [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

      const rawBody = extractGmailBody(msg.payload) || String(msg.snippet || '');
      return {
        id: String(msg.id),
        threadId: msg.threadId ? String(msg.threadId) : undefined,
        from: getHeader('From') || 'Desconhecido',
        to: getHeader('To') || '',
        subject: getHeader('Subject') || '(Sem assunto)',
        date: getHeader('Date') || '',
        snippet: String(msg.snippet || '').trim(),
        bodyText: rawBody.slice(0, 2400),
      };
    })
  );

  return details;
}

function encodeMimeHeader(value: string): string {
  if (!/[^\x20-\x7E]/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf-8').toString('base64')}?=`;
}

export async function sendGmailMessage(
  token: string,
  params: { to: string; subject: string; body: string; threadId?: string }
): Promise<{ id: string; threadId?: string }> {
  const to = String(params.to || '').trim();
  const subject = String(params.subject || 'Mensagem via Morph AI').trim();
  const body = String(params.body || '').trim();
  if (!to || !body) {
    throw new Error('Destinatário e corpo da mensagem são obrigatórios para enviar email.');
  }

  const lines = [
    `To: ${to}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ];
  const rawMime = Buffer.from(lines.join('\r\n'), 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await googleApiFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        raw: rawMime,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      }),
    }
  );
  return { id: String(res.id || ''), threadId: res.threadId ? String(res.threadId) : undefined };
}

export async function searchContactsByName(
  token: string,
  queryStr: string
): Promise<ContactMatch[]> {
  const clean = String(queryStr || '').trim();
  if (!clean) return [];

  const matches: ContactMatch[] = [];
  const urls = [
    `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(clean)}&readMask=names,emailAddresses&pageSize=8`,
    `https://people.googleapis.com/v1/otherContacts:search?query=${encodeURIComponent(clean)}&readMask=names,emailAddresses&pageSize=8`,
  ];

  for (const url of urls) {
    try {
      const data = await googleApiFetch(url, token);
      const results: any[] = Array.isArray(data?.results) ? data.results : [];
      for (const item of results) {
        const person = item?.person;
        const email = person?.emailAddresses?.[0]?.value;
        const name = person?.names?.[0]?.displayName || email || '';
        if (email && !matches.some((m) => m.email.toLowerCase() === String(email).toLowerCase())) {
          matches.push({ name: String(name), email: String(email) });
        }
      }
    } catch (err) {
      if (err instanceof WorkspaceAuthError) throw err;
    }
  }

  return matches;
}

export async function listCalendarEvents(
  token: string,
  options?: { query?: string; maxResults?: number; daysAhead?: number }
): Promise<CalendarEventSummary[]> {
  const maxResults = Math.max(1, Math.min(15, options?.maxResults || 8));
  const now = new Date();
  const timeMin = now.toISOString();
  const timeMax = new Date(
    now.getTime() + (options?.daysAhead || 14) * 24 * 60 * 60 * 1000
  ).toISOString();

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin,
    timeMax,
    maxResults: String(maxResults),
  });
  if (options?.query?.trim()) {
    params.set('q', options.query.trim());
  }

  const data = await googleApiFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    token
  );
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  return items.map((ev) => ({
    id: String(ev.id || ''),
    summary: String(ev.summary || '(Sem título)'),
    start: String(ev.start?.dateTime || ev.start?.date || ''),
    end: String(ev.end?.dateTime || ev.end?.date || ''),
    location: ev.location ? String(ev.location) : undefined,
    description: ev.description ? String(ev.description).slice(0, 400) : undefined,
    htmlLink: ev.htmlLink ? String(ev.htmlLink) : undefined,
  }));
}

export async function createCalendarEvent(
  token: string,
  params: {
    summary: string;
    startIso: string;
    endIso?: string;
    description?: string;
    location?: string;
    attendeeEmail?: string;
  }
): Promise<CalendarEventSummary> {
  const startDate = new Date(params.startIso);
  const validStart = !Number.isNaN(startDate.getTime()) ? startDate : new Date(Date.now() + 3600000);
  const endDate =
    params.endIso && !Number.isNaN(new Date(params.endIso).getTime())
      ? new Date(params.endIso)
      : new Date(validStart.getTime() + 60 * 60 * 1000);

  const body: any = {
    summary: String(params.summary || 'Evento Morph AI').trim(),
    start: { dateTime: validStart.toISOString() },
    end: { dateTime: endDate.toISOString() },
  };
  if (params.description) body.description = String(params.description).slice(0, 1200);
  if (params.location) body.location = String(params.location).slice(0, 300);
  if (params.attendeeEmail) body.attendees = [{ email: String(params.attendeeEmail).trim() }];

  const created = await googleApiFetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    token,
    { method: 'POST', body: JSON.stringify(body) }
  );

  return {
    id: String(created.id || ''),
    summary: String(created.summary || body.summary),
    start: String(created.start?.dateTime || created.start?.date || body.start.dateTime),
    end: String(created.end?.dateTime || created.end?.date || body.end.dateTime),
    location: created.location ? String(created.location) : undefined,
    htmlLink: created.htmlLink ? String(created.htmlLink) : undefined,
  };
}

export async function deleteCalendarEvent(token: string, eventId: string): Promise<void> {
  if (!eventId) throw new Error('Identificador do evento obrigatório.');
  await googleApiFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function listDriveFiles(
  token: string,
  options?: { query?: string; pageSize?: number }
): Promise<DriveFileSummary[]> {
  const pageSize = Math.max(1, Math.min(15, options?.pageSize || 10));
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
  });
  const qParts = ['trashed = false'];
  if (options?.query?.trim()) {
    const escaped = options.query.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }
  params.set('q', qParts.join(' and '));

  const data = await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  const files: any[] = Array.isArray(data?.files) ? data.files : [];
  return files.map((f) => ({
    id: String(f.id || ''),
    name: String(f.name || 'Sem nome'),
    mimeType: String(f.mimeType || ''),
    modifiedTime: f.modifiedTime ? String(f.modifiedTime) : undefined,
    webViewLink: f.webViewLink ? String(f.webViewLink) : undefined,
    size: f.size ? String(f.size) : undefined,
  }));
}

export async function createDriveTextFile(
  token: string,
  params: { name: string; content: string }
): Promise<DriveFileSummary> {
  const fileName = String(params.name || `Nota_Morph_${Date.now()}.txt`).trim();
  const content = String(params.content || '').trim();
  const boundary = 'morph_drive_boundary_' + Date.now().toString(36);
  const metadata = JSON.stringify({ name: fileName, mimeType: 'text/plain' });
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const created = await googleApiFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  return {
    id: String(created.id || ''),
    name: String(created.name || fileName),
    mimeType: String(created.mimeType || 'text/plain'),
    webViewLink: created.webViewLink ? String(created.webViewLink) : undefined,
  };
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  if (!fileId) throw new Error('Identificador do ficheiro obrigatório.');
  await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function listGoogleTasks(
  token: string,
  options?: { maxResults?: number }
): Promise<GoogleTaskSummary[]> {
  const listsData = await googleApiFetch(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=5',
    token
  );
  const lists: Array<{ id: string; title: string }> = Array.isArray(listsData?.items)
    ? listsData.items
    : [];
  if (lists.length === 0) return [];

  const targetLists = lists.slice(0, 3);
  const allTasks: GoogleTaskSummary[] = [];
  for (const list of targetLists) {
    const tasksData = await googleApiFetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks?showCompleted=false&maxResults=${options?.maxResults || 10}`,
      token
    );
    const items: any[] = Array.isArray(tasksData?.items) ? tasksData.items : [];
    for (const t of items) {
      allTasks.push({
        id: String(t.id || ''),
        taskListId: String(list.id),
        listTitle: String(list.title || 'Tarefas'),
        title: String(t.title || '(Sem título)'),
        notes: t.notes ? String(t.notes).slice(0, 400) : undefined,
        due: t.due ? String(t.due) : undefined,
        status: t.status === 'completed' ? 'completed' : 'needsAction',
      });
    }
  }
  return allTasks;
}

export async function createGoogleTask(
  token: string,
  params: { title: string; notes?: string; dueIso?: string; taskListId?: string }
): Promise<GoogleTaskSummary> {
  let listId = params.taskListId;
  if (!listId) {
    const listsData = await googleApiFetch(
      'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=1',
      token
    );
    listId = listsData?.items?.[0]?.id || '@default';
  }

  const body: any = { title: String(params.title || 'Nova tarefa').trim() };
  if (params.notes) body.notes = String(params.notes).slice(0, 1000);
  if (params.dueIso) {
    const d = new Date(params.dueIso);
    if (!Number.isNaN(d.getTime())) body.due = d.toISOString();
  }

  const created = await googleApiFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId!)}/tasks`,
    token,
    { method: 'POST', body: JSON.stringify(body) }
  );

  return {
    id: String(created.id || ''),
    taskListId: String(listId),
    listTitle: 'Tarefas',
    title: String(created.title || body.title),
    notes: created.notes ? String(created.notes) : undefined,
    due: created.due ? String(created.due) : undefined,
    status: created.status === 'completed' ? 'completed' : 'needsAction',
  };
}

export async function completeGoogleTask(
  token: string,
  params: { taskId: string; taskListId?: string }
): Promise<void> {
  const listId = params.taskListId || '@default';
  await googleApiFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(params.taskId)}`,
    token,
    { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) }
  );
}

export async function deleteGoogleTask(
  token: string,
  params: { taskId: string; taskListId?: string }
): Promise<void> {
  const listId = params.taskListId || '@default';
  await googleApiFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(params.taskId)}`,
    token,
    { method: 'DELETE' }
  );
}

// ==================== GOOGLE DOCS API ====================

export interface GoogleDocSummary {
  id: string;
  title: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleDocContent {
  id: string;
  title: string;
  text: string;
  revisionId?: string;
  webViewLink?: string;
}

function extractParagraphElementsText(elements: any[]): string {
  if (!Array.isArray(elements)) return '';
  let out = '';
  for (const el of elements) {
    if (el?.textRun?.content) {
      out += String(el.textRun.content);
    } else if (el?.richLink?.richLinkProperties?.title) {
      out += String(el.richLink.richLinkProperties.title);
    }
  }
  return out;
}

function extractGoogleDocPlainText(docData: any): string {
  const bodyContent: any[] = Array.isArray(docData?.body?.content) ? docData.body.content : [];
  const chunks: string[] = [];

  for (const structural of bodyContent) {
    if (structural?.paragraph?.elements) {
      const txt = extractParagraphElementsText(structural.paragraph.elements);
      if (txt) chunks.push(txt);
    } else if (structural?.table?.tableRows) {
      for (const row of structural.table.tableRows) {
        const cellTexts: string[] = [];
        for (const cell of row?.tableCells || []) {
          const inner: string[] = [];
          for (const cEl of cell?.content || []) {
            if (cEl?.paragraph?.elements) {
              inner.push(extractParagraphElementsText(cEl.paragraph.elements).trim());
            }
          }
          cellTexts.push(inner.filter(Boolean).join(' '));
        }
        if (cellTexts.some(Boolean)) {
          chunks.push(cellTexts.join(' | ') + '\n');
        }
      }
    }
  }

  return chunks.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export async function listGoogleDocs(
  token: string,
  options?: { query?: string; pageSize?: number }
): Promise<GoogleDocSummary[]> {
  const pageSize = Math.max(1, Math.min(15, options?.pageSize || 10));
  const qParts = [
    "mimeType = 'application/vnd.google-apps.document'",
    'trashed = false',
  ];
  if (options?.query?.trim()) {
    const escaped = options.query.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    q: qParts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });

  const data = await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  const files: any[] = Array.isArray(data?.files) ? data.files : [];
  return files.map((f) => ({
    id: String(f.id || ''),
    title: String(f.name || 'Documento sem título'),
    modifiedTime: f.modifiedTime ? String(f.modifiedTime) : undefined,
    webViewLink: f.webViewLink ? String(f.webViewLink) : undefined,
  }));
}

export async function readGoogleDoc(
  token: string,
  documentId: string
): Promise<GoogleDocContent> {
  const cleanId = String(documentId || '').trim();
  if (!cleanId) {
    throw new Error('Identificador do Google Doc obrigatório.');
  }
  const docData = await googleApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(cleanId)}`,
    token
  );
  const text = extractGoogleDocPlainText(docData).slice(0, 12000);
  return {
    id: String(docData.documentId || cleanId),
    title: String(docData.title || 'Documento Google Docs'),
    text,
    revisionId: docData.revisionId ? String(docData.revisionId) : undefined,
    webViewLink: `https://docs.google.com/document/d/${encodeURIComponent(String(docData.documentId || cleanId))}/edit`,
  };
}

export async function createGoogleDoc(
  token: string,
  params: { title: string; content?: string }
): Promise<GoogleDocContent> {
  const title = String(params.title || `Documento Morph ${new Date().toISOString().slice(0, 10)}`)
    .trim()
    .slice(0, 200);
  const created = await googleApiFetch('https://docs.googleapis.com/v1/documents', token, {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
  const docId = String(created.documentId || '');
  const content = String(params.content || '').trim();
  if (docId && content) {
    await googleApiFetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: content,
              },
            },
          ],
        }),
      }
    );
  }
  return {
    id: docId,
    title: String(created.title || title),
    text: content,
    revisionId: created.revisionId ? String(created.revisionId) : undefined,
    webViewLink: docId ? `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit` : undefined,
  };
}

export async function appendGoogleDocText(
  token: string,
  params: { documentId: string; text: string }
): Promise<GoogleDocContent> {
  const docId = String(params.documentId || '').trim();
  const textToInsert = String(params.text || '').trim();
  if (!docId || !textToInsert) {
    throw new Error('ID do documento e texto são obrigatórios para atualizar o Google Doc.');
  }

  const existing = await googleApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
    token
  );
  const bodyContent: any[] = Array.isArray(existing?.body?.content) ? existing.body.content : [];
  const lastElement = bodyContent[bodyContent.length - 1];
  const endIndex = Math.max(1, Number(lastElement?.endIndex || 2) - 1);

  await googleApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: endIndex },
              text: endIndex > 1 ? `\n\n${textToInsert}` : textToInsert,
            },
          },
        ],
      }),
    }
  );

  return readGoogleDoc(token, docId);
}

