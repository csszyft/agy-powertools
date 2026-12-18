import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { pluginDataDir } from './paths.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const VALID_HINT_IDENT_RE=/^[A-Za-z_$][\w$]*$/;
export const NATIVE_BUNDLE_MAX_LENGTH = 32 * 1024 * 1024;
export function declaredNativeNames(source) {
  return [...new Set([...source.matchAll(/(?:\b(?:var|const|let)\s+|[,;])([A-Za-z_$][\w$]*)\s*=|\bfunction\s*\*?\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(match=>match[1]||match[2]))];
}

// The 2.40 Hub uses HTTP on a dynamic port. Older clients advertise HTTPS.
export function isLoopbackHubUrl(url) {
  return !url.username && !url.password &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    (url.protocol === 'https:' || (url.protocol === 'http:' && Number(url.port) > 0));
}

export function readLocalBundle(origin,headers={}) {
  const url=new URL('/main.js',origin);
  if(!isLoopbackHubUrl(url))throw new Error('只支持本机界面');
  const secure=url.protocol==='https:';
  const get=secure?httpsGet:httpGet;
  const options=secure?{agent:false,rejectUnauthorized:false,headers}:{agent:false,headers};
  return new Promise((resolve,reject)=>{
    const request=get(url,options,response=>{
      if(response.statusCode===304){response.resume();resolve({status:304,headers:response.headers});return;}
      if(response.statusCode!==200){response.resume();reject(bundleStatusError(response.statusCode));return;}
      let source='';response.setEncoding('utf8');
      response.on('data',chunk=>{source+=chunk;if(source.length>NATIVE_BUNDLE_MAX_LENGTH)request.destroy(new Error('原生界面组件过大'));});
      response.on('end',()=>resolve({status:200,headers:response.headers,source}));response.on('error',reject);
    });
    request.setTimeout(5000,()=>request.destroy(new Error('读取原生界面组件超时')));request.on('error',reject);
  });
}

function bundleStatusError(status) {
  return Object.assign(new Error(`无法读取原生界面组件 (HTTP ${status})`), { status });
}

export function checkBundleResponse(response) {
  if (response?.status !== 200 && response?.status !== 304) throw bundleStatusError(response?.status);
  return response;
}

export function describeFetchError(error) {
  const message = typeof error?.message === 'string' && error.message ? error.message : String(error);
  const name = typeof error?.name === 'string' ? error.name.trim() : '';
  const code = error?.code != null && error.code !== '' ? String(error.code) : '';
  const prefix = [];
  if (name && name !== 'Error') prefix.push(name);
  if (code && !message.includes(code)) prefix.push(code);
  return prefix.length ? `${prefix.join(' ')}: ${message}` : message;
}

export function combineFetchErrors(primaryError, fallbackError) {
  const error = new Error(`${describeFetchError(primaryError)}（回退请求失败: ${describeFetchError(fallbackError)}）`, { cause: primaryError });
  error.primaryError = primaryError;
  error.fallbackError = fallbackError;
  return error;
}

export function createNativeDeclarationCache({directory=join(pluginDataDir(),'native-components'),request=readLocalBundle,parse=declaredNativeNames}={}) {
  const memory=new Map(),pending=new Map();
  function valid(record,version){return record?.format===2&&record.version===version&&/^[a-f0-9]{64}$/.test(record.sourceHash)&&
    Array.isArray(record.names)&&record.names.length>0&&record.names.length<100000&&record.names.every(name=>typeof name==='string'&&/^[A-Za-z_$][\w$]*$/.test(name))&&record.namesHash===hash(JSON.stringify(record.names));}
  function load(key,version){
    if(valid(memory.get(key),version))return memory.get(key);
    try{const record=JSON.parse(readFileSync(join(directory,key+'.json'),'utf8'));if(valid(record,version))return record;}catch{}
    return null;
  }
  function attachMeta(names,record,key){
    const copy=[...names];
    Object.defineProperty(copy,'sourceHash',{value:record.sourceHash,enumerable:false});
    Object.defineProperty(copy,'cacheKey',{value:key,enumerable:false});
    return copy;
  }
  async function discover(origin,{version='unknown',force=false,fallbackFetch=null,cacheScope=process.platform,preferFallback=false}={}) {
    const key=hash(`${cacheScope}:${version}`),flightKey=origin+':'+key+':'+force;
    if(pending.has(flightKey))return pending.get(flightKey);
    const work=(async()=>{
      const cached=force?null:load(key,version),headers={};
      if(cached?.etag)headers['If-None-Match']=cached.etag;
      else if(cached?.lastModified)headers['If-Modified-Since']=cached.lastModified;
      const [primary,secondary]=preferFallback&&typeof fallbackFetch==='function'
        ? [fallbackFetch,request] : [request,fallbackFetch];
      const runFetch=async reqHeaders=>{
        try{return checkBundleResponse(await primary(origin,reqHeaders));}
        catch(primaryError){
          if(typeof secondary!=='function')throw primaryError;
          try{return checkBundleResponse(await secondary(origin,reqHeaders));}
          catch(fallbackError){throw combineFetchErrors(primaryError,fallbackError);}
        }
      };
      let response=await runFetch(headers);
      if(response.status===304&&cached){memory.set(key,cached);return attachMeta(cached.names,cached,key);}
      if(response.status===304)response=await runFetch({});
      if(response.status!==200||typeof response.source!=='string')throw new Error('原生界面组件读取失败');
      const sourceHash=hash(response.source);
      const names=cached?.sourceHash===sourceHash?cached.names:parse(response.source);
      if(!names.length)throw new Error('未找到原生界面组件');
      const record={format:2,version,sourceHash,names,namesHash:hash(JSON.stringify(names)),etag:response.headers?.etag,lastModified:response.headers?.['last-modified']};
      memory.set(key,record);if(memory.size>8)memory.delete(memory.keys().next().value);
      try{mkdirSync(directory,{recursive:true});const temp=join(directory,key+'.'+randomUUID()+'.tmp');writeFileSync(temp,JSON.stringify(record));renameSync(temp,join(directory,key+'.json'));}catch{/* Cache storage is optional. */}
      return attachMeta(names,record,key);
    })();
    pending.set(flightKey,work);try{return await work;}finally{pending.delete(flightKey);}
  }
  return discover;
}

export function createNativeBindingHintCache({directory=join(pluginDataDir(),'native-components')}={}) {
  const sanitizeList=(list,maxLen)=>{
    if(!Array.isArray(list))return [];
    const out=[],seen=new Set();
    for(const raw of list){
      if(typeof raw!=='string'||seen.has(raw)||!VALID_HINT_IDENT_RE.test(raw)||raw.startsWith('__agy'))continue;
      seen.add(raw);out.push(raw);
      if(out.length>=maxLen)break;
    }
    return out;
  };
  const valid=(record,{version,sourceHash,bindingsHash})=>Boolean(
    record?.format===1
    &&record.version===version
    &&typeof sourceHash==='string'&&/^[a-f0-9]{64}$/.test(sourceHash)&&record.sourceHash===sourceHash
    &&typeof bindingsHash==='string'&&bindingsHash.length>=8&&record.bindingsHash===bindingsHash
    &&typeof record.closedScope==='boolean'
    &&Array.isArray(record.resolvedNames)&&record.resolvedNames.length>0&&record.resolvedNames.length<=128
    &&record.resolvedNames.every(n=>typeof n==='string'&&VALID_HINT_IDENT_RE.test(n)&&!n.startsWith('__agy'))
    &&Array.isArray(record.hookNames)&&record.hookNames.length<=16
    &&record.hookNames.every(n=>typeof n==='string'&&VALID_HINT_IDENT_RE.test(n)&&!n.startsWith('__agy'))
  );
  const keyOf=({cacheScope=process.platform,version='unknown'})=>hash(`${cacheScope}:${version}`);
  const fileOf=key=>join(directory,key+'.bindings.json');
  return {
    read({cacheScope=process.platform,version='unknown',sourceHash='',bindingsHash=''}={}){
      if(!sourceHash||!bindingsHash)return null;
      const key=keyOf({cacheScope,version});
      try{
        const record=JSON.parse(readFileSync(fileOf(key),'utf8'));
        if(valid(record,{version,sourceHash,bindingsHash})){
          return {closedScope:record.closedScope,resolvedNames:record.resolvedNames,hookNames:record.hookNames};
        }
      }catch{}
      return null;
    },
    write({cacheScope=process.platform,version='unknown',sourceHash='',bindingsHash='',closedScope=false,resolvedNames=[],hookNames=[]}={}){
      if(!sourceHash||!/^[a-f0-9]{64}$/.test(sourceHash)||!bindingsHash)return false;
      const cleanResolved=sanitizeList(resolvedNames,128);
      if(!cleanResolved.length)return false;
      const cleanHooks=sanitizeList(hookNames,16);
      const key=keyOf({cacheScope,version});
      const record={format:1,version,sourceHash,bindingsHash,closedScope:Boolean(closedScope),resolvedNames:cleanResolved,hookNames:cleanHooks};
      try{
        mkdirSync(directory,{recursive:true});
        const temp=join(directory,key+'.bindings.'+randomUUID()+'.tmp');
        writeFileSync(temp,JSON.stringify(record));
        renameSync(temp,fileOf(key));
        return true;
      }catch{return false;}
    },
    clear({cacheScope=process.platform,version='unknown'}={}){
      const key=keyOf({cacheScope,version});
      try{writeFileSync(fileOf(key),'{}');}catch{}
    }
  };
}
