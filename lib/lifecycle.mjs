import { existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,readdirSync,lstatSync,statSync,realpathSync,unlinkSync,openSync,closeSync,cpSync,rmdirSync } from 'node:fs';
import { join,resolve,relative,dirname,basename,isAbsolute,sep } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { collectPackage,validatePackage,writePackage,sha256,safePackagePath,optionalComponentSetting } from './package.mjs';
import { atomicWriteFile,atomicWriteJson } from './atomic-fs.mjs';
import { createSettingsStore } from './settings.mjs';
import { runtimeRecords,stopRuntimes } from './runtime-control.mjs';
import { configureLaunchers,restoreLaunchers } from './launcher.mjs';

function pathsAt(home,root){
  return {home,root,config:join(root,'config','config.json'),installed:join(root,'config','plugins','agy-powertools'),data:join(root,'antigravity','plugin_data','agy-powertools'),sidecars:join(root,'antigravity','sidecar_data','agy-powertools'),brain:join(root,'antigravity','brain')};
}
export function installationPaths(home=homedir()){
  home=resolve(home);
  return pathsAt(home,join(home,'.gemini'));
}
function safeLstat(path){try{return lstatSync(path);}catch(error){if(error?.code==='ENOENT'||error?.code==='ENOTDIR')return null;throw error;}}
function resolveAllowedRootLink(resolvedRoot){
  let realRoot;
  try{realRoot=realpathSync.native(resolvedRoot);}catch{throw Error('目标目录符号链接无效');}
  if(!statSync(realRoot).isDirectory())throw Error('目标目录符号链接必须指向文件夹');
  if(resolve(dirname(realRoot))===resolve(realRoot))throw Error('目标目录符号链接不能指向根目录');
  return realRoot;
}
function containsPath(root, target) {
  const rel = relative(root, target);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}
function directoryIdentity(path) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error('目标必须是物理目录');
  return stat ? `${stat.dev}:${stat.ino}` : null;
}
export function maintenancePaths(home=homedir(),{allowRootLink=true}={}){
  const logical=installationPaths(home);
  if(safeLstat(logical.home)?.isSymbolicLink())throw Error('目标目录不能是符号链接');
  const resolveEntry = path => {
    if (!safeLstat(path)?.isSymbolicLink()) return path;
    if (!allowRootLink) throw Error('目标目录不能是符号链接');
    return resolveAllowedRootLink(path);
  };
  const root = resolveEntry(logical.root);
  const appEntry = join(root, 'antigravity');
  const appRoot = resolveEntry(appEntry);
  if ((root !== logical.root && containsPath(root, logical.home)) ||
      (appRoot !== appEntry && (containsPath(root, appRoot) || containsPath(appRoot, root) || containsPath(appRoot, logical.home)))) {
    throw Error('目标目录重叠');
  }
  return { ...pathsAt(logical.home, root), appRoot, rootIdentity: directoryIdentity(root), appRootIdentity: directoryIdentity(appRoot),
    data: join(appRoot, 'plugin_data', 'agy-powertools'), sidecars: join(appRoot, 'sidecar_data', 'agy-powertools'), brain: join(appRoot, 'brain') };
}
export function assertOwnedPath(root,target,{allowRootLink=false}={}){
  const resolvedRoot=resolve(root),resolvedTarget=resolve(target);
  const rel=relative(resolvedRoot,resolvedTarget);if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('目标路径越界');
  let base=resolvedRoot;
  const rootStat=safeLstat(resolvedRoot);
  if(rootStat?.isSymbolicLink()){
    if(!allowRootLink)throw Error('目标目录不能是符号链接');
    base=resolveAllowedRootLink(resolvedRoot);
  }
  let path=base;
  for(const part of rel.split(/[\\/]/)){path=join(path,part);if(safeLstat(path)?.isSymbolicLink())throw Error('目标路径包含符号链接');}
  return resolvedTarget;
}
// Call at mutation boundaries, including after callbacks and Windows rename retries.
export function assertPinnedPath(paths,target,{allowRootLink=true}={}){
  const current = maintenancePaths(paths.home, { allowRootLink });
  if (relative(paths.root, current.root) || relative(paths.appRoot, current.appRoot)) throw Error('.gemini 目录已更改，请重新检查更新');
  for (const key of ['rootIdentity', 'appRootIdentity']) {
    if (paths[key] && paths[key] !== current[key]) throw Error('目标目录身份已更改');
    paths[key] ??= current[key];
  }
  return assertOwnedPath(pathRoot(paths, target), target);
}
const pathRoot = (paths, path) => containsPath(paths.appRoot, path) ? paths.appRoot : paths.root;
function removePinnedTree(paths, path) {
  removeTree(pathRoot(paths, path), assertPinnedPath(paths, path));
}
function installedIdentity(paths) {
  const installed = assertPinnedPath(paths, paths.installed);
  if (isSourceDestination(installed)) throw Error('安装位置是源码仓库');
  const identity = directoryIdentity(installed);
  if (identity && JSON.parse(readFileSync(assertPinnedPath(paths, join(installed, 'plugin.json')), 'utf8')).name !== 'agy-powertools') {
    throw Error('安装位置包含其他项目');
  }
  return identity;
}
function removeInstalled(paths, identity) {
  assertTree(assertPinnedPath(paths, paths.installed));
  if (installedIdentity(paths) !== identity) throw Error('安装目录身份已更改');
  if (identity) rmSync(paths.installed, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}
function assertTree(path){const stat=safeLstat(path);if(!stat)return;if(stat.isSymbolicLink())throw Error('清理目录中包含符号链接');if(stat.isDirectory())for(const name of readdirSync(path))assertTree(join(path,name));}
function removeTree(root,path,options){assertOwnedPath(root,path,options);assertTree(path);rmSync(path,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
function checkReplacement(paths,from,to){
  assertPinnedPath(paths,from);assertPinnedPath(paths,to);
  if(!lstatSync(from).isDirectory())throw Error('替换来源必须是目录');
  assertTree(from);assertTree(to);
}
function renameOrCopy(paths, from, to, { allowCopy = true, fromIdentity } = {}) {
  checkReplacement(paths, from, to);
  if (fromIdentity !== undefined && installedIdentity(paths) !== fromIdentity) throw Error('安装目录身份已更改');
  try { renameSync(from, to); }
  catch (error) {
    if (error.code !== 'EXDEV' || !allowCopy) throw error;
    const temporary = assertPinnedPath(paths, join(dirname(to), `.agy-copy-${randomUUID()}`));
    try {
      cpSync(from, temporary, { recursive: true, errorOnExist: true, force: false });
      checkReplacement(paths, temporary, to);
      // Staging cleanup and backup retention belong to the caller after publication.
      renameSync(temporary, to);
    } finally {
      if (existsSync(temporary)) removePinnedTree(paths, temporary);
    }
  }
}
async function move(paths,from,to,options){
  for(let i=0;;i++){
    try{renameOrCopy(paths,from,to,options);return;}
    catch(error){
      if(i>=20||!['EPERM','EACCES','EBUSY'].includes(error.code))throw error;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
}
function synchronize(paths,from,to){
  checkReplacement(paths,from,to);
  function prepare(source,target){
    const directory=lstatSync(source).isDirectory();
    if(existsSync(target)&&lstatSync(target).isDirectory()!==directory)removeTree(to,target);
    if(directory){mkdirSync(target,{recursive:true});for(const name of readdirSync(source))prepare(join(source,name),join(target,name));}
  }
  prepare(from,to);cpSync(from,to,{recursive:true,force:true});
  function prune(source,target){for(const name of readdirSync(target)){
    const path=join(target,name),original=join(source,name);
    if(existsSync(original)){if(lstatSync(path).isDirectory())prune(original,path);continue;}
    if(lstatSync(path).isDirectory()){prune(original,path);try{rmdirSync(path);}catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code))throw error;}}
    else unlinkSync(path);
  }}prune(from,to);
}
export function atomicJson(path,value){
  mkdirSync(dirname(path),{recursive:true});const temp=join(dirname(path),'.agy-'+randomUUID()+'.tmp');
  try{writeFileSync(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600});renameSync(temp,path);}finally{try{unlinkSync(temp);}catch{}}
}
function readConfig(path){if(!existsSync(path))return{};const value=JSON.parse(readFileSync(path,'utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('客户端配置格式无效');return value;}
function changeConfig(paths,fn){assertPinnedPath(paths,paths.config);const config=readConfig(paths.config);fn(config);atomicJson(paths.config,config);}
function acquireMaintenanceLock(paths){
  const path=assertPinnedPath(paths,join(paths.data,'maintenance.lock')),nonce=randomUUID();mkdirSync(paths.data,{recursive:true});assertPinnedPath(paths,path);let handle;
  try{handle=openSync(path,'wx');}catch(error){
    if(error.code!=='EEXIST')throw error;
    const lock=JSON.parse(readFileSync(path,'utf8'));let alive=true;try{process.kill(lock.pid,0);}catch(e){if(e.code==='ESRCH')alive=false;}
    if(alive)throw Error('已有安装或更新正在进行');unlinkSync(path);handle=openSync(path,'wx');
  }
  writeFileSync(handle,JSON.stringify({pid:process.pid,nonce}));closeSync(handle);
  const { appRoot, appRootIdentity } = paths;
  const dataIdentity = directoryIdentity(paths.data);
  return () => {
    try {
      assertOwnedPath(appRoot, path);
      if (directoryIdentity(appRoot) === appRootIdentity && directoryIdentity(paths.data) === dataIdentity &&
          JSON.parse(readFileSync(path, 'utf8')).nonce === nonce) unlinkSync(path);
    } catch {}
  };
}
async function withLock(paths,fn){
  const release=acquireMaintenanceLock(paths);
  try{return await fn();}finally{release();}
}

const installRecoveryPath = paths => assertPinnedPath(paths, join(paths.data, 'install-recovery.json'));

export async function recoverInterruptedInstall(paths, { stop = stopRuntimes } = {}) {
  const marker = installRecoveryPath(paths);
  if (!existsSync(marker)) return false;
  let release;
  try { release = acquireMaintenanceLock(paths); }
  catch (error) {
    if (error.message === '已有安装或更新正在进行') return false;
    throw error;
  }
  try {
    if (!existsSync(marker)) return false;
    const { id, previous, replacement, hadInstallation } = JSON.parse(readFileSync(marker, 'utf8'));
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) || !['directory','in-place'].includes(replacement) || typeof hadInstallation !== 'boolean') {
      throw Error('安装恢复记录无效');
    }
    const backup = assertPinnedPath(paths, join(paths.data, 'backups', id, 'plugin'));
    const stage = assertPinnedPath(paths, join(paths.data, 'staging', id));
    const installed = assertPinnedPath(paths, paths.installed);
    if (previousPlugin(paths)?.enabled === false) {
      const identity = installedIdentity(paths);
      const runtime = assertPinnedPath(paths, join(paths.data, 'runtime'));
      // The detached worker or the next sidecar startup can recover without stopping itself.
      if (stop === stopRuntimes && runtimeRecords(runtime).some(record =>
        basename(record.file).startsWith(`${process.pid}-`))) return false;
      await stop(runtime);
      if (installedIdentity(paths) !== identity) throw Error('安装目录身份已更改');
      assertPinnedPath(paths, backup);
      assertPinnedPath(paths, marker);
      if (existsSync(backup)) {
        if (replacement === 'in-place') synchronize(paths, backup, installed);
        else {
          checkReplacement(paths, backup, installed);
          removeInstalled(paths, identity);
          renameOrCopy(paths, backup, installed);
        }
      } else if (!hadInstallation && existsSync(installed)) {
        removeInstalled(paths, identity);
      }
      setPlugin(paths, previous === null ? undefined : previous);
    }
    unlinkSync(assertPinnedPath(paths, marker));
    try { if (existsSync(stage)) removePinnedTree(paths, stage); } catch {}
    return true;
  } finally { release(); }
}

const minimumSidecarNode = [22, 13];
const hasNonAscii = value => typeof value === 'string' && /[^\x00-\x7f]/.test(value);
const isAsciiNodePath = value => typeof value === 'string' && value.length > 0 && !/[^\x20-\x7e]/.test(value) && /(?:^|[\\/])node\.exe$/i.test(value);
function getEnvValue(env, name) {
  if (!env || typeof env !== 'object') return '';
  if (typeof env[name] === 'string') return env[name];
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(env)) {
    if (key.toLowerCase() === lower && typeof value === 'string') return value;
  }
  return '';
}
function parseNodeVersion(value) {
  const match = String(value || '').match(/v?(\d+)\.(\d+)(?:\.(\d+))?/i);
  return match ? [Number(match[1]), Number(match[2])] : null;
}
function isSupportedNodeVersion(value) {
  const version = parseNodeVersion(value);
  return Boolean(version && (version[0] > minimumSidecarNode[0] || version[0] === minimumSidecarNode[0] && version[1] >= minimumSidecarNode[1]));
}
function defaultProbeNode(command) {
  if (typeof command !== 'string' || !command.trim() || /[\r\n]/.test(command)) {
    return { exit: 1, version: '' };
  }
  let result;
  if (/\.(?:cmd|bat)$/i.test(command)) {
    if (command.includes('"')) return { exit: 1, version: '' };
    result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${command}" --version"`], {
      encoding: 'utf8',
      windowsHide: true,
      windowsVerbatimArguments: true,
      timeout: 5000
    });
  } else {
    result = spawnSync(command, ['--version'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000
    });
  }
  if (result.error) return { exit: 1, version: '' };
  return { exit: result.status ?? 1, version: `${result.stdout || ''}${result.stderr || ''}` };
}
function defaultFindNodeInPath(env) {
  const result = spawnSync('where.exe', ['node'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
    ...(env ? { env } : {})
  });
  if (result.error || result.status !== 0) return [];
  return String(result.stdout || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}
function probeSucceeded(result) {
  if (typeof result === 'boolean') return result;
  if (typeof result === 'number') return result === 0;
  if (result && typeof result === 'object') {
    if ('ok' in result) return Boolean(result.ok);
    const exit = result.exit ?? result.status ?? result.exitCode;
    return Number(exit) === 0;
  }
  return false;
}
function probeVersion(result) {
  if (typeof result === 'string') return result;
  return String(result?.version ?? result?.stdout ?? '');
}
export function resolveWindowsSidecarNodeCommand({
  platform = process.platform,
  env = process.env,
  home = homedir(),
  execPath = process.execPath,
  probeNode = defaultProbeNode,
  findNodeInPath = defaultFindNodeInPath
} = {}) {
  if (platform !== 'win32') return { patched: false, command: 'node', reason: 'non-windows' };
  const appData = getEnvValue(env, 'APPDATA');
  const userProfile = getEnvValue(env, 'USERPROFILE');
  const sidecarPath = appData ? join(appData, 'Antigravity', 'bin', 'agy-node.cmd') : null;
  const nonAsciiTrigger = [home, userProfile, appData].some(hasNonAscii);
  let brokenAgyNodeTrigger = false;
  if (!nonAsciiTrigger && sidecarPath && existsSync(sidecarPath)) {
    try {
      const result = probeNode(sidecarPath);
      const versionText = probeVersion(result).trim();
      brokenAgyNodeTrigger = !probeSucceeded(result) || (versionText.length > 0 && !parseNodeVersion(versionText));
    } catch {
      brokenAgyNodeTrigger = true;
    }
  }
  if (!nonAsciiTrigger && !brokenAgyNodeTrigger) {
    return { patched: false, command: 'node', reason: 'not-needed' };
  }
  const trigger = nonAsciiTrigger ? 'non-ascii-path' : 'broken-agy-node';
  const candidates = [];
  const trimmedExec = typeof execPath === 'string' ? execPath.trim() : '';
  if (isAsciiNodePath(trimmedExec)) candidates.push(trimmedExec);
  try {
    for (const rawCandidate of findNodeInPath(env) || []) {
      const candidate = typeof rawCandidate === 'string' ? rawCandidate.trim() : '';
      if (isAsciiNodePath(candidate)) candidates.push(candidate);
    }
  } catch {}
  const seen = new Set();
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const result = probeNode(candidate);
      if (probeSucceeded(result) && isSupportedNodeVersion(probeVersion(result))) {
        return { patched: true, command: candidate, reason: 'ascii-node', trigger };
      }
    } catch {}
  }
  return {
    patched: false,
    command: 'node',
    reason: 'node-not-found',
    trigger,
    warning: '检测到 Windows 用户目录包含非 ASCII 字符或 Antigravity 的 agy-node.cmd 无法正常执行，但未找到可用的纯 ASCII 路径 Node.js（>= 22.13）。请将 Node.js 22.13 或更高版本安装到纯 ASCII 路径（例如 C:\\Program Files\\nodejs\\），然后重新安装插件。'
  };
}
function patchStagedSidecar(stage, receipt, command) {
  if (!command || command === 'node') return;
  const path = join(stage, 'sidecars', 'inspector', 'sidecar.json');
  const sidecar = JSON.parse(readFileSync(path, 'utf8'));
  sidecar.command = command;
  const bytes = Buffer.from(JSON.stringify(sidecar, null, 2) + '\n', 'utf8');
  writeFileSync(path, bytes);
  const entry = receipt.files.find(file => file.path === 'sidecars/inspector/sidecar.json');
  if (entry) entry.sha256 = sha256(bytes);
}
function previousPlugin(paths){const config=readConfig(assertOwnedPath(paths.root,paths.config));return config.plugins?.['agy-powertools'];}
function setPlugin(paths,value){changeConfig(paths,config=>{config.plugins||={};if(value===undefined)delete config.plugins['agy-powertools'];else config.plugins['agy-powertools']=value;});}
function legacyBackups(source){
  const directory=join(source,'.backups');if(!existsSync(directory))return[];
  return readdirSync(directory).filter(name=>/^installed-\d{4}-[\dTZ.-]+$/.test(name)).flatMap(name=>{
    const path=join(directory,name);try{assertOwnedPath(source,path);const file=join(path,'plugin.json'),bytes=readFileSync(file);return JSON.parse(bytes).name==='agy-powertools'?[{name,pluginHash:sha256(bytes)}]:[];}catch{return[];}
  });
}

const receiptName = '.agy-install.json';

function isSourceDestination(destination, source) {
  if (source && !relative(realpathSync(source), destination)) return true;
  for (let directory = destination; ; directory = dirname(directory)) {
    const marker = join(directory, '.git');
    const git = safeLstat(marker);
    if (git) {
      // Preserve markers we could overwrite and gitfiles used by worktrees and submodules.
      if (directory === destination || !git.isDirectory()) return true;
      // Tools such as GitLens can create an ancestor .git containing only their own metadata.
      if (['HEAD', 'config', 'objects', 'refs', 'commondir'].some(name => safeLstat(join(marker, name)))) return true;
    }
    if (directory === dirname(directory)) return false;
  }
}

function optionalCachePath(paths, hash) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid optional component hash');
  return assertPinnedPath(paths, join(paths.data, 'optional-components', hash));
}

function cacheOptionalFiles(paths, root, files) {
  for (const file of files) {
    const cachePath = optionalCachePath(paths, file.sha256);
    if (existsSync(cachePath) && sha256(readFileSync(cachePath)) === file.sha256) continue;
    const bytes = readFileSync(assertPinnedPath(paths, join(root, file.path)));
    if (sha256(bytes) !== file.sha256) throw Error('Optional component checksum mismatch');
    atomicWriteFile(cachePath, bytes, { mode: 0o600 });
  }
}

function syncOptionalFiles(paths, receipt, settings) {
  const optionalFiles = receipt.optionalFiles ?? receipt.files.filter(file => optionalComponentSetting(file.path));
  const installedFiles = receipt.files.filter(file => !optionalComponentSetting(file.path));
  for (const file of optionalFiles) {
    if (!safePackagePath(file.path) || !optionalComponentSetting(file.path)) throw Error('Invalid optional component path');
  }
  if (!receipt.optionalFiles) cacheOptionalFiles(paths, paths.installed, optionalFiles);
  const changes = [];
  for (const file of optionalFiles) {
    const enabled = settings[optionalComponentSetting(file.path)];
    const target = assertPinnedPath(paths, join(paths.installed, file.path));
    const stat = safeLstat(target);
    if (stat && !stat.isFile()) throw Error('Optional component target is not a file');
    const original = stat ? readFileSync(target) : null;
    if (enabled) {
      installedFiles.push(file);
      if (original && sha256(original) === file.sha256) continue;
      const bytes = readFileSync(optionalCachePath(paths, file.sha256));
      if (sha256(bytes) !== file.sha256) throw Error('Optional component checksum mismatch');
      changes.push({ target, original, bytes });
    } else if (original) {
      changes.push({ target, original, bytes: null });
    }
  }
  const previousPaths = new Set(receipt.files.map(file => file.path));
  if (!changes.length && receipt.optionalFiles && installedFiles.length === previousPaths.size && installedFiles.every(file => previousPaths.has(file.path))) return receipt;
  const nextReceipt = { ...receipt, optionalFiles, files: installedFiles.sort((a,b) => a.path.localeCompare(b.path)) };
  const applied = [];
  try {
    for (const change of changes) {
      const { target, bytes } = change;
      assertPinnedPath(paths, target);
      if (bytes) atomicWriteFile(target, bytes, { mode: 0o644 });
      else unlinkSync(target);
      applied.push(change);
      if (!bytes) {
        for (let parent = dirname(target); parent !== paths.installed; parent = dirname(parent)) {
          try { rmdirSync(assertPinnedPath(paths, parent)); }
          catch (error) { if (['ENOTEMPTY','EEXIST'].includes(error.code)) break; throw error; }
        }
      }
    }
    atomicWriteJson(assertPinnedPath(paths, join(paths.installed, receiptName)), nextReceipt, { mode: 0o600 });
  } catch (error) {
    for (const { target, original } of applied.reverse()) {
      assertPinnedPath(paths, target);
      if (original) atomicWriteFile(target, original, { mode: 0o644 });
      else unlinkSync(target);
    }
    throw error;
  }
  return nextReceipt;
}

export async function updateInstalledComponentSettings({ home, pluginDir, dataDir }, settings, update, { legacyOnly = false } = {}) {
  const logical = installationPaths(home);
  if (relative(logical.installed, pluginDir) && !safeLstat(logical.root)?.isSymbolicLink()) return update();
  const paths = maintenancePaths(home);
  if ((relative(paths.installed, pluginDir) && relative(logical.installed, pluginDir)) ||
      (relative(paths.data, dataDir) && relative(logical.data, dataDir))) return update();
  assertPinnedPath(paths, paths.installed);
  if (isSourceDestination(paths.installed)) return update();
  const receiptPath = assertPinnedPath(paths, join(paths.installed, receiptName));
  return withLock(paths, () => {
    if (isSourceDestination(paths.installed) || !existsSync(receiptPath)) return update();
    const receipt = JSON.parse(readFileSync(assertPinnedPath(paths, receiptPath), 'utf8'));
    const previous = settings.get();
    if (legacyOnly && receipt.optionalFiles) return previous;
    const next = update();
    try { syncOptionalFiles(paths, receipt, next); }
    catch (error) { if (!legacyOnly) settings.set(previous); throw error; }
    return next;
  });
}

export async function installPlugin({source,bundle,crossVersion=false,home=homedir(),expectedRoot,stop=stopRuntimes,verify,retainBackup=true,recoverOnInterrupt=false,platform=process.platform,env=process.env,execPath=process.execPath,probeNode,findNodeInPath}={}){
  const paths=maintenancePaths(home);
  if(expectedRoot&&relative(expectedRoot,paths.root))throw Error('.gemini 目录已更改，请重新检查更新');
  const payload=bundle?validatePackage(bundle,undefined,{crossVersion}):collectPackage(resolve(source));
  assertOwnedPath(paths.root,paths.installed);
  if (isSourceDestination(paths.installed, source)) throw Error('安装位置是源码仓库');
  return withLock(paths,async()=>{
    const previous=previousPlugin(paths),id=randomUUID(),stage=join(paths.data,'staging',id),backup=join(paths.data,'backups',id,'plugin');
    assertPinnedPath(paths,stage);assertPinnedPath(paths,backup);
    const runtime=assertPinnedPath(paths,join(paths.data,'runtime'));
    const launcherStatePath=assertPinnedPath(paths,join(paths.data,'launcher-state.json'));
    const marker = recoverOnInterrupt ? installRecoveryPath(paths) : null;
    if (marker && existsSync(marker)) throw Error('有待恢复的安装');
    const originalIdentity = installedIdentity(paths);
    const hadInstallation = Boolean(originalIdentity);
    const markReplacement = replacement => {
      if (marker) atomicJson(installRecoveryPath(paths), { id, previous: previous ?? null, replacement, hadInstallation });
    };
    const clearMarker = () => {
      if (marker && existsSync(marker)) unlinkSync(installRecoveryPath(paths));
    };
    let moved=false,promoted=false,inPlace=false,disabled=false,receipt,promotedIdentity;
    try{
      receipt=writePackage(payload,stage,{crossVersion});
      /* __AGY_CUSTOM_PATCH_HOOK_V3__ */
      try {
        const patcher = join(paths.data, 'custom-patches', 'apply-custom-patches.mjs');
        const alreadyForkPatched = existsSync(join(stage, 'plugins', 'fork-registry.json'));
        if (existsSync(patcher) && !alreadyForkPatched) {
          const { pathToFileURL } = await import('node:url');
          let loaderUrl = '', asciiTmp = '';
          if (process.platform === 'win32' && /[^\x00-\x7f]/.test(patcher)) {
            const { tmpdir } = await import('node:os');
            const { dirname } = await import('node:path');
            const { randomUUID } = await import('node:crypto');
            const { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = await import('node:fs');
            const copyPlainTree = (src, dst) => {
              if (lstatSync(src).isDirectory()) {
                mkdirSync(dst, { recursive: true });
                for (const entry of readdirSync(src)) copyPlainTree(join(src, entry), join(dst, entry));
              } else {
                mkdirSync(dirname(dst), { recursive: true });
                writeFileSync(dst, readFileSync(src));
              }
            };
            const asciiBase = [tmpdir(), process.env.PUBLIC, process.env.ProgramData, 'C:\\Windows\\Temp'].find(
              d => typeof d === 'string' && d && !/[^\x00-\x7f]/.test(d) && existsSync(d)
            );
            if (asciiBase) {
              asciiTmp = join(asciiBase, '.agy-cp-' + randomUUID());
              copyPlainTree(dirname(patcher), asciiTmp);
              loaderUrl = pathToFileURL(join(asciiTmp, 'apply-custom-patches.mjs')).href;
            }
          }
          if (!loaderUrl) {
            loaderUrl = pathToFileURL(patcher).href + (!/[^\x00-\x7f]/.test(patcher) ? '?t=' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) : '');
          }
          try {
            const mod = await import(loaderUrl);
            const report = await mod.applyCustomPatches(stage, { version: payload.version, dataDir: paths.data });
            if (report.summary.error || Object.values(report.results).some(result => result.status === 'error')) {
              throw new Error('本地补丁执行失败，继续安装干净官方包');
            }
            mod.refreshReceipt(receipt, stage, report.addedFiles);
          } finally {
            if (asciiTmp) rmSync(asciiTmp, { recursive: true, force: true });
          }
        }
      } catch (err) {
        console.warn('[agy-custom-patches]', err.message);
        rmSync(stage, { recursive: true, force: true });
      receipt=writePackage(payload,stage,{crossVersion});
      }
      const sidecarNode=resolveWindowsSidecarNodeCommand({platform,env,home:paths.home,execPath,...(probeNode?{probeNode}:{}),...(findNodeInPath?{findNodeInPath}:{})});
      if(sidecarNode.patched)patchStagedSidecar(stage,receipt,sidecarNode.command);
      const previousReceipt=existsSync(join(paths.installed,'.agy-install.json'))?JSON.parse(readFileSync(join(paths.installed,'.agy-install.json'),'utf8')):{};
      receipt.sourceRoot=source?resolve(source):previousReceipt.sourceRoot;
      receipt.legacyBackups=source?legacyBackups(resolve(source)):previousReceipt.legacyBackups||[];
      receipt.optionalFiles = receipt.files.filter(file => optionalComponentSetting(file.path));
      cacheOptionalFiles(paths, stage, receipt.optionalFiles);
      atomicJson(join(stage,receiptName),receipt);
      markReplacement('directory');
      disabled=true;
      setPlugin(paths,{...previous,enabled:false});await stop(runtime);
      assertPinnedPath(paths,stage);
      if (installedIdentity(paths) !== originalIdentity) throw Error('安装目录身份已更改');
      if(existsSync(assertPinnedPath(paths,paths.installed))){
        mkdirSync(dirname(assertPinnedPath(paths,backup)),{recursive:true});
        try{await move(paths,paths.installed,backup,{allowCopy:false,fromIdentity:originalIdentity});}catch(error){if(!['EPERM','EACCES','EBUSY','EXDEV'].includes(error.code))throw error;checkReplacement(paths,paths.installed,backup);
          // Copy to a separate path so recovery cannot mistake a partial copy for a backup.
          const copy = assertPinnedPath(paths, join(dirname(backup), 'copying'));
          cpSync(paths.installed,copy,{recursive:true,force:true});
          markReplacement('in-place');
          renameSync(copy,backup);
          inPlace=true;}moved=true;
      }
      mkdirSync(dirname(assertPinnedPath(paths,paths.installed)),{recursive:true});
      if(inPlace)synchronize(paths,stage,paths.installed);else await move(paths,stage,paths.installed);promoted=true;
      promotedIdentity = installedIdentity(paths);
      assertPinnedPath(paths, join(paths.data, 'settings.json'));
      receipt = syncOptionalFiles(paths, receipt, createSettingsStore(paths.data).get());
      for(const file of receipt.files)if(sha256(readFileSync(join(paths.installed,file.path)))!==file.sha256)throw Error('安装后校验失败');
      if(runtimeRecords(runtime).length>0)await stop(runtime).catch(()=>{});
      setPlugin(paths,{...previous,enabled:true});
      /* __AGY_FORK_LIFECYCLE_COMPANIONS_V1__ */
      try {
        const copyPlainTree = (src, dst) => {
          if (lstatSync(src).isDirectory()) {
            mkdirSync(dst, { recursive: true });
            for (const entry of readdirSync(src)) copyPlainTree(join(src, entry), join(dst, entry));
          } else {
            mkdirSync(dirname(dst), { recursive: true });
            writeFileSync(dst, readFileSync(src));
          }
        };
        const bundledPatches = join(paths.installed, 'custom-patches');
        const dstPatches = join(paths.data, 'custom-patches');
        if (existsSync(join(bundledPatches, 'apply-custom-patches.mjs')) && resolve(bundledPatches).toLowerCase() !== resolve(dstPatches).toLowerCase()) {
          mkdirSync(dstPatches, { recursive: true });
          for (const sub of ['lib', 'patches', 'support']) {
            const s = join(bundledPatches, sub), d = join(dstPatches, sub);
            if (existsSync(s)) { rmSync(d, { recursive: true, force: true }); copyPlainTree(s, d); }
          }
          for (const f of ['apply-custom-patches.mjs', 'README.md']) {
            if (existsSync(join(bundledPatches, f))) writeFileSync(join(dstPatches, f), readFileSync(join(bundledPatches, f)));
          }
        }
        if (getEnvValue(env, 'AGY_SKIP_DEFAULT_COMPANIONS') !== '1') {
          const bundledCompanions = join(paths.installed, 'companions');
          if (existsSync(bundledCompanions) && lstatSync(bundledCompanions).isDirectory()) {
            const pluginsRoot = assertPinnedPath(paths, join(paths.root, 'config', 'plugins'));
            mkdirSync(pluginsRoot, { recursive: true });
            const installedModIds = [];
            for (const modName of readdirSync(bundledCompanions).sort()) {
              if (!/^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$/.test(modName)) continue;
              const modSrc = join(bundledCompanions, modName);
              if (!lstatSync(modSrc).isDirectory() || !existsSync(join(modSrc, 'plugin.json'))) continue;
              const modDst = assertPinnedPath(paths, join(pluginsRoot, modName));
              const modTmp = assertPinnedPath(paths, join(pluginsRoot, '.stage-' + modName + '-' + randomUUID()));
              try {
                copyPlainTree(modSrc, modTmp);
                const modSidecar = join(modTmp, 'sidecars', 'injector', 'sidecar.json');
                if (sidecarNode?.patched && sidecarNode?.command && existsSync(modSidecar)) {
                  const sc = JSON.parse(readFileSync(modSidecar, 'utf8'));
                  sc.command = sidecarNode.command;
                  writeFileSync(modSidecar, JSON.stringify(sc, null, 2) + String.fromCharCode(10), 'utf8');
                }
                if (existsSync(modDst)) {
                  for (const subDir of ['lib', 'sidecars', 'scripts', 'assets']) {
                    const dstSub = join(modDst, subDir);
                    if (existsSync(dstSub)) rmSync(dstSub, { recursive: true, force: true });
                  }
                  copyPlainTree(modTmp, modDst);
                } else {
                  renameSync(modTmp, modDst);
                }
                installedModIds.push(modName);
              } finally {
                if (existsSync(modTmp)) rmSync(modTmp, { recursive: true, force: true });
              }
            }
            if (installedModIds.length > 0) {
              changeConfig(paths, cfg => {
                if (!cfg.plugins || typeof cfg.plugins !== 'object' || Array.isArray(cfg.plugins)) cfg.plugins = {};
                for (const modId of installedModIds) {
                  const cur = cfg.plugins[modId];
                  const prevObj = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {};
                  cfg.plugins[modId] = { ...prevObj, enabled: typeof prevObj.enabled === 'boolean' ? prevObj.enabled : true };
                }
              });
            }
          }
        }
      } catch (compErr) {
        console.warn('[agy-fork-companions]', compErr?.message || compErr);
      }
      if(verify)await verify({paths,version:payload.version});
      assertPinnedPath(paths,launcherStatePath);
      let launcherResult=null;
      let skipLauncherConfig=false;
      if(verify&&process.platform!=='darwin'&&existsSync(launcherStatePath)){
        try{
          const ls=JSON.parse(readFileSync(launcherStatePath,'utf8'));
          if((Array.isArray(ls?.shortcuts)&&ls.shortcuts.length>0)||(Array.isArray(ls?.desktopEntries)&&ls.desktopEntries.length>0))skipLauncherConfig=true;
        }catch{}
      }
      if(!skipLauncherConfig){try{launcherResult=configureLaunchers({home:paths.home,dataDir:paths.data});}catch{}}
      if(!retainBackup&&moved)removePinnedTree(paths,dirname(backup));
      try{
        const statePath=assertPinnedPath(paths,join(paths.data,'update-state.json'));
        if(existsSync(statePath)){
          const prev=JSON.parse(readFileSync(statePath,'utf8'));
          if(['completed','failed','rolled-back'].includes(prev?.status))unlinkSync(statePath);
        }
      }catch{}
      clearMarker();
      return{version:payload.version,destination:paths.installed,backup:moved&&retainBackup?backup:null,restartRequired:!verify,replacement:inPlace?'in-place':'directory',...(sidecarNode.warning?{sidecarNodeWarning:sidecarNode.warning}:{}),...(process.platform==='darwin'?{removedLegacyMacApps:launcherResult?.removedLegacyMacApps||[]}:{})};
    }catch(error){
      if(!disabled)throw error;
      setPlugin(paths,{...previous,enabled:false});await stop(assertPinnedPath(paths,runtime)).catch(()=>{});
      if(moved)checkReplacement(paths,backup,paths.installed);
      if(inPlace&&moved){
        if(installedIdentity(paths)!==originalIdentity)throw Error('安装目录身份已更改');
        synchronize(paths,backup,paths.installed);
      }
      else{if(promoted)removeInstalled(paths,promotedIdentity);if(moved){mkdirSync(dirname(paths.installed),{recursive:true});await move(paths,backup,paths.installed);}}
      setPlugin(paths,previous);clearMarker();error.rolledBack=true;throw error;
    }finally{if(existsSync(assertPinnedPath(paths,stage)))removePinnedTree(paths,stage);}
  });
}

function ownTelemetry(path){
  try{return readFileSync(path,'utf8').split('\n').filter(Boolean).every(line=>{
    const value=JSON.parse(line);return value.pluginId==='agy-powertools'||['PreInvocation','PostInvocation'].includes(value.event)&&Number.isFinite(value.ts)&&typeof value.iso==='string'&&'invocationNum'in value&&'initialNumSteps'in value&&Object.keys(value).every(key=>['event','ts','iso','conversationId','invocationNum','initialNumSteps','modelName'].includes(key));
  });}catch{return false;}
}
function cleanBrain(paths){
  const retained=[];if(!existsSync(paths.brain))return retained;
  for(const id of readdirSync(paths.brain)){
    if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id))continue;
    for(const name of ['telemetry.jsonl','powertools-telemetry.jsonl']){
      const path=join(paths.brain,id,'.system_generated','logs',name);try{assertPinnedPath(paths,path);}catch{retained.push(path);continue;}
      if(existsSync(path)){if(ownTelemetry(path))unlinkSync(path);else retained.push(path);}
    }
  }
  return retained;
}

function pruneBestEffort(target){
  const stat=safeLstat(target);if(!stat)return true;
  if(stat.isSymbolicLink())throw Error('清理目录中包含符号链接');
  if(!stat.isDirectory()){try{unlinkSync(target);return true;}catch(error){if(['EPERM','EACCES','EBUSY'].includes(error?.code))return false;throw error;}}
  let allRemoved=true;
  for(const name of readdirSync(target)){if(!pruneBestEffort(join(target,name)))allRemoved=false;}
  try{rmdirSync(target);return allRemoved;}catch(error){if(['EPERM','EACCES','EBUSY','ENOTEMPTY'].includes(error?.code))return false;throw error;}
}
function removeInstalledForUninstall(paths, identity){
  assertTree(assertPinnedPath(paths, paths.installed));
  if (installedIdentity(paths) !== identity) throw Error('安装目录身份已更改');
  if (!identity) return { removed: true, lockedPath: '' };
  try {
    rmSync(paths.installed, { recursive: true, force: true, maxRetries: 12, retryDelay: 120 });
    return { removed: true, lockedPath: '' };
  } catch (error) {
    if (!['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw error;
    const cleared = pruneBestEffort(paths.installed);
    return { removed: cleared || !existsSync(paths.installed), lockedPath: existsSync(paths.installed) ? paths.installed : '' };
  }
}
export async function uninstallPlugin({home=homedir(),purge=true,stop=stopRuntimes}={}){
  const paths=maintenancePaths(home);assertOwnedPath(paths.root,paths.installed);
  const runtime=assertPinnedPath(paths,join(paths.data,'runtime'));
  assertPinnedPath(paths,join(paths.data,'launcher-state.json'));
  const result=await withLock(paths,async()=>{
    const identity = installedIdentity(paths);
    const receipt=existsSync(join(paths.installed,'.agy-install.json'))?JSON.parse(readFileSync(join(paths.installed,'.agy-install.json'),'utf8')):{};
    setPlugin(paths,{...previousPlugin(paths),enabled:false});await stop(runtime,{purge});
    // Deregister config and hooks before removing files so a Windows directory lock never leaves the plugin active.
    changeConfig(paths,config=>{delete config.plugins?.['agy-powertools'];for(const key of Object.keys(config.sidecars||{}))if(key==='agy-powertools'||key.startsWith('agy-powertools/'))delete config.sidecars[key];});
    const hooks=join(paths.root,'config','hooks.json');assertPinnedPath(paths,hooks);
    if(existsSync(hooks)){const config=readConfig(hooks);for(const key of Object.keys(config))if(key==='agy-powertools-telemetry'||key.startsWith('agy-powertools/'))delete config[key];atomicJson(hooks,config);}
    const removeRes = removeInstalledForUninstall(paths, identity);
    const lockedPaths = removeRes.lockedPath ? [removeRes.lockedPath] : [];
    const retained=purge?cleanBrain(paths):[];
    if(purge){
      try{removePinnedTree(paths,paths.sidecars);}catch(error){if(['EPERM','EACCES','EBUSY'].includes(error?.code)&&existsSync(paths.sidecars))lockedPaths.push(paths.sidecars);else throw error;}
      if(receipt.sourceRoot)for(const backup of receipt.legacyBackups||[]){
        const path=join(receipt.sourceRoot,'.backups',backup.name);if(!/^installed-\d{4}-[\dTZ.-]+$/.test(backup.name))continue;
        try{assertOwnedPath(join(receipt.sourceRoot,'.backups'),path);if(sha256(readFileSync(join(path,'plugin.json')))===backup.pluginHash)removeTree(join(receipt.sourceRoot,'.backups'),path);}catch{if(existsSync(path))retained.push(path);}
      }
    }
    return{removed:removeRes.removed,unregistered:true,purged:purge,retained,lockedPaths};
  });
  assertPinnedPath(paths,join(paths.data,'launcher-state.json'));
  try{restoreLaunchers({home:paths.home,dataDir:paths.data});}catch{}
  if(purge){try{removePinnedTree(paths,paths.data);}catch(error){if(['EPERM','EACCES','EBUSY'].includes(error?.code)&&existsSync(paths.data))result.lockedPaths.push(paths.data);else throw error;}}
  return result;
}
