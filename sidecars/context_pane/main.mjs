import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ID_RE = /^[0-9a-f-]{8,}$/i;

function safeReaddir(p) {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
}

function statOf(p) {
  try {
    const s = statSync(p);
    return { mtime: s.mtimeMs, size: s.size };
  } catch {
    return { mtime: 0, size: -1 };
  }
}

function findAppDataDirs() {
  const dataDir = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if (dataDir) {
    for (let d = dataDir; d !== dirname(d); d = dirname(d)) {
      if (basename(d) !== 'sidecar_data') continue;
      const appData = dirname(d);
      if (existsSync(join(appData, 'brain'))) return [appData];
    }
  }
  const root = join(homedir(), '.gemini');
  const dirs = safeReaddir(root).sort().map((name) => join(root, name));
  return dirs.filter((c) => existsSync(join(c, 'brain')));
}

const transcriptCache = new Map(); // path -> { key, parsed }

function parseTranscriptFile(filePath, convId) {
  const s = statOf(filePath);
  if (s.size < 0) return null;
  const key = `${s.mtime}:${s.size}`;
  const cached = transcriptCache.get(filePath);
  if (cached && cached.key === key) return cached.parsed;

  let raw = '';
  try {
    raw = readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  let lastKnownModel = '';
  let firstUserPrompt = '';
  let isSubagent = false;
  let parentConversationId = null;
  let cumulativeOutputTokens = 0;
  let peakContextTokens = 0;
  let compactionCount = 0;
  const plannerSteps = [];

  for (let i = 0; i < lines.length; i++) {
    let step;
    try {
      step = JSON.parse(lines[i]);
    } catch {
      continue;
    }

    if (i === 0 && step.type === 'SYSTEM_MESSAGE' && typeof step.content === 'string') {
      const senderMatch = step.content.match(/sender=([0-9a-f-]{36})/i);
      if (senderMatch && senderMatch[1]) {
        isSubagent = true;
        parentConversationId = senderMatch[1];
      }
      if (!firstUserPrompt) {
        const msgMatch = step.content.match(/content=([\s\S]*?)<\/SYSTEM_MESSAGE>/);
        const txt = (msgMatch ? msgMatch[1] : step.content).replace(/\s+/g, ' ').trim();
        if (txt) firstUserPrompt = '[子代理] ' + txt.slice(0, 28);
      }
    }

    if (step.type === 'USER_INPUT' && typeof step.content === 'string') {
      const mMatch = step.content.match(/<USER_SETTINGS_CHANGE>[\s\S]*?changed setting `Model Selection` from [^\n]+? to ([^.\n]+)\./);
      if (mMatch && mMatch[1]) {
        lastKnownModel = mMatch[1].trim();
      }
      if (!firstUserPrompt) {
        const reqMatch = step.content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
        const text = (reqMatch ? reqMatch[1] : step.content).replace(/\s+/g, ' ').trim();
        if (text) firstUserPrompt = text.slice(0, 36);
      }
    }

    if (step.type === 'PLANNER_RESPONSE') {
      if (typeof step.model === 'string' && step.model.trim()) {
        lastKnownModel = step.model.trim();
      }
      const inTok = Number(step.input_tokens) || 0;
      const cacheTok = Number(step.cache_read_tokens) || 0;
      const outTok = Number(step.output_tokens) || 0;
      const totalCtx = inTok + cacheTok;
      cumulativeOutputTokens += outTok;

      const tools = Array.isArray(step.tool_calls)
        ? step.tool_calls.map((t) => t?.name).filter(Boolean)
        : [];
      const uniqueTools = [...new Set(tools)];
      const label = uniqueTools.length > 0
        ? uniqueTools.join(', ')
        : '模型回复 (Final Reply)';

      if (totalCtx > 0 || outTok > 0) {
        if (totalCtx > peakContextTokens) {
          peakContextTokens = totalCtx;
        }
        const prevCtx = plannerSteps.length > 0 ? plannerSteps[plannerSteps.length - 1].totalContextTokens : 0;
        const delta = totalCtx - prevCtx;
        const isCompaction = prevCtx > 30000 && delta < -10000 && totalCtx < prevCtx * 0.7;
        if (isCompaction) {
          compactionCount += 1;
        }
        const cacheExpired = plannerSteps.length > 0 && cacheTok === 0 && inTok > 20000;

        plannerSteps.push({
          stepIndex: step.step_index ?? plannerSteps.length,
          createdAt: step.created_at || '',
          model: lastKnownModel || '默认模型 (Gemini 1M)',
          inputTokens: inTok,
          cacheReadTokens: cacheTok,
          totalContextTokens: totalCtx,
          outputTokens: outTok,
          deltaContextTokens: delta,
          isCompaction,
          cacheExpired,
          label,
        });
      }
    }
  }

  const latest = plannerSteps.length > 0
    ? plannerSteps[plannerSteps.length - 1]
    : {
        stepIndex: 0,
        createdAt: '',
        model: lastKnownModel || '默认模型 (Gemini 1M)',
        inputTokens: 0,
        cacheReadTokens: 0,
        totalContextTokens: 0,
        outputTokens: 0,
        deltaContextTokens: 0,
        isCompaction: false,
        cacheExpired: false,
        label: '等待首轮响应',
      };

  const parsed = {
    conversationId: convId,
    shortId: convId.slice(0, 8),
    title: firstUserPrompt || convId.slice(0, 8),
    isSubagent,
    parentConversationId,
    updatedAt: s.mtime,
    totalStepCount: lines.length,
    plannerStepCount: plannerSteps.length,
    cumulativeOutputTokens,
    peakContextTokens,
    compactionCount,
    latest,
    history: plannerSteps.slice(-20),
    etag: `${convId}:${key}`,
  };

  transcriptCache.set(filePath, { key, parsed });
  return parsed;
}

function listAllConversations(limit = 30) {
  const appDirs = findAppDataDirs();
  const entries = [];
  for (const appData of appDirs) {
    const brainDir = join(appData, 'brain');
    for (const conv of safeReaddir(brainDir)) {
      if (!ID_RE.test(conv)) continue;
      const tPath = join(brainDir, conv, '.system_generated', 'logs', 'transcript.jsonl');
      const st = statOf(tPath);
      if (st.size > 0) {
        entries.push({ conv, tPath, mtime: st.mtime });
      }
    }
  }
  entries.sort((a, b) => b.mtime - a.mtime);
  return entries.slice(0, limit);
}

const app = new SidecarApp();

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

app.api('/api/context', (data) => {
  const allRecent = listAllConversations(30);
  const parsedEntries = allRecent
    .map((e) => ({ entry: e, parsed: parseTranscriptFile(e.tPath, e.conv) }))
    .filter((x) => x.parsed !== null);

  // Main user conversations (excluding background subagents unless explicitly requested)
  const mainConversations = parsedEntries.filter((x) => !x.parsed.isSubagent);

  let requestedConv = (data.conversationId || app.config.conversationId || '').trim();
  if (!ID_RE.test(requestedConv)) requestedConv = '';

  let target = requestedConv
    ? parsedEntries.find((x) => x.entry.conv === requestedConv)
    : null;

  if (!target && requestedConv) {
    for (const appData of findAppDataDirs()) {
      const tPath = join(appData, 'brain', requestedConv, '.system_generated', 'logs', 'transcript.jsonl');
      if (statOf(tPath).size > 0) {
        const p = parseTranscriptFile(tPath, requestedConv);
        if (p) target = { entry: { conv: requestedConv, tPath, mtime: statOf(tPath).mtime }, parsed: p };
        break;
      }
    }
  }

  // Fallback to the latest main user conversation (not a background subagent!)
  if (!target) {
    target = mainConversations[0] || parsedEntries[0] || null;
  }

  const recentList = mainConversations.slice(0, 12).map(({ entry, parsed }) => ({
    conversationId: entry.conv,
    shortId: entry.conv.slice(0, 8),
    title: parsed.title || entry.conv.slice(0, 8),
    totalContextTokens: parsed.latest?.totalContextTokens || 0,
    updatedAt: entry.mtime,
  }));

  if (!target) {
    return {
      conversationId: requestedConv || null,
      found: false,
      recentConversations: recentList,
    };
  }

  // Find any subagents spawned by this target conversation
  const childSubagents = parsedEntries
    .filter((x) => x.parsed.isSubagent && x.parsed.parentConversationId === target.entry.conv)
    .map((x) => ({
      conversationId: x.entry.conv,
      shortId: x.entry.conv.slice(0, 8),
      title: x.parsed.title,
      totalContextTokens: x.parsed.latest?.totalContextTokens || 0,
      cumulativeOutputTokens: x.parsed.cumulativeOutputTokens || 0,
    }));

  return {
    found: true,
    hostConversationId: app.config.conversationId || null,
    ...target.parsed,
    subagents: childSubagents,
    recentConversations: recentList,
  };
}, 'GET');

app.run();
