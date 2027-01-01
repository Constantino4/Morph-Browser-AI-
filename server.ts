import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { BrowserEngine } from './server/browser-engine.js';
import { AgentController, AgentEvent } from './server/agent-controller.js';
import { PlacesService, PlacesQuotaError } from './server/places-service.js';
import { resolveUserGeoFromRequest } from './server/geo-context.js';
import { WebSocketServer } from 'ws';
import { attachLiveVoiceWebSocket } from './server/live-voice-bridge.js';
import {
  generateVisualGraphic,
  getGeneratedMedia,
  isSafePublicMediaUrl,
} from './server/media-service.js';
import {
  upsertServerJob,
  listServerJobs,
  markServerJobRead,
} from './server/cloud-jobs.js';
import {
  runEcosystemAgent,
  runEcosystemTool,
  runEcosystemWorkflowStep,
  generateEcosystemReport,
} from './server/ecosystem-service.js';
import {
  createHubPlan,
  executeHubStep,
  runDepartmentTask,
  analyzeVisionImage,
  translateTextWithAi,
  summarizeMeetingTranscript,
  analyzeTabularData,
  getMediaCapabilities,
  generateCreatorImage,
  generateCreatorVideo,
  generateCreatorMusic,
  generateCreatorTts,
  transcribeCreatorAudio,
} from './server/superhub-service.js';
import {
  publishStudioApp,
  listPublishedAppsForSession,
  getPublishedAppAnalytics,
  unpublishStudioApp,
  recordAnalyticsEvent,
  readPublishedAppHtml,
  readPublishedAppMeta,
  isValidPublishedSlug,
  readStudioProjectData,
  writeStudioProjectData,
  deleteStudioProjectData,
} from './server/studio-publish.js';
import {
  WorkspaceAuthError,
  sendGmailMessage,
  listAndReadGmail,
  createCalendarEvent,
  listCalendarEvents,
  deleteCalendarEvent,
  createDriveTextFile,
  listDriveFiles,
  deleteDriveFile,
  listGoogleDocs,
  readGoogleDoc,
  createGoogleDoc,
  appendGoogleDocText,
  createGoogleTask,
  completeGoogleTask,
  deleteGoogleTask,
} from './server/workspace-service.js';
import {
  loadProState,
  toPublicProState,
  resolveSessionIdByBridgeToken,
  updateGoogleIdentityPrefs,
  rotateBridgeToken,
  updateBridgeOutboundWebhook,
  ingestPhoneNotification,
  markPhoneNotificationRead,
  enqueueDeviceCommand,
  getPendingDeviceCommands,
  ackDeviceCommand,
  updatePluginsConfig,
  updateWorkspaceConnectors,
  triggerCustomWebhook,
  fetchRssFeeds,
  readWebOrDocumentContent,
  generateQrCodeSvg,
  addMemoryNote,
  deleteMemoryNote,
  upsertRoutine,
  toggleRoutine,
  deleteRoutine,
  runRoutineNow,
  startRoutineScheduler,
  updateBrowserPrefs,
  listExtensions,
  installCustomExtension,
  toggleInstallExtension,
  toggleExtensionEnabled,
  updateExtensionPermissions,
  upsertShortcut,
  deleteShortcut,
  upsertSiteRule,
  deleteSiteRule,
  listBookmarks,
  addBookmark,
  deleteBookmark,
  listHistory,
  clearHistory,
  syncDesktopExtensionTabs,
  enqueueDesktopCommand,
  getPendingDesktopCommands,
  ackDesktopCommand,
  buildChromeExtensionZipBuffer,
  runSecurityAudit,
} from './server/pro-hub.js';
import {
  saveCredentialToVault,
  listCredentialMetadata,
  listCredentialEnvelopes,
  setCredentialTrust,
  deleteCredentialFromVault,
  syncCloudCredentialEnvelopes,
  getVaultPinStatus,
  setVaultPin,
  verifyVaultPin,
  lockVaultSession,
  type StoredCredentialEnvelope,
  type VaultEntryType,
} from './server/vault-service.js';
import {
  compilePreviewHtml,
  generateAndValidateStudioProject,
  getStudioCapabilities,
  getStudioTemplates,
  isValidStudioRuntime,
  repairStudioProjectError,
  runCodeInSandbox,
  runStudioPreviewAiQuery,
  sanitizeFilesPayload,
  sanitizeSketchPayload,
  sanitizeSelectedElementPayload,
} from './server/studio-service.js';
import { studioJobStore } from './server/studio-jobs.js';
import { normalizeServerFilePath } from './server/studio-bundler.js';
import { getGame3DEngineCatalog, getGame3DEngineFiles } from './server/game-engine/core.js';
import {
  listVaultNotes,
  upsertVaultNote,
  deleteVaultNote,
  listVaultTasks,
  upsertVaultTask,
  deleteVaultTask,
  syncCloudVaultToServer,
  listScheduledTasks,
  createScheduledTask,
  updateScheduledTask,
  deleteScheduledTask,
  syncCloudScheduledTasksToServer,
  runScheduledTaskNow,
  startPersistentLongTermScheduler,
} from './server/vault-scheduler.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

function resolvePort(): number {
  if (process.env.PORT) {
    const p = parseInt(process.env.PORT, 10);
    if (!isNaN(p) && p > 0) return p;
  }
  const portArgIdx = process.argv.indexOf('--port');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const p = parseInt(process.argv[portArgIdx + 1], 10);
    if (!isNaN(p) && p > 0) return p;
  }
  return 3000;
}
const PORT = resolvePort();

app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true }));

// Multi-tenant session management
interface UserSession {
  id: string;
  browser: BrowserEngine;
  agent: AgentController;
  sseClients: express.Response[];
  lastActive: number;
}

const sessions = new Map<string, UserSession>();

function getOrCreateSession(sessionId: string): UserSession {
  const effectiveId = sessionId && sessionId.trim() ? sessionId.trim() : 'default';
  let session = sessions.get(effectiveId);
  if (!session) {
    const browser = new BrowserEngine(effectiveId);
    const agent = new AgentController(browser, effectiveId);
    const sseClients: express.Response[] = [];

    agent.subscribe((event: AgentEvent) => {
      if (event.runId && (event.type === 'finish' || event.type === 'error')) {
        const currentState = agent.getState();
        upsertServerJob(effectiveId, {
          id: event.runId,
          objective: currentState.objective || 'Tarefa Morph AI',
          status: event.type === 'error' ? 'failed' : 'completed',
          summary: String(event.data?.summary || event.message || '').replace(/[#*`]/g, '').slice(0, 260),
          alertRead: false,
          startedAt: Date.now() - 1000,
          finishedAt: Date.now(),
        });
      }
      const data = `data: ${JSON.stringify(event)}\n\n`;
      for (let i = sseClients.length - 1; i >= 0; i--) {
        try {
          sseClients[i].write(data);
        } catch {
          sseClients.splice(i, 1);
        }
      }
    });

    browser.addBackgroundListener((bgEv) => {
      const payload = `data: ${JSON.stringify({ type: bgEv.type, data: bgEv.data })}\n\n`;
      for (let i = sseClients.length - 1; i >= 0; i--) {
        try {
          sseClients[i].write(payload);
        } catch {
          sseClients.splice(i, 1);
        }
      }
    });

    session = {
      id: effectiveId,
      browser,
      agent,
      sseClients,
      lastActive: Date.now(),
    };
    sessions.set(effectiveId, session);
  } else {
    session.lastActive = Date.now();
  }
  return session;
}

function getSession(req: express.Request, res?: express.Response): UserSession {
  // Extract session ID from headers, query params or cookies
  let sessionId = (req.headers['x-session-id'] as string) || (req.query.sessionId as string);

  if (!sessionId && req.headers.cookie) {
    const match = req.headers.cookie.match(/morph_session_id=([^;]+)/);
    if (match) sessionId = decodeURIComponent(match[1].trim());
  }

  if (!sessionId) {
    sessionId = 'default';
  }

  if (res && !res.headersSent && sessionId !== 'default') {
    res.setHeader('Set-Cookie', `morph_session_id=${encodeURIComponent(sessionId)}; Path=/; SameSite=Lax`);
  }

  return getOrCreateSession(sessionId);
}

// Prune inactive sessions older than 2 hours to avoid memory leaks
setInterval(() => {
  const now = Date.now();
  const maxAge = 2 * 60 * 60 * 1000;
  for (const [id, session] of sessions.entries()) {
    if (id !== 'default' && now - session.lastActive > maxAge) {
      session.agent.stop();
      void session.browser.dispose();
      sessions.delete(id);
    }
  }
}, 15 * 60 * 1000);

// SSE endpoint for streaming agent activity
app.get('/api/agent/stream', (req, res) => {
  const session = getSession(req, res);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Send current state + active background tabs immediately on connect
  res.write(`data: ${JSON.stringify({ type: 'sync', data: session.agent.getState() })}\n\n`);
  res.write(
    `data: ${JSON.stringify({
      type: 'background_tabs_update',
      data: {
        tasks: session.browser.getBackgroundTasks(),
        activeCount: session.browser.getActiveBackgroundCount(),
      },
    })}\n\n`
  );

  session.sseClients.push(res);

  req.on('close', () => {
    const idx = session.sseClients.indexOf(res);
    if (idx !== -1) {
      session.sseClients.splice(idx, 1);
    }
  });
});

// Start or switch task
app.post('/api/agent/run', async (req, res) => {
  const { objective, mode, userLocation, runId, userTimezone, viewport, history } = req.body;
  if (!objective || typeof objective !== 'string') {
    return res.status(400).json({ error: 'Objective string is required.' });
  }

  const session = getSession(req, res);
  const { agent, browser } = session;
  const vp = parseViewport(viewport);
  if (vp) {
    await browser.setViewport(vp);
  }

  // If a previous execution is in progress, cleanly stop it silently first
  agent.stop(true);

  const effectiveRunId =
    typeof runId === 'string' && runId.trim()
      ? runId.trim()
      : `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const safeMode = mode === 'search_grounding' || mode === 'maps_grounding' ? mode : 'auto';
  const safeLocation =
    userLocation && typeof userLocation.lat === 'number' && typeof userLocation.lng === 'number'
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : undefined;
  const safeHistory = Array.isArray(history)
    ? history
        .filter((h: any) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .slice(-12)
        .map((h: any) => ({ role: h.role as 'user' | 'assistant', content: String(h.content).slice(0, 1800) }))
    : undefined;

  const authHeader = req.headers.authorization;
  const workspaceToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim() || undefined
      : undefined;

  const userGeo = await resolveUserGeoFromRequest(
    req,
    typeof userTimezone === 'string' ? userTimezone : undefined
  ).catch(() => undefined);

  upsertServerJob(session.id, {
    id: effectiveRunId,
    objective: objective.trim(),
    status: 'running',
    summary: 'Em execução em segundo plano no servidor...',
    alertRead: true,
    startedAt: Date.now(),
  });

  // Launch new objective immediately (continues running server-side even if user minimizes/leaves the app)
  setTimeout(() => {
    agent
      .runObjective(objective, {
        runId: effectiveRunId,
        mode: safeMode,
        userLocation: safeLocation,
        userGeo,
        workspaceToken,
        history: safeHistory,
      })
      .catch(err => {
        console.error('[server] Error running agent objective:', err);
      });
  }, 20);

  return res.json({ success: true, runId: effectiveRunId, message: 'Tarefa iniciada com sucesso.' });
});

// Background cloud jobs & completion alerts
app.get('/api/jobs', (req, res) => {
  const session = getSession(req, res);
  return res.json({ jobs: listServerJobs(session.id) });
});

app.post('/api/jobs/:jobId/read', (req, res) => {
  const session = getSession(req, res);
  const updated = markServerJobRead(session.id, req.params.jobId);
  return res.json({ success: Boolean(updated), job: updated });
});

// Execute a user-confirmed Google Workspace mutation (ephemeral Bearer token, never stored on disk)
app.post('/api/workspace/execute', async (req, res) => {
  const authHeader = req.headers.authorization;
  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  if (!token) {
    return res.status(401).json({
      error: 'Ligação à conta Google necessária para executar esta ação.',
      requiresAuth: true,
    });
  }

  const { kind, params } = req.body || {};
  if (!kind || typeof kind !== 'string' || !params || typeof params !== 'object') {
    return res.status(400).json({ error: 'Parâmetros kind e params são obrigatórios.' });
  }

  try {
    if (kind === 'gmail_send') {
      const result = await sendGmailMessage(token, {
        to: String(params.to || ''),
        subject: String(params.subject || 'Mensagem via Morph AI'),
        body: String(params.body || ''),
        threadId: params.threadId ? String(params.threadId) : undefined,
      });
      return res.json({
        success: true,
        result,
        summary: `E-mail enviado com sucesso para **${params.to}** com o assunto "${params.subject || 'Mensagem via Morph AI'}".`,
      });
    }

    if (kind === 'calendar_create') {
      const result = await createCalendarEvent(token, {
        summary: String(params.summary || 'Evento Morph AI'),
        startIso: String(params.startIso || new Date(Date.now() + 3600000).toISOString()),
        endIso: params.endIso ? String(params.endIso) : undefined,
        description: params.description ? String(params.description) : undefined,
        location: params.location ? String(params.location) : undefined,
        attendeeEmail: params.attendeeEmail ? String(params.attendeeEmail) : undefined,
      });
      return res.json({
        success: true,
        result,
        summary: `Evento **"${result.summary}"** criado na tua Google Agenda (${result.start}).`,
      });
    }

    if (kind === 'calendar_delete') {
      await deleteCalendarEvent(token, String(params.eventId || ''));
      return res.json({
        success: true,
        result: { deletedId: params.eventId },
        summary: `Evento **"${params.summary || params.eventId}"** eliminado da tua Google Agenda.`,
      });
    }

    if (kind === 'drive_create') {
      const result = await createDriveTextFile(token, {
        name: String(params.name || `Nota_Morph_${Date.now()}.txt`),
        content: String(params.content || ''),
      });
      return res.json({
        success: true,
        result,
        summary: `Ficheiro **"${result.name}"** guardado no teu Google Drive.`,
      });
    }

    if (kind === 'drive_delete') {
      await deleteDriveFile(token, String(params.fileId || ''));
      return res.json({
        success: true,
        result: { deletedId: params.fileId },
        summary: `Ficheiro **"${params.name || params.fileId}"** eliminado do teu Google Drive.`,
      });
    }

    if (kind === 'tasks_create') {
      const result = await createGoogleTask(token, {
        title: String(params.title || 'Nova tarefa'),
        notes: params.notes ? String(params.notes) : undefined,
        dueIso: params.dueIso ? String(params.dueIso) : undefined,
        taskListId: params.taskListId ? String(params.taskListId) : undefined,
      });
      return res.json({
        success: true,
        result,
        summary: `Tarefa **"${result.title}"** criada no teu Google Tasks.`,
      });
    }

    if (kind === 'docs_create') {
      const result = await createGoogleDoc(token, {
        title: String(params.title || `Documento Morph ${new Date().toISOString().slice(0, 10)}`),
        content: params.content ? String(params.content) : '',
      });
      return res.json({
        success: true,
        result,
        summary: `Documento **"${result.title}"** criado no teu Google Docs.${result.webViewLink ? ` [Abrir no Google Docs](${result.webViewLink})` : ''}`,
      });
    }

    if (kind === 'docs_append') {
      const result = await appendGoogleDocText(token, {
        documentId: String(params.documentId || ''),
        text: String(params.text || ''),
      });
      return res.json({
        success: true,
        result,
        summary: `Texto adicionado ao Google Doc **"${result.title}"**.${result.webViewLink ? ` [Abrir documento](${result.webViewLink})` : ''}`,
      });
    }

    if (kind === 'tasks_complete') {
      await completeGoogleTask(token, {
        taskId: String(params.taskId || ''),
        taskListId: params.taskListId ? String(params.taskListId) : undefined,
      });
      return res.json({
        success: true,
        result: { completedId: params.taskId },
        summary: `Tarefa **"${params.title || params.taskId}"** marcada como concluída no Google Tasks.`,
      });
    }

    if (kind === 'tasks_delete') {
      await deleteGoogleTask(token, {
        taskId: String(params.taskId || ''),
        taskListId: params.taskListId ? String(params.taskListId) : undefined,
      });
      return res.json({
        success: true,
        result: { deletedId: params.taskId },
        summary: `Tarefa **"${params.title || params.taskId}"** eliminada do Google Tasks.`,
      });
    }

    return res.status(400).json({ error: `Ação Workspace desconhecida: ${kind}` });
  } catch (err: any) {
    if (err instanceof WorkspaceAuthError) {
      return res.status(401).json({ error: err.message, requiresAuth: true });
    }
    console.error('[server] Error executing Workspace action:', err);
    return res.status(500).json({ error: err?.message || 'Falha ao executar ação Google Workspace.' });
  }
});

// Resume an agent task paused at a login/signup/captcha/confirmation barrier
app.post('/api/agent/resume', async (req, res) => {
  const { requestId, fields, action } = req.body || {};
  const { agent } = getSession(req, res);
  try {
    const result = await agent.resumeWithUserInput({
      requestId: typeof requestId === 'string' ? requestId : undefined,
      fields: fields && typeof fields === 'object' ? fields : undefined,
      action: action === 'submit' || action === 'cancel' ? action : 'continue',
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[server] Error resuming agent task:', err);
    return res.status(500).json({ error: err?.message || 'Falha ao retomar execução.' });
  }
});

// Get agent state snapshot
app.get('/api/agent/state', (req, res) => {
  const { agent } = getSession(req, res);
  return res.json(agent.getState());
});

// Stop / cancel agent task
app.post('/api/agent/stop', (req, res) => {
  const { agent } = getSession(req, res);
  agent.stop();
  return res.json({ success: true, message: 'Agent stopped.' });
});

// Handle sensitive action confirmation
app.post('/api/agent/confirm', (req, res) => {
  const { requestId, approved } = req.body;
  if (!requestId || typeof approved !== 'boolean') {
    return res.status(400).json({ error: 'requestId and approved boolean are required.' });
  }
  const { agent } = getSession(req, res);
  agent.handleConfirmationResponse(requestId, approved);
  return res.json({ success: true });
});

app.post('/api/browser/tab/create', (req, res) => {
  const { browser } = getSession(req, res);
  const { url, incognito } = req.body || {};
  const tabId = browser.createTab(url || 'about:blank', undefined, { incognito: Boolean(incognito) });
  return res.json({ tabId, observation: browser.getObservation() });
});

app.post('/api/browser/tab/hibernate', async (req, res) => {
  const { browser } = getSession(req, res);
  const { tabId } = req.body || {};
  const observation = await browser.hibernateTab(typeof tabId === 'string' ? tabId : undefined);
  return res.json(observation);
});

app.post('/api/browser/tab/switch', async (req, res) => {
  const { browser } = getSession(req, res);
  const { tabId, viewport } = req.body;
  if (!tabId) return res.status(400).json({ error: 'tabId is required' });
  browser.switchTab(tabId);
  const observation = await browser.ensureActiveTabHydrated(parseViewport(viewport));
  return res.json(observation);
});

app.post('/api/browser/restore', async (req, res) => {
  const { browser } = getSession(req, res);
  const { tabs, activeTabId, activeUrl, scrollY, viewport, force } = req.body || {};
  try {
    const observation = await browser.restoreState({
      tabs: Array.isArray(tabs) ? tabs : undefined,
      activeTabId: typeof activeTabId === 'string' ? activeTabId : undefined,
      activeUrl: typeof activeUrl === 'string' ? activeUrl : undefined,
      scrollY: typeof scrollY === 'number' ? scrollY : undefined,
      viewport: parseViewport(viewport),
      force: Boolean(force),
    });
    return res.json(observation);
  } catch (err: any) {
    console.error('[server] Error restoring browser session:', err);
    return res.status(500).json({ error: err?.message || 'Falha ao restaurar separadores.' });
  }
});

app.post('/api/browser/tab/close', (req, res) => {
  const { browser } = getSession(req, res);
  const { tabId } = req.body;
  if (!tabId) return res.status(400).json({ error: 'tabId is required' });
  const observation = browser.closeTab(tabId);
  return res.json(observation);
});

// Browser endpoints
app.get('/api/browser/state', (req, res) => {
  const { browser } = getSession(req, res);
  return res.json(browser.getObservation());
});

function parseViewport(raw: any): { width: number; height: number } | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const w = Number(raw.width);
  const h = Number(raw.height);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 100 && h > 100) {
    return { width: Math.round(w), height: Math.round(h) };
  }
  return undefined;
}

app.post('/api/browser/navigate', async (req, res) => {
  const { browser } = getSession(req, res);
  const { url, viewport } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });
  const observation = await browser.openUrl(url, false, parseViewport(viewport));
  return res.json(observation);
});

app.post('/api/browser/click', async (req, res) => {
  const { browser } = getSession(req, res);
  const { elementId, viewport } = req.body;
  if (!elementId) return res.status(400).json({ error: 'elementId is required' });
  const result = await browser.clickElement(String(elementId), parseViewport(viewport));
  return res.json(result);
});

app.post('/api/browser/type', async (req, res) => {
  const { browser } = getSession(req, res);
  const { elementId, text, submit } = req.body;
  if (!elementId || text === undefined) {
    return res.status(400).json({ error: 'elementId and text are required' });
  }
  const result = await browser.typeText(String(elementId), String(text), Boolean(submit));
  return res.json(result);
});

app.post('/api/browser/scroll', async (req, res) => {
  const { browser } = getSession(req, res);
  const { direction, amount, viewport } = req.body;
  const observation = await browser.scroll(
    direction === 'up' ? 'up' : 'down',
    Number(amount) || 400,
    parseViewport(viewport)
  );
  return res.json(observation);
});

app.post('/api/browser/click-at', async (req, res) => {
  const { browser } = getSession(req, res);
  const x = Number(req.body?.x);
  const y = Number(req.body?.y);
  const elementId = req.body?.elementId ? String(req.body.elementId) : undefined;
  const vp = parseViewport(req.body?.viewport);
  const sourceViewport = parseViewport(req.body?.sourceViewport);
  if (Number.isNaN(x) || Number.isNaN(y)) {
    return res.status(400).json({ error: 'x and y coordinates are required' });
  }
  const insideIframe = browser.isPointInsideIframe(x, y, sourceViewport);
  const observation =
    !insideIframe && elementId
      ? (await browser.clickElement(elementId, sourceViewport ? undefined : vp)).observation
      : await browser.clickAtCoordinates(x, y, sourceViewport ? undefined : vp, sourceViewport);
  return res.json(observation);
});

app.post('/api/browser/resize', async (req, res) => {
  const { browser } = getSession(req, res);
  const vp = parseViewport(req.body?.viewport);
  if (!vp) {
    return res.status(400).json({ error: 'Valid viewport width and height are required' });
  }
  const observation = await browser.resizeViewport(vp);
  return res.json(observation);
});

app.post('/api/browser/fill-form', async (req, res) => {
  const { browser } = getSession(req, res);
  const fields = req.body?.fields;
  const submit = req.body?.submit !== undefined ? Boolean(req.body.submit) : true;
  if (!fields || typeof fields !== 'object') {
    return res.status(400).json({ error: 'fields object is required' });
  }
  const result = await browser.fillLiveForm(fields, submit);
  return res.json(result);
});

app.post('/api/browser/back', async (req, res) => {
  const { browser } = getSession(req, res);
  const observation = await browser.goBack(parseViewport(req.body?.viewport));
  return res.json(observation);
});

app.post('/api/browser/forward', async (req, res) => {
  const { browser } = getSession(req, res);
  const observation = await browser.goForward(parseViewport(req.body?.viewport));
  return res.json(observation);
});

app.post('/api/browser/reload', async (req, res) => {
  const { browser } = getSession(req, res);
  const observation = await browser.reload(parseViewport(req.body?.viewport));
  return res.json(observation);
});

app.post('/api/browser/form-submit', async (req, res) => {
  const { browser } = getSession(req, res);
  const { action, method, fields, tabId } = req.body;
  if (!action) return res.status(400).json({ error: 'Form action URL is required' });
  try {
    const observation = await browser.submitForm({ action, method, fields: fields || {}, targetTabId: tabId });
    return res.json(observation);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/browser/submit-verification-code', async (req, res) => {
  const { browser } = getSession(req, res);
  const { code, tabId } = req.body;
  if (!code) return res.status(400).json({ error: 'Verification code is required' });
  try {
    const observation = await browser.submitVerificationCode(String(code), tabId);
    return res.json(observation);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/browser/solve-captcha', async (req, res) => {
  const { browser } = getSession(req, res);
  const { tabId } = req.body;
  const observation = browser.setCaptchaSolved(tabId);
  return res.json(observation);
});

// Proxied HTML rendering for live interactive browser viewport & step replay
app.get('/api/browser/render', (req, res) => {
  const { browser } = getSession(req, res);
  const snapshotId = typeof req.query.snapshotId === 'string' ? req.query.snapshotId : undefined;
  const highlightId = typeof req.query.highlightId === 'string' ? req.query.highlightId : undefined;
  const tabId = typeof req.query.tabId === 'string' ? req.query.tabId : undefined;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self' *;");
  return res.send(browser.getProxiedHtml(snapshotId, highlightId, tabId));
});

app.get('/api/browser/text', (req, res) => {
  const { browser } = getSession(req, res);
  return res.json({ text: browser.getCleanedText() });
});

app.get('/api/browser/shield', (req, res) => {
  const { browser } = getSession(req, res);
  return res.json({ shield: browser.getShieldStatus() });
});

app.post('/api/browser/shield', (req, res) => {
  const session = getSession(req, res);
  const { adBlockEnabled, trackerBlockEnabled, antiFingerprintEnabled } = req.body || {};
  updateBrowserPrefs(session.id, {
    adBlockEnabled: adBlockEnabled !== undefined ? Boolean(adBlockEnabled) : undefined,
    trackerBlockEnabled: trackerBlockEnabled !== undefined ? Boolean(trackerBlockEnabled) : undefined,
    antiFingerprintEnabled: antiFingerprintEnabled !== undefined ? Boolean(antiFingerprintEnabled) : undefined,
  });
  const shield = session.browser.updateShieldSettings({
    adBlockEnabled: adBlockEnabled !== undefined ? Boolean(adBlockEnabled) : undefined,
    trackerBlockEnabled: trackerBlockEnabled !== undefined ? Boolean(trackerBlockEnabled) : undefined,
    antiFingerprintEnabled: antiFingerprintEnabled !== undefined ? Boolean(antiFingerprintEnabled) : undefined,
  });
  return res.json({ shield, observation: session.browser.getObservation() });
});

app.get('/api/browser/cookies', async (req, res) => {
  const { browser } = getSession(req, res);
  const domain = typeof req.query.domain === 'string' ? req.query.domain : undefined;
  const cookies = await browser.getCookies(domain);
  return res.json({ cookies });
});

app.post('/api/browser/cookies/clear', async (req, res) => {
  const { browser } = getSession(req, res);
  const domain = typeof req.body?.domain === 'string' ? req.body.domain : undefined;
  const removed = await browser.clearCookies(domain);
  return res.json({ success: true, removed });
});

app.get('/api/browser/downloads', (req, res) => {
  const { browser } = getSession(req, res);
  return res.json({ downloads: browser.getDownloads() });
});

app.get('/api/browser/downloads/:id/file', (req, res) => {
  const { browser } = getSession(req, res);
  const found = browser.getDownloadFileById(String(req.params.id || ''));
  if (!found) {
    return res.status(404).json({ error: 'Ficheiro descarregado não encontrado nesta sessão.' });
  }
  const safeDownloadName = found.item.filename.replace(/["\\\r\n]/g, '_');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', found.item.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
  return res.sendFile(found.filePath);
});

// ==================== ENCRYPTED CREDENTIAL & SESSION VAULT + MULTI-TAB BACKGROUND ====================

app.get('/api/vault/pin/status', (req, res) => {
  const session = getSession(req, res);
  return res.json(getVaultPinStatus(session.id));
});

app.post('/api/vault/pin/set', (req, res) => {
  const session = getSession(req, res);
  try {
    const status = setVaultPin({
      sessionId: session.id,
      currentPin: req.body?.currentPin ? String(req.body.currentPin) : undefined,
      newPin: String(req.body?.newPin || ''),
    });
    return res.json({ success: true, status });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Não foi possível definir o PIN do cofre.' });
  }
});

app.post('/api/vault/pin/verify', (req, res) => {
  const session = getSession(req, res);
  const result = verifyVaultPin(session.id, String(req.body?.pin || ''));
  if (!result.ok) {
    return res.status(403).json(result);
  }
  return res.json(result);
});

app.post('/api/vault/pin/lock', (req, res) => {
  const session = getSession(req, res);
  const status = lockVaultSession(session.id);
  return res.json({ success: true, status });
});

app.get('/api/vault/credentials', (req, res) => {
  const session = getSession(req, res);
  return res.json({
    credentials: listCredentialMetadata(session.id),
    envelopes: listCredentialEnvelopes(session.id),
    pinStatus: getVaultPinStatus(session.id),
  });
});

app.post('/api/vault/credentials', (req, res) => {
  const session = getSession(req, res);
  try {
    const {
      entryType,
      urlOrDomain,
      domain,
      usernameOrEmail,
      email,
      password,
      label,
      accountNumber,
      holderName,
      expiry,
      documentId,
      notes,
      trusted,
    } = req.body || {};
    const validType: VaultEntryType =
      entryType === 'bank_account' || entryType === 'card' || entryType === 'identity'
        ? entryType
        : 'credential';
    const targetDomain = String(urlOrDomain || domain || '').trim();
    const userLogin = String(usernameOrEmail || email || holderName || accountNumber || documentId || '').trim();
    const pass = String(password || accountNumber || documentId || '');
    if ((!targetDomain && validType === 'credential') || !userLogin || !pass) {
      return res.status(400).json({ error: 'Preenche os campos obrigatórios para cifrar no cofre.' });
    }
    const saved = saveCredentialToVault({
      sessionId: session.id,
      ownerId: session.id,
      entryType: validType,
      urlOrDomain: targetDomain,
      usernameOrEmail: userLogin,
      password: pass,
      label: label ? String(label) : undefined,
      accountNumber: accountNumber ? String(accountNumber) : undefined,
      holderName: holderName ? String(holderName) : undefined,
      expiry: expiry ? String(expiry) : undefined,
      documentId: documentId ? String(documentId) : undefined,
      notes: notes ? String(notes) : undefined,
      trusted: trusted !== undefined ? Boolean(trusted) : false,
    });
    session.browser.emitBackgroundEvent({
      type: 'vault_credential_saved',
      data: saved,
    });
    return res.json({ success: true, ...saved });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Não foi possível guardar no cofre.' });
  }
});

app.post('/api/vault/credentials/:id/trust', (req, res) => {
  const session = getSession(req, res);
  const trusted = Boolean(req.body?.trusted);
  const updated = setCredentialTrust(session.id, req.params.id, trusted);
  if (!updated) {
    return res.status(404).json({ error: 'Credencial não encontrada.' });
  }
  return res.json({ success: true, envelope: updated });
});

app.delete('/api/vault/credentials/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteCredentialFromVault(session.id, req.params.id);
  return res.json({ success: ok, credentials: listCredentialMetadata(session.id) });
});

app.post('/api/vault/credentials/sync-from-cloud', (req, res) => {
  const session = getSession(req, res);
  const rawEnvelopes = Array.isArray(req.body?.envelopes)
    ? (req.body.envelopes as StoredCredentialEnvelope[])
    : [];
  const merged = syncCloudCredentialEnvelopes(session.id, rawEnvelopes);
  return res.json({ success: true, credentials: merged });
});

app.post('/api/vault/autofill/check', async (req, res) => {
  const session = getSession(req, res);
  const obs = session.browser.getObservation();
  const tabId = typeof req.body?.tabId === 'string' ? req.body.tabId : obs.activeTabId;
  const url = typeof req.body?.url === 'string' ? req.body.url : obs.url;
  const result = await session.browser.checkAndAutofillTab(tabId, url);
  return res.json({ ...result, observation: session.browser.getObservation() });
});

app.post('/api/vault/autofill/confirm-submit', async (req, res) => {
  const session = getSession(req, res);
  const requestId = String(req.body?.requestId || '').trim();
  const approve = Boolean(req.body?.approve);
  const trustDomain = req.body?.trustDomain !== undefined ? Boolean(req.body.trustDomain) : true;
  if (!requestId) {
    return res.status(400).json({ error: 'requestId é obrigatório.' });
  }
  const result = await session.browser.confirmAutofillSubmit(requestId, approve, trustDomain);
  return res.json(result);
});

app.get('/api/vault/session/export', async (req, res) => {
  const session = getSession(req, res);
  try {
    const envelope = await session.browser.exportEncryptedSessionVault();
    return res.json({ success: true, envelope });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao exportar cofre de sessão.' });
  }
});

app.post('/api/vault/session/restore', async (req, res) => {
  const session = getSession(req, res);
  try {
    const env = req.body?.envelope || req.body;
    if (!env?.ciphertext || !env?.iv || !env?.authTag) {
      return res.status(400).json({ error: 'Envelope cifrado de sessão incompleto.' });
    }
    const result = await session.browser.restoreEncryptedSessionVault({
      ciphertext: String(env.ciphertext),
      iv: String(env.iv),
      authTag: String(env.authTag),
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao restaurar cofre de sessão.' });
  }
});

app.get('/api/browser/background-tabs', (req, res) => {
  const session = getSession(req, res);
  return res.json({
    tasks: session.browser.getBackgroundTasks(),
    activeCount: session.browser.getActiveBackgroundCount(),
  });
});

app.post('/api/browser/background-tabs/run', async (req, res) => {
  const session = getSession(req, res);
  const rawTargets = Array.isArray(req.body?.targets) ? req.body.targets : [];
  if (rawTargets.length === 0) {
    return res.status(400).json({ error: 'Indica pelo menos 1 URL em targets.' });
  }
  const tasks = await session.browser.runMultiBackgroundTabs(rawTargets);
  return res.json({
    success: true,
    tasks,
    allTasks: session.browser.getBackgroundTasks(),
    activeCount: session.browser.getActiveBackgroundCount(),
  });
});

app.post('/api/browser/background-tabs/clear', (req, res) => {
  const session = getSession(req, res);
  const tasks = session.browser.clearFinishedBackgroundTabs();
  return res.json({
    success: true,
    tasks,
    activeCount: session.browser.getActiveBackgroundCount(),
  });
});

app.post('/api/browser/background-tabs/:id/action', async (req, res) => {
  const session = getSession(req, res);
  const rawAction = String(req.body?.action || '');
  const action =
    rawAction === 'pause' || rawAction === 'stop' || rawAction === 'focus' || rawAction === 'dismiss'
      ? rawAction
      : null;
  if (!action) {
    return res.status(400).json({ error: 'Ação inválida (use pause, stop, focus ou dismiss).' });
  }
  const result = await session.browser.controlBackgroundTab(req.params.id, action);
  return res.json({
    ...result,
    activeCount: session.browser.getActiveBackgroundCount(),
  });
});

// ==================== MORPH PRO HUB & BROWSER ECOSYSTEM ====================

function extractBridgeToken(req: express.Request): string {
  const xToken = typeof req.headers['x-bridge-token'] === 'string' ? req.headers['x-bridge-token'].trim() : '';
  if (xToken) return xToken;
  const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const qToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  return qToken;
}

app.get('/api/pro/state', (req, res) => {
  const session = getSession(req, res);
  const state = loadProState(session.id);
  return res.json(toPublicProState(state));
});

app.post('/api/pro/google-identity', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const rawEmail = body.email !== undefined ? body.email : body.savedEmail;
  const updated = updateGoogleIdentityPrefs(session.id, {
    email: rawEmail !== undefined ? String(rawEmail) : undefined,
    autoSignInWithGoogle: body.autoSignInWithGoogle !== undefined ? Boolean(body.autoSignInWithGoogle) : undefined,
    confirmNewAccountSignup: body.confirmNewAccountSignup !== undefined ? Boolean(body.confirmNewAccountSignup) : undefined,
    socialDirectSend: body.socialDirectSend !== undefined ? Boolean(body.socialDirectSend) : undefined,
  });
  return res.json({ success: true, googleIdentity: toPublicProState(updated).googleIdentity, proState: toPublicProState(updated) });
});

app.post('/api/pro/connectors', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const updated = updateWorkspaceConnectors(session.id, {
    email: body.email !== undefined ? String(body.email) : undefined,
    drive: body.drive !== undefined ? Boolean(body.drive) : undefined,
    docs: body.docs !== undefined ? Boolean(body.docs) : undefined,
    calendar: body.calendar !== undefined ? Boolean(body.calendar) : undefined,
    gmail: body.gmail !== undefined ? Boolean(body.gmail) : undefined,
    connectedAt: typeof body.connectedAt === 'number' ? body.connectedAt : undefined,
  });
  const pub = toPublicProState(updated);
  return res.json({
    success: true,
    workspaceConnectors: pub.plugins.workspaceConnectors,
    proState: pub,
  });
});

app.get('/api/workspace/connectors/preview', async (req, res) => {
  const session = getSession(req, res);
  const authHeader = req.headers.authorization;
  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  if (!token) {
    return res.status(401).json({ error: 'Sessão Google não autenticada.', requiresAuth: true });
  }
  const service = String(req.query.service || 'all').toLowerCase();
  const docId = typeof req.query.docId === 'string' ? req.query.docId.trim() : '';
  const connectors = loadProState(session.id).plugins.workspaceConnectors;
  try {
    if (service === 'doc_read' && docId) {
      const doc = await readGoogleDoc(token, docId);
      return res.json({ success: true, doc });
    }
    const [driveFiles, docsList, calendarEvents, gmailMessages] = await Promise.all([
      (service === 'all' || service === 'drive') && connectors.drive
        ? listDriveFiles(token, { pageSize: 5 }).catch((e) => {
            if (e instanceof WorkspaceAuthError) throw e;
            return [];
          })
        : Promise.resolve([]),
      (service === 'all' || service === 'docs') && connectors.docs
        ? listGoogleDocs(token, { pageSize: 5 }).catch((e) => {
            if (e instanceof WorkspaceAuthError) throw e;
            return [];
          })
        : Promise.resolve([]),
      (service === 'all' || service === 'calendar') && connectors.calendar
        ? listCalendarEvents(token, { maxResults: 5, daysAhead: 7 }).catch((e) => {
            if (e instanceof WorkspaceAuthError) throw e;
            return [];
          })
        : Promise.resolve([]),
      (service === 'all' || service === 'gmail') && connectors.gmail
        ? listAndReadGmail(token, { maxResults: 4 }).catch((e) => {
            if (e instanceof WorkspaceAuthError) throw e;
            return [];
          })
        : Promise.resolve([]),
    ]);
    return res.json({
      success: true,
      driveFiles,
      docsList,
      calendarEvents,
      gmailMessages,
    });
  } catch (err: any) {
    if (err instanceof WorkspaceAuthError) {
      return res.status(401).json({ error: err.message, requiresAuth: true });
    }
    return res.status(500).json({ error: err?.message || 'Erro ao consultar conectores Google.' });
  }
});

app.post('/api/pro/browser-prefs', (req, res) => {
  const session = getSession(req, res);
  const updated = updateBrowserPrefs(session.id, req.body || {});
  const prefs = updated.browserPrefs;
  session.browser.updateShieldSettings({
    adBlockEnabled: prefs.adBlockEnabled,
    trackerBlockEnabled: prefs.trackerBlockEnabled,
    antiFingerprintEnabled: prefs.antiFingerprintEnabled,
    httpsFirst: prefs.httpsFirst,
    safeBrowsingLevel: prefs.safeBrowsingLevel,
    doNotTrack: prefs.doNotTrack,
    thirdPartyCookies: prefs.thirdPartyCookies,
    jsSecurityMode: prefs.jsSecurityMode,
    javascriptEnabled: prefs.javascriptEnabled,
    blockPopupsAndRedirects: prefs.blockPopupsAndRedirects,
    soundEnabled: prefs.soundEnabled,
    desktopSiteMode: prefs.desktopSiteMode,
    defaultZoomPercent: prefs.defaultZoomPercent,
    simplifiedPageView: prefs.simplifiedPageView,
    showHyperlinksInReader: prefs.showHyperlinksInReader,
    preferredLanguages: prefs.preferredLanguages,
    lightweightSpeedMode: prefs.lightweightSpeedMode,
    sitePermissions: prefs.sitePermissions,
  });
  return res.json({
    success: true,
    browserPrefs: prefs,
    proState: toPublicProState(updated),
    observation: session.browser.getObservation(),
  });
});

app.post('/api/pro/clear-browsing-data', async (req, res) => {
  const session = getSession(req, res);
  const {
    history = true,
    cookies = true,
    cache = true,
    downloads = false,
    closeIncognito = false,
  } = req.body || {};

  let historyCleared = false;
  if (history) {
    clearHistory(session.id);
    historyCleared = true;
  }

  const engineResult = await session.browser.clearBrowsingDataEngine({
    clearCookies: Boolean(cookies),
    clearCache: Boolean(cache),
    clearDownloads: Boolean(downloads),
    closeIncognito: Boolean(closeIncognito),
  });

  return res.json({
    success: true,
    cleared: {
      historyCleared,
      cookiesRemoved: engineResult.cookiesRemoved,
      downloadsRemoved: engineResult.downloadsRemoved,
      incognitoClosed: engineResult.incognitoClosed,
      cacheCleared: Boolean(cache),
    },
    proState: toPublicProState(loadProState(session.id)),
    observation: session.browser.getObservation(),
  });
});

app.post('/api/pro/security-check', (req, res) => {
  const session = getSession(req, res);
  const hardenAll = Boolean(req.body?.hardenAll);

  if (hardenAll) {
    const updated = updateBrowserPrefs(session.id, {
      adBlockEnabled: true,
      trackerBlockEnabled: true,
      antiFingerprintEnabled: true,
      lowMemoryMode: true,
      lightweightSpeedMode: true,
      httpsFirst: true,
      safeBrowsingLevel: 'enhanced',
      doNotTrack: true,
      thirdPartyCookies: 'block',
      secureDnsMode: 'cloudflare',
      jsSecurityMode: true,
      breachAlerts: true,
      lockIncognitoOnExit: true,
      siteIsolationEnabled: true,
      blockPopupsAndRedirects: true,
      autoRevokePermissions: true,
    });
    const prefs = updated.browserPrefs;
    session.browser.updateShieldSettings({
      adBlockEnabled: prefs.adBlockEnabled,
      trackerBlockEnabled: prefs.trackerBlockEnabled,
      antiFingerprintEnabled: prefs.antiFingerprintEnabled,
      httpsFirst: prefs.httpsFirst,
      safeBrowsingLevel: prefs.safeBrowsingLevel,
      doNotTrack: prefs.doNotTrack,
      thirdPartyCookies: prefs.thirdPartyCookies,
      jsSecurityMode: prefs.jsSecurityMode,
      javascriptEnabled: prefs.javascriptEnabled,
      blockPopupsAndRedirects: prefs.blockPopupsAndRedirects,
      soundEnabled: prefs.soundEnabled,
      desktopSiteMode: prefs.desktopSiteMode,
      defaultZoomPercent: prefs.defaultZoomPercent,
      simplifiedPageView: prefs.simplifiedPageView,
      showHyperlinksInReader: prefs.showHyperlinksInReader,
      preferredLanguages: prefs.preferredLanguages,
      lightweightSpeedMode: prefs.lightweightSpeedMode,
    });
  }

  const report = runSecurityAudit(session.id, session.browser.getShieldStatus());
  return res.json({
    success: true,
    report,
    proState: toPublicProState(loadProState(session.id)),
    observation: session.browser.getObservation(),
  });
});

app.get('/api/pro/extensions', (req, res) => {
  const session = getSession(req, res);
  return res.json({ extensions: listExtensions(session.id) });
});

app.post('/api/pro/extensions', (req, res) => {
  const session = getSession(req, res);
  const { name, description, category, permissions } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Nome da extensão é obrigatório.' });
  }
  const safeCat =
    category === 'ai' || category === 'privacy' || category === 'integration'
      ? category
      : 'productivity';
  const item = installCustomExtension(session.id, {
    name,
    description: String(description || ''),
    category: safeCat,
    permissions: Array.isArray(permissions) ? permissions.map(String) : undefined,
  });
  return res.json({ success: true, extension: item, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/extensions/:id/install', (req, res) => {
  const session = getSession(req, res);
  const installed = Boolean(req.body?.installed);
  const ext = toggleInstallExtension(session.id, req.params.id, installed);
  if (!ext) return res.status(404).json({ error: 'Extensão não encontrada.' });
  const state = loadProState(session.id);
  const shield = session.browser.updateShieldSettings({
    adBlockEnabled: state.browserPrefs.adBlockEnabled,
    trackerBlockEnabled: state.browserPrefs.trackerBlockEnabled,
    antiFingerprintEnabled: state.browserPrefs.antiFingerprintEnabled,
  });
  return res.json({
    success: true,
    extension: ext,
    proState: toPublicProState(state),
    shield,
    observation: session.browser.getObservation(),
  });
});

app.post('/api/pro/extensions/:id/toggle', (req, res) => {
  const session = getSession(req, res);
  const enabled = Boolean(req.body?.enabled);
  const ext = toggleExtensionEnabled(session.id, req.params.id, enabled);
  if (!ext) return res.status(404).json({ error: 'Extensão não encontrada.' });
  const state = loadProState(session.id);
  const shield = session.browser.updateShieldSettings({
    adBlockEnabled: state.browserPrefs.adBlockEnabled,
    trackerBlockEnabled: state.browserPrefs.trackerBlockEnabled,
    antiFingerprintEnabled: state.browserPrefs.antiFingerprintEnabled,
  });
  return res.json({
    success: true,
    extension: ext,
    proState: toPublicProState(state),
    shield,
    observation: session.browser.getObservation(),
  });
});

app.post('/api/pro/extensions/:id/permissions', (req, res) => {
  const session = getSession(req, res);
  const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions.map(String) : [];
  const ext = updateExtensionPermissions(session.id, req.params.id, permissions);
  if (!ext) return res.status(404).json({ error: 'Extensão não encontrada.' });
  return res.json({ success: true, extension: ext, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/shortcuts', (req, res) => {
  const session = getSession(req, res);
  const { id, slash, command, title, promptTemplate, description } = req.body || {};
  const cmdSlash = String(slash || command || '').trim();
  if (!cmdSlash || !promptTemplate) {
    return res.status(400).json({ error: 'Atalho (/) e instrução do fluxo são obrigatórios.' });
  }
  const shortcut = upsertShortcut(session.id, {
    id: id ? String(id) : undefined,
    slash: cmdSlash,
    title: String(title || cmdSlash),
    promptTemplate: String(promptTemplate),
    description: description ? String(description) : undefined,
  });
  return res.json({ success: true, shortcut, proState: toPublicProState(loadProState(session.id)) });
});

app.delete('/api/pro/shortcuts/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteShortcut(session.id, req.params.id);
  return res.json({ success: ok, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/site-rules', (req, res) => {
  const session = getSession(req, res);
  const { id, hostPattern, pattern, policy, reason, note } = req.body || {};
  const rawHost = String(hostPattern || pattern || '').trim();
  if (!rawHost) {
    return res.status(400).json({ error: 'Domínio ou padrão é obrigatório.' });
  }
  const verdict = policy === 'block' || policy === 'ask' ? policy : 'allow';
  const rule = upsertSiteRule(session.id, {
    id: id ? String(id) : undefined,
    hostPattern: rawHost,
    policy: verdict,
    reason: reason || note ? String(reason || note) : undefined,
  });
  return res.json({ success: true, rule, proState: toPublicProState(loadProState(session.id)) });
});

app.delete('/api/pro/site-rules/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteSiteRule(session.id, req.params.id);
  return res.json({ success: ok, proState: toPublicProState(loadProState(session.id)) });
});

app.get('/api/pro/bookmarks', (req, res) => {
  const session = getSession(req, res);
  return res.json({ bookmarks: listBookmarks(session.id) });
});

app.post('/api/pro/bookmarks', (req, res) => {
  const session = getSession(req, res);
  const { url, title, folder } = req.body || {};
  if (!url || typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'URL obrigatório para favorito.' });
  }
  const bookmark = addBookmark(session.id, {
    url: String(url),
    title: String(title || url),
    folder: folder ? String(folder) : undefined,
  });
  return res.json({ success: true, bookmark, bookmarks: listBookmarks(session.id) });
});

app.delete('/api/pro/bookmarks/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteBookmark(session.id, req.params.id);
  return res.json({ success: ok, bookmarks: listBookmarks(session.id) });
});

app.get('/api/pro/history', (req, res) => {
  const session = getSession(req, res);
  return res.json({ history: listHistory(session.id) });
});

app.delete('/api/pro/history', (req, res) => {
  const session = getSession(req, res);
  clearHistory(session.id);
  return res.json({ success: true, history: [] });
});

// Android Bridge + Desktop Chrome PC Extension endpoints
app.post('/api/pro/bridge/rotate-token', (req, res) => {
  const session = getSession(req, res);
  const updated = rotateBridgeToken(session.id);
  return res.json({ success: true, proState: toPublicProState(updated) });
});

app.post('/api/pro/bridge/webhook', async (req, res) => {
  const session = getSession(req, res);
  try {
    await updateBridgeOutboundWebhook(session.id, String(req.body?.webhookUrl || ''));
    return res.json({ success: true, proState: toPublicProState(loadProState(session.id)) });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'URL de webhook inválido.' });
  }
});

app.post('/api/pro/bridge/command', async (req, res) => {
  const session = getSession(req, res);
  const { action, target, message, payload, note, title } = req.body || {};
  if (!action || typeof action !== 'string') {
    return res.status(400).json({ error: 'Ação de comando obrigatória.' });
  }
  const actionMap: Record<string, string> = {
    notify: 'toast',
    whatsapp: 'send_whatsapp',
    sms: 'send_sms',
    call: 'call_number',
    custom: 'custom_trigger',
  };
  const normalizedAction = actionMap[action] || action;
  const cmd = await enqueueDeviceCommand(session.id, {
    action: normalizedAction as any,
    target: target ? String(target) : undefined,
    message: message !== undefined ? String(message) : payload ? String(payload) : undefined,
    note: note !== undefined ? String(note) : title ? String(title) : undefined,
  });
  return res.json({ success: true, command: cmd, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/notifications/:id/read', (req, res) => {
  const session = getSession(req, res);
  const ok = markPhoneNotificationRead(session.id, req.params.id);
  return res.json({ success: Boolean(ok), proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/bridge/android/notify', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido ou em falta.' });
  }
  const record = ingestPhoneNotification(targetSessionId, {
    appName: String(req.body?.appName || req.body?.sourceApp || 'Android'),
    title: String(req.body?.title || req.body?.sender || 'Notificação'),
    text: String(req.body?.text ?? req.body?.body ?? ''),
    timestamp: typeof req.body?.timestamp === 'number' ? req.body.timestamp : undefined,
  });
  return res.json({ success: true, notification: record.notification });
});

app.get('/api/bridge/android/commands', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido ou em falta.' });
  }
  return res.json({ commands: getPendingDeviceCommands(targetSessionId) });
});

app.post('/api/bridge/android/ack', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido ou em falta.' });
  }
  const ok = ackDeviceCommand(
    targetSessionId,
    String(req.body?.commandId || ''),
    req.body?.status === 'failed' ? 'failed' : 'acked'
  );
  return res.json({ success: Boolean(ok) });
});

// PC Chrome Companion Extension routes
app.get('/api/pro/chrome-extension.zip', (_req, res) => {
  const zipBuf = buildChromeExtensionZipBuffer();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="morph-chrome-extension.zip"');
  return res.send(zipBuf);
});

app.post('/api/pro/desktop/command', (req, res) => {
  const session = getSession(req, res);
  const { action, targetUrl, url, tabId, chromeTabId, note } = req.body || {};
  if (!action || !['open_tab', 'focus_tab', 'close_tab', 'extract_tabs', 'notify'].includes(String(action))) {
    return res.status(400).json({ error: 'Ação inválida.' });
  }
  const cmd = enqueueDesktopCommand(session.id, {
    action: action as any,
    targetUrl: targetUrl !== undefined ? String(targetUrl) : url ? String(url) : undefined,
    tabId: tabId !== undefined ? Number(tabId) : chromeTabId !== undefined ? Number(chromeTabId) : undefined,
    note: note ? String(note) : undefined,
  });
  return res.json({ success: true, command: cmd, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/bridge/extension/sync', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido.' });
  }
  const tabs = syncDesktopExtensionTabs(
    targetSessionId,
    Array.isArray(req.body?.tabs) ? req.body.tabs : []
  );
  return res.json({ success: true, count: tabs.length });
});

app.get('/api/bridge/extension/commands', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido.' });
  }
  return res.json({ commands: getPendingDesktopCommands(targetSessionId) });
});

app.post('/api/bridge/extension/ack', (req, res) => {
  const token = extractBridgeToken(req);
  const targetSessionId = resolveSessionIdByBridgeToken(token);
  if (!targetSessionId) {
    return res.status(401).json({ error: 'Bridge token inválido.' });
  }
  const ok = ackDesktopCommand(
    targetSessionId,
    String(req.body?.commandId || ''),
    req.body?.status === 'failed' ? 'failed' : 'acked'
  );
  return res.json({ success: Boolean(ok) });
});

// Plugins: Telegram, Custom Webhook, RSS
app.post('/api/pro/plugins/telegram', async (req, res) => {
  const session = getSession(req, res);
  try {
    await updatePluginsConfig(session.id, {
      telegramBotToken: req.body?.botToken !== undefined ? String(req.body.botToken) : undefined,
      telegramDefaultChatId:
        req.body?.chatId !== undefined || req.body?.defaultChatId !== undefined
          ? String(req.body?.chatId ?? req.body?.defaultChatId ?? '')
          : undefined,
    });
    return res.json({ success: true, proState: toPublicProState(loadProState(session.id)) });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Erro ao guardar Telegram.' });
  }
});

app.post('/api/pro/plugins/webhook', async (req, res) => {
  const session = getSession(req, res);
  try {
    const rawWebhookUrl =
      req.body?.webhookUrl !== undefined
        ? req.body.webhookUrl
        : req.body?.url !== undefined
        ? req.body.url
        : undefined;
    await updatePluginsConfig(session.id, {
      customWebhookUrl: rawWebhookUrl !== undefined ? String(rawWebhookUrl) : undefined,
      customWebhookLabel: req.body?.label !== undefined ? String(req.body.label) : undefined,
    });
    return res.json({ success: true, proState: toPublicProState(loadProState(session.id)) });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'URL de webhook inválido.' });
  }
});

app.post('/api/pro/plugins/webhook/test', async (req, res) => {
  const session = getSession(req, res);
  const result = await triggerCustomWebhook(session.id, 'morph_test', {
    timestamp: Date.now(),
    message: 'Teste de integração enviado pelo Morph Browser AI.',
  });
  if (!result.ok) return res.status(400).json({ error: result.error || 'Falha no envio.' });
  return res.json({ success: true, ok: true });
});

app.post('/api/pro/plugins/rss', async (req, res) => {
  const session = getSession(req, res);
  try {
    await updatePluginsConfig(session.id, {
      rssFeeds: Array.isArray(req.body?.feeds) ? req.body.feeds : [],
    });
    return res.json({ success: true, proState: toPublicProState(loadProState(session.id)) });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Feed RSS inválido.' });
  }
});

app.get('/api/pro/plugins/rss/fetch', async (req, res) => {
  const session = getSession(req, res);
  const data = await fetchRssFeeds(session.id);
  return res.json(data);
});

// Memory Notes & Routines
app.post('/api/pro/notes', (req, res) => {
  const session = getSession(req, res);
  const content = String(req.body?.content || '').trim();
  const title = String(req.body?.title || content.slice(0, 48) || 'Nota').trim();
  if (!content) return res.status(400).json({ error: 'Conteúdo da nota obrigatório.' });
  const catRaw = String(req.body?.category || 'nota');
  const cat =
    catRaw === 'preferencia' || catRaw === 'contacto' || catRaw === 'credencial_ref'
      ? catRaw
      : 'nota';
  const note = addMemoryNote(session.id, {
    title,
    content,
    category: cat,
  });
  return res.json({ success: true, note, proState: toPublicProState(loadProState(session.id)) });
});

app.delete('/api/pro/notes/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteMemoryNote(session.id, req.params.id);
  return res.json({ success: ok, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/routines', (req, res) => {
  const session = getSession(req, res);
  const { id, title, name, objective, prompt, intervalMinutes, enabled } = req.body || {};
  const finalTitle = String(title || name || '').trim();
  const finalObjective = String(objective || prompt || '').trim();
  if (!finalTitle || !finalObjective) {
    return res.status(400).json({ error: 'Título e instrução da rotina são obrigatórios.' });
  }
  const routine = upsertRoutine(session.id, {
    id: id ? String(id) : undefined,
    title: finalTitle,
    objective: finalObjective,
    intervalMinutes: Number(intervalMinutes) || 1440,
    enabled: enabled !== undefined ? Boolean(enabled) : true,
  });
  return res.json({ success: true, routine, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/routines/:id/toggle', (req, res) => {
  const session = getSession(req, res);
  const routine = toggleRoutine(session.id, req.params.id, Boolean(req.body?.enabled));
  if (!routine) return res.status(404).json({ error: 'Rotina não encontrada.' });
  return res.json({ success: true, routine, proState: toPublicProState(loadProState(session.id)) });
});

app.post('/api/pro/routines/:id/run', async (req, res) => {
  const session = getSession(req, res);
  const result = await runRoutineNow(session.id, req.params.id, async (sid, routine) => {
    const s = getOrCreateSession(sid);
    await s.agent.runObjective(routine.objective, { mode: 'auto' });
    return s.agent.getState().finalFinishData?.summary?.slice(0, 300) || 'Rotina executada.';
  });
  return res.json({ ...result, proState: toPublicProState(loadProState(session.id)) });
});

app.delete('/api/pro/routines/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteRoutine(session.id, req.params.id);
  return res.json({ success: ok, proState: toPublicProState(loadProState(session.id)) });
});

// Document & URL Reader + QR Generator
app.post('/api/pro/reader', async (req, res) => {
  try {
    const result = await readWebOrDocumentContent({
      url: req.body?.url ? String(req.body.url) : undefined,
      textContent:
        req.body?.textContent !== undefined
          ? String(req.body.textContent)
          : req.body?.rawText !== undefined
          ? String(req.body.rawText)
          : undefined,
      base64Pdf: req.body?.base64Pdf ? String(req.body.base64Pdf) : undefined,
      filename: req.body?.filename ? String(req.body.filename) : undefined,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Não foi possível ler o conteúdo.' });
  }
});

app.get('/api/pro/qr', async (req, res) => {
  try {
    const content = String(req.query?.text || req.query?.content || '');
    const svg = await generateQrCodeSvg(content);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    if (req.query?.download === '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="morph-qr.svg"');
    }
    return res.send(svg);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Falha ao gerar código QR.' });
  }
});

app.post('/api/pro/qr', async (req, res) => {
  try {
    const svg = await generateQrCodeSvg(String(req.body?.content || req.body?.text || ''));
    return res.json({ success: true, svg });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Falha ao gerar código QR.' });
  }
});

// Places & Geolocation endpoints
app.post('/api/places/search', async (req, res) => {
  const { query, maxResults } = req.body;
  if (!query) {
    return res.status(400).json({ error: 'Search query is required' });
  }
  try {
    const result = await PlacesService.searchPlaces(String(query), Number(maxResults) || 10);
    return res.json(result);
  } catch (err: any) {
    if (err instanceof PlacesQuotaError) {
      return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true, message: err.message });
    }
    console.error('Error in /api/places/search:', err);
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/places/details/:placeId', async (req, res) => {
  try {
    const details = await PlacesService.getPlaceDetails(req.params.placeId);
    if (!details) {
      return res.status(404).json({ error: 'Place not found' });
    }
    return res.json(details);
  } catch (err: any) {
    if (err instanceof PlacesQuotaError) {
      return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true, message: err.message });
    }
    console.error('Error in /api/places/details:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Interactive Gemini Search Grounding endpoint
app.post('/api/grounding/search', async (req, res) => {
  const { query } = req.body;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'Query string is required' });
  }
  try {
    const { agent } = getSession(req, res);
    const result = await agent.runSearchGrounding(query);
    return res.json(result);
  } catch (err: any) {
    console.error('Error in /api/grounding/search:', err);
    return res.status(500).json({ error: err.message || 'Falha ao executar Search Grounding.' });
  }
});

// Interactive Gemini Maps Grounding + Google Places endpoint
app.post('/api/grounding/maps', async (req, res) => {
  const { query, userLocation } = req.body;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'Query string is required' });
  }
  const safeLocation =
    userLocation && typeof userLocation.lat === 'number' && typeof userLocation.lng === 'number'
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : undefined;

  try {
    const { agent } = getSession(req, res);
    let quotaExceeded = false;

    const [mapsGrounded, placesData] = await Promise.all([
      agent.runMapsGrounding(query, safeLocation).catch(() => ({ text: '', mapSources: [] })),
      PlacesService.searchPlaces(query, 8).catch((err) => {
        if (err instanceof PlacesQuotaError) {
          quotaExceeded = true;
        }
        return {
          query,
          places: [],
          center: safeLocation || { lat: 38.7223, lng: -9.1393 },
          quotaExceeded,
        };
      }),
    ]);

    return res.json({
      text: mapsGrounded.text,
      mapSources: mapsGrounded.mapSources,
      places: placesData.places,
      center: placesData.center,
      quotaExceeded,
    });
  } catch (err: any) {
    console.error('Error in /api/grounding/maps:', err);
    return res.status(500).json({ error: err.message || 'Falha ao executar Maps Grounding.' });
  }
});

// Maps configuration endpoint (provides configured runtime key without hardcoding)
app.get('/api/maps/config', (_req, res) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '';
  return res.json({ apiKey });
});

// Media Studio: Generate visual graphic (free-tier HTML/SVG + Chromium HD PNG)
app.post('/api/media/generate', async (req, res) => {
  const { prompt, aspectRatio, style, includeDataUri } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Prompt string is required.' });
  }
  try {
    const generated = await generateVisualGraphic({
      prompt: prompt.trim(),
      aspectRatio: typeof aspectRatio === 'string' ? aspectRatio : undefined,
      style: typeof style === 'string' ? style : undefined,
      includeDataUri: Boolean(includeDataUri),
    });
    return res.json(generated);
  } catch (err: any) {
    console.error('[server] Error generating media:', err);
    return res.status(500).json({ error: err?.message || 'Falha ao gerar imagem.' });
  }
});

// Media Studio: Serve generated PNG or SVG
app.get('/api/media/generated/:id', (req, res) => {
  const record = getGeneratedMedia(req.params.id);
  if (!record) {
    return res.status(404).json({ error: 'Imagem não encontrada ou expirada.' });
  }
  const wantsSvg = req.query.format === 'svg' && Boolean(record.svgSource);
  const wantsDownload = req.query.download === '1';
  const safeBase = record.title.replace(/[^a-z0-9_-]/gi, '_').slice(0, 48) || 'morph_arte';

  if (wantsSvg && record.svgSource) {
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    if (wantsDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.svg"`);
    }
    return res.send(record.svgSource);
  }

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  if (wantsDownload) {
    res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.png"`);
  }
  return res.send(record.pngBuffer);
});

// Safe Public Media Proxy Download
app.get('/api/media/download', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim() : 'media_morph';
  if (!rawUrl || !isSafePublicMediaUrl(rawUrl)) {
    return res.status(400).json({ error: 'URL de média inválido ou não permitido.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await fetch(rawUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: `Origem devolveu HTTP ${upstream.status}` });
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const contentLen = Number(upstream.headers.get('content-length') || '0');
    if (contentLen > 60 * 1024 * 1024) {
      return res.status(413).json({ error: 'Ficheiro demasiado grande para transferência direta (>60MB).' });
    }
    const ext = contentType.includes('mp4')
      ? 'mp4'
      : contentType.includes('webm')
      ? 'webm'
      : contentType.includes('mpeg') || contentType.includes('mp3')
      ? 'mp3'
      : contentType.includes('png')
      ? 'png'
      : contentType.includes('jpeg') || contentType.includes('jpg')
      ? 'jpg'
      : 'bin';
    const safeName = rawTitle.replace(/[^a-z0-9_-]/gi, '_').slice(0, 48) || 'media_morph';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.${ext}"`);
    const arrayBuf = await upstream.arrayBuffer();
    return res.send(Buffer.from(arrayBuf));
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'Falha ao descarregar ficheiro de média.' });
  } finally {
    clearTimeout(timeout);
  }
});

// ==================== OBSIDIAN VAULT & LONG-TERM SCHEDULER ====================

app.get('/api/vault/notes', (req, res) => {
  const session = getSession(req, res);
  const query = typeof req.query.query === 'string' ? req.query.query : undefined;
  const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
  const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
  return res.json({ notes: listVaultNotes(session.id, { query, folder, tag }) });
});

app.post('/api/vault/notes', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const note = upsertVaultNote(session.id, {
    id: typeof body.id === 'string' ? body.id : undefined,
    title: typeof body.title === 'string' ? body.title : 'Nota Sem Título',
    folder: typeof body.folder === 'string' ? body.folder : 'Notas',
    content: typeof body.content === 'string' ? body.content : '',
    pinned: body.pinned !== undefined ? Boolean(body.pinned) : undefined,
    source: body.source,
    tags: Array.isArray(body.tags) ? body.tags : undefined,
    links: Array.isArray(body.links) ? body.links : undefined,
    createdAtMs: typeof body.createdAtMs === 'number' ? body.createdAtMs : undefined,
    updatedAtMs: typeof body.updatedAtMs === 'number' ? body.updatedAtMs : undefined,
  });
  return res.json({ success: true, note, notes: listVaultNotes(session.id) });
});

app.delete('/api/vault/notes/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteVaultNote(session.id, req.params.id);
  return res.json({ success: ok, notes: listVaultNotes(session.id) });
});

app.post('/api/vault/notes/sync-from-cloud', (req, res) => {
  const session = getSession(req, res);
  const notes = Array.isArray(req.body?.notes) ? req.body.notes : [];
  const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
  const merged = syncCloudVaultToServer(session.id, notes, tasks);
  return res.json({ success: true, ...merged });
});

app.get('/api/vault/tasks', (req, res) => {
  const session = getSession(req, res);
  return res.json({ tasks: listVaultTasks(session.id) });
});

app.post('/api/vault/tasks', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const task = upsertVaultTask(session.id, {
    id: typeof body.id === 'string' ? body.id : undefined,
    title: typeof body.title === 'string' ? body.title : 'Nova tarefa',
    completed: body.completed !== undefined ? Boolean(body.completed) : undefined,
    priority: body.priority,
    noteId: typeof body.noteId === 'string' ? body.noteId : undefined,
    dueAt: typeof body.dueAt === 'number' ? body.dueAt : undefined,
    scheduledJobId: typeof body.scheduledJobId === 'string' ? body.scheduledJobId : undefined,
    tags: Array.isArray(body.tags) ? body.tags : undefined,
    createdAtMs: typeof body.createdAtMs === 'number' ? body.createdAtMs : undefined,
    updatedAtMs: typeof body.updatedAtMs === 'number' ? body.updatedAtMs : undefined,
  });
  return res.json({ success: true, task, tasks: listVaultTasks(session.id) });
});

app.delete('/api/vault/tasks/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteVaultTask(session.id, req.params.id);
  return res.json({ success: ok, tasks: listVaultTasks(session.id) });
});

app.get('/api/scheduler/tasks', (req, res) => {
  const session = getSession(req, res);
  return res.json({ tasks: listScheduledTasks(session.id) });
});

app.post('/api/scheduler/tasks', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const objective = String(body.objective || body.title || '').trim();
  if (!objective) {
    return res.status(400).json({ error: 'Objetivo da tarefa agendada é obrigatório.' });
  }
  const task = createScheduledTask(session.id, {
    id: typeof body.id === 'string' ? body.id : undefined,
    title: String(body.title || objective).slice(0, 180),
    objective,
    mode: body.mode === 'recurring' ? 'recurring' : 'once',
    runAtMs: typeof body.runAtMs === 'number' ? body.runAtMs : undefined,
    delayDays: typeof body.delayDays === 'number' ? body.delayDays : undefined,
    delayHours: typeof body.delayHours === 'number' ? body.delayHours : undefined,
    intervalMinutes: typeof body.intervalMinutes === 'number' ? body.intervalMinutes : undefined,
    saveToVault: body.saveToVault !== false,
  });
  return res.json({ success: true, task, tasks: listScheduledTasks(session.id) });
});

app.patch('/api/scheduler/tasks/:id', (req, res) => {
  const session = getSession(req, res);
  const body = req.body || {};
  const updated = updateScheduledTask(session.id, req.params.id, {
    title: typeof body.title === 'string' ? body.title : undefined,
    objective: typeof body.objective === 'string' ? body.objective : undefined,
    mode: body.mode === 'recurring' || body.mode === 'once' ? body.mode : undefined,
    runAtMs: typeof body.runAtMs === 'number' ? body.runAtMs : undefined,
    intervalMinutes: typeof body.intervalMinutes === 'number' ? body.intervalMinutes : undefined,
    status: body.status,
    saveToVault: body.saveToVault !== undefined ? Boolean(body.saveToVault) : undefined,
  });
  if (!updated) {
    return res.status(404).json({ error: 'Tarefa agendada não encontrada.' });
  }
  return res.json({ success: true, task: updated, tasks: listScheduledTasks(session.id) });
});

app.delete('/api/scheduler/tasks/:id', (req, res) => {
  const session = getSession(req, res);
  const ok = deleteScheduledTask(session.id, req.params.id);
  return res.json({ success: ok, tasks: listScheduledTasks(session.id) });
});

app.post('/api/scheduler/tasks/sync-from-cloud', (req, res) => {
  const session = getSession(req, res);
  const cloudTasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
  const merged = syncCloudScheduledTasksToServer(session.id, cloudTasks);
  return res.json({ success: true, tasks: merged });
});

app.post('/api/scheduler/tasks/:id/run', async (req, res) => {
  const session = getSession(req, res);
  try {
    const result = await runScheduledTaskNow(session.id, req.params.id, async (sid, task) => {
      const s = getOrCreateSession(sid);
      await s.agent.runObjective(task.objective, { mode: 'auto' });
      const st = s.agent.getState();
      return String(st.finalFinishData?.summary || 'Execução concluída no servidor.').slice(0, 12000);
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Falha ao executar tarefa agendada.', ...result });
    }
    session.browser.emitBackgroundEvent({
      type: 'scheduled_task_update',
      data: { taskId: req.params.id, status: result.task?.status || 'completed' },
    });
    if (result.note) {
      session.browser.emitBackgroundEvent({
        type: 'vault_updated',
        data: { action: 'note_saved', itemId: result.note.id },
      });
    }
    return res.json({
      success: true,
      ...result,
      tasks: listScheduledTasks(session.id),
      jobs: listServerJobs(session.id),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Erro ao executar tarefa agendada.' });
  }
});

// ==================== CODE STUDIO & MULTI-LANGUAGE SANDBOX ====================

const STUDIO_MODELS_DIR = path.resolve(process.cwd(), 'server/game-assets/models');

app.options('/studio-models/:filename', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  return res.status(204).end();
});

app.get('/studio-models/:filename', (req, res) => {
  const safeName = path.basename(String(req.params.filename || '')).trim();
  if (!/^[a-zA-Z0-9_-]+\.glb$/i.test(safeName)) {
    return res.status(400).json({ error: 'Modelo GLB inválido.' });
  }
  const fullPath = path.resolve(STUDIO_MODELS_DIR, safeName);
  if (!fullPath.startsWith(STUDIO_MODELS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Modelo 3D não encontrado.' });
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Type', 'model/gltf-binary');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(fullPath);
});

const PUBLIC_WORKSHOP_DIR = path.resolve(process.cwd(), 'public/assets/workshop');
const PUBLIC_AISTUDIO_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');
const registerCorsAssetRoute = (routePrefix: string, baseDir: string) => {
  app.options(`${routePrefix}/:filename`, (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.status(204).end();
  });
  app.get(`${routePrefix}/:filename`, (req, res) => {
    const safeName = path.basename(String(req.params.filename || '')).trim();
    if (!/^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i.test(safeName)) {
      return res.status(400).json({ error: 'Imagem inválida.' });
    }
    const fullPath = path.resolve(baseDir, safeName);
    if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Imagem não encontrada.' });
    }
    const ext = path.extname(safeName).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(fullPath);
  });
};
registerCorsAssetRoute('/assets/workshop', PUBLIC_WORKSHOP_DIR);
registerCorsAssetRoute('/assets/aistudio', PUBLIC_AISTUDIO_DIR);

app.get('/api/studio/capabilities', async (_req, res) => {
  try {
    const capabilities = await getStudioCapabilities();
    return res.json(capabilities);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Erro ao verificar runtimes.' });
  }
});

app.get('/api/studio/templates', (_req, res) => {
  return res.json({ templates: getStudioTemplates() });
});

app.get('/api/studio/engine-modules', (req, res) => {
  const includeCode = String(req.query?.includeCode || '') === '1';
  const catalog = getGame3DEngineCatalog();
  if (!includeCode) {
    return res.json({ modules: catalog });
  }
  const files = getGame3DEngineFiles();
  return res.json({
    modules: catalog.map((m) => ({
      ...m,
      code: files[m.filePath] || '',
    })),
  });
});

app.post('/api/studio/run', async (req, res) => {
  getSession(req, res);
  const runtimeRaw = req.body?.runtime;
  if (!isValidStudioRuntime(runtimeRaw)) {
    return res.status(400).json({ error: 'Runtime inválido para execução no Estúdio.' });
  }
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const files = sanitizeFilesPayload(req.body?.files);
  const entryFile = normalizeServerFilePath(req.body?.entryFile || '') || undefined;
  const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : undefined;
  if (!code.trim() && (!files || Object.keys(files).length === 0)) {
    return res.status(400).json({ error: 'Código vazio.' });
  }
  try {
    const result = await runCodeInSandbox({
      runtime: runtimeRaw,
      code,
      files,
      entryFile,
      stdin,
      assetBase: resolvePublicOrigin(req),
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao executar código.' });
  }
});

app.post('/api/studio/compile-preview', async (req, res) => {
  getSession(req, res);
  const runtimeRaw = req.body?.runtime;
  const runtime = isValidStudioRuntime(runtimeRaw) ? runtimeRaw : 'web';
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const files = sanitizeFilesPayload(req.body?.files);
  const entryFile = normalizeServerFilePath(req.body?.entryFile || '') || undefined;
  try {
    const compiled = await compilePreviewHtml(code, runtime, {
      injectTelemetryBridge: true,
      files,
      entryFile,
      assetBase: resolvePublicOrigin(req),
    });
    return res.json(compiled);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao compilar preview.' });
  }
});

app.post('/api/studio/export-html', async (req, res) => {
  getSession(req, res);
  const runtimeRaw = req.body?.runtime;
  const runtime = isValidStudioRuntime(runtimeRaw) ? runtimeRaw : 'web';
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const files = sanitizeFilesPayload(req.body?.files);
  const entryFile = normalizeServerFilePath(req.body?.entryFile || '') || undefined;
  try {
    const compiled = await compilePreviewHtml(code, runtime, {
      injectTelemetryBridge: false,
      files,
      entryFile,
      assetBase: resolvePublicOrigin(req),
    });
    if (compiled.compileError) {
      return res.status(400).json({ error: compiled.compileError });
    }
    return res.json({ html: compiled.html });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao gerar HTML autónomo.' });
  }
});

// Studio App Publishing & Real-Time Analytics
app.post('/api/studio/publish', async (req, res) => {
  const session = getSession(req, res);
  const runtimeRaw = req.body?.runtime;
  const runtime = isValidStudioRuntime(runtimeRaw) ? runtimeRaw : 'web';
  if (runtime !== 'web' && runtime !== 'game2d' && runtime !== 'game3d') {
    return res.status(400).json({ error: 'Apenas aplicações Web, 2D ou 3D podem ser publicadas como site.' });
  }
  const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Aplicação Web';
  const requestedSlug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : undefined;
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const files = sanitizeFilesPayload(req.body?.files) || {};
  const entryFile = normalizeServerFilePath(req.body?.entryFile || '') || undefined;
  if (!code.trim() && Object.keys(files).length === 0) {
    return res.status(400).json({ error: 'Projeto vazio — cria ou carrega código antes de publicar.' });
  }
  try {
    const compiled = await compilePreviewHtml(code, runtime, {
      injectTelemetryBridge: false,
      files,
      entryFile,
      assetBase: resolvePublicOrigin(req),
    });
    if (compiled.compileError) {
      return res.status(400).json({ error: `Corrige o erro de compilação antes de publicar: ${compiled.compileError}` });
    }
    const result = publishStudioApp({
      ownerSessionId: session.id,
      projectId: projectId || `proj_${Date.now()}`,
      title,
      runtime,
      requestedSlug,
      compiledHtml: compiled.html,
      files,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const origin = resolvePublicOrigin(req);
    const relativeUrl = `/p/${result.app.slug}`;
    return res.json({
      ok: true,
      app: result.app,
      relativeUrl,
      publicUrl: `${origin}${relativeUrl}`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Falha ao publicar aplicação.' });
  }
});

app.get('/api/studio/published', (req, res) => {
  const session = getSession(req, res);
  const origin = resolvePublicOrigin(req);
  const apps = listPublishedAppsForSession(session.id).map((app) => ({
    ...app,
    relativeUrl: `/p/${app.slug}`,
    publicUrl: `${origin}/p/${app.slug}`,
  }));
  return res.json({ apps });
});

app.get('/api/studio/published/:slug', (req, res) => {
  const session = getSession(req, res);
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const out = getPublishedAppAnalytics(slug, session.id);
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  const origin = resolvePublicOrigin(req);
  return res.json({
    ok: true,
    app: out.app,
    stats: out.stats,
    relativeUrl: `/p/${out.app.slug}`,
    publicUrl: `${origin}/p/${out.app.slug}`,
  });
});

app.delete('/api/studio/published/:slug', (req, res) => {
  const session = getSession(req, res);
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const out = unpublishStudioApp(slug, session.id);
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({ ok: true });
});

app.post('/api/studio/analytics/event', (req, res) => {
  const result = recordAnalyticsEvent(req.body);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(204).end();
});

app.get('/api/studio/analytics/:slug', (req, res) => {
  const session = getSession(req, res);
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const out = getPublishedAppAnalytics(slug, session.id);
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({ ok: true, app: out.app, stats: out.stats });
});

// Session-scoped persistent backend data store for Studio apps across edits and reloads
app.get('/api/studio/data/:projectId', (req, res) => {
  const session = getSession(req, res);
  const out = readStudioProjectData(String(req.params.projectId || ''), session.id);
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({
    ok: true,
    projectId: out.projectId,
    updatedAt: out.updatedAt,
    storage: out.storage,
  });
});

app.put('/api/studio/data/:projectId', (req, res) => {
  const session = getSession(req, res);
  const out = writeStudioProjectData({
    projectId: String(req.params.projectId || ''),
    ownerSessionId: session.id,
    storage: req.body?.storage,
    explicitClear: Boolean(req.body?.explicitClear),
    removedKeys: req.body?.removedKeys,
  });
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({
    ok: true,
    projectId: out.projectId,
    updatedAt: out.updatedAt,
    storage: out.storage,
  });
});

app.delete('/api/studio/data/:projectId', (req, res) => {
  const session = getSession(req, res);
  const out = deleteStudioProjectData(String(req.params.projectId || ''), session.id);
  if (!out.ok) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({ ok: true });
});

// Public live hosting for published Studio apps (with SPA deep-link fallback)
const servePublishedApp = (req: express.Request, res: express.Response) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!isValidPublishedSlug(slug)) {
    return res.status(404).type('text/plain; charset=utf-8').send('Aplicação não encontrada.');
  }
  const meta = readPublishedAppMeta(slug);
  const html = readPublishedAppHtml(slug);
  if (!meta || !html) {
    return res.status(404).type('text/plain; charset=utf-8').send('Aplicação publicada não encontrada ou foi removida.');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-cache');
  return res.send(html);
};
app.get('/p/:slug', servePublishedApp);
app.get('/p/:slug/*', servePublishedApp);

app.post('/api/studio/agent', async (req, res) => {
  getSession(req, res);
  const prompt = String(req.body?.prompt || '').trim();
  const preferredRuntime = req.body?.runtime === 'auto' || !req.body?.runtime
    ? 'auto'
    : isValidStudioRuntime(req.body.runtime)
      ? req.body.runtime
      : 'auto';
  const existingCode = typeof req.body?.existingCode === 'string' ? req.body.existingCode : undefined;
  const existingFiles = sanitizeFilesPayload(req.body?.existingFiles);
  const existingEntryFile = normalizeServerFilePath(req.body?.existingEntryFile || '') || undefined;
  const existingRuntime = isValidStudioRuntime(req.body?.existingRuntime)
    ? req.body.existingRuntime
    : undefined;
  const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : undefined;
  const selectedElement = sanitizeSelectedElementPayload(req.body?.selectedElement);
  const protectedFeatures = Array.isArray(req.body?.protectedFeatures)
    ? req.body.protectedFeatures.slice(0, 60)
    : undefined;

  let sketch;
  try {
    sketch = sanitizeSketchPayload(req.body?.sketch);
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({ error: err?.message || 'Esboço inválido.' });
  }

  if (!prompt && !sketch) {
    return res.status(400).json({ error: 'Descreve o programa, app ou jogo a criar ou envia um esboço.' });
  }
  try {
    const result = await generateAndValidateStudioProject({
      prompt,
      preferredRuntime,
      existingCode,
      existingFiles,
      existingEntryFile,
      existingRuntime,
      stdin,
      sketch,
      selectedElement,
      protectedFeatures,
    });
    return res.json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    console.info(`[StudioAgent] Status ${status}: ${err?.message || 'Erro ao gerar projeto no Estúdio.'}`);
    return res.status(status).json({ error: err?.message || 'Erro ao gerar projeto no Estúdio.' });
  }
});

app.post('/api/studio/agent/stream', async (req, res) => {
  const session = getSession(req, res);
  const prompt = String(req.body?.prompt || '').trim();
  const preferredRuntime = req.body?.runtime === 'auto' || !req.body?.runtime
    ? 'auto'
    : isValidStudioRuntime(req.body.runtime)
      ? req.body.runtime
      : 'auto';
  const existingCode = typeof req.body?.existingCode === 'string' ? req.body.existingCode : undefined;
  const existingFiles = sanitizeFilesPayload(req.body?.existingFiles);
  const existingEntryFile = normalizeServerFilePath(req.body?.existingEntryFile || '') || undefined;
  const existingRuntime = isValidStudioRuntime(req.body?.existingRuntime)
    ? req.body.existingRuntime
    : undefined;
  const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : undefined;
  const selectedElement = sanitizeSelectedElementPayload(req.body?.selectedElement);
  const protectedFeatures = Array.isArray(req.body?.protectedFeatures)
    ? req.body.protectedFeatures.slice(0, 60)
    : undefined;

  let sketch;
  try {
    sketch = sanitizeSketchPayload(req.body?.sketch);
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({ error: err?.message || 'Esboço inválido.' });
  }

  if (!prompt && !sketch) {
    return res.status(400).json({ error: 'Descreve o programa, app, UI ou jogo a criar ou envia um esboço.' });
  }

  req.setTimeout(0);
  res.setTimeout(0);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const job = studioJobStore.createJob({
    sessionId: session.id,
    prompt: prompt || 'Esboço no Estúdio',
  });

  let clientClosed = false;
  const writeSse = (event: string, data: any) => {
    if (clientClosed || res.writableEnded) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      clientClosed = true;
    }
  };

  const keepAlive = setInterval(() => {
    if (!clientClosed && !res.writableEnded) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clientClosed = true;
      }
    }
  }, 5000);

  const unsubscribe = studioJobStore.subscribe(job.id, (ev) => {
    if (ev.type === 'progress') {
      writeSse('progress', ev.ev);
    } else if (ev.type === 'completed') {
      writeSse('result', ev.result);
      clearInterval(keepAlive);
      if (!clientClosed && !res.writableEnded) res.end();
    } else if (ev.type === 'error') {
      writeSse('error', { status: ev.statusCode, error: ev.error });
      clearInterval(keepAlive);
      if (!clientClosed && !res.writableEnded) res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      clientClosed = true;
    }
    clearInterval(keepAlive);
    unsubscribe();
  });

  // Immediately emit jobId so mobile/proxy clients can always recover the build if SSE drops
  writeSse('job', { jobId: job.id });

  // Run generation independently of the HTTP socket lifetime
  void (async () => {
    try {
      const result = await generateAndValidateStudioProject({
        prompt,
        preferredRuntime,
        existingCode,
        existingFiles,
        existingEntryFile,
        existingRuntime,
        stdin,
        sketch,
        selectedElement,
        protectedFeatures,
        onProgress: (ev) => {
          studioJobStore.updateProgress(job.id, ev);
        },
      });
      studioJobStore.completeJob(job.id, result);
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      const message = err?.message || 'Erro ao gerar projeto no Estúdio.';
      console.info(`[StudioAgentStream] Job ${job.id} failed (${status}): ${message}`);
      studioJobStore.failJob(job.id, message, status);
    }
  })();
});

app.get('/api/studio/jobs/:jobId', (req, res) => {
  const session = getSession(req, res);
  const jobId = String(req.params.jobId || '').trim();
  if (!jobId) {
    return res.status(400).json({ error: 'ID de tarefa inválido.' });
  }
  const lookup = studioJobStore.getSnapshotForSession(jobId, session.id);
  if (!lookup.ok) {
    return res.status(lookup.status).json({
      error: lookup.status === 403 ? 'Sem permissão para aceder a esta tarefa.' : 'Tarefa não encontrada ou expirada.',
    });
  }
  return res.json(lookup.job);
});

app.post('/api/studio/fix', async (req, res) => {
  getSession(req, res);
  const runtimeRaw = req.body?.runtime;
  const runtime = isValidStudioRuntime(runtimeRaw) ? runtimeRaw : 'web';
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const files = sanitizeFilesPayload(req.body?.files);
  const entryFile = normalizeServerFilePath(req.body?.entryFile || '') || undefined;
  const errorTrace = String(req.body?.errorTrace || '').trim();
  const originalPrompt = typeof req.body?.originalPrompt === 'string' ? req.body.originalPrompt : undefined;
  const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : undefined;

  if (!code.trim() && (!files || Object.keys(files).length === 0)) {
    return res.status(400).json({ error: 'Código vazio.' });
  }
  try {
    const result = await repairStudioProjectError({
      runtime,
      code,
      files,
      entryFile,
      errorTrace,
      originalPrompt,
      stdin,
    });
    return res.json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    console.info(`[StudioFix] Status ${status}: ${err?.message || 'Erro ao reparar código.'}`);
    return res.status(status).json({ error: err?.message || 'Erro ao reparar código.' });
  }
});

app.post('/api/studio/app-ai', async (req, res) => {
  getSession(req, res);
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt : undefined;
  const history = Array.isArray(req.body?.history)
    ? req.body.history
        .filter((h: any) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .slice(-10)
        .map((h: any) => ({ role: h.role as 'user' | 'assistant', content: String(h.content).slice(0, 2000) }))
    : undefined;
  if (!prompt) {
    return res.status(400).json({ error: 'Mensagem vazia para a IA.' });
  }
  try {
    const result = await runStudioPreviewAiQuery({ prompt, systemPrompt, history });
    return res.json(result);
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao consultar IA da aplicação.' });
  }
});

// Morph AI Ecosystem routes (additive — autonomous browsing engine remains untouched)
app.post('/api/ecosystem/agent/run', async (req, res) => {
  getSession(req, res);
  try {
    const result = await runEcosystemAgent({
      agentId: typeof req.body?.agentId === 'string' ? req.body.agentId : '',
      customAgent: req.body?.customAgent && typeof req.body.customAgent === 'object' ? req.body.customAgent : undefined,
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
      fields: req.body?.fields && typeof req.body.fields === 'object' ? req.body.fields : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
      projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : undefined,
    });
    return res.json({ result });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao executar agente especializado.' });
  }
});

app.post('/api/ecosystem/tool/run', async (req, res) => {
  getSession(req, res);
  try {
    const result = await runEcosystemTool({
      toolId: typeof req.body?.toolId === 'string' ? req.body.toolId : '',
      fields: req.body?.fields && typeof req.body.fields === 'object' ? req.body.fields : {},
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
      projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : undefined,
    });
    return res.json({ result });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao executar ferramenta.' });
  }
});

app.post('/api/ecosystem/workflow/step', async (req, res) => {
  getSession(req, res);
  try {
    const result = await runEcosystemWorkflowStep({
      stepTitle: typeof req.body?.stepTitle === 'string' ? req.body.stepTitle : '',
      stepKind:
        req.body?.stepKind === 'agent' || req.body?.stepKind === 'browser' ? req.body.stepKind : 'tool',
      targetId: typeof req.body?.targetId === 'string' ? req.body.targetId : '',
      chainedPrompt: typeof req.body?.chainedPrompt === 'string' ? req.body.chainedPrompt : '',
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
    });
    return res.json({ result });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao executar etapa do workflow.' });
  }
});

app.post('/api/ecosystem/report/generate', async (req, res) => {
  getSession(req, res);
  try {
    const report = await generateEcosystemReport({
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      objective: typeof req.body?.objective === 'string' ? req.body.objective : '',
      contextText: typeof req.body?.contextText === 'string' ? req.body.contextText : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
      projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : undefined,
    });
    return res.json({ report });
  } catch (err: any) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return res.status(status).json({ error: err?.message || 'Erro ao gerar relatório.' });
  }
});

// Morph Super AI Platform / AI Hub routes (additive — autonomous browsing engine untouched)
app.post('/api/hub/plan', async (req, res) => {
  getSession(req, res);
  try {
    const plan = await createHubPlan({
      objective: typeof req.body?.objective === 'string' ? req.body.objective : '',
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
    });
    return res.json({ plan });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao criar plano no AI Hub.' });
  }
});

app.post('/api/hub/execute-step', async (req, res) => {
  getSession(req, res);
  try {
    const result = await executeHubStep({
      objective: typeof req.body?.objective === 'string' ? req.body.objective : '',
      stepTitle: typeof req.body?.stepTitle === 'string' ? req.body.stepTitle : '',
      departmentId: typeof req.body?.departmentId === 'string' ? req.body.departmentId : 'agents',
      instruction: typeof req.body?.instruction === 'string' ? req.body.instruction : '',
      previousContext: typeof req.body?.previousContext === 'string' ? req.body.previousContext : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
    });
    return res.json({ result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao executar etapa do plano.' });
  }
});

app.post('/api/hub/department/run', async (req, res) => {
  getSession(req, res);
  try {
    const result = await runDepartmentTask({
      departmentId: typeof req.body?.departmentId === 'string' ? req.body.departmentId : '',
      modeId: typeof req.body?.modeId === 'string' ? req.body.modeId : undefined,
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
      fields: req.body?.fields && typeof req.body.fields === 'object' ? req.body.fields : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
      projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : undefined,
    });
    return res.json({ result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao executar tarefa do departamento.' });
  }
});

app.post('/api/hub/vision', async (req, res) => {
  getSession(req, res);
  try {
    const result = await analyzeVisionImage({
      imageBase64: typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '',
      mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg',
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
      mode: req.body?.mode === 'ocr' || req.body?.mode === 'chart' || req.body?.mode === 'ui_screenshot' ? req.body.mode : 'analyze',
    });
    return res.json({ result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao analisar imagem.' });
  }
});

app.post('/api/hub/translate', async (req, res) => {
  getSession(req, res);
  try {
    const translation = await translateTextWithAi({
      text: typeof req.body?.text === 'string' ? req.body.text : '',
      sourceLang: typeof req.body?.sourceLang === 'string' ? req.body.sourceLang : 'Auto-detetar',
      targetLang: typeof req.body?.targetLang === 'string' ? req.body.targetLang : 'English',
      tone: typeof req.body?.tone === 'string' ? req.body.tone : undefined,
      context: typeof req.body?.context === 'string' ? req.body.context : undefined,
    });
    return res.json(translation);
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao traduzir texto.' });
  }
});

app.post('/api/hub/meeting/summarize', async (req, res) => {
  getSession(req, res);
  try {
    const summary = await summarizeMeetingTranscript({
      title: typeof req.body?.title === 'string' ? req.body.title : 'Reunião',
      participants: typeof req.body?.participants === 'string' ? req.body.participants : undefined,
      transcript: typeof req.body?.transcript === 'string' ? req.body.transcript : '',
      consentConfirmed: Boolean(req.body?.consentConfirmed),
    });
    return res.json(summary);
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao resumir reunião.' });
  }
});

app.post('/api/hub/data/analyze', async (req, res) => {
  getSession(req, res);
  try {
    const analysis = await analyzeTabularData({
      datasetName: typeof req.body?.datasetName === 'string' ? req.body.datasetName : 'Dados',
      rowCount: Number(req.body?.rowCount) || 0,
      columnStats: Array.isArray(req.body?.columnStats) ? req.body.columnStats : [],
      sampleRows: Array.isArray(req.body?.sampleRows) ? req.body.sampleRows : [],
      question: typeof req.body?.question === 'string' ? req.body.question : undefined,
    });
    return res.json(analysis);
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({ error: err?.message || 'Erro ao analisar dados.' });
  }
});

app.get('/api/hub/media/capabilities', (req, res) => {
  getSession(req, res);
  return res.json(getMediaCapabilities());
});

app.post('/api/hub/creator/image', async (req, res) => {
  getSession(req, res);
  try {
    const result = await generateCreatorImage({
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
      aspectRatio: typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '1:1',
      highQuality: Boolean(req.body?.highQuality),
      referenceImageBase64: typeof req.body?.referenceImageBase64 === 'string' ? req.body.referenceImageBase64 : undefined,
      referenceMimeType: typeof req.body?.referenceMimeType === 'string' ? req.body.referenceMimeType : undefined,
    });
    return res.json({ available: true, ...result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json(err?.payload || { available: false, error: err?.message || 'Erro ao gerar imagem.' });
  }
});

app.post('/api/hub/creator/video', async (req, res) => {
  getSession(req, res);
  try {
    const result = await generateCreatorVideo({
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
      aspectRatio: typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '16:9',
    });
    return res.json({ available: true, ...result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json(err?.payload || { available: false, error: err?.message || 'Erro ao gerar vídeo.' });
  }
});

app.post('/api/hub/creator/music', async (req, res) => {
  getSession(req, res);
  try {
    const result = await generateCreatorMusic({
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt : '',
    });
    return res.json({ available: true, ...result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json(err?.payload || { available: false, error: err?.message || 'Erro ao gerar música.' });
  }
});

app.post('/api/hub/creator/tts', async (req, res) => {
  getSession(req, res);
  try {
    const result = await generateCreatorTts({
      text: typeof req.body?.text === 'string' ? req.body.text : '',
      voice: typeof req.body?.voice === 'string' ? req.body.voice : undefined,
    });
    return res.json({ available: true, ...result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json(err?.payload || { available: false, error: err?.message || 'Erro ao sintetizar voz.' });
  }
});

app.post('/api/hub/creator/transcribe', async (req, res) => {
  getSession(req, res);
  try {
    const result = await transcribeCreatorAudio({
      audioBase64: typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '',
      mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/mp3',
    });
    return res.json({ available: true, ...result });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json(err?.payload || { available: false, error: err?.message || 'Erro ao transcrever áudio.' });
  }
});

function resolvePublicOrigin(req: express.Request): string {
  const protoRaw = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const proto = protoRaw.split(',')[0].trim() || 'http';
  const hostRaw = String(req.headers['x-forwarded-host'] || req.get('host') || '');
  const host = hostRaw.split(',')[0].trim();
  if (host) {
    return `${proto}://${host}`;
  }
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

app.get('/robots.txt', (req, res) => {
  const origin = resolvePublicOrigin(req);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('text/plain; charset=utf-8');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = resolvePublicOrigin(req)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
  const lastmod = new Date().toISOString().split('T')[0];
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml; charset=utf-8');
  res.send(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <url>',
      `    <loc>${origin}/</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      '    <priority>1.0</priority>',
      '  </url>',
      '</urlset>',
    ].join('\n')
  );
});

// Setup Vite or static serving
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const server = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'morph-disable-hmr-ws-client',
          enforce: 'post',
          transform(code, id) {
            if (id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
              return code.replace(
                /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
                'let wsTransport = { connect: async () => {}, disconnect: async () => {}, send: () => {} };'
              );
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.requestTimeout = 0;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Morph Browser AI] Server running on http://0.0.0.0:${PORT}`);
  });

  const stopScheduler = startRoutineScheduler(async (sid, routine) => {
    const s = getOrCreateSession(sid);
    await s.agent.runObjective(routine.objective, { mode: 'auto' });
    return s.agent.getState().finalFinishData?.summary?.slice(0, 280) || 'Rotina executada.';
  });

  const stopLongTermScheduler = startPersistentLongTermScheduler(async (sid, task) => {
    const s = getOrCreateSession(sid);
    await s.agent.runObjective(task.objective, { mode: 'auto' });
    const st = s.agent.getState();
    const summary = String(st.finalFinishData?.summary || 'Tarefa de longo prazo concluída no servidor.').slice(
      0,
      12000
    );
    s.browser.emitBackgroundEvent({
      type: 'scheduled_task_update',
      data: { taskId: task.id, status: task.mode === 'recurring' ? 'scheduled' : 'completed' },
    });
    if (task.saveToVault) {
      s.browser.emitBackgroundEvent({
        type: 'vault_updated',
        data: { action: 'report_created', itemId: task.id },
      });
    }
    return summary;
  });

  const liveVoiceWss = new WebSocketServer({ noServer: true });
  attachLiveVoiceWebSocket(liveVoiceWss, getOrCreateSession);

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/api/live/voice') {
        liveVoiceWss.handleUpgrade(request, socket, head, (ws) => {
          liveVoiceWss.emit('connection', ws, request);
        });
      }
    } catch (err) {
      console.warn('[server] WebSocket upgrade routing error:', err);
    }
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[server] Port ${PORT} is in use. Exiting cleanly for supervisor restart...`);
      process.exit(1);
    } else {
      console.error('[server] Server error:', err);
    }
  });

  const handleShutdown = async () => {
    console.log('[server] Shutting down gracefully...');
    stopScheduler();
    stopLongTermScheduler();
    for (const session of sessions.values()) {
      session.agent.stop();
      await session.browser.dispose().catch(() => {});
    }
    server.close(() => {
      console.log('[server] Server closed.');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1000).unref();
  };

  process.on('SIGTERM', () => void handleShutdown());
  process.on('SIGINT', () => void handleShutdown());
}

startServer().catch(err => {
  console.error('[server] Fatal startup error:', err);
});
