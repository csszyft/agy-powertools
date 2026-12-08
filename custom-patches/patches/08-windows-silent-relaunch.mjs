import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

const marker = '/* __AGY_WINDOWS_SILENT_RELAUNCH_V2__ */';
const legacyMarker = '/* __AGY_WINDOWS_SILENT_RELAUNCH_V1__ */';

// 非 VBS 无黑窗切号补丁 V2：
// 1. 优先通过 PowerShell (-InputFormat None + detached:false + windowsHide:true，即 CREATE_NO_WINDOW)
//    调用 Windows CIM/WMI Win32_Process.Create (ShowWindow = 0) 拉起纯 Node 重启工作进程；
//    工作进程直接归属 WmiPrvSE.exe，完全脱离宿主 Electron Job Object 且无 CMD 黑窗，也不依赖 VBScript。
//    注：不能传 detached:true，否则 libuv 使用 DETACHED_PROCESS 会使 powershell.exe 5.1 控制台初始化静默空退出。
// 2. 回退顺序：wmi-node-worker -> explorer-cmd -> node-worker（确保 WMI 禁用时仍能通过 Explorer 脱离 Job Object）。
const cleanAnchor = /    const choices = \[\];\n[\s\S]*?    const startNext = \(\) => \{[\s\S]*?\n    \};/;
const v1Anchor = /    \/\* __AGY_WINDOWS_SILENT_RELAUNCH_V1__ \*\/\n[\s\S]*?    const startNext = \(\) => \{[\s\S]*?\n    \};/;

const replacement = '    ' + marker + '\n' + String.raw`    const choices = [];
    const resolvePureNodeExe = () => {
      if (typeof execPath === 'string' && /(?:^|[\\/])(?:node|agy-node)\.exe$/i.test(execPath) && existsSync(execPath)) {
        return execPath;
      }
      const candidates = [];
      if (env.APPDATA) candidates.push(join(env.APPDATA, 'Antigravity', 'bin', 'agy-node.exe'));
      for (const dir of String(env.PATH || env.Path || '').split(';')) {
        const cleanDir = dir.trim().replace(/^"|"$/g, '');
        if (cleanDir) candidates.push(join(cleanDir, 'node.exe'));
      }
      for (const cand of candidates) {
        try { if (existsSync(cand)) return cand; } catch {}
      }
      return '';
    };
    const pureNodeExe = resolvePureNodeExe();
    const psExe = env.SystemRoot
      ? join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe';
    if (pureNodeExe && existsSync(workerPath) && existsSync(psExe)) {
      const wmiScript = [
        '$e=$env:AGY_WMI_NODE;$w=$env:AGY_WMI_WORKER;$j=$env:AGY_WMI_JOB',
        'if(-not $e -or -not $w -or -not $j){exit 2}',
        '$q={param($s) [char]34+($s -replace [char]34,([char]92+[char]34))+[char]34}',
        '$cmd=(& $q $e)+[char]32+(& $q $w)+[char]32+(& $q $j)',
        '$si=New-CimInstance -ClassName Win32_ProcessStartup -Property @{ShowWindow=[uint16]0} -ClientOnly',
        '$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$cmd;ProcessStartupInformation=$si}',
        'if($r.ReturnValue -ne 0){exit 3}'
      ].join('\n');
      const encodedWmi = Buffer.from(wmiScript, 'utf16le').toString('base64');
      const wmiEnv = {
        ...cleanGuiEnv(env),
        AGY_WMI_NODE: pureNodeExe,
        AGY_WMI_WORKER: workerPath,
        AGY_WMI_JOB: jobWritePath
      };
      // 显式使用 detached: false (仅 CREATE_NO_WINDOW，无 DETACHED_PROCESS)，避免 PowerShell 5.1 控制台宿主空退出
      choices.push(['wmi-node-worker', psExe, ['-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-WindowStyle', 'Hidden', '-EncodedCommand', encodedWmi], wmiEnv, { detached: false }]);
    }
    if (useExplorerCmd !== false && isStandardDataDir && safeCmdPath(cmdPath) && existsSync(cmdPath)) {
      const explorerExe = env.SystemRoot ? join(env.SystemRoot, 'explorer.exe') : 'explorer.exe';
      choices.push(['explorer-cmd', explorerExe, [cmdPath], cleanGuiEnv(env)]);
    }
    choices.push(['node-worker', execPath, [workerPath, jobWritePath], workerEnv]);
    const startNext = () => {
      while (choices.length) {
        const [launchMethod, command, args, childEnvironment, extraOpts] = choices.shift();
        try {
          const child = spawnProcess(command, args, {
            detached: true, stdio: 'ignore', windowsHide: true, env: childEnvironment, ...(extraOpts || {})
          });
          // In particular, an asynchronous ENOENT must not crash the host. Explorer's
          // exit code does not say whether it handed off the job; only the ACK does.
          child?.on?.('error', () => {});
          child?.unref?.();
          return launchMethod;
        } catch {}
      }
      return '';
    };`;

export function apply(dir) {
  return applyModule(dir, [['lib/launcher.mjs', text => {
    if (text.includes(marker)) return { status: 'already-present' };
    if (text.includes(legacyMarker)) {
      return applyAnchorEdits(text, { marker, edits: [['windows-silent-relaunch-v2-upgrade', v1Anchor, replacement]] });
    }
    if (text.includes("'wmi-node-worker'")) {
      return { status: 'superseded', reason: '原生已内置非 VBS 静默重启链路' };
    }
    return applyAnchorEdits(text, { marker, edits: [['windows-silent-relaunch', cleanAnchor, replacement]] });
  }]]);
}
