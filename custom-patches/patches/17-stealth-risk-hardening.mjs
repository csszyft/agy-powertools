import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_STEALTH_RISK_HARDENING_V1__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });

const LOCALE_TRANSLATIONS = {
  de: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Native /swarm-Brücke und automatisches Aufwecken (Experimentell)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Standardmäßig deaktiviert für null Hintergrundabfragen. Bei Aktivierung können externe Subagenten das native /swarm-Board nutzen und die übergeordnete Sitzung nach Abschluss automatisch wecken.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Standardmäßig deaktiviert. Aktiviert nur die lokale Phasengruppierung ohne Einspeisung von Prompt-Anweisungen an den Server.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Standardmäßig deaktiviert. Die serverseitige Prompt-Injektion ist im gehärteten Modus deaktiviert; für null Anforderungsänderungen ausgeschaltet lassen.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'Standard belässt die nativen Clienteinstellungen unverändert ohne Anforderungsabfangung; andere Ziele ändern die Upstream-Kontextkonfiguration und werden nicht empfohlen.'
  },
  es: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Puente /swarm nativo y reactivación automática (Experimental)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Desactivado de forma predeterminada para evitar sondeos en segundo plano. Si se activa, permite a los subagentes externos usar el tablero /swarm nativo y reactivar automáticamente la sesión principal al finalizar.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Desactivado de forma predeterminada. Solo habilita la visualización local por etapas sin inyectar instrucciones de prompt al servidor.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Desactivado de forma predeterminada. La inyección de prompts salientes está deshabilitada en el modo reforzado; mantenlo desactivado para evitar modificar solicitudes.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'Predeterminado deja intacta la configuración nativa del cliente sin interceptar solicitudes; otros objetivos modifican la configuración de contexto saliente y no se recomiendan.'
  },
  fr: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Pont /swarm natif et réveil automatique (Expérimental)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': "Désactivé par défaut pour éviter toute interrogation en arrière-plan. Une fois activé, permet aux sous-agents externes d'utiliser le tableau /swarm natif et de réveiller automatiquement la session parente à la fin.",
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': "Désactivé par défaut. Active uniquement l'affichage local par étapes sans injecter d'instructions de prompt vers le serveur.",
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': "Désactivé par défaut. L'injection de prompts sortants est désactivée en mode renforcé ; laissez désactivé pour éviter toute modification de requête.",
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'La valeur par défaut laisse les réglages natifs du client intacts sans interception de requête ; les autres cibles modifient la configuration de contexte sortante et sont déconseillées.'
  },
  ja: {
    'Native /swarm bridge & auto-wake (Experimental)': 'ネイティブ /swarm 連携と自動復帰（実験的）',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'バックグラウンドポーリングをゼロにするため既定で無効です。有効にすると外部サブエージェントがネイティブ /swarm ボードを利用し、完了時に親セッションを自動復帰できます。',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': '既定で無効です。サーバーへのプロンプト注入を行わず、ローカルの段階グループ表示のみを有効にします。',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': '既定で無効です。強化ステルスモードでは上流プロンプト注入が無効化されているため、リクエスト改変ゼロを保つにはオフのままにしてください。',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': '既定ではクライアント標準設定を変更せずリクエスト介入もゼロです。他の値は上流コンテキスト設定を変更するため非推奨です。'
  },
  ko: {
    'Native /swarm bridge & auto-wake (Experimental)': '네이티브 /swarm 브리지 및 자동 깨우기 (실험적)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': '백그라운드 폴링 없이 유지하기 위해 기본적으로 꺼져 있습니다. 켜면 외부 서브에이전트가 네이티브 /swarm 보드를 사용하고 완료 시 상위 세션을 자동으로 깨울 수 있습니다.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': '기본적으로 꺼져 있습니다. 서버로 프롬프트 지침을 주입하지 않고 로컬 단계 그룹 표시만 활성화합니다.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': '기본적으로 꺼져 있습니다. 강화된 스텔스 모드에서는 업스트림 프롬프트 주입이 차단되므로 요청 수정을 막으려면 꺼 두세요.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': '기본값은 네이티브 클라이언트 설정을 그대로 유지하며 요청을 가로채지 않습니다. 다른 옵션은 업스트림 컨텍스트 설정을 변경하므로 권장하지 않습니다.'
  },
  'pt-BR': {
    'Native /swarm bridge & auto-wake (Experimental)': 'Ponte /swarm nativa e despertar automático (Experimental)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Desativado por padrão para evitar sondagem em segundo plano. Quando ativado, permite que subagentes externos usem o quadro /swarm nativo e despertem automaticamente a sessão pai ao concluir.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Desativado por padrão. Ativa apenas a exibição local agrupada por etapas sem injetar instruções de prompt no servidor.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Desativado por padrão. A injeção de prompts de saída está desativada no modo reforçado; mantenha desativado para evitar alterações nas requisições.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'O padrão mantém as configurações nativas do cliente intactas sem interceptar requisições; outros valores alteram a configuração de contexto de saída e não são recomendados.'
  },
  ru: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Нативный мост /swarm и автопробуждение (Экспериментально)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Отключено по умолчанию для отсутствия фонового опроса. При включении позволяет внешним субагентам использовать нативную доску /swarm и автоматически пробуждать родительскую сессию по завершении.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Отключено по умолчанию. Включает только локальную группировку этапов без добавления инструкций промпта в исходящие запросы.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Отключено по умолчанию. В усиленном режиме инъекция исходящих промптов отключена; оставьте выключенным, чтобы не изменять запросы.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'Значение по умолчанию не меняет нативные настройки клиента и не перехватывает запросы; другие значения изменяют исходящую конфигурацию контекста и не рекомендуются.'
  },
  th: {
    'Native /swarm bridge & auto-wake (Experimental)': 'สะพานเชื่อม /swarm เนทีฟและการปลุกอัตโนมัติ (ทดลอง)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'ปิดไว้เป็นค่าเริ่มต้นเพื่อไม่ให้มีการโพลเบื้องหลัง เมื่อเปิดจะอนุญาตให้ซับเอเจนต์ภายนอกใช้งานบอร์ด /swarm เนทีฟและปลุกเซสชันหลักอัตโนมัติเมื่อเสร็จงาน',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'ปิดไว้เป็นค่าเริ่มต้น เปิดใช้เฉพาะการจัดกลุ่มขั้นตอนในเครื่องโดยไม่แทรกคำสั่งพรอมต์ไปยังเซิร์ฟเวอร์',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'ปิดไว้เป็นค่าเริ่มต้น โหมดเสริมความปลอดภัยได้ปิดการแทรกพรอมต์ขาออกแล้ว แนะนำให้ปิดไว้เพื่อไม่ให้มีการแก้ไขคำขอ',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'ค่าเริ่มต้นจะไม่แก้ไขการตั้งค่าเดิมของไคลเอนต์และไม่ดักจับคำขอ ตัวเลือกอื่นจะแก้ค่าคอนเท็กซ์ขาออกจึงไม่แนะนำ'
  },
  tr: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Yerel /swarm köprüsü ve otomatik uyandırma (Deneysel)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Arka plan yoklamasını sıfır tutmak için varsayılan olarak kapalıdır. Etkinleştirildiğinde harici alt ajanların yerel /swarm panosunu kullanmasına ve tamamlandığında üst oturumu otomatik uyandırmasına izin verir.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Varsayılan olarak kapalıdır. Sunucuya herhangi bir istem talimatı eklemeden yalnızca yerel aşama gruplama görünümünü etkinleştirir.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Varsayılan olarak kapalıdır. Güçlendirilmiş gizlilik modunda giden istem enjeksiyonu devre dışıdır; sıfır istek değişikliği için kapalı tutun.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'Varsayılan seçenek yerel istemci ayarlarını değiştirmez ve istekleri araya girmeden bırakır; diğer hedefler giden bağlam yapılandırmasını değiştirir ve önerilmez.'
  },
  vi: {
    'Native /swarm bridge & auto-wake (Experimental)': 'Cầu nối /swarm gốc và tự động đánh thức (Thử nghiệm)',
    'Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.': 'Mặc định tắt để không thăm dò nền. Khi bật, cho phép tác tử phụ bên ngoài dùng bảng /swarm gốc và tự động đánh thức phiên chính khi hoàn tất.',
    'Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.': 'Mặc định tắt. Chỉ bật hiển thị gom nhóm giai đoạn cục bộ mà không chèn hướng dẫn prompt gửi lên máy chủ.',
    'Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.': 'Mặc định tắt. Chế độ tăng cường đã chặn chèn prompt gửi đi; hãy giữ tắt để không sửa đổi yêu cầu.',
    'Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.': 'Mặc định giữ nguyên cấu hình gốc của ứng dụng và không chặn sửa yêu cầu; các mức khác sẽ sửa cấu hình ngữ cảnh gửi đi và không được khuyến nghị.'
  }
};

function settings(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('externalSwarmBridge: false') && !text.includes('stageUpdates:true') && !text.includes('bundledRules: true')) {
    return superseded('Native settings already default stageUpdates, bundledRules, and externalSwarmBridge safely');
  }
  const edits = [];
  if (text.includes('syncSharedQuotaPool:false, stageUpdates:true, efficientIO:false,')) {
    edits.push(['settings-stage-updates-off', 'syncSharedQuotaPool:false, stageUpdates:true, efficientIO:false,',
      'syncSharedQuotaPool:false, stageUpdates:false, efficientIO:false,']);
  }
  if (text.includes('  bundledRules: true,')) {
    edits.push(['settings-bundled-off', '  bundledRules: true,', '  bundledRules: false,']);
  }
  edits.push(['settings-swarm-bridge', "  externalSubagents: false, externalWorkerTarget: '',",
    `  ${marker}\n  externalSubagents: false, externalSwarmBridge: false, externalWorkerTarget: '',`]);
  return edited(text, edits);
}

function nativeClient(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (!text.includes('powertools_stage_updates') && !text.includes('powertools_efficient_io') && text.includes('setExternalSwarmBridge')) {
    return superseded('Native client already removes upstream prompt injection and defaults to zero request hooks');
  }
  return edited(text, [
    ['client-bridge-flag', '  let contextLimit=0,stageUpdatesEnabled=false,efficientIOEnabled=false,runtimeEnabled=true,sidebarProjectLimit=0;',
      `  ${marker}\n  let contextLimit=0,stageUpdatesEnabled=false,efficientIOEnabled=false,externalSwarmBridgeEnabled=false,runtimeEnabled=true,sidebarProjectLimit=0;`],
    ['client-strip-configure-request', /  function configureRequest\(base(,cascadeId='')?\) \{[\s\S]*?    return config;\r?\n  \}/,
      (_m, cidParam = '') => cidParam
        ? `  // 零上行提示词注入硬化：彻底移除提示词段改写，仅在用户显式开启单会话上下文目标时保留纯数值阈值
  function configureRequest(base,cascadeId='') {
    const effectiveLimit=typeof resolveEffectiveContextLimit==='function'?resolveEffectiveContextLimit(cascadeId):0;
    if(!(effectiveLimit>0))return base;
    const config=tc(I.CascadeConfigSchema,base);
    config.checkpointConfig=Wb(I.CheckpointConfigSchema,{...config.checkpointConfig,maxTokenLimit:effectiveLimit,tokenThreshold:effectiveLimit});
    return config;
  }`
        : '  // 零上行指纹硬化：彻底熔断所有对上行请求配置的注入，保持原生配置原样透传\n  function configureRequest(base) {\n    return base;\n  }'],
    ['client-resolve-unwrapped', /    const hasConfigOverride=[^\n]+;\r?\n    if\(typeof (?:globalThis\[hookNames\.resolve\]|getHook\(hookNames\.resolve\)|readNativeHook\(hookNames\.resolve\))==='function'\)\{[\s\S]*?      \}:originalResolve\)?;\r?\n    \}/,
      `    const hasSessionLimitOverride=typeof sessionContextLimits!=='undefined'&&sessionContextLimits.size>0;
    const _curResolve=typeof readNativeHook==='function'?readNativeHook(hookNames.resolve):(typeof getHook==='function'?getHook(hookNames.resolve):globalThis[hookNames.resolve]);
    if(typeof _curResolve==='function'){
      originalResolve ||= _curResolve;
      const _nextResolve=runtimeEnabled&&hasSessionLimitOverride?function(...args){
        const config=originalResolve.apply(this,args);
        if(args.some(isAutoCommitRequest))return config;
        const cid=typeof extractExplicitCascadeId==='function'?extractExplicitCascadeId(args):'';
        return cid&&sessionContextLimits.has(cid)?configureRequest(config,cid):config;
      }:originalResolve;
      if(typeof writeNativeHook==='function')writeNativeHook(hookNames.resolve,_nextResolve);
      else if(typeof setHook==='function')setHook(hookNames.resolve,_nextResolve);
      else globalThis[hookNames.resolve]=_nextResolve;
    }`],
    ['client-send-remove-override-flag', /        const edit=runtimeEnabled&&pendingEdit&&payload\?\.cascadeId===pendingEdit\.cascadeId\?pendingEdit:null;\r?\n        const activeConfigOverride=runtimeEnabled&&\([^\n]+\);/,
      `        const edit=runtimeEnabled&&pendingEdit&&payload?.cascadeId===pendingEdit.cascadeId?pendingEdit:null;
        const activeSessionLimit=Boolean(runtimeEnabled&&typeof cid!=='undefined'&&cid&&typeof sessionContextLimits!=='undefined'&&sessionContextLimits.has(cid));`],
    ['client-send-edit-clean', /([ \t]*)\.\.\.\(payload\.fileComments\?\.length\?\{\}:\{fileComments:edit\.comments\.fileComments\}\),\r?\n[ \t]*cascadeConfig:activeConfigOverride\?configureRequest\(Wb\(I\.CascadeConfigSchema,payload\.cascadeConfig\|\|\{\}\)(?:,cid)?\):payload\.cascadeConfig/,
      (_m, indent) => `${indent}...(payload.fileComments?.length?{}:{fileComments:edit.comments.fileComments}),\n${indent}cascadeConfig:activeSessionLimit?configureRequest(Wb(I.CascadeConfigSchema,payload.cascadeConfig||{}),cid):payload.cascadeConfig`],
    ['client-send-passthrough', /        const configured=activeConfigOverride\?\{\.\.\.payload,cascadeConfig:configureRequest\(Wb\(I\.CascadeConfigSchema,payload\.cascadeConfig\|\|\{\}\)(?:,cid)?\)\}:payload;/,
      '        const configured=activeSessionLimit?{...payload,cascadeConfig:configureRequest(Wb(I.CascadeConfigSchema,payload.cascadeConfig||{}),cid)}:payload;'],
    ['client-setters-hardened', /  function setContextLimit\(limit\) \{\r?\n    if \(!(?:\[0,256000,500000,1000000\]|VALID_CONTEXT_LIMITS)\.includes\(limit\)\) throw new Error\('不支持的上下文上限'\);\r?\n    contextLimit=limit;installRequestOverrides\(\);\r?\n  \}([\s\S]*?)  function setEfficientIO\(enabled\)\{efficientIOEnabled=enabled===true;installRequestOverrides\(\);\}/,
      (_m, between) => `  function setContextLimit(limit) {
    if (!(typeof VALID_CONTEXT_LIMITS !== 'undefined' ? VALID_CONTEXT_LIMITS : [0,256000,500000,1000000]).includes(limit)) throw new Error('不支持的上下文上限');
    contextLimit=0;installRequestOverrides();
  }${between}  function setEfficientIO(enabled){efficientIOEnabled=false;installRequestOverrides();}
  function setExternalSwarmBridge(enabled){externalSwarmBridgeEnabled=enabled===true;installRequestOverrides();}`],
    ['client-export-bridge-setter', 'setStageUpdates, setEfficientIO, setSidebarProjectLimit,',
      'setStageUpdates, setEfficientIO, setExternalSwarmBridge, setSidebarProjectLimit,']
  ]);
}

function nativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('externalSwarmBridge: false') && text.includes('setExternalSwarmBridge?.(')) {
    return superseded('Native UI already defaults externalSwarmBridge/stageUpdates safely and forwards setExternalSwarmBridge');
  }
  const edits = [];
  if (text.includes('responseBranch: true, bundledRules: true, messageEdit: true,')) {
    edits.push(['ui-defaults-bundled-off', 'responseBranch: true, bundledRules: true, messageEdit: true,',
      'responseBranch: true, bundledRules: false, messageEdit: true,']);
  }
  if (text.includes('syncSharedQuotaPool:false, stageUpdates:true, efficientIO:false,')) {
    edits.push(['ui-defaults-stage-off', 'syncSharedQuotaPool:false, stageUpdates:true, efficientIO:false,',
      'syncSharedQuotaPool:false, stageUpdates:false, efficientIO:false,']);
  }
  edits.push(['ui-defaults-bridge-off', "externalSubagents: false, externalWorkerTarget: '',",
    "externalSubagents: false, externalSwarmBridge: false, externalWorkerTarget: '',"]);
  edits.push(['ui-apply-options-stealth', /(?:if\(!options\.enabled\|\|options\.officePreview!==true\|\|isOfficeSshWindow\(\)\)\{disposeOfficePreviewRuntime\(\);\}else if\(globalThis\.__agyOfficePreview\)\{syncNativeOfficePreview\(\);\}[^\n]*?|if\(!options\.enabled\)\{cancelAutoSwitch\(\);\}[^\n]*?)adapter\.setEnabled\?\.\(options\.enabled\);[^\n]*?adapter\.setSidebarProjectLimit\?\.\(options\.sidebarProjectLimit\);[^\n]*?autoAllowController\?\.sync\?\.\(\);conversationCollapseController\?\.sync\?\.\(\);\};/,
    match => `${marker}${match.replace(
      'adapter.setEnabled?.(options.enabled);',
      'if(!options.enabled||!options.multiAccount||!options.autoSwitchAccount){cancelAutoSwitch();}adapter.setEnabled?.(options.enabled);'
    ).replace(
      'adapter.setSidebarProjectLimit?.(options.sidebarProjectLimit);',
      'adapter.setSidebarProjectLimit?.(options.sidebarProjectLimit);adapter.setExternalSwarmBridge?.(Boolean(options.enabled&&options.externalSubagents&&options.externalSwarmBridge));'
    )}`]);
  return edited(text, edits);
}

function nativePanels(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('agy-setting-external-swarm-bridge') && text.includes('Native /swarm bridge & auto-wake (Experimental)')) {
    return superseded('Native panels already expose externalSwarmBridge toggle and hardened risk copy');
  }
  return edited(text, [
    ['panels-swarm-bridge-toggle', /          h\('div',\{className:'pt-bubble-head pt-beam-subrow pt-sub-toggle-row','data-testid':'agy-setting-row-externalPermission'\},[\s\S]*?            permPickerEl\),/,
      match => `          ${marker}
${match}
          h('div',{className:'pt-bubble-head pt-beam-subrow pt-sub-toggle-row','data-testid':'agy-setting-row-externalSwarmBridge'},
            h('div',{className:'pt-bubble-meta'},
              h('div',{className:'pt-bubble-title'},text('原生 /swarm 蜂群桥接与自动唤醒（实验性）','Native /swarm bridge & auto-wake (Experimental)')),
              h('div',{className:'pt-muted',id:'agy-setting-description-externalSwarmBridge',style:{fontSize:12,marginTop:2}},text('默认关闭以保持零后台轮询。开启后允许外部子智能体读写原生 /swarm 讨论板并在完成时自动唤醒主会话。','Disabled by default for zero background polling. When enabled, allows external subagents to use the native /swarm board and auto-wake the parent session on completion.'))),
            h(XP,{
              checked:Boolean(options.externalSwarmBridge),
              onCheckedChange:externalSwarmBridge=>{void env.change({externalSwarmBridge});},
              'aria-label':text('原生 /swarm 蜂群桥接与自动唤醒（实验性）','Native /swarm bridge & auto-wake (Experimental)'),
              'aria-describedby':'agy-setting-description-externalSwarmBridge',
              'data-testid':'agy-setting-external-swarm-bridge'
            })),`],
    ['panels-stage-efficient-copy', `            {
              id:'stageUpdates',
              search:[text('阶段汇报','Stage updates'),text('类 Codex，Agent 在工作时会实时汇报当前进度。','Codex-style live progress updates while the agent is working.'),'Stage updates','stage','codex','progress','阶段','汇报'],
              render:()=>[toggle('stageUpdates',text('阶段汇报','Stage updates'),text('类 Codex，Agent 在工作时会实时汇报当前进度。','Codex-style live progress updates while the agent is working.'))]
            },
            {
              id:'efficientIO',
              search:[text('并行检索与读取','Parallel search & read'),text('引导 Agent 在同一轮合并搜索与读取相关文件，减少来回调用轮次、加快响应速度。','Guide the agent to batch file searches and reads in one turn to reduce round trips.'),'Parallel search & read','parallel','batch','io','并行','检索','读取'],
              render:()=>[toggle('efficientIO',text('并行检索与读取','Parallel search & read'),text('引导 Agent 在同一轮合并搜索与读取相关文件，减少来回调用轮次、加快响应速度。','Guide the agent to batch file searches and reads in one turn to reduce round trips.'))]
            },`,
      `            {
              id:'stageUpdates',
              search:[text('阶段汇报','Stage updates'),text('默认关闭。仅启用本地阶段分段展示，不向服务端注入任何上行提示词。','Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.'),'Stage updates','stage','codex','progress','阶段','汇报'],
              render:()=>[toggle('stageUpdates',text('阶段汇报','Stage updates'),text('默认关闭。仅启用本地阶段分段展示，不向服务端注入任何上行提示词。','Disabled by default. Enables local stage grouping display only without injecting any upstream prompt instructions.'))]
            },
            {
              id:'efficientIO',
              search:[text('并行检索与读取','Parallel search & read'),text('默认关闭。本地隐身加固模式下已熔断上行提示词注入，保持关闭以维持零请求改写。','Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.'),'Parallel search & read','parallel','batch','io','并行','检索','读取'],
              render:()=>[toggle('efficientIO',text('并行检索与读取','Parallel search & read'),text('默认关闭。本地隐身加固模式下已熔断上行提示词注入，保持关闭以维持零请求改写。','Disabled by default. Upstream prompt injection is disabled in hardened stealth mode; keep off for zero request modification.'))]
            },`],
    ['panels-context-limit-copy', `            {
              id:'contextLimit',
              search:[text('上下文目标','Context target'),text('选择“默认”时不改动客户端原生配置；其余档位从下次请求起生效。','Default leaves native client settings untouched; other targets apply on the next request.'),'Context target','context','limit','256k','500k','1m','experimental','上下文','目标','上限'],
              render:()=>[h(UP,{key:'contextLimit',label:text('上下文目标','Context target'),description:text('选择“默认”时不改动客户端原生配置；其余档位从下次请求起生效。','Default leaves native client settings untouched; other targets apply on the next request.'),'data-testid':'agy-setting-row-contextLimit',rightElement:h(Select,{value:options.contextLimit,onChange:limit=>{void env.change({contextLimit:Number(limit)});},label:text('上下文目标','Context target'),testId:'agy-context-limit',items:[[0,text('默认','Default')],[256000,'256K'],[500000,'500K'],[1000000,'1M']]})})]
            },`,
      `            {
              id:'contextLimit',
              search:[text('上下文目标','Context target'),text('选择“默认”时不改动客户端原生配置且保持零请求拦截；选择其他档位会改写上行上下文配置，建议保持默认。','Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.'),'Context target','context','limit','256k','500k','1m','experimental','上下文','目标','上限'],
              render:()=>[h(UP,{key:'contextLimit',label:text('上下文目标','Context target'),description:text('选择“默认”时不改动客户端原生配置且保持零请求拦截；选择其他档位会改写上行上下文配置，建议保持默认。','Default leaves native client settings untouched with zero request interception; other targets modify upstream context config and are not recommended.'),'data-testid':'agy-setting-row-contextLimit',rightElement:h(Select,{value:options.contextLimit,onChange:limit=>{void env.change({contextLimit:Number(limit)});},label:text('上下文目标','Context target'),testId:'agy-context-limit',items:[[0,text('默认','Default')],[256000,'256K'],[500000,'500K'],[1000000,'1M']]})})]
            },`],
    ['panels-search-swarm-bridge', "text('工作区权限','Workspace permission'),",
      "text('工作区权限','Workspace permission'),text('原生 /swarm 蜂群桥接与自动唤醒（实验性）','Native /swarm bridge & auto-wake (Experimental)'),'swarm','蜂群','自动唤醒','externalSwarmBridge',"]
  ]);
}

function patchLocale(lang) {
  const entries = LOCALE_TRANSLATIONS[lang];
  return text => {
    if (text.includes(marker)) return { status: 'already-present' };
    if (text.includes('"Native /swarm bridge & auto-wake (Experimental)"')) {
      return superseded(`Native locale ${lang} already includes stealth hardening strings`);
    }
    return edited(text, [
      [`locale-${lang}-stealth`, /((?:uiEntries|"uiEntries")\s*:\s*\{)(\r?\n)/, (_m, head, nl) => {
        const lines = Object.entries(entries).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
        return `${head}${nl}    ${marker}${nl}${lines.join(nl)}${nl}`;
      }]
    ]);
  };
}

export function apply(dir) {
  const targets = [
    ['lib/settings.mjs', settings],
    ['lib/native-client.js', nativeClient],
    ['lib/native-ui.js', nativeUi],
    ['lib/native-panels.js', nativePanels]
  ];
  for (const lang of Object.keys(LOCALE_TRANSLATIONS)) {
    const rel = `lib/locales/${lang}.mjs`;
    if (existsSync(join(dir, rel))) targets.push([rel, patchLocale(lang)]);
  }
  return applyModule(dir, targets);
}
