import path from 'node:path'
import { promises as fsp } from 'node:fs'
import { spawn } from 'node:child_process'

export const name = 'agent-workbench'
export const inject = ['webServer']

/* ------------------------------------------------------------------ 常量 */

const API = '/aw'
const DEFAULT_BASE = 'https://api.deepseek.com'
const FALLBACK_MODELS = ['deepseek-chat', 'deepseek-reasoner']
const DEFAULT_SYSTEM = '你是一个乐于助人的助手。回答简洁、准确，说人话。'
const DEFAULT_VAULT = path.join(process.env.USERPROFILE || process.env.HOME || '', 'Obsidian', '知识库')
const CONTEXT_LIMIT = 40
const THREAD_LIMIT = 240
const MAX_NAME = 40
const MAX_PROMPT = 20000
const MAX_AVATAR = 400 * 1024
const MAX_CONTENT = 8000

const nowIso = () => new Date().toISOString()
const newId = (prefix) => prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
const clampText = (value, max) => String(value == null ? '' : value).slice(0, max)
const isAgentId = (value) => typeof value === 'string' && /^a_[a-z0-9]{4,40}$/i.test(value)

/* ------------------------------------------------------------------ 插件体 */

export function apply(ctx) {
  /* ---- 存储：本机固定目录，跟账号走，不跟工作区走 ---- */

  const storeDir = () => {
    const base =
      process.env.LOCALAPPDATA || process.env.APPDATA || process.env.HOME || process.env.USERPROFILE || process.cwd()
    return path.join(base, 'dsh-agent-workbench')
  }

  const agentsFile = () => path.join(storeDir(), 'agents.json')
  const configFile = () => path.join(storeDir(), 'config.json')
  const sessionsDir = () => path.join(storeDir(), 'sessions')

  const readJson = async (file, fallback) => {
    try {
      const raw = await fsp.readFile(file, 'utf8')
      const value = JSON.parse(raw)
      return value && typeof value === 'object' ? value : fallback
    } catch {
      return fallback
    }
  }

  const writeJson = async (file, value) => {
    await fsp.mkdir(path.dirname(file), { recursive: true })
    const tmp = file + '.' + process.pid + '.tmp'
    await fsp.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
    await fsp.rename(tmp, file)
  }

  /* ---- 内存态 ---- */

  const emptyAgents = () => ({ version: 1, activeId: '', agents: [] })

  let data = emptyAgents()
  let config = { apiKey: '', baseUrl: DEFAULT_BASE, defaultModel: 'deepseek-chat', vaultPath: DEFAULT_VAULT }
  let modelCache = { at: 0, models: FALLBACK_MODELS.slice() }
  let loading = null

  const normalizeAgents = (raw) => {
    const list = raw && Array.isArray(raw.agents) ? raw.agents : []
    const agents = []
    const seen = new Set()
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const id = isAgentId(item.id) ? item.id : newId('a')
      if (seen.has(id)) continue
      seen.add(id)
      agents.push({
        id,
        name: clampText(item.name, MAX_NAME).trim() || '未命名',
        subtitle: clampText(item.subtitle, 60).trim(),
        avatar: typeof item.avatar === 'string' ? clampText(item.avatar, MAX_AVATAR) : '',
        prompt: clampText(item.prompt, MAX_PROMPT),
        model: typeof item.model === 'string' ? clampText(item.model, 80).trim() : '',
        thinking: item.thinking === true,
        note: clampText(item.note, MAX_PROMPT),
        noteTitle: clampText(item.noteTitle, 60).trim(),
        opener: clampText(item.opener, 400).trim(),
        noteUpdatedAt: typeof item.noteUpdatedAt === 'string' ? item.noteUpdatedAt : '',
        promptRev: Number.isFinite(item.promptRev) && item.promptRev > 0 ? Math.floor(item.promptRev) : 1,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
      })
    }
    const activeId = agents.some((agent) => agent.id === raw.activeId) ? raw.activeId : agents[0] ? agents[0].id : ''
    return { version: 1, activeId, agents }
  }

  const load = () => {
    if (loading) return loading
    loading = (async () => {
      data = normalizeAgents(await readJson(agentsFile(), emptyAgents()))
      const saved = await readJson(configFile(), null)
      if (saved) {
        config = {
          apiKey: typeof saved.apiKey === 'string' ? saved.apiKey.trim() : '',
          baseUrl: typeof saved.baseUrl === 'string' && saved.baseUrl.trim() ? saved.baseUrl.trim() : DEFAULT_BASE,
          defaultModel:
            typeof saved.defaultModel === 'string' && saved.defaultModel.trim() ? saved.defaultModel.trim() : 'deepseek-chat',
          vaultPath:
            typeof saved.vaultPath === 'string' && saved.vaultPath.trim() ? saved.vaultPath.trim() : DEFAULT_VAULT,
        }
      }
      /* 每天第一次启动，给数据留一份快照：插件升级、误删都能捞回来 */
      snapshotDaily().catch(() => undefined)
      await loadSessions()
    })().catch(() => undefined)
    return loading
  }

  const saveAgents = async () => writeJson(agentsFile(), data)
  const saveConfig = async () => writeJson(configFile(), config)

  /* ---- 数据保险：每天一份快照，删除进回收站 ---- */

  const backupRoot = () => path.join(storeDir(), 'backups')
  const trashRoot = () => path.join(storeDir(), 'trash')

  const pruneBackups = async (keep) => {
    try {
      const entries = (await fsp.readdir(backupRoot(), { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
      while (entries.length > keep) {
        const name = entries.shift()
        await fsp.rm(path.join(backupRoot(), name), { recursive: true, force: true })
      }
    } catch {
      /* 没有备份目录就没什么可清的 */
    }
  }

  const snapshotDaily = async () => {
    const now = new Date()
    const name = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate())
    const target = path.join(backupRoot(), name)
    if (!(await fileExists(path.join(target, 'agents.json')))) {
      await fsp.mkdir(target, { recursive: true })
      if (await fileExists(agentsFile())) await fsp.copyFile(agentsFile(), path.join(target, 'agents.json'))
      const source = path.join(storeDir(), 'threads')
      let names = []
      try {
        names = await fsp.readdir(source)
      } catch {
        names = []
      }
      const list = names.filter((item) => item.endsWith('.json'))
      if (list.length > 0) {
        await fsp.mkdir(path.join(target, 'threads'), { recursive: true })
        for (const item of list) {
          await fsp.copyFile(path.join(source, item), path.join(target, 'threads', item)).catch(() => undefined)
        }
      }
    }
    await pruneBackups(7)
  }

  /* ---- 对话：一个智能体可以有多段，练完一段就归档 ---- */

  const normalizeMessage = (item) => {
    if (!item || typeof item !== 'object') return null
    const role = item.role === 'user' || item.role === 'assistant' || item.role === 'divider' ? item.role : ''
    if (role === '') return null
    const content = typeof item.content === 'string' ? item.content : ''
    if (role !== 'divider' && content === '') return null
    return {
      id: typeof item.id === 'string' && item.id ? item.id : newId('m'),
      role,
      content,
      at: typeof item.at === 'string' ? item.at : nowIso(),
      ...(typeof item.model === 'string' && item.model ? { model: item.model } : {}),
      ...(Number.isFinite(item.promptRev) ? { promptRev: item.promptRev } : {}),
      ...(typeof item.reasoning === 'string' && item.reasoning ? { reasoning: item.reasoning } : {}),
      ...(item.usage && typeof item.usage === 'object' ? { usage: item.usage } : {}),
      ...(item.stopped === true ? { stopped: true } : {}),
      ...(item.opener === true ? { opener: true } : {}),
    }
  }

  const sessions = new Map()
  let sessionsReady = null

  const sessionFile = (id) => path.join(sessionsDir(), id + '.json')

  const normalizeSession = (raw, fallbackId) => {
    if (!raw || typeof raw !== 'object') return null
    const agentId = typeof raw.agentId === 'string' ? raw.agentId : ''
    if (agentId === '') return null
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : fallbackId,
      agentId,
      title: clampText(raw.title, 60).trim(),
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
      archivedAt: typeof raw.archivedAt === 'string' ? raw.archivedAt : '',
      messages: Array.isArray(raw.messages) ? raw.messages.map(normalizeMessage).filter(Boolean) : [],
    }
  }

  const saveSession = async (session) => {
    session.messages = session.messages.slice(-THREAD_LIMIT)
    session.updatedAt = nowIso()
    await writeJson(sessionFile(session.id), session)
  }

  /* 老版本一个智能体只有一段 threads/<agentId>.json，第一次打开时搬进 sessions/ */
  const migrateThreads = async () => {
    const legacyDir = path.join(storeDir(), 'threads')
    let files = []
    try {
      files = await fsp.readdir(legacyDir)
    } catch {
      files = []
    }
    for (const name of files.filter((item) => item.endsWith('.json'))) {
      const agentId = name.slice(0, -5)
      if (!data.agents.some((agent) => agent.id === agentId)) continue
      const raw = await readJson(path.join(legacyDir, name), null)
      const messages = raw && Array.isArray(raw.messages) ? raw.messages.map(normalizeMessage).filter(Boolean) : []
      if (messages.length === 0) continue
      const session = {
        id: newId('s'),
        agentId,
        title: '',
        createdAt: (messages[0] && messages[0].at) || nowIso(),
        updatedAt: nowIso(),
        archivedAt: '',
        messages,
      }
      sessions.set(session.id, session)
      await saveSession(session)
    }
  }

  const loadSessions = () => {
    if (sessionsReady) return sessionsReady
    sessionsReady = (async () => {
      let files = []
      try {
        files = await fsp.readdir(sessionsDir())
      } catch {
        files = []
      }
      for (const name of files.filter((item) => item.endsWith('.json'))) {
        const raw = await readJson(path.join(sessionsDir(), name), null)
        const session = normalizeSession(raw, name.slice(0, -5))
        if (session) sessions.set(session.id, session)
      }
      if (sessions.size === 0) await migrateThreads()
    })().catch(() => undefined)
    return sessionsReady
  }

  const currentSession = async (agentId) => {
    await loadSessions()
    const open = [...sessions.values()].filter((item) => item.agentId === agentId && item.archivedAt === '')
    if (open.length > 0) {
      open.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      return open[0]
    }
    const session = {
      id: newId('s'),
      agentId,
      title: '',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      archivedAt: '',
      messages: [],
    }
    sessions.set(session.id, session)
    await saveSession(session)
    return session
  }

  const sessionById = async (id) => {
    await loadSessions()
    return sessions.get(id) || null
  }

  const archiveList = () => {
    const result = []
    for (const session of sessions.values()) {
      if (session.archivedAt === '') continue
      const agent = data.agents.find((item) => item.id === session.agentId)
      result.push({
        id: session.id,
        title: session.title || '未命名练习',
        agentId: session.agentId,
        agentName: agent ? agent.name : '（已删除）',
        count: session.messages.filter((message) => message.role !== 'divider').length,
        at: session.archivedAt,
      })
    }
    result.sort((a, b) => String(b.at).localeCompare(String(a.at)))
    return result
  }

  /* ---- 状态视图 ---- */

  const publicConfig = () => ({
    hasKey: config.apiKey !== '',
    keyTail: config.apiKey === '' ? '' : config.apiKey.slice(-4),
    baseUrl: config.baseUrl,
    defaultModel: pickModel(''),
    vaultPath: config.vaultPath,
  })

  const publicState = async () => {
    await loadSessions()
    const archive = archiveList()
    const session = data.activeId === '' ? null : await currentSession(data.activeId)
    return {
      ok: true,
      agents: data.agents,
      activeId: data.activeId,
      session: session ? { id: session.id, title: session.title, archivedAt: session.archivedAt } : null,
      messages: session ? session.messages : [],
      archive,
      trainingCount: archive.length,
      config: publicConfig(),
      models: modelCache.models,
    }
  }

  /* ---- HTTP 小工具 ---- */

  const send = (res, status, value) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const parts = []
      let size = 0
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > 2 * 1024 * 1024) {
          reject(new Error('请求体过大'))
          req.destroy()
          return
        }
        parts.push(chunk)
      })
      req.on('end', () => {
        if (parts.length === 0) return resolve({})
        try {
          const value = JSON.parse(Buffer.concat(parts).toString('utf8'))
          resolve(value && typeof value === 'object' ? value : {})
        } catch {
          reject(new Error('请求体不是合法 JSON'))
        }
      })
      req.on('error', reject)
    })

  /** 只在看到明确的跨站证据时拒绝，其余放行。 */
  const authorized = (req) => {
    const site = String(req.headers['sec-fetch-site'] || '')
    if (site === 'cross-site') return false
    const host = String(req.headers.host || '')
    const candidates = [String(req.headers.origin || ''), String(req.headers.referer || '')].filter((item) => item !== '')
    if (candidates.length === 0) return true
    for (const candidate of candidates) {
      try {
        if (new URL(candidate).host === host) return true
      } catch {
        return false
      }
    }
    return false
  }

  /* ---- DeepSeek ---- */

  const baseOf = () => config.baseUrl.replace(/\/+$/, '')

  const errorReason = (error) => {
    const code = error && error.code ? String(error.code) : ''
    if (code === 'EACCES' || code === 'EPERM') return '没有写入权限'
    if (code === 'ENOSPC') return '磁盘空间不够了'
    if (code === 'ENOENT') return '目录不见了'
    return String(error && error.message ? error.message : error)
  }

  const explain = (status, detail) => {
    if (status === 401) return 'Key 不对或已失效：左栏顶部齿轮 → 换一把'
    if (status === 402) return '账户余额不足'
    if (status === 429) return '请求太频繁或额度用完了，稍等一会儿再试'
    if (status >= 500) return 'DeepSeek 服务端出错了（HTTP ' + status + '），稍后再试'
    const text = String(detail || '').trim().slice(0, 200)
    return 'DeepSeek 返回 HTTP ' + status + (text === '' ? '' : '：' + text)
  }

  const refreshModels = async (force) => {
    if (!force && Date.now() - modelCache.at < 10 * 60 * 1000 && modelCache.models.length > 0) return modelCache.models
    if (config.apiKey === '') return modelCache.models
    try {
      const response = await fetch(baseOf() + '/models', {
        headers: { authorization: 'Bearer ' + config.apiKey },
        signal: AbortSignal.timeout(6000),
      })
      if (!response.ok) return modelCache.models
      const payload = await response.json()
      const list = Array.isArray(payload.data)
        ? payload.data
            .map((item) => (item && typeof item.id === 'string' ? item.id : ''))
            .filter((item) => item !== '' && !item.includes('embedding'))
        : []
      if (list.length > 0) {
        modelCache = { at: Date.now(), models: list }
        return modelCache.models
      }
      return modelCache.models
    } catch {
      return modelCache.models
    }
  }

  /** 存 Key 之前先问一次 /models：明确 401/403 才拒绝，连不上就先存着。 */
  const probeKey = async (key, base) => {
    try {
      const response = await fetch(String(base || DEFAULT_BASE).replace(/\/+$/, '') + '/models', {
        headers: { authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(6000),
      })
      if (response.status === 401 || response.status === 403) {
        return { ok: false, error: '这个 Key 没通过校验（HTTP ' + response.status + '），看看是不是粘错了' }
      }
      if (!response.ok) return { ok: true, note: '暂时没校验成功（HTTP ' + response.status + '），先存着' }
      return { ok: true }
    } catch {
      return { ok: true, note: '这会儿连不上，Key 先存着，能上网时会自己生效' }
    }
  }

  /* ---- 沉淀到 Obsidian ---- */

  const safeName = (value) => {
    const text = String(value || '')
      .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
      .trim()
    return text === '' ? '未命名' : text.slice(0, 60)
  }

  const pad2 = (value) => String(value).padStart(2, '0')

  const stampOf = (date) =>
    date.getFullYear() +
    '-' + pad2(date.getMonth() + 1) +
    '-' + pad2(date.getDate()) +
    ' ' + pad2(date.getHours()) +
    '-' + pad2(date.getMinutes()) +
    '-' + pad2(date.getSeconds())

  const fileExists = async (file) => {
    try {
      await fsp.access(file)
      return true
    } catch {
      return false
    }
  }

  /* 模型清单里没有的（比如账号下已下线的 deepseek-chat）就自动退到能用的 */
  const pickModel = (wanted) => {
    const list = modelCache.models
    const fallback = config.defaultModel || 'deepseek-chat'
    const choices = [wanted, fallback].filter((item) => typeof item === 'string' && item !== '')
    if (list.length === 0) return choices[0] || 'deepseek-chat'
    for (const choice of choices) {
      if (list.includes(choice)) return choice
    }
    return list[0]
  }

  /* ---- 唤起 Obsidian：优先用 Obsidian 自己的 URI，打不开再交给系统 ---- */

  const obsidianUri = (file) => {
    const vault = path.basename(config.vaultPath)
    const rel = path
      .relative(config.vaultPath, file)
      .replace(/\\/g, '/')
      .replace(/\.md$/i, '')
    return 'obsidian://open?vault=' + encodeURIComponent(vault) + '&file=' + encodeURIComponent(rel)
  }

  const openExternal = async (uri) => {
    try {
      const electron = await import('electron').catch(() => null)
      if (electron && electron.shell && typeof electron.shell.openExternal === 'function') {
        await electron.shell.openExternal(uri)
        return true
      }
    } catch {
      /* 不是 Electron 主进程就退回系统命令 */
    }
    try {
      if (process.platform === 'win32') {
        const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', uri], {
          windowsHide: true,
          detached: true,
          stdio: 'ignore',
        })
        child.unref()
        return true
      }
      const command = process.platform === 'darwin' ? 'open' : 'xdg-open'
      const child = spawn(command, [uri], { detached: true, stdio: 'ignore' })
      child.unref()
      return true
    } catch {
      return false
    }
  }

  const yamlQuote = (value) => '"' + String(value == null ? '' : value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'

  const titleOfSession = (session, agent) => {
    const first = session.messages.find((message) => message.role === 'user')
    const text = first ? String(first.content || '').replace(/\s+/g, ' ').trim() : ''
    if (text === '') return agent.name
    return text.slice(0, 20)
  }

  /* 让模型给这段练习起个小标题；失败就退回用户第一句话 */
  const makeTitle = async (agent, talks) => {
    const first = talks.find((message) => message.role === 'user')
    const fallback = first ? String(first.content || '').replace(/\s+/g, ' ').trim().slice(0, 20) : ''
    if (config.apiKey === '') return fallback
    try {
      const goal = first ? String(first.content || '').replace(/\s+/g, ' ').trim().slice(0, 200) : ''
      const transcript = talks
        .slice(-6)
        .map((message) => (message.role === 'user' ? '我：' : '教练：') + String(message.content || ''))
        .join('\n')
        .slice(-3000)
      const response = await fetch(baseOf() + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + config.apiKey },
        body: JSON.stringify({
          model: pickModel(agent.model),
          messages: [
            {
              role: 'system',
              content:
                '你给一段刻意练习的对话起标题。标题要让人一眼认出这次练的是哪件具体的事：优先用用户自己的说法点出他的目标或对象（比如「做小红书」「线下两天 AI 课」「30 天涨粉」），' +
                '不要用教练的方法词（行动手册、拆解、地图、路径、规划、复盘），也不要套模板。不超过 14 个字，不要引号、不要句号、不要解释。',
            },
            { role: 'user', content: '用户最开始说的话：' + (goal === '' ? '（空）' : goal) + '\n\n最近的对话：\n' + transcript },
          ],
          stream: false,
          thinking: { type: 'disabled' },
          max_tokens: 40,
        }),
        signal: AbortSignal.timeout(20000),
      })
      if (!response.ok) return fallback
      const payload = await response.json()
      const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : null
      const raw = choice && choice.message ? String(choice.message.content || '') : ''
      const text = raw
        .replace(/^[\s"'“”「」《》]+|[\s"'“”「」《》]+$/g, '')
        .replace(/[。.!！]+$/g, '')
        .trim()
      return text === '' ? fallback : text.slice(0, 30)
    } catch {
      return fallback
    }
  }

  /* 根据人设生成开场白：教练先开口，别让用户对着空框发呆 */
  const makeOpener = async (agent) => {
    const prompt = String(agent.prompt || '').trim()
    if (prompt === '' || config.apiKey === '') return ''
    try {
      const response = await fetch(baseOf() + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + config.apiKey },
        body: JSON.stringify({
          model: pickModel(agent.model),
          messages: [
            { role: 'system', content: '你根据一个教练的人设，写它开口说的第一句话。' },
            {
              role: 'user',
              content:
                '这是教练的设定：\n' +
                prompt.slice(0, 6000) +
                '\n\n请用这个教练的口吻写一句开场白：先打招呼（设定里知道对方怎么称呼就用那个称呼，否则用「你」），再说清自己是谁、能陪对方练什么、希望对方先发什么。不超过 70 个字，不要引号、不要 markdown，直接给这句话。',
            },
          ],
          stream: false,
          thinking: { type: 'disabled' },
          max_tokens: 200,
        }),
        signal: AbortSignal.timeout(30000),
      })
      if (!response.ok) return ''
      const payload = await response.json()
      const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : null
      const text = choice && choice.message ? String(choice.message.content || '') : ''
      return text.replace(/^[\s"'“”]+|[\s"'“”]+$/g, '').trim().slice(0, 300)
    } catch {
      return ''
    }
  }

  const buildMarkdown = (agent, thread, conclusion, title) => {
    const at = new Date()
    const model = pickModel(agent.model)
    const talks = thread.messages.filter((message) => message.role !== 'divider')
    const lines = [
      '---',
      'agent: ' + yamlQuote(agent.name),
      'title: ' + yamlQuote(title),
      'model: ' + yamlQuote(model),
      'exported: ' + yamlQuote(at.toISOString()),
      '---',
      '',
      '# ' + title,
      '',
      '> ' + agent.name + ' · ' + stampOf(at) + ' 导出 · 共 ' + talks.length + ' 条',
      '',
      '## 结论',
      '',
      String(conclusion || '').trim() || '_（没有写结论）_',
      '',
    ]
    if (String(agent.note || '').trim() !== '') {
      lines.push('## 听课复盘', '', agent.note.trim(), '')
    }
    lines.push('## 对话原文', '')
    for (const message of talks) {
      const who = message.role === 'user' ? '我' : agent.name
      lines.push('**' + who + '**：', '', String(message.content || '').trim(), '')
    }
    return lines.join('\n')
  }

  /* ---- 对话：SSE 直通 ---- */

  const handleChat = async (req, res, body) => {
    const agent = data.agents.find((item) => item.id === String(body.agentId || ''))
    if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })

    const text = String(body.content == null ? '' : body.content).trim()
    if (text === '') return send(res, 400, { ok: false, error: '没有可发的内容' })
    if (text.length > MAX_CONTENT) return send(res, 400, { ok: false, error: '这一条太长了，先拆一拆' })
    if (config.apiKey === '') return send(res, 400, { ok: false, error: '还没填 DeepSeek Key' })

    const model = pickModel(agent.model)
    const promptRev = agent.promptRev
    const inherentThinking = /reasoner/i.test(model)
    const thinkingOn = inherentThinking ? true : agent.thinking === true
    const thread = await currentSession(agent.id)

    const lastAssistant = [...thread.messages].reverse().find((item) => item.role === 'assistant')
    const needsDivider =
      lastAssistant !== undefined &&
      Number.isFinite(lastAssistant.promptRev) &&
      lastAssistant.promptRev !== promptRev

    const divider = needsDivider
      ? { id: newId('m'), role: 'divider', content: '设定已更新 · 这一句起按新设定回答', at: nowIso() }
      : null

    /* 空白对话里的开场白，第一次真正开口时落进历史，之后一直跟着这段练习走 */
    const opener =
      thread.messages.length === 0 && String(agent.opener || '').trim() !== ''
        ? { id: newId('m'), role: 'assistant', content: String(agent.opener).trim(), at: nowIso(), opener: true }
        : null
    if (opener) thread.messages.push(opener)

    const history = thread.messages
      .filter((item) => item.role === 'user' || item.role === 'assistant')
      .slice(-CONTEXT_LIMIT)
      .map((item) => ({ role: item.role, content: item.content }))

    const messages = [
      { role: 'system', content: agent.prompt.trim() === '' ? DEFAULT_SYSTEM : agent.prompt.trim() },
      ...history,
      { role: 'user', content: text },
    ]

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })

    let closed = false
    const emit = (value) => {
      if (closed || res.writableEnded) return
      res.write('data: ' + JSON.stringify(value) + '\n\n')
    }

    const controller = new AbortController()
    const heartbeat = setInterval(() => {
      if (closed || res.writableEnded) return
      res.write(': ping\n\n')
    }, 15000)
    req.on('aborted', () => {
      closed = true
      controller.abort()
    })
    res.on('close', () => {
      closed = true
      controller.abort()
    })

    if (divider) emit({ type: 'divider', message: divider })

    emit({ type: 'start', model, promptRev, agentId: agent.id, thinking: thinkingOn })

    let answer = ''
    let reasoning = ''
    let usage = null

    const persist = async (stopped) => {
      const stamp = nowIso()
      const assistant = {
        id: newId('m'),
        role: 'assistant',
        content: answer,
        at: stamp,
        model,
        promptRev,
      }
      if (reasoning !== '') assistant.reasoning = reasoning.slice(0, 20000)
      if (usage) assistant.usage = usage
      if (stopped) assistant.stopped = true
      const userMessage = { id: newId('m'), role: 'user', content: text, at: stamp }
      const batch = divider ? [divider, userMessage, assistant] : [userMessage, assistant]
      thread.messages.push(...batch)
      await saveSession(thread)
      return assistant
    }

    try {
      const payload = {
        model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
      }
      /* 思考模型（名字里带 reasoner）自带思维链，不支持开关；其余模型显式传开关 */
      if (!inherentThinking) {
        payload.thinking = { type: thinkingOn ? 'enabled' : 'disabled' }
        if (thinkingOn) payload.reasoning_effort = 'high'
      }

      const call = (body) =>
        fetch(baseOf() + '/chat/completions', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer ' + config.apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        })

      let response = await call(payload)

      if (!response.ok && response.status === 400 && payload.thinking) {
        /* 万一某个模型不认 thinking 字段，去掉它再试一次，别让一句话都发不出去 */
        const detail = await response.text().catch(() => '')
        if (/thinking|reasoning/i.test(detail)) {
          const fallback = { ...payload }
          delete fallback.thinking
          delete fallback.reasoning_effort
          response = await call(fallback)
        } else {
          clearInterval(heartbeat)
          emit({ type: 'error', error: explain(400, detail) })
          if (!res.writableEnded) res.end()
          return
        }
      }

      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        clearInterval(heartbeat)
        emit({ type: 'error', error: explain(response.status, detail) })
        if (!res.writableEnded) res.end()
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      const consume = (payload) => {
        if (payload === '[DONE]') return
        let json = null
        try {
          json = JSON.parse(payload)
        } catch {
          return
        }
        if (json && json.usage) usage = json.usage
        const choice = json && Array.isArray(json.choices) ? json.choices[0] : null
        const delta = choice && choice.delta ? choice.delta : null
        if (!delta) return
        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content !== '') {
          reasoning += delta.reasoning_content
          emit({ type: 'reason', text: delta.reasoning_content })
        }
        if (typeof delta.content === 'string' && delta.content !== '') {
          answer += delta.content
          emit({ type: 'delta', text: delta.content })
        }
      }

      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let index = buffer.indexOf('\n\n')
        while (index >= 0) {
          const chunk = buffer.slice(0, index)
          buffer = buffer.slice(index + 2)
          for (const line of chunk.split('\n')) {
            const trimmed = line.trim()
            if (trimmed.startsWith('data:')) consume(trimmed.slice(5).trim())
          }
          index = buffer.indexOf('\n\n')
        }
      }

      try {
        reader.releaseLock()
      } catch {
        /* 已释放 */
      }

      clearInterval(heartbeat)

      if (closed || controller.signal.aborted) {
        if (answer.trim() !== '') {
          const message = await persist(true)
          emit({ type: 'done', message, stopped: true })
        }
      } else {
        const message = await persist(false)
        emit({ type: 'done', message })
      }
      if (!res.writableEnded) res.end()
    } catch (error) {
      clearInterval(heartbeat)
      const aborted = controller.signal.aborted || (error && error.name === 'AbortError')
      if (reasoning !== '' || answer.trim() !== '') {
        try {
          const message = await persist(true)
          emit({ type: 'done', message, stopped: true })
        } catch {
          /* 落盘失败就不发了 */
        }
      } else if (!aborted) {
        emit({ type: 'error', error: '连接出错：' + String(error && error.message ? error.message : error) })
      }
      if (!res.writableEnded) res.end()
    }
  }

  /* ---- 路由 ---- */

  const handle = async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    const route = url.pathname.slice(API.length) || '/'

    try {
      if (route === '/health') return send(res, 200, { ok: true, v: 12 })
      if (!authorized(req)) return send(res, 403, { ok: false, error: '请求来源不对' })

      await load()

      if (req.method === 'GET' && route === '/state') {
        /* 模型清单只做背景刷新，别挡住首屏 */
        if (config.apiKey !== '') refreshModels(false).catch(() => undefined)
        return send(res, 200, await publicState())
      }

      if (req.method === 'GET' && route === '/vault') {
        let exists = false
        try {
          exists = (await fsp.stat(config.vaultPath)).isDirectory()
        } catch {
          exists = false
        }
        return send(res, 200, { ok: true, exists, path: config.vaultPath })
      }

      if (req.method === 'GET' && route === '/session') {
        const id = String(url.searchParams.get('id') || '')
        await loadSessions()
        const session = sessions.get(id)
        if (!session) return send(res, 404, { ok: false, error: '找不到这段练习' })
        const agent = data.agents.find((item) => item.id === session.agentId)
        return send(res, 200, {
          ok: true,
          session: {
            id: session.id,
            title: session.title,
            agentId: session.agentId,
            agentName: agent ? agent.name : '（已删除）',
            archivedAt: session.archivedAt,
            messages: session.messages,
          },
        })
      }

      if (req.method === 'POST' && route === '/session/title') {
        const body = await readBody(req)
        const session = await sessionById(String(body.id || ''))
        if (!session) return send(res, 404, { ok: false, error: '找不到这段练习' })
        const title = clampText(body.title, 60).trim()
        if (title === '') return send(res, 400, { ok: false, error: '标题不能是空的' })
        session.title = title
        await saveSession(session)
        return send(res, 200, { ok: true, title, archive: archiveList() })
      }

      if (req.method === 'POST' && route === '/chat') {
        const body = await readBody(req)
        return await handleChat(req, res, body)
      }

      if (req.method === 'POST' && route === '/agents') {
        const body = await readBody(req)
        const agent = {
          id: newId('a'),
          name: clampText(body.name, MAX_NAME).trim() || '新智能体',
          subtitle: typeof body.subtitle === 'string' ? clampText(body.subtitle, 60).trim() : '',
          avatar: typeof body.avatar === 'string' ? clampText(body.avatar, MAX_AVATAR) : '',
          prompt: clampText(body.prompt, MAX_PROMPT),
          model: typeof body.model === 'string' ? clampText(body.model, 80).trim() : '',
          thinking: body.thinking === true,
          note: typeof body.note === 'string' ? clampText(body.note, MAX_PROMPT) : '',
          noteTitle: typeof body.noteTitle === 'string' ? clampText(body.noteTitle, 60).trim() : '',
          opener: typeof body.opener === 'string' ? clampText(body.opener, 400).trim() : '',
          noteUpdatedAt: '',
          promptRev: 1,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }
        data.agents.push(agent)
        data.activeId = agent.id
        await saveAgents()
        return send(res, 200, { ok: true, agent, agents: data.agents, activeId: data.activeId, messages: [] })
      }

      if (req.method === 'POST' && route === '/agents/update') {
        const body = await readBody(req)
        const agent = data.agents.find((item) => item.id === String(body.id || ''))
        if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })

        let promptChanged = false
        if (typeof body.name === 'string') {
          const name = clampText(body.name, MAX_NAME).trim()
          if (name !== '' && name !== agent.name) agent.name = name
        }
        if (typeof body.avatar === 'string' && body.avatar !== agent.avatar) {
          agent.avatar = clampText(body.avatar, MAX_AVATAR)
        }
        if (typeof body.subtitle === 'string' && body.subtitle.trim() !== agent.subtitle) {
          agent.subtitle = clampText(body.subtitle, 60).trim()
        }
        if (typeof body.prompt === 'string' && body.prompt !== agent.prompt) {
          agent.prompt = clampText(body.prompt, MAX_PROMPT)
          promptChanged = true
        }
        if (typeof body.model === 'string' && body.model.trim() !== agent.model) {
          agent.model = clampText(body.model, 80).trim()
        }
        if (typeof body.thinking === 'boolean' && body.thinking !== agent.thinking) {
          agent.thinking = body.thinking
        }
        if (typeof body.note === 'string' && body.note !== agent.note) {
          agent.note = clampText(body.note, MAX_PROMPT)
          agent.noteUpdatedAt = nowIso()
        }
        if (typeof body.noteTitle === 'string' && body.noteTitle.trim() !== agent.noteTitle) {
          agent.noteTitle = clampText(body.noteTitle, 60).trim()
          agent.noteUpdatedAt = nowIso()
        }
        if (typeof body.opener === 'string' && body.opener.trim() !== agent.opener) {
          agent.opener = clampText(body.opener, 400).trim()
        }
        if (promptChanged) agent.promptRev += 1
        agent.updatedAt = nowIso()
        if (typeof body.active === 'boolean' && body.active) data.activeId = agent.id
        await saveAgents()
        return send(res, 200, { ok: true, agent, agents: data.agents, activeId: data.activeId })
      }

      if (req.method === 'POST' && route === '/agents/delete') {
        const body = await readBody(req)
        const id = String(body.id || '')
        const index = data.agents.findIndex((item) => item.id === id)
        if (index < 0) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        const victim = data.agents[index]
        try {
          const mine = [...sessions.values()].filter((item) => item.agentId === id)
          await fsp.mkdir(trashRoot(), { recursive: true })
          const name = stampOf(new Date()) + ' ' + safeName(victim.name) + '.json'
          await fsp.writeFile(
            path.join(trashRoot(), name),
            JSON.stringify({ agent: victim, sessions: mine }, null, 2),
            'utf8',
          )
        } catch {
          /* 回收站写不进去也不能挡住删除 */
        }
        for (const session of [...sessions.values()].filter((item) => item.agentId === id)) {
          sessions.delete(session.id)
          try {
            await fsp.unlink(sessionFile(session.id))
          } catch {
            /* 没这个文件也无所谓 */
          }
        }
        data.agents.splice(index, 1)
        if (data.activeId === id) data.activeId = data.agents[0] ? data.agents[0].id : ''
        await saveAgents()
        const state = await publicState()
        return send(res, 200, Object.assign({}, state, { ok: true }))
      }

      if (req.method === 'POST' && route === '/agents/activate') {
        const body = await readBody(req)
        const id = String(body.id || '')
        if (!data.agents.some((agent) => agent.id === id)) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        data.activeId = id
        await saveAgents()
        return send(res, 200, await publicState())
      }

      if (req.method === 'POST' && route === '/thread/clear') {
        const body = await readBody(req)
        const id = String(body.id || '')
        if (!data.agents.some((agent) => agent.id === id)) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        const session = await currentSession(id)
        session.messages = []
        await saveSession(session)
        return send(res, 200, { ok: true, messages: [], session: { id: session.id, title: session.title, archivedAt: '' } })
      }

      if (req.method === 'POST' && route === '/archive') {
        const body = await readBody(req)
        const agent = data.agents.find((item) => item.id === String(body.agentId || ''))
        if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        const session = await currentSession(agent.id)
        const talks = session.messages.filter((message) => message.role !== 'divider')
        if (talks.length === 0) return send(res, 400, { ok: false, error: '这段练习还是空的，聊几句再归档' })
        const title = (await makeTitle(agent, talks)) || '未命名练习'
        session.title = title
        session.archivedAt = nowIso()
        await saveSession(session)
        const fresh = await currentSession(agent.id)
        const state = await publicState()
        return send(
          res,
          200,
          Object.assign({}, state, { ok: true, archived: { id: session.id, title }, session: { id: fresh.id, title: '', archivedAt: '' } }),
        )
      }

      if (req.method === 'POST' && route === '/opener') {
        const body = await readBody(req)
        const agent = data.agents.find((item) => item.id === String(body.agentId || ''))
        if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        if (config.apiKey === '') return send(res, 400, { ok: false, error: '还没填 DeepSeek Key' })
        const opener = await makeOpener(agent)
        if (opener === '') return send(res, 200, { ok: false, error: '这次没生成出来，再点一次试试' })
        agent.opener = opener
        agent.updatedAt = nowIso()
        await saveAgents()
        return send(res, 200, { ok: true, opener, agent })
      }

      if (req.method === 'POST' && route === '/export') {
        const body = await readBody(req)
        const agent = data.agents.find((item) => item.id === String(body.agentId || ''))
        if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        const wanted = String(body.sessionId || '')
        const thread = wanted === '' ? await currentSession(agent.id) : await sessionById(wanted)
        if (!thread || thread.agentId !== agent.id) return send(res, 404, { ok: false, error: '找不到这段练习' })
        if (thread.messages.filter((message) => message.role !== 'divider').length === 0) {
          return send(res, 400, { ok: false, error: '还没有对话可以沉淀' })
        }
        const title = thread.title || titleOfSession(thread, agent)
        try {
          const stat = await fsp.stat(config.vaultPath)
          if (!stat.isDirectory()) throw new Error('not a directory')
        } catch {
          return send(res, 400, { ok: false, error: '知识库目录不存在：' + config.vaultPath + '（在设置里改一下）' })
        }
        const folder = path.join(config.vaultPath, safeName(agent.name) + '的对话沉淀数据')
        let file = ''
        try {
          await fsp.mkdir(folder, { recursive: true })
          file = path.join(folder, safeName(title) + ' ' + stampOf(new Date()) + '.md')
          let suffix = 1
          while (await fileExists(file)) {
            file = path.join(folder, safeName(title) + ' ' + stampOf(new Date()) + ' (' + suffix + ').md')
            suffix += 1
          }
          await fsp.writeFile(file, buildMarkdown(agent, thread, body.conclusion, title), 'utf8')
        } catch (error) {
          return send(res, 200, { ok: false, error: '写文件失败：' + errorReason(error) })
        }
        return send(res, 200, { ok: true, path: file, folder, uri: obsidianUri(file) })
      }

      if (req.method === 'POST' && route === '/open') {
        const body = await readBody(req)
        const target = String(body.path || '')
        if (target === '') return send(res, 400, { ok: false, error: '没给文件路径' })
        const root = path.resolve(config.vaultPath)
        const full = path.resolve(target)
        if (full !== root && !full.startsWith(root + path.sep)) {
          return send(res, 400, { ok: false, error: '只能打开知识库里的文件' })
        }
        if (!(await fileExists(full))) return send(res, 404, { ok: false, error: '这个文件不在了' })
        const uri = obsidianUri(full)
        const opened = await openExternal(uri)
        return send(res, 200, {
          ok: opened,
          uri,
          error: opened ? '' : '没能唤起 Obsidian，可以试试手动打开这个文件',
        })
      }

      if (req.method === 'POST' && route === '/summarize') {
        const body = await readBody(req)
        const agent = data.agents.find((item) => item.id === String(body.agentId || ''))
        if (!agent) return send(res, 404, { ok: false, error: '找不到这个智能体' })
        if (config.apiKey === '') return send(res, 400, { ok: false, error: '还没填 DeepSeek Key' })
        const wanted = String(body.sessionId || '')
        const thread = wanted === '' ? await currentSession(agent.id) : await sessionById(wanted)
        if (!thread || thread.agentId !== agent.id) return send(res, 404, { ok: false, error: '找不到这段练习' })
        const talks = thread.messages.filter((message) => message.role === 'user' || message.role === 'assistant')
        if (talks.length === 0) return send(res, 400, { ok: false, error: '还没有对话可以沉淀' })

        let transcript = ''
        for (const message of talks.slice(-40)) {
          transcript += (message.role === 'user' ? '我：' : agent.name + '：') + String(message.content || '') + '\n\n'
        }
        transcript = transcript.slice(-14000)

        const model = pickModel(agent.model)
        const requestBody = {
          model,
          messages: [
            { role: 'system', content: '你把一段对话沉淀成结论。只输出结论本身，不要寒暄，不要复述原文。' },
            {
              role: 'user',
              content:
                '下面是我和「' + agent.name + '」的一段对话。请把这次对话沉淀成给我自己看的结论：\n\n' +
                '1. 我这次真正要解决的问题\n' +
                '2. 拿到了哪些可执行的结论或下一步\n' +
                '3. 还有什么没想清楚的\n\n' +
                '用 Markdown 的二级标题分三节，每节 2-4 条要点，忠实于对话内容，不要编造。\n\n---\n\n' + transcript,
            },
          ],
          stream: false,
          thinking: { type: 'disabled' },
        }

        const call = (payload) =>
          fetch(baseOf() + '/chat/completions', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + config.apiKey },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(90000),
          })

        try {
          let response = await call(requestBody)
          if (!response.ok && response.status === 400) {
            const detail = await response.text().catch(() => '')
            if (/thinking|reasoning/i.test(detail)) {
              const fallback = { ...requestBody }
              delete fallback.thinking
              response = await call(fallback)
            } else {
              return send(res, 200, { ok: false, error: explain(400, detail) })
            }
          }
          if (!response.ok) {
            const detail = await response.text().catch(() => '')
            return send(res, 200, { ok: false, error: explain(response.status, detail) })
          }
          const payload = await response.json()
          const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : null
          const text = choice && choice.message ? String(choice.message.content || '') : ''
          return send(res, 200, { ok: true, text: text.trim() })
        } catch (error) {
          return send(res, 200, { ok: false, error: '生成结论失败：' + String(error && error.message ? error.message : error) })
        }
      }

      if (req.method === 'POST' && route === '/config') {
        const body = await readBody(req)
        let notice = ''
        if (typeof body.apiKey === 'string' && body.apiKey.trim() !== '') {
          const candidate = body.apiKey.trim()
          const nextBase = typeof body.baseUrl === 'string' && body.baseUrl.trim() !== '' ? body.baseUrl.trim() : config.baseUrl
          const verdict = await probeKey(candidate, nextBase)
          if (!verdict.ok) {
            return send(res, 200, { ok: false, error: verdict.error, config: publicConfig(), models: modelCache.models })
          }
          config.apiKey = candidate
          notice = verdict.note || ''
        }
        if (body.clearKey === true) config.apiKey = ''
        if (typeof body.baseUrl === 'string' && body.baseUrl.trim() !== '') config.baseUrl = body.baseUrl.trim()
        let vaultError = ''
        if (typeof body.vaultPath === 'string' && body.vaultPath.trim() !== '') {
          const next = body.vaultPath.trim()
          let usable = false
          try {
            usable = (await fsp.stat(next)).isDirectory()
          } catch {
            usable = false
          }
          /* 知识库路径不对，不该连 Key 一起存不上：只提示，不整单拒绝 */
          if (usable) config.vaultPath = next
          else vaultError = '这个知识库目录不存在：' + next
        }
        if (typeof body.defaultModel === 'string' && body.defaultModel.trim() !== '') {
          config.defaultModel = body.defaultModel.trim()
        }
        await saveConfig()
        if (config.apiKey !== '') await refreshModels(true)
        return send(res, 200, { ok: true, notice, vaultError, config: publicConfig(), models: modelCache.models })
      }

      if (req.method === 'GET' && route === '/models') {
        if (config.apiKey !== '') await refreshModels(true)
        return send(res, 200, { ok: true, models: modelCache.models, defaultModel: pickModel('') })
      }

      return send(res, 404, { ok: false, error: '没有这个接口：' + route })
    } catch (error) {
      if (res.headersSent) {
        try {
          res.end()
        } catch {
          /* 已断 */
        }
        return
      }
      return send(res, 500, { ok: false, error: String(error && error.message ? error.message : error) })
    }
  }

  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API, handler: handle }), 'agent-workbench:api')

  /* 装好就先读一次盘，省得第一次打开是空白 */
  load().catch(() => undefined)
}

