import { execFile } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { normalizeEmail } from './config.mjs';

const execFileAsync = promisify(execFile);

// Windows Restart Manager (rstrtmgr.dll) + CreateFileW FILE_SHARE_DELETE 探测 + 进程树扫描脚本
// 纯用户态运行（零管理员权限依赖、CREATE_NO_WINDOW 零黑框、只读零破坏）
const WIN32_SWITCH_GUARD_CS = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using ComTypes = System.Runtime.InteropServices.ComTypes;

public static class PtModSwitchGuard {
  private const int RmRebootReasonNone = 0;
  private const int CCH_RM_MAX_APP_NAME = 255;
  private const int CCH_RM_MAX_SVC_NAME = 63;
  private const int ERROR_MORE_DATA = 234;
  private const uint DELETE = 0x00010000;
  private const uint FILE_SHARE_READ = 0x00000001;
  private const uint FILE_SHARE_WRITE = 0x00000002;
  private const uint FILE_SHARE_DELETE = 0x00000004;
  private const uint OPEN_EXISTING = 3;
  private const uint FILE_ATTRIBUTE_NORMAL = 0x00000080;
  private const uint PROCESS_TERMINATE = 0x0001;

  [StructLayout(LayoutKind.Sequential)]
  public struct RM_UNIQUE_PROCESS {
    public int dwProcessId;
    public ComTypes.FILETIME ProcessStartTime;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_APP_NAME + 1)]
    public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_SVC_NAME + 1)]
    public string strServiceShortName;
    public int ApplicationType;
    public uint AppStatus;
    public uint TSSessionId;
    [MarshalAs(UnmanagedType.Bool)]
    public bool bRestartable;
  }

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  private static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, StringBuilder strSessionKey);

  [DllImport("rstrtmgr.dll")]
  private static extern int RmEndSession(uint dwSessionHandle);

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  private static extern int RmRegisterResources(
    uint dwSessionHandle,
    uint nFiles,
    string[] rgsFilenames,
    uint nApplications,
    [In] RM_UNIQUE_PROCESS[] rgApplications,
    uint nServices,
    string[] rgsServiceNames
  );

  [DllImport("rstrtmgr.dll")]
  private static extern int RmGetList(
    uint dwSessionHandle,
    out uint pnProcInfoNeeded,
    ref uint pnProcInfo,
    [In, Out] RM_PROCESS_INFO[] rgAffectedApps,
    ref uint lpdwRebootReasons
  );

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern IntPtr CreateFileW(
    string lpFileName,
    uint dwDesiredAccess,
    uint dwShareMode,
    IntPtr lpSecurityAttributes,
    uint dwCreationDisposition,
    uint dwFlagsAndAttributes,
    IntPtr hTemplateFile
  );

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

  public static int ProbeDeleteShareError(string filePath) {
    IntPtr h = CreateFileW(
      filePath,
      DELETE,
      FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
      IntPtr.Zero,
      OPEN_EXISTING,
      FILE_ATTRIBUTE_NORMAL,
      IntPtr.Zero
    );
    if (h == new IntPtr(-1) || h == IntPtr.Zero) {
      return Marshal.GetLastWin32Error();
    }
    CloseHandle(h);
    return 0;
  }

  public static bool CannotTerminateProcess(int pid) {
    IntPtr h = OpenProcess(PROCESS_TERMINATE, false, pid);
    if (h == IntPtr.Zero) {
      int err = Marshal.GetLastWin32Error();
      return err == 5;
    }
    CloseHandle(h);
    return false;
  }

  public static RM_PROCESS_INFO[] GetFileHolders(string[] filePaths) {
    if (filePaths == null || filePaths.Length == 0) return new RM_PROCESS_INFO[0];
    uint handle;
    StringBuilder key = new StringBuilder(64);
    int res = RmStartSession(out handle, 0, key);
    if (res != 0) return new RM_PROCESS_INFO[0];
    try {
      res = RmRegisterResources(handle, (uint)filePaths.Length, filePaths, 0, null, 0, null);
      if (res != 0) return new RM_PROCESS_INFO[0];
      uint needed = 0;
      uint count = 0;
      uint reason = RmRebootReasonNone;
      res = RmGetList(handle, out needed, ref count, null, ref reason);
      if (res == ERROR_MORE_DATA && needed > 0) {
        RM_PROCESS_INFO[] infos = new RM_PROCESS_INFO[needed];
        count = needed;
        res = RmGetList(handle, out needed, ref count, infos, ref reason);
        if (res == 0) {
          RM_PROCESS_INFO[] trimmed = new RM_PROCESS_INFO[count];
          Array.Copy(infos, trimmed, count);
          return trimmed;
        }
      }
      return new RM_PROCESS_INFO[0];
    } finally {
      RmEndSession(handle);
    }
  }
}
`;

const WIN32_SWITCH_GUARD_PS = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition $env:PTMOD_GUARD_CS

$req = ConvertFrom-Json $env:PTMOD_GUARD_REQ
$files = @($req.files)

$allProcs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine
$procById = @{}
foreach ($p in $allProcs) {
  $procById[[int]$p.ProcessId] = $p
}

$fileLocks = @()
foreach ($f in $files) {
  $path = [System.IO.Path]::GetFullPath([string]$f.path)
  if (-not [System.IO.File]::Exists($path)) { continue }
  $cands = @()
  if ($f.candidatePaths) {
    foreach ($cp in @($f.candidatePaths)) {
      if ($cp) {
        $fullCp = [System.IO.Path]::GetFullPath([string]$cp)
        if ($cands -notcontains $fullCp) { $cands += $fullCp }
      }
    }
  }
  if ($cands.Count -eq 0) { $cands = @($path) }
  $shareErr = [PtModSwitchGuard]::ProbeDeleteShareError($path)
  $holders = @()
  foreach ($h in [PtModSwitchGuard]::GetFileHolders([string[]]$cands)) {
    $hPid = [int]$h.Process.dwProcessId
    $pInfo = $procById[$hPid]
    $cmd = if ($pInfo -and $pInfo.CommandLine) { [string]$pInfo.CommandLine } else { "" }
    if ($cmd.Length -gt 260) { $cmd = $cmd.Substring(0, 260) }
    $holders += [PSCustomObject]@{
      pid = $hPid
      appName = [string]$h.strAppName
      name = if ($pInfo -and $pInfo.Name) { [string]$pInfo.Name } else { "" }
      parentPid = if ($pInfo) { [int]$pInfo.ParentProcessId } else { 0 }
      exe = if ($pInfo -and $pInfo.ExecutablePath) { [string]$pInfo.ExecutablePath } else { "" }
      cmd = $cmd
    }
  }
  if ($holders.Count -gt 0 -or $shareErr -eq 32 -or $shareErr -eq 33) {
    $fileLocks += [PSCustomObject]@{
      id = [string]$f.id
      label = [string]$f.label
      path = $path
      shareDeleteBlocked = [bool]($shareErr -eq 32 -or $shareErr -eq 33)
      shareError = $shareErr
      holders = $holders
    }
  }
}

$suspectProcs = @()
foreach ($p in $allProcs) {
  $procId = [int]$p.ProcessId
  $n = [string]$p.Name
  $cmd = if ($p.CommandLine) { [string]$p.CommandLine } else { "" }
  $matchName = $n -match '^(?i)(antigravity|language_server[\w.-]*|agy|code|code - insiders|cursor|windsurf)\.exe$'
  $matchCmd = $cmd -match '(?i)(antigravity-cockpit|antigravity-manager|antigravity-switcher|antigravity2api|@google/agy|antigravity-cli|app_storage\.json|credential-user-scope)'
  if ($matchName -or $matchCmd) {
    $cannotTerm = $false
    if ($n -match '^(?i)(antigravity|language_server[\w.-]*|agy)\.exe$') {
      $cannotTerm = [PtModSwitchGuard]::CannotTerminateProcess($procId)
    }
    $shortCmd = if ($cmd.Length -gt 280) { $cmd.Substring(0, 280) } else { $cmd }
    $suspectProcs += [PSCustomObject]@{
      pid = $procId
      parentPid = [int]$p.ParentProcessId
      name = $n
      exe = if ($p.ExecutablePath) { [string]$p.ExecutablePath } else { "" }
      cmd = $shortCmd
      cannotTerminate = $cannotTerm
    }
  }
}

$out = [PSCustomObject]@{
  ok = $true
  selfPid = $PID
  fileLocks = $fileLocks
  suspectProcs = $suspectProcs
}
$out | ConvertTo-Json -Depth 6 -Compress
`;

const FAILURE_REASON_MESSAGES = {
  'credential-writers-still-running': {
    zh: '检测到外部凭据写入进程（如 agy CLI 或 VS Code 插件拉起的 language_server）仍在运行，切号器为防串号自动中止了凭据覆盖',
    en: 'External credential writer process (e.g. agy CLI or VS Code language_server) remained active; switch aborted to prevent account corruption'
  },
  'profile-cleanup-failed': {
    zh: '切号时无法更新 app_storage.json 或清理 credential-user-scope（JSON/缓存文件被外部进程锁定占用）',
    en: 'Failed to update app_storage.json or clear credential-user-scope (file locked by an external process)'
  },
  'elevated-process-running': {
    zh: '存在以管理员权限运行的 Antigravity 或 language_server 进程，普通权限切号器无法将其关闭',
    en: 'An elevated (Administrator) Antigravity or language_server process could not be closed'
  },
  'credential-readback-mismatch': {
    zh: '写入系统凭据库后回读校验不一致（可能被外部切号工具、VS Code 插件或后台 CLI 瞬间覆写）',
    en: 'System credential readback mismatched immediately after write (likely overwritten by an external tool or CLI)'
  },
  'credential-mismatch': {
    zh: '目标账号在本地凭据库中的备份邮箱与目标不一致',
    en: 'Saved vault credential email did not match target account'
  },
  'credential-switch-failed': {
    zh: '写入系统活跃凭据库失败（凭据管理器被占用或拒绝访问）',
    en: 'Failed to write target credential into system credential vault'
  },
  'desktop-account-mismatch': {
    zh: '客户端重启后实际登录账号与目标不一致（常见于 app_storage.json 或系统凭据被外部 CLI / VS Code 插件覆写，或目标 RT 已过期失效）',
    en: 'Desktop restarted into a different account (often caused by external CLI/VS Code plugin overwriting app_storage.json or vault, or an expired RT)'
  },
  'desktop-credential-mismatch': {
    zh: '客户端重启后桌面登录态与系统凭据库不一致',
    en: 'Desktop login identity did not match active system credential after restart'
  },
  'switch-confirmation-timeout': {
    zh: '客户端重启后超时未能确认目标账号登录态',
    en: 'Timed out waiting for restarted client to confirm target account'
  }
};

export function resolveMonitoredSwitchFiles(paths, env = process.env, platform = process.platform) {
  let userDataDir = '';
  if (platform === 'win32') {
    userDataDir = join(env.APPDATA || join(paths.home, 'AppData', 'Roaming'), 'Antigravity');
  } else if (platform === 'darwin') {
    userDataDir = join(paths.home, 'Library', 'Application Support', 'Antigravity');
  } else {
    userDataDir = join(env.XDG_CONFIG_HOME || join(paths.home, '.config'), 'Antigravity');
  }
  return [
    { id: 'app_storage', label: 'app_storage.json', path: join(userDataDir, 'app_storage.json') },
    { id: 'credential_scope', label: 'credential-user-scope', path: join(userDataDir, 'credential-user-scope') },
    { id: 'state_vscdb', label: 'state.vscdb', path: join(userDataDir, 'User', 'globalStorage', 'state.vscdb') },
    { id: 'pt_accounts', label: 'accounts.json', path: paths.powertoolsAccountsPath }
  ];
}

export function classifyExternalProcess(proc = {}, parentMap = new Map()) {
  const name = String(proc.name || proc.appName || '').trim();
  const lower = name.toLowerCase();
  const cmd = String(proc.cmd || '').toLowerCase();
  const parent = parentMap.get(Number(proc.parentPid)) || null;
  const parentName = String(parent?.name || '').toLowerCase();

  if (lower === 'agy.exe' || cmd.includes('@google/agy') || cmd.includes('antigravity-cli')) {
    return {
      category: 'cli',
      categoryZh: 'Antigravity CLI 命令行',
      categoryEn: 'Antigravity CLI',
      displayName: name || 'agy.exe'
    };
  }
  if (cmd.includes('gemini-cli') || cmd.includes('@google/gemini-cli')) {
    return {
      category: 'cli',
      categoryZh: 'Gemini CLI 命令行',
      categoryEn: 'Gemini CLI',
      displayName: name || 'node.exe (gemini-cli)'
    };
  }
  if (/^(?:code|code - insiders|cursor|windsurf)(?:\.exe)?$/i.test(lower) || /^(?:code|code - insiders|cursor|windsurf)(?:\.exe)?$/i.test(parentName)) {
    const editorLabel = lower.includes('cursor') || parentName.includes('cursor')
      ? 'Cursor'
      : lower.includes('windsurf') || parentName.includes('windsurf')
        ? 'Windsurf'
        : 'VS Code';
    return {
      category: 'vscode-plugin',
      categoryZh: `${editorLabel} 插件 / 扩展宿主`,
      categoryEn: `${editorLabel} Extension`,
      displayName: parentName && !lower.includes('code') ? `${name} (${editorLabel})` : (name || `${editorLabel}.exe`)
    };
  }
  if (/^language_server[\w.-]*(?:\.exe)?$/i.test(lower)) {
    return {
      category: 'external-ls',
      categoryZh: '外部孤立 language_server 进程',
      categoryEn: 'External language_server',
      displayName: name
    };
  }
  if (/cockpit|switcher|account|manager|antigravity2api|cliproxy|cpa/i.test(`${lower} ${cmd}`)) {
    return {
      category: 'external-tool',
      categoryZh: '第三方切号器 / 反代工具',
      categoryEn: '3rd-party Switcher / Proxy',
      displayName: name || 'external-tool'
    };
  }
  if (/^(?:pwsh|powershell|cmd|python|python3|go|node)(?:\.exe)?$/i.test(lower)) {
    return {
      category: 'cli',
      categoryZh: '外部脚本 / CLI 进程',
      categoryEn: 'External CLI / Script',
      displayName: name
    };
  }
  return {
    category: 'external-process',
    categoryZh: '外部占用进程',
    categoryEn: 'External Process',
    displayName: name || proc.appName || `PID ${proc.pid}`
  };
}

function collectOwnAntigravityTreePids(suspectProcs = [], selfSidecarPid = process.pid, helperPids = new Set()) {
  const own = new Set([selfSidecarPid, ...helperPids].filter(n => Number.isInteger(n) && n > 0));
  const byPid = new Map();
  for (const p of suspectProcs) {
    if (Number.isInteger(p?.pid) && p.pid > 0) byPid.set(p.pid, p);
  }

  // 识别当前正常运行的 Antigravity Desktop 进程与配套 sidecar（非无法关闭的管理员提权孤儿）
  for (const p of suspectProcs) {
    const lower = String(p.name || '').toLowerCase();
    const cmd = String(p.cmd || '');
    if (p.cannotTerminate) continue;
    if (lower === 'antigravity.exe') {
      own.add(p.pid);
    } else if (/agy-powertools(?:-mods-[a-z0-9-]+)?[\\/]+sidecars[\\/]/i.test(cmd)) {
      own.add(p.pid);
    }
  }

  // 仅将归属于当前 Antigravity 进程树的内置 language_server 与 Antigravity 子进程加入白名单
  // （避免把终端中启动的 agy.exe 或外部脚本误归入白名单）
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of suspectProcs) {
      if (own.has(p.pid) || p.cannotTerminate) continue;
      const lower = String(p.name || '').toLowerCase();
      if (
        own.has(p.parentPid) &&
        (lower === 'antigravity.exe' || /^language_server[\w.-]*\.exe$/i.test(lower))
      ) {
        own.add(p.pid);
        changed = true;
      }
    }
  }
  return { ownPids: own, byPid };
}

function formatPidList(pids = [], isZh = true) {
  const unique = [...new Set(pids.filter(n => Number.isInteger(n) && n > 0))];
  if (!unique.length) return '';
  if (unique.length <= 5) return `PID ${unique.join(', ')}`;
  const head = unique.slice(0, 5).join(', ');
  return isZh ? `PID ${head} 等 ${unique.length} 个` : `PID ${head} (+${unique.length - 5} more)`;
}

function formatNameList(names = [], fallback = '') {
  const unique = [];
  const seen = new Set();
  for (const raw of names) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  if (!unique.length) return fallback;
  return unique.slice(0, 3).join(' / ');
}

export function analyzeSwitchTelemetry({
  rawProbe = null,
  monitoredFiles = [],
  relaunchAck = null,
  relaunchLogTail = '',
  accountsState = null,
  activeVaultMeta = null,
  appStorageEmail = '',
  rendererEmail = '',
  selfPid = process.pid
} = {}) {
  const suspectProcs = Array.isArray(rawProbe?.suspectProcs) ? rawProbe.suspectProcs : [];
  const helperPids = new Set([Number(rawProbe?.selfPid) || 0].filter(Boolean));
  const { ownPids, byPid } = collectOwnAntigravityTreePids(suspectProcs, selfPid, helperPids);

  // 按冲突类别聚合多实例（例如多个 agy.exe CLI 终端、多个外部 language_server 或多进程提权实例合并为单条精炼提示）
  const groupedConflicts = new Map();
  const suspectConflictPids = new Set();

  const upsertConflictGroup = (groupKey, seed, { pid = 0, processName = '', file = '', shareDeleteBlocked = false } = {}) => {
    let entry = groupedConflicts.get(groupKey);
    if (!entry) {
      entry = {
        ...seed,
        pids: [],
        processNames: [],
        files: [],
        shareDeleteBlocked: false
      };
      groupedConflicts.set(groupKey, entry);
    }
    if (Number.isInteger(pid) && pid > 0 && !entry.pids.includes(pid)) {
      entry.pids.push(pid);
    }
    if (processName && !entry.processNames.some(n => n.toLowerCase() === processName.toLowerCase())) {
      entry.processNames.push(processName);
    }
    if (file && !entry.files.includes(file)) {
      entry.files.push(file);
    }
    if (shareDeleteBlocked) {
      entry.shareDeleteBlocked = true;
    }
    return entry;
  };

  // 1. 先扫描会触发 relaunch-worker 中止切号或覆写凭据的外部进程（agy CLI、VS Code 插件 LS、管理员提权进程、第三方切号器）
  for (const p of suspectProcs) {
    const pid = Number(p.pid) || 0;
    if (!pid || ownPids.has(pid)) continue;
    const lower = String(p.name || '').toLowerCase();
    const cmd = String(p.cmd || '');
    if (/agy-powertools(?:-mods-[a-z0-9-]+)?/i.test(cmd)) continue;
    if (/diagnose-|switch-guard/i.test(cmd)) continue;

    if (p.cannotTerminate) {
      suspectConflictPids.add(pid);
      upsertConflictGroup(
        `elevated-process|${lower || 'unknown'}`,
        {
          kind: 'elevated-process',
          severity: 'high',
          category: 'elevated',
          categoryZh: '管理员提权进程冲突',
          categoryEn: 'Elevated Process Conflict'
        },
        { pid, processName: p.name || `PID ${pid}` }
      );
      continue;
    }

    // 纯编辑器本体若既未拉起 language_server，也未占用 Antigravity JSON 文件，则不误报
    if (/^(?:code|code - insiders|cursor|windsurf)\.exe$/i.test(lower)) {
      if (!/antigravity-cockpit|antigravity-manager|antigravity-switcher|app_storage\.json|credential-user-scope/i.test(cmd)) {
        continue;
      }
    }

    if (
      lower === 'agy.exe' ||
      /^language_server[\w.-]*\.exe$/i.test(lower) ||
      /antigravity-cockpit|antigravity-manager|antigravity-switcher|antigravity2api|@google\/agy|antigravity-cli/i.test(cmd)
    ) {
      const cls = classifyExternalProcess(p, byPid);
      const isLs = /^language_server[\w.-]*\.exe$/i.test(lower);
      const isAgyCli = lower === 'agy.exe' || /@google\/agy|antigravity-cli/i.test(cmd);
      const kind = isAgyCli ? 'cli-writer' : (isLs ? 'external-ls' : 'external-tool');
      const groupKey = isAgyCli
        ? `cli-writer|${cls.categoryEn}`
        : isLs
          ? 'external-ls'
          : `external-tool|${String(cls.displayName || '').toLowerCase()}`;
      suspectConflictPids.add(pid);
      upsertConflictGroup(
        groupKey,
        {
          kind,
          severity: 'high',
          category: cls.category,
          categoryZh: cls.categoryZh,
          categoryEn: cls.categoryEn
        },
        {
          pid,
          processName: cls.displayName,
          file: isAgyCli || isLs ? 'gemini:antigravity / app_storage.json' : ''
        }
      );
    }
  }

  // 2. 分析文件句柄与 FILE_SHARE_DELETE 锁定（同类别多进程/多文件合并展示；若无独占锁且该 PID 已在上方进程冲突中列出则避免重复提示）
  for (const lock of (Array.isArray(rawProbe?.fileLocks) ? rawProbe.fileLocks : [])) {
    const holders = Array.isArray(lock.holders) ? lock.holders : [];
    const externalHolders = holders.filter(h => !ownPids.has(Number(h.pid)));
    const fileLabel = lock.label || basename(lock.path || '');
    for (const h of externalHolders) {
      const hPid = Number(h.pid) || 0;
      if (!lock.shareDeleteBlocked && hPid > 0 && suspectConflictPids.has(hPid)) {
        continue;
      }
      const cls = classifyExternalProcess(h, byPid);
      upsertConflictGroup(
        `file-lock|${cls.category}|${String(cls.displayName || '').toLowerCase()}`,
        {
          kind: 'file-lock',
          severity: 'high',
          category: cls.category,
          categoryZh: cls.categoryZh,
          categoryEn: cls.categoryEn
        },
        {
          pid: hPid,
          processName: cls.displayName,
          file: fileLabel,
          shareDeleteBlocked: Boolean(lock.shareDeleteBlocked)
        }
      );
    }
    if (lock.shareDeleteBlocked && externalHolders.length === 0 && holders.length === 0) {
      upsertConflictGroup(
        `file-lock-anon|${lock.shareError}`,
        {
          kind: 'file-lock',
          severity: 'high',
          category: 'file-lock',
          categoryZh: '文件独占锁定',
          categoryEn: 'Exclusive File Lock',
          shareError: lock.shareError
        },
        {
          pid: 0,
          file: fileLabel,
          shareDeleteBlocked: true
        }
      );
    }
  }

  // 3. 为每个聚合后的冲突组生成精炼合并文案
  const conflicts = [];
  const allConflictPids = new Set();
  for (const entry of groupedConflicts.values()) {
    for (const id of entry.pids) allConflictPids.add(id);
    const count = entry.pids.length;
    const pidZh = formatPidList(entry.pids, true);
    const pidEn = formatPidList(entry.pids, false);
    const procLabel = formatNameList(entry.processNames, entry.categoryEn || 'process');
    const filesZh = entry.files.join('、');
    const filesEn = entry.files.join(', ');

    let summaryZh = '';
    let summaryEn = '';

    if (entry.kind === 'cli-writer') {
      summaryZh = count > 1
        ? `检测到 ${count} 个 Antigravity CLI 实例正在运行 (${procLabel}, ${pidZh})：切号器为防串号会自动中止写入，请先退出后再切号`
        : `检测到 Antigravity CLI (${procLabel}, ${pidZh}) 正在运行：切号器为防串号会自动中止写入，请先退出该 CLI 后再切号`;
      summaryEn = count > 1
        ? `${count} Antigravity CLI instances are running (${procLabel}, ${pidEn}); switch worker aborts credential restore while agy CLI is active — exit them first`
        : `Antigravity CLI (${procLabel}, ${pidEn}) is running; switch worker aborts credential restore while agy CLI is active`;
    } else if (entry.kind === 'external-ls') {
      summaryZh = count > 1
        ? `检测到 ${count} 个外部 language_server 实例正在运行 (${procLabel}, ${pidZh})：若由 VS Code 插件拉起，切号时会被即时重启并阻断凭据切换`
        : `检测到非当前客户端所属的 language_server (${procLabel}, ${pidZh})：若由 VS Code 插件拉起，切号时会被即时重启并阻断凭据切换`;
      summaryEn = count > 1
        ? `${count} foreign language_server instances (${procLabel}, ${pidEn}) are active (often spawned by VS Code extensions) and block credential switching`
        : `Foreign language_server (${procLabel}, ${pidEn}) is active (often spawned by a VS Code extension) and blocks credential switching`;
    } else if (entry.kind === 'elevated-process') {
      summaryZh = count > 1
        ? `检测到 ${count} 个管理员权限的 ${procLabel} 进程 (${pidZh})：普通权限切号器无法关闭，会导致切号失败`
        : `${procLabel} (${pidZh}) 正以管理员权限运行，普通权限切号器无法关闭该进程，会导致切号失败`;
      summaryEn = count > 1
        ? `${count} elevated ${procLabel} processes (${pidEn}) are running as Administrator and cannot be closed by the non-elevated switch worker`
        : `${procLabel} (${pidEn}) is running as Administrator and cannot be closed by the non-elevated switch worker`;
    } else if (entry.kind === 'external-tool') {
      summaryZh = count > 1
        ? `检测到 ${count} 个 ${entry.categoryZh}实例 (${procLabel}, ${pidZh}) 正在后台运行，可能会占用或改写登录凭据 JSON`
        : `检测到 ${entry.categoryZh} (${procLabel}, ${pidZh}) 正在后台运行，可能会占用或改写登录凭据 JSON`;
      summaryEn = count > 1
        ? `${count} ${entry.categoryEn} instances (${procLabel}, ${pidEn}) are running and may lock or overwrite auth files`
        : `${entry.categoryEn} (${procLabel}, ${pidEn}) is running and may lock or overwrite auth files`;
    } else if (entry.kind === 'file-lock') {
      if (count === 0) {
        summaryZh = `${filesZh} 当前处于无共享删除锁状态（Win32 错误码 ${entry.shareError}），切号时原子覆盖可能失败`;
        summaryEn = `${filesEn} locked without FILE_SHARE_DELETE (Win32 code ${entry.shareError}), which blocks atomic switch writes`;
      } else {
        summaryZh = count > 1
          ? `${count} 个 ${entry.categoryZh}进程 (${procLabel}, ${pidZh}) 正在占用 ${filesZh}${entry.shareDeleteBlocked ? '（独占锁定，阻断原子替换）' : ''}`
          : `${entry.categoryZh} (${procLabel}, ${pidZh}) 正在占用 ${filesZh}${entry.shareDeleteBlocked ? '（独占锁定，阻断原子替换）' : ''}`;
        summaryEn = count > 1
          ? `${count} ${entry.categoryEn} processes (${procLabel}, ${pidEn}) are holding ${filesEn}${entry.shareDeleteBlocked ? ' (delete/rename share blocked)' : ''}`
          : `${entry.categoryEn} (${procLabel}, ${pidEn}) is holding ${filesEn}${entry.shareDeleteBlocked ? ' (delete/rename share blocked)' : ''}`;
      }
    }

    conflicts.push({
      kind: entry.kind,
      severity: entry.severity,
      category: entry.category,
      categoryZh: entry.categoryZh,
      categoryEn: entry.categoryEn,
      processName: procLabel,
      pid: entry.pids[0] || 0,
      pids: entry.pids,
      instanceCount: count || 1,
      file: entry.files[0] || '',
      files: entry.files,
      shareDeleteBlocked: entry.shareDeleteBlocked,
      summaryZh,
      summaryEn
    });
  }

  // 3. 三方凭据源一致性核查（窗口当前邮箱 vs 系统活跃凭据库 vs app_storage.json）
  const cleanRendererEmail = normalizeEmail(rendererEmail);
  const cleanVaultEmail = normalizeEmail(activeVaultMeta?.email);
  const cleanStorageEmail = normalizeEmail(appStorageEmail);
  let authDrift = null;

  if (cleanRendererEmail && cleanVaultEmail && cleanRendererEmail !== cleanVaultEmail) {
    authDrift = {
      type: 'vault-vs-renderer',
      rendererEmail: cleanRendererEmail,
      vaultEmail: cleanVaultEmail,
      storageEmail: cleanStorageEmail,
      summaryZh: '系统凭据库当前账号与窗口已登录账号不一致（可能被外部 CLI / VS Code 插件在后台改写，或上次写入后尚未完成客户端重启）',
      summaryEn: 'System credential vault email differs from the active window login (likely modified in background by an external CLI or VS Code extension)'
    };
  } else if (cleanVaultEmail && cleanStorageEmail && cleanVaultEmail !== cleanStorageEmail) {
    authDrift = {
      type: 'vault-vs-storage',
      rendererEmail: cleanRendererEmail,
      vaultEmail: cleanVaultEmail,
      storageEmail: cleanStorageEmail,
      summaryZh: 'app_storage.json 中的引导邮箱与系统凭据库不一致（可能被外部工具修改或上次切号清理未完成）',
      summaryEn: 'app_storage.json onboarding email differs from the system credential vault'
    };
  }

  // 4. 上次切号失败取证（relaunch-ack.json + relaunch-antigravity.log + accounts.json lastSwitch）
  let lastFailure = null;
  const lastSw = accountsState?.lastSwitch && typeof accountsState.lastSwitch === 'object' ? accountsState.lastSwitch : null;
  const ackFailed = Boolean(relaunchAck && (relaunchAck.ok === false || relaunchAck.failedSwitchId));
  const lastSwFailed = Boolean(lastSw && (lastSw.outcome === 'failed' || lastSw.outcome === 'unauthenticated'));

  if (ackFailed || lastSwFailed) {
    const rawReason = String(relaunchAck?.reason || '').trim();
    const writerMatch = String(relaunchLogTail || '').match(/credential writers still running pids=([0-9,]+)/i);
    const known = FAILURE_REASON_MESSAGES[rawReason];
    lastFailure = {
      reasonCode: rawReason || (lastSw?.outcome || 'unknown'),
      atMs: Number(relaunchAck?.at || lastSw?.atMs || 0),
      targetEmail: normalizeEmail(lastSw?.targetEmail || ''),
      writerPids: writerMatch?.[1] ? writerMatch[1].split(',').map(Number).filter(Boolean) : [],
      summaryZh: known
        ? known.zh + (writerMatch?.[1] ? `（当时残留写入进程 PID: ${writerMatch[1]}）` : '')
        : (lastSw?.outcome === 'unauthenticated'
          ? '上次切号后客户端处于未登录态（目标 Refresh Token 可能已过期或被撤销，建议重新导入最新凭据）'
          : `上次切号未完成（原因代码: ${rawReason || lastSw?.outcome || 'unknown'}）`),
      summaryEn: known
        ? known.en + (writerMatch?.[1] ? ` (writer PIDs at failure: ${writerMatch[1]})` : '')
        : `Last switch did not complete (code: ${rawReason || lastSw?.outcome || 'unknown'})`
    };
  }

  return {
    ok: true,
    checkedAtMs: Date.now(),
    healthy: conflicts.length === 0 && !authDrift,
    totalConflictProcesses: allConflictPids.size,
    monitoredFiles: monitoredFiles.map(f => ({ id: f.id, label: f.label, exists: existsSync(f.path) })),
    conflicts,
    authDrift,
    lastFailure
  };
}

let cachedResult = null;
let cachedAtMs = 0;
let inflightCheck = null;

export async function checkSwitchEnvironment({
  paths,
  rendererEmail = '',
  force = false,
  readActiveVault = null,
  env = process.env,
  platform = process.platform
} = {}) {
  const now = Date.now();
  if (!force && cachedResult && now - cachedAtMs < 6000) {
    return cachedResult;
  }
  if (inflightCheck) return inflightCheck;

  inflightCheck = (async () => {
    const monitoredFiles = resolveMonitoredSwitchFiles(paths, env, platform);
    let rawProbe = { ok: true, fileLocks: [], suspectProcs: [] };

    if (platform === 'win32') {
      try {
        const encoded = Buffer.from(WIN32_SWITCH_GUARD_PS, 'utf16le').toString('base64');
        const payload = JSON.stringify({
          files: monitoredFiles
            .filter(f => existsSync(f.path))
            .map(f => {
              const resolvedPath = resolve(f.path);
              let realPath = resolvedPath;
              try {
                realPath = (realpathSync.native ? realpathSync.native(resolvedPath) : realpathSync(resolvedPath)) || resolvedPath;
              } catch {}
              const candidatePaths = realPath.toLowerCase() !== resolvedPath.toLowerCase()
                ? [resolvedPath, realPath]
                : [resolvedPath];
              return { ...f, path: resolvedPath, candidatePaths };
            })
        });
        const stdout = await new Promise((res, rej) => {
          execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
            {
              windowsHide: true,
              timeout: 8000,
              maxBuffer: 4 * 1024 * 1024,
              encoding: 'utf8',
              env: { ...env, PTMOD_GUARD_CS: WIN32_SWITCH_GUARD_CS, PTMOD_GUARD_REQ: payload }
            },
            (err, out) => {
              if (err) rej(err);
              else res(out);
            }
          );
        });
        const parsed = JSON.parse(String(stdout || '{}').trim());
        if (parsed && typeof parsed === 'object') rawProbe = parsed;
      } catch {}
    } else {
      // macOS / Linux 轻量级 lsof + ps 探测
      try {
        const existingPaths = monitoredFiles.filter(f => existsSync(f.path)).map(f => resolve(f.path));
        if (existingPaths.length > 0) {
          const { stdout } = await execFileAsync('lsof', ['-F', 'pcn', '--', ...existingPaths], {
            timeout: 3500,
            encoding: 'utf8'
          }).catch(() => ({ stdout: '' }));
          const byFile = new Map();
          let curPid = 0;
          let curCmd = '';
          for (const line of String(stdout || '').split(/\r?\n/)) {
            if (line.startsWith('p')) curPid = Number(line.slice(1)) || 0;
            else if (line.startsWith('c')) curCmd = line.slice(1);
            else if (line.startsWith('n') && curPid) {
              const p = line.slice(1);
              if (!byFile.has(p)) byFile.set(p, []);
              byFile.get(p).push({ pid: curPid, name: curCmd, appName: curCmd, parentPid: 0, cmd: curCmd });
            }
          }
          for (const mf of monitoredFiles) {
            const holders = byFile.get(resolve(mf.path)) || [];
            if (holders.length) {
              rawProbe.fileLocks.push({ id: mf.id, label: mf.label, path: mf.path, shareDeleteBlocked: false, shareError: 0, holders });
            }
          }
        }
      } catch {}
    }

    // 读取本地切号取证元数据（仅提取状态码与脱敏邮箱，绝不向前端暴露任何原始 Token）
    let relaunchAck = null;
    let relaunchLogTail = '';
    let accountsState = null;
    let appStorageEmail = '';
    const ackPath = join(paths.powertoolsDataDir, 'relaunch-ack.json');
    const logPath = join(paths.powertoolsDataDir, 'relaunch-antigravity.log');
    if (existsSync(ackPath)) {
      try { relaunchAck = JSON.parse(readFileSync(ackPath, 'utf8')); } catch {}
    }
    if (existsSync(logPath)) {
      try { relaunchLogTail = readFileSync(logPath, 'utf8').slice(-1800); } catch {}
    }
    if (existsSync(paths.powertoolsAccountsPath)) {
      try {
        const parsed = JSON.parse(readFileSync(paths.powertoolsAccountsPath, 'utf8'));
        accountsState = { activeId: parsed?.activeId || '', lastSwitch: parsed?.lastSwitch || null };
      } catch {}
    }
    const appStorageFile = monitoredFiles.find(f => f.id === 'app_storage')?.path || '';
    if (appStorageFile && existsSync(appStorageFile)) {
      try {
        const st = JSON.parse(readFileSync(appStorageFile, 'utf8').replace(/^\uFEFF/, ''));
        appStorageEmail = normalizeEmail(st?.['agy.onboarding.lastLoginUsername'] || st?.['jetski.onboarding.lastLoginUsername'] || '');
      } catch {}
    }
    let activeVaultMeta = null;
    if (typeof readActiveVault === 'function') {
      try { activeVaultMeta = readActiveVault(); } catch {}
    }

    const report = analyzeSwitchTelemetry({
      rawProbe,
      monitoredFiles,
      relaunchAck,
      relaunchLogTail,
      accountsState,
      activeVaultMeta,
      appStorageEmail,
      rendererEmail,
      selfPid: process.pid
    });
    cachedResult = report;
    cachedAtMs = Date.now();
    return report;
  })().finally(() => {
    inflightCheck = null;
  });

  return inflightCheck;
}
