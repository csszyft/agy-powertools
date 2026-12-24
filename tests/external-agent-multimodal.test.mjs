import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createExternalAgentService } from '../lib/external-agent.mjs';
import { runClaudeExec } from '../lib/claude-bridge.mjs';
import { runCompanionAdapterExec } from '../lib/companion-adapter-bridge.mjs';
import { sessionAttachmentsDirPath } from '../lib/external-worker-store.mjs';
import { getLocalePack, SUPPORTED_LANGUAGES } from '../lib/locales/index.mjs';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PNG_1X1_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const GIF_1X1_BASE64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const FORBIDDEN_DOTS = /[\u00B7\u2022\u2027\u30FB]/;

function makeFakeChild({ onStdinEnd } = {}) {
  const child = new EventEmitter();
  child.pid = 424242;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => { child.killed = true; return true; };
  let stdinText = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', chunk => { stdinText += chunk; });
  child.stdin.on('end', () => onStdinEnd?.(stdinText, child));
  return child;
}

test('runClaudeExec switches to --input-format stream-json and sends Anthropic image blocks only when images are attached', async () => {
  const seen = [];
  const resWithImg = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.354',
    prompt: 'Inspect screenshot',
    images: [{ mimeType: 'image/png', data: PNG_1X1_BASE64 }],
    permission: 'read-only',
    permissionCeiling: 'read-only',
    spawnFn: (_cmd, args) => makeFakeChild({
      onStdinEnd: (stdinText, child) => {
        seen.push({ args, stdinText });
        child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Saw 1x1 PNG', usage: { input_tokens: 10, output_tokens: 4 } })}\n`);
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(resWithImg.text, 'Saw 1x1 PNG');
  assert.ok(seen[0].args.includes('--input-format'));
  assert.ok(seen[0].args.includes('stream-json'));
  const parsed = JSON.parse(seen[0].stdinText.trim());
  assert.equal(parsed.type, 'user');
  assert.equal(parsed.message.role, 'user');
  assert.equal(parsed.message.content[0].type, 'image');
  assert.equal(parsed.message.content[0].source.type, 'base64');
  assert.equal(parsed.message.content[0].source.media_type, 'image/png');
  assert.equal(parsed.message.content[0].source.data, PNG_1X1_BASE64);
  assert.deepEqual(parsed.message.content[1], { type: 'text', text: 'Inspect screenshot' });

  const resPlain = await runClaudeExec({
    binPath: '/usr/local/bin/claude',
    cliVersion: '2.1.354',
    prompt: 'Plain text',
    permission: 'read-only',
    permissionCeiling: 'read-only',
    spawnFn: (_cmd, args) => makeFakeChild({
      onStdinEnd: (stdinText, child) => {
        seen.push({ args, stdinText });
        child.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'OK', usage: { input_tokens: 4, output_tokens: 2 } })}\n`);
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(resPlain.text, 'OK');
  assert.equal(seen[1].args.includes('--input-format'), false);
  assert.equal(seen[1].stdinText, 'Plain text');
});

test('runCompanionAdapterExec enforces capabilities.images and forwards images payload when opted in', async () => {
  const baseAdapter = {
    id: 'demo-cli',
    modId: 'agy-powertools-mods-demo',
    displayName: 'Demo CLI',
    entryPath: join(REPO_ROOT, 'package.json'),
    trusted: true
  };

  await assert.rejects(
    () => runCompanionAdapterExec({
      adapter: { ...baseAdapter, capabilities: { images: false, permissions: ['read-only'] } },
      prompt: 'Look at this',
      images: ['/tmp/shot.png']
    }),
    err => err.code === 'unsupported-images'
  );

  let capturedPayload = null;
  const okRes = await runCompanionAdapterExec({
    adapter: { ...baseAdapter, capabilities: { images: true, permissions: ['read-only'] } },
    prompt: 'Look at this',
    images: ['/tmp/shot.png'],
    spawnFn: () => makeFakeChild({
      onStdinEnd: (stdinText, child) => {
        capturedPayload = JSON.parse(stdinText.trim());
        child.stdout.write(`${JSON.stringify({ type: 'done', text: 'Reviewed image' })}\n`);
        child.stdout.end();
        child.emit('close', 0);
      }
    })
  });
  assert.equal(okRes.text, 'Reviewed image');
  assert.deepEqual(capturedPayload.images, ['/tmp/shot.png']);
});

test('ExternalAgentService supports Direct-API, Claude, Codex, and Companion multimodal images, stages inline UI uploads, keeps session JSON base64-free, and cleans up attachments on delete', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-multimodal-'));
  const cwd = join(dataDir, 'workspace');
  mkdirSync(cwd, { recursive: true });
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  const pngPath = join(dataDir, 'outside-screenshot.png');
  const gifPath = join(dataDir, 'tiny.gif');
  writeFileSync(pngPath, Buffer.from(PNG_1X1_BASE64, 'base64'));
  writeFileSync(gifPath, Buffer.from(GIF_1X1_BASE64, 'base64'));

  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalPermission: 'workspace-write',
    externalAllowModelOverride: true,
    trustedCompanionAdapters: ['agy-powertools-mods-vision', 'agy-powertools-mods-text']
  }));

  const providers = [
    {
      id: 'p_openai',
      name: 'OpenAI Vision',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      models: ['gpt-vision', 'deepseek-text'],
      modelMeta: {
        'gpt-vision': { imageInput: true },
        'deepseek-text': { imageInput: false }
      }
    },
    {
      id: 'p_gemini',
      name: 'Gemini',
      protocol: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'gm-test',
      models: ['gemini-2.5-pro']
    }
  ];
  const providerStore = {
    list: () => providers,
    get: id => providers.find(p => p.id === id) || null,
    resolveModel: ref => {
      const [pid, model] = String(ref || '').split('::');
      const p = providers.find(item => item.id === pid);
      if (!p) return { ok: false, code: 'provider-not-found', error: 'Missing provider' };
      return {
        ok: true,
        provider: p,
        protocol: p.protocol,
        baseUrl: p.baseUrl,
        apiKey: p.apiKey,
        model,
        modelMeta: p.modelMeta?.[model] || null
      };
    },
    resolveModelAsync: async ref => providerStore.resolveModel(ref)
  };

  const companions = [
    {
      id: 'vision-mod',
      modId: 'agy-powertools-mods-vision',
      displayName: 'Vision Mod',
      entryPath: join(REPO_ROOT, 'package.json'),
      defaultModel: 'v1',
      trusted: true,
      capabilities: { images: true, resume: true, permissions: ['read-only', 'workspace-write'] }
    },
    {
      id: 'text-mod',
      modId: 'agy-powertools-mods-text',
      displayName: 'Text Mod',
      entryPath: join(REPO_ROOT, 'package.json'),
      defaultModel: 't1',
      trusted: true,
      capabilities: { images: false, resume: true, permissions: ['read-only', 'workspace-write'] }
    }
  ];

  const apiCalls = [];
  const claudeCalls = [];
  const codexCalls = [];
  const companionCalls = [];

  const service = createExternalAgentService({
    dataDir,
    providerStore,
    completeAgentTurnFn: async opts => {
      apiCalls.push(opts);
      if (opts.model === 'gpt-vision' && opts.messages[0]?.content === 'trigger-400') {
        return { ok: false, code: 'http-error', status: 400, error: 'HTTP 400: image not supported' };
      }
      return { ok: true, text: 'API inspected image', thinking: '', toolCalls: [], usage: { inputTokens: 15, outputTokens: 8 } };
    },
    listClaudeModelsFn: async () => ({ available: true, path: '/bin/claude', version: '2.1.354', defaultModel: 'claude-sonnet-4-6', models: [] }),
    runClaudeExecFn: async opts => {
      claudeCalls.push(opts);
      return { ok: true, text: 'Claude inspected image', claudeSessionId: 'cl_sess_1', usage: { inputTokens: 20, outputTokens: 10 }, steps: [] };
    },
    listCodexModelsFn: async () => ({ available: true, path: '/bin/codex', defaultModel: 'gpt-5-codex', models: [] }),
    runCodexExecFn: async opts => {
      codexCalls.push(opts);
      return { ok: true, text: 'Codex inspected image', threadId: 'codex_thr_1', usage: { inputTokens: 18, outputTokens: 9 }, steps: [] };
    },
    discoverCompanionAdaptersFn: () => ({ adapters: companions }),
    runCompanionAdapterExecFn: async opts => {
      companionCalls.push(opts);
      return { ok: true, text: 'Companion inspected image', adapterSessionId: 'comp_sess_1', usage: { inputTokens: 10, outputTokens: 5 }, steps: [] };
    }
  });

  // 1. Direct-API worker accepts outside PNG path, then follow-up with inline base64 UI attachment stages on disk & keeps JSON base64-free
  const directRun = await service.runWorker({
    target: 'p_openai::gpt-vision',
    prompt: 'Describe screenshot',
    cwd,
    images: [pngPath]
  });
  assert.equal(directRun.ok, true);
  assert.equal(apiCalls[0].messages[0].images.length, 1);
  assert.equal(apiCalls[0].messages[0].images[0].data, PNG_1X1_BASE64);

  const followUp = await service.continueWorker({
    sessionId: directRun.sessionId,
    prompt: 'Check second shot',
    images: [{ name: 'clip.png', mimeType: 'image/png', data: PNG_1X1_BASE64 }]
  });
  assert.equal(followUp.ok, true);
  assert.equal(apiCalls[1].messages.at(-1).images.length, 1);
  assert.equal(apiCalls[1].messages.at(-1).images[0].mimeType, 'image/png');

  const rawSessionText = readFileSync(join(dataDir, 'external-workers', 'sessions', `${directRun.sessionId}.json`), 'utf8');
  assert.equal(rawSessionText.includes(PNG_1X1_BASE64), false, 'persisted session JSON must never contain raw base64');

  const detail = service.getSessionDetail({ sessionId: directRun.sessionId });
  assert.equal(detail.ok, true);
  assert.deepEqual(detail.session.imageInputSupport, { supported: true });
  assert.equal(detail.session.turns[0].images[0].name, 'outside-screenshot.png');
  assert.equal(detail.session.turns[1].images[0].name, 'clip.png');

  const readImg = service.readSessionImage({ sessionId: directRun.sessionId, turnIndex: 1, imageIndex: 0 });
  assert.equal(readImg.ok, true);
  assert.equal(readImg.mimeType, 'image/png');
  assert.equal(readImg.dataUrl, `data:image/png;base64,${PNG_1X1_BASE64}`);

  const attachDir = sessionAttachmentsDirPath(dataDir, directRun.sessionId);
  assert.equal(existsSync(attachDir), true);
  const delRes = service.deleteSession({ sessionId: directRun.sessionId });
  assert.equal(delRes.ok, true);
  assert.equal(existsSync(attachDir), false, 'deleting session must clean up staged attachments');

  // 2. Direct-API ask adds image compatibility hint on 400 payload rejection
  const rejectedAsk = await service.ask({
    target: 'p_openai::gpt-vision',
    prompt: 'trigger-400',
    images: [pngPath]
  });
  assert.equal(rejectedAsk.ok, false);
  assert.match(rejectedAsk.error, /Check that the model supports image input/);

  // 3. Direct-API rejects Gemini GIF and explicit imageInput:false models cleanly
  const geminiGif = await service.ask({
    target: 'p_gemini::gemini-2.5-pro',
    prompt: 'Check gif',
    images: [gifPath]
  });
  assert.equal(geminiGif.ok, false);
  assert.equal(geminiGif.code, 'unsupported-image-input');

  const textOnlyRun = await service.runWorker({
    target: 'p_openai::deepseek-text',
    prompt: 'Check shot',
    cwd,
    images: [pngPath]
  });
  assert.equal(textOnlyRun.ok, false);
  assert.equal(textOnlyRun.code, 'unsupported-images');

  const textOnlySession = await service.runWorker({
    target: 'p_openai::deepseek-text',
    prompt: 'Text only task',
    cwd
  });
  assert.equal(textOnlySession.ok, true);
  assert.deepEqual(service.getSessionDetail({ sessionId: textOnlySession.sessionId }).session.imageInputSupport, {
    supported: false,
    reason: 'model-images-unsupported'
  });

  // 4. Claude worker receives base64 images
  const claudeRun = await service.runWorker({
    target: 'claude::default',
    prompt: 'Review screenshot',
    cwd,
    images: [pngPath]
  });
  assert.equal(claudeRun.ok, true);
  assert.equal(claudeCalls[0].images.length, 1);
  assert.equal(claudeCalls[0].images[0].data, PNG_1X1_BASE64);

  // 5. Codex follow-up stages inline UI attachment to disk so Codex CLI gets a real file path
  const codexRun = await service.runWorker({
    target: 'codex::default',
    prompt: 'Initial codex turn',
    cwd
  });
  assert.equal(codexRun.ok, true);
  const codexFollow = await service.continueWorker({
    sessionId: codexRun.sessionId,
    prompt: 'Check pasted screenshot',
    images: [{ name: 'pasted.png', mimeType: 'image/png', data: PNG_1X1_BASE64 }]
  });
  assert.equal(codexFollow.ok, true);
  assert.equal(codexCalls[1].images.length, 1);
  assert.equal(existsSync(codexCalls[1].images[0]), true);

  // 6. Companion adapter honors capabilities.images
  const visionComp = await service.runWorker({
    target: 'mod:vision-mod::v1',
    prompt: 'Look at image',
    cwd,
    images: [pngPath]
  });
  assert.equal(visionComp.ok, true);
  assert.deepEqual(companionCalls[0].images, [pngPath]);
  assert.deepEqual(service.getSessionDetail({ sessionId: visionComp.sessionId }).session.imageInputSupport, { supported: true });

  const textCompBlocked = await service.runWorker({
    target: 'mod:text-mod::t1',
    prompt: 'Look at image',
    cwd,
    images: [pngPath]
  });
  assert.equal(textCompBlocked.ok, false);
  assert.equal(textCompBlocked.code, 'unsupported-images');

  const textCompOk = await service.runWorker({
    target: 'mod:text-mod::t1',
    prompt: 'Plain text',
    cwd
  });
  assert.equal(textCompOk.ok, true);
  assert.deepEqual(service.getSessionDetail({ sessionId: textCompOk.sessionId }).session.imageInputSupport, {
    supported: false,
    reason: 'companion-images-unsupported'
  });
});

test('subagent image UI strings localize cleanly across all 13 languages without forbidden dots', () => {
  const pairs = [
    ['添加图片（支持粘贴或拖拽）', 'Attach images (paste or drag)'],
    ['移除图片', 'Remove image'],
    ['预览图片', 'Preview image'],
    ['关闭预览', 'Close preview'],
    ['请查看附带的图片。', 'Please inspect the attached image.'],
    ['当前任务运行中，结束后可发送图片', 'Finish the running turn to attach images'],
    ['该伴生适配器不支持图片输入', 'This companion adapter does not support image input'],
    ['当前模型不支持图片输入', 'This model does not support image input'],
    ['当前子智能体不支持图片输入', 'This subagent does not support image input'],
    ['单次最多附带 4 张图片', 'Up to 4 images per message'],
    ['仅支持 PNG、JPEG、WebP 或 GIF 图片', 'Only PNG, JPEG, WebP, or GIF images are supported'],
    ['单张图片不能超过 5 MB', 'Each image must be 5 MB or smaller'],
    ['读取图片失败', 'Failed to read image'],
    ['图片已不可用', 'Image unavailable'],
    ['释放鼠标以添加图片', 'Drop images to attach']
  ];
  for (const lang of SUPPORTED_LANGUAGES) {
    const pack = getLocalePack(lang);
    for (const [zh, en] of pairs) {
      if (lang === 'zh-CN' || lang === 'zh-TW') {
        assert.equal(FORBIDDEN_DOTS.test(zh), false, `${lang} contains forbidden dot in "${zh}"`);
        continue;
      }
      if (lang === 'en') {
        assert.equal(FORBIDDEN_DOTS.test(en), false, `en contains forbidden dot in "${en}"`);
        continue;
      }
      const rendered = pack?.uiEntries?.[en];
      assert.ok(typeof rendered === 'string' && rendered.length > 0, `${lang} missing translation for "${en}"`);
      assert.equal(FORBIDDEN_DOTS.test(rendered), false, `${lang} contains forbidden dot in "${rendered}"`);
      assert.notEqual(rendered, en, `${lang} fell back to English for "${en}"`);
    }
  }
});

test('SubagentWorkspace UI renders image attach button, handles paste and image-only send, displays turn thumbnails and lightbox, and disables button for non-vision targets', async () => {
  const panelsCode = readFileSync(join(REPO_ROOT, 'lib', 'native-panels.js'), 'utf8');
  const i18nCode = readFileSync(join(REPO_ROOT, 'lib', 'native-i18n.js'), 'utf8');
  const hookStore = new Map();
  let activeComponent = 'root';
  let hookIdx = 0;
  let pendingEffects = [];
  const React = {
    Fragment: Symbol.for('react.fragment'),
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children: children.flat(Infinity).filter(c => c !== false && c !== null && c !== undefined) } };
    },
    useState(init) {
      const key = `${activeComponent}:${hookIdx++}`;
      if (!hookStore.has(key)) hookStore.set(key, typeof init === 'function' ? init() : init);
      return [hookStore.get(key), next => hookStore.set(key, typeof next === 'function' ? next(hookStore.get(key)) : next)];
    },
    useRef(init) {
      const key = `${activeComponent}:${hookIdx++}`;
      if (!hookStore.has(key)) hookStore.set(key, { current: init });
      return hookStore.get(key);
    },
    useEffect(fn) {
      pendingEffects.push(fn);
    },
    useMemo(fn) {
      return fn();
    },
    useCallback(fn) {
      return fn;
    },
    useSyncExternalStore(_sub, getSnap) {
      return getSnap();
    }
  };
  class FakeFileReader {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,${PNG_1X1_BASE64}`;
      queueMicrotask(() => this.onload?.());
    }
  }
  const styleNodes = new Map();
  const context = vm.createContext({
    React,
    FileReader: FakeFileReader,
    MutationObserver: class { observe() {} disconnect() {} },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    window: { addEventListener() {}, removeEventListener() {}, getSelection: () => null },
    document: {
      body: { style: {}, appendChild() {} },
      head: {
        appendChild(el) { if (el?.id) styleNodes.set(el.id, el); },
        append(...els) { for (const el of els) if (el?.id) styleNodes.set(el.id, el); }
      },
      documentElement: { dataset: {} },
      getElementById: id => styleNodes.get(id) || null,
      createElement: tag => ({ tagName: String(tag || '').toUpperCase(), style: {}, dataset: {}, setAttribute() {}, remove() {} }),
      createTreeWalker: () => ({ nextNode: () => null })
    },
    dq: props => React.createElement('span', { 'data-icon': props.name }),
    Uy: props => React.createElement('button', props, ...(props.children || [])),
    XP: props => React.createElement('input', { type: 'checkbox', ...props }),
    UP: props => React.createElement('div', props),
    HC: null, IC: null, JC: null,
    console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, queueMicrotask, Promise, URL, Intl
  });
  vm.runInContext(i18nCode, context);
  vm.runInContext(panelsCode, context);

  const sentMessages = [];
  let activeSessionDetail = {
    sessionId: 'ext_ui_1',
    backend: 'api',
    role: 'Vision Worker',
    model: 'gpt-vision',
    status: 'completed',
    permission: 'workspace-write',
    imageInputSupport: { supported: true },
    updatedAt: 1000,
    turns: [
      {
        id: 'turn_1',
        prompt: 'Check shot',
        status: 'completed',
        images: [{ name: 'before.png', mimeType: 'image/png', bytes: 68, path: '/tmp/before.png' }],
        steps: [],
        finalText: 'Looks good'
      }
    ]
  };
  const env = {
    version: '2.21.0-beta.21',
    platform: 'win32',
    t: v => v,
    options: () => ({ language: 'zh-CN', externalPermission: 'workspace-write', externalSubagents: true }),
    subscribe: () => () => {},
    revision: () => 1,
    getExternalWorkerStatus: async () => ({
      ok: true,
      active: [],
      recent: [{ sessionId: activeSessionDetail.sessionId, backend: activeSessionDetail.backend, role: activeSessionDetail.role, model: activeSessionDetail.model, status: 'completed', updatedAt: activeSessionDetail.updatedAt }]
    }),
    getExternalWorkerDetail: async () => ({ ok: true, session: activeSessionDetail }),
    readExternalWorkerImage: async () => ({ ok: true, name: 'before.png', mimeType: 'image/png', dataUrl: `data:image/png;base64,${PNG_1X1_BASE64}` }),
    sendExternalWorkerMessage: async (sid, prompt, permission, images) => {
      sentMessages.push({ sid, prompt, permission, images });
      return { ok: true, started: true, sessionId: sid };
    }
  };
  const panels = context.__agyPanels(env);
  function renderTree(node, path = 'root') {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, idx) => renderTree(c, `${path}[${idx}]`));
    if (typeof node.type === 'function') {
      const prevComp = activeComponent;
      const prevIdx = hookIdx;
      activeComponent = `${path}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      hookIdx = 0;
      const out = node.type(node.props);
      activeComponent = prevComp;
      hookIdx = prevIdx;
      return renderTree(out, `${path}>${node.type.name || 'fn'}`);
    }
    return { ...node, props: { ...node.props, children: renderTree(node.props?.children || [], path) } };
  }
  function findByTestId(node, id) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = findByTestId(item, id);
        if (hit) return hit;
      }
      return null;
    }
    if (node.props?.['data-testid'] === id) return node;
    return findByTestId(node.props?.children || [], id);
  }
  async function flushRender() {
    pendingEffects = [];
    const tree = renderTree(React.createElement(panels.SubagentWorkspaceView, { initialSessionId: activeSessionDetail.sessionId, mode: 'docked' }));
    const effects = pendingEffects.splice(0);
    for (const fx of effects) fx();
    await new Promise(r => setTimeout(r, 15));
    return tree;
  }

  await flushRender();
  await flushRender();
  let tree = await flushRender();
  const attachBtn = findByTestId(tree, 'agy-ext-subagent-attach-image');
  assert.ok(attachBtn, 'attach image button should render');
  assert.equal(Boolean(attachBtn.props.disabled), false);

  const turnImgBtn = findByTestId(tree, 'agy-subws-turn-img-0-0');
  assert.ok(turnImgBtn, 'sent turn image thumbnail should load via readExternalWorkerImage');

  // Paste an image into the composer textarea
  const textarea = findByTestId(tree, 'agy-ext-subagent-input');
  textarea.props.onPaste({
    preventDefault() {},
    clipboardData: {
      getData: () => '',
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => ({ name: 'pasted.png', type: 'image/png', size: 68 }) }]
    }
  });
  await new Promise(r => setTimeout(r, 15));
  tree = await flushRender();
  assert.ok(findByTestId(tree, 'agy-ext-subagent-pending-img-0'), 'pasted image preview tile should appear');

  // Send image-only without text -> auto supplies localized default prompt and forwards base64 attachment
  const sendBtn = findByTestId(tree, 'agy-ext-subagent-send');
  assert.equal(Boolean(sendBtn.props.disabled), false);
  await sendBtn.props.onClick();
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].prompt, '请查看附带的图片。');
  assert.deepEqual(JSON.parse(JSON.stringify(sentMessages[0].images)), [{ name: 'pasted.png', mimeType: 'image/png', data: PNG_1X1_BASE64 }]);

  // Open lightbox by clicking sent turn image
  tree = await flushRender();
  findByTestId(tree, 'agy-subws-turn-img-0-0').props.onClick();
  tree = await flushRender();
  assert.ok(findByTestId(tree, 'agy-ext-subagent-lightbox'), 'clicking thumbnail should open lightbox');
  findByTestId(tree, 'agy-ext-subagent-lightbox-close').props.onClick();
  tree = await flushRender();
  assert.equal(findByTestId(tree, 'agy-ext-subagent-lightbox'), null, 'closing lightbox should unmount it');

  // Unsupported model disables attach image button with clear tooltip
  activeSessionDetail = {
    ...activeSessionDetail,
    sessionId: 'ext_ui_2',
    model: 'deepseek-text',
    imageInputSupport: { supported: false, reason: 'model-images-unsupported' },
    updatedAt: 2000
  };
  hookStore.clear();
  await flushRender();
  tree = await flushRender();
  const disabledBtn = findByTestId(tree, 'agy-ext-subagent-attach-image');
  assert.equal(Boolean(disabledBtn.props.disabled), true);
  assert.equal(disabledBtn.props['data-pt-tip'], '当前模型不支持图片输入');
});
