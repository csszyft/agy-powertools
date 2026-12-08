import { createServer } from 'node:http';
import { mkdirSync,writeFileSync,readFileSync,readdirSync,unlinkSync,existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID,randomBytes,timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { devToolsPortFile } from './paths.mjs';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function pruneStaleRuntimeRecords(directory,{currentPid=process.pid,isAlive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e?.code!=='ESRCH';}}}={}){
  if(!existsSync(directory))return[];
  const removed=[];
  for(const name of readdirSync(directory)){
    const match=name.match(/^(\d+)-[\da-f-]+\.json$/);
    if(!match)continue;
    const pid=Number(match[1]);
    if(!Number.isInteger(pid)||pid<=0||pid===currentPid)continue;
    if(!isAlive(pid)){
      const target=join(directory,name);
      try{unlinkSync(target);removed.push(target);}catch{}
    }
  }
  return removed;
}
const MAX_EXTERNAL_WAKE_BODY_BYTES = 16 * 1024;
function hasValidBearer(header, token) {
  if (typeof header !== 'string') return false;
  const expected = `Bearer ${token}`;
  const a = Buffer.from(header, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
function readBoundedJson(request, maxBytes = MAX_EXTERNAL_WAKE_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    const fail = (status, code, message) => {
      if (done) return;
      done = true;
      reject({ status, code, message });
    };
    request.on('data', chunk => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(413, 'payload-too-large', 'Request body exceeds 16 KiB limit');
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (done) return;
      done = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        const parsed = text ? JSON.parse(text) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject({ status: 400, code: 'invalid-json', message: 'JSON body must be an object' });
          return;
        }
        resolve(parsed);
      } catch {
        reject({ status: 400, code: 'invalid-json', message: 'Malformed JSON body' });
      }
    });
    request.on('error', err => fail(400, 'read-error', err?.message || 'Request stream error'));
  });
}
export async function serveRuntime({directory,version,stop,health,onExternalWake,exit=()=>process.exit(0)}){
  const token=randomBytes(24).toString('hex'),file=join(directory,`${process.pid}-${randomUUID()}.json`);
  const server=createServer(async(request,response)=>{
    if(!hasValidBearer(request.headers.authorization,token)){response.writeHead(403).end();return;}
    if(request.method==='GET'&&request.url==='/health'){
      try{response.setHeader('content-type','application/json');response.end(JSON.stringify({id:'agy-powertools',version,...await health()}));}catch{response.writeHead(503).end();}return;
    }
    if(request.method==='POST'&&request.url==='/external-worker/wake'){
      response.setHeader('content-type','application/json');
      if(typeof onExternalWake!=='function'){
        response.writeHead(501).end(JSON.stringify({ok:false,code:'wake-not-supported',error:'External worker wake is not supported'}));
        return;
      }
      let body;
      try{body=await readBoundedJson(request,MAX_EXTERNAL_WAKE_BODY_BYTES);}
      catch(err){
        const status=Number.isInteger(err?.status)?err.status:400;
        response.writeHead(status).end(JSON.stringify({ok:false,code:err?.code||'invalid-json',error:err?.message||'Invalid request body'}));
        return;
      }
      try{
        const result=await onExternalWake({batchId:body.batchId,generation:body.generation,wakeToken:body.wakeToken});
        const status=Number.isInteger(result?.status)?result.status:(result?.ok===true?200:400);
        const {status:_ignoredStatus,...payload}=(result&&typeof result==='object')?result:{ok:false,code:'wake-failed'};
        response.writeHead(status).end(JSON.stringify(payload));
      }catch(err){
        response.writeHead(500).end(JSON.stringify({ok:false,code:'wake-error',error:err?.message||String(err)}));
      }
      return;
    }
    if(request.method==='POST'&&request.url==='/stop'){
      try{await Promise.race([Promise.resolve().then(()=>stop({purge:request.headers['x-agy-purge']==='true'})),pause(3500)]);response.end('{}');}
      catch{response.writeHead(500).end('{}');}
      finally{try{unlinkSync(file);}catch{}server.close();setTimeout(exit,100).unref();}return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  mkdirSync(directory,{recursive:true});
  pruneStaleRuntimeRecords(directory);
  writeFileSync(file,JSON.stringify({id:'agy-powertools',version,port:server.address().port,token}),{mode:0o600});
  return async()=>{try{unlinkSync(file);}catch{}await new Promise(resolve=>server.close(resolve));};
}

function readRuntimeRecord(file){
  try{
    const record=JSON.parse(readFileSync(file,'utf8'));
    if(record.id==='agy-powertools'&&Number.isInteger(record.port)&&record.port>0&&record.port<65536&&/^[a-f\d]{48}$/.test(record.token))return{...record,file};
  }catch{}
  return null;
}

export function runtimeRecords(directory){
  if(!existsSync(directory))return[];
  return readdirSync(directory).filter(name=>/^\d+-[\da-f-]+\.json$/.test(name))
    .map(name=>readRuntimeRecord(join(directory,name))).filter(Boolean);
}
const isPidAlive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e?.code!=='ESRCH';}};
const pidFromFile=file=>{const m=String(file||'').match(/(?:^|[\\/])(\d+)-[\da-f-]+\.json$/);return m?Number(m[1]):null;};
export async function stopRuntimes(directory,{purge=false}={}){
  pruneStaleRuntimeRecords(directory);
  const stoppedPids=[];
  await Promise.all(runtimeRecords(directory).map(async record=>{
    const pid=pidFromFile(record.file);
    try{
      const response=await fetch(`http://127.0.0.1:${record.port}/stop`,{method:'POST',headers:{authorization:`Bearer ${record.token}`,'x-agy-purge':String(purge)},signal:AbortSignal.timeout(8000)});
      if(response.status!==200&&response.status!==403)throw Error('插件暂时无法停止');
      if(pid&&pid!==process.pid)stoppedPids.push(pid);
    }catch(error){
      const code=error?.cause?.code||error?.code||'';
      const socketClosed=['ECONNREFUSED','ECONNRESET','UND_ERR_SOCKET','EPIPE'].includes(code);
      if(!socketClosed){
        await pause(150);
        if(!pid||pid===process.pid||isPidAlive(pid))throw Error('插件暂时无法停止，请重新打开客户端后重试');
      }
    }
    try{unlinkSync(record.file);}catch{}
  }));
  await pause(200);
  const waitUntil=Date.now()+1500;
  while(stoppedPids.length&&Date.now()<waitUntil){
    if(stoppedPids.every(pid=>!isPidAlive(pid)))break;
    await pause(100);
  }
}
const rendererExpression='({origin:location.origin,top:window===window.top,version:globalThis.__agyPowertools?.version,hash:globalThis.__agyPowertools?.bundleHash,adapter:globalThis.__agyNativeAdapter?.version,healthy:globalThis.__agyPowertools?.status?.healthy})';

function readRendererView(socketUrl){
  const socket=new WebSocket(socketUrl);
  return new Promise(resolve=>{
    const finish=()=>resolve(null);
    socket.addEventListener('close',finish,{once:true});
    socket.addEventListener('error',finish,{once:true});
    socket.addEventListener('open',()=>{
      try{socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:rendererExpression,returnByValue:true}}));}
      catch{finish();}
    },{once:true});
    socket.addEventListener('message',event=>{
      let message;
      try{message=JSON.parse(event.data);}catch{return;}
      if(message?.id===1)resolve(message.error||message.result?.exceptionDetails?null:message.result?.result?.value);
    });
  }).finally(()=>socket.close());
}

async function probeRenderers({targets,version,expectedHash}){
  try{
    await Promise.any(targets.map(async({socketUrl,origin})=>{
      const view=await readRendererView(socketUrl);
      if(view?.top!==true||view.origin!==origin||view.version!==version||
        view.adapter!==version||view.hash!==expectedHash||view.healthy!==true)throw Error('Renderer is not ready');
    }));
    return true;
  }catch{return false;}
}

if(!isMainThread&&workerData?.agyRendererProbe){
  parentPort.postMessage(await probeRenderers(workerData.agyRendererProbe));
}

async function verifyRendererTargets(targets,version,expectedHash,signal){
  if(!targets.length||signal.aborted)return false;
  // WebSocket.close() can wait indefinitely for the peer's close frame.
  // Ending the probe worker also closes any sockets whose peers stopped responding.
  const worker=new Worker(new URL(import.meta.url),{workerData:{agyRendererProbe:{targets,version,expectedHash}}});
  const listeners=new AbortController();
  try{
    return await new Promise(resolve=>{
      const fail=()=>resolve(false);
      signal.addEventListener('abort',fail,{signal:listeners.signal});
      worker.once('error',fail);
      worker.once('exit',fail);
      worker.once('message',resolve);
    });
  }finally{
    listeners.abort();
    await worker.terminate();
  }
}

// A hot-loaded window can be ready while the sidecar's first discovery poll is blocked.
export async function verifyRendererReadiness({installed,home,portFile},version,{timeout=2700}={}){
  const controller=new AbortController();
  const {signal}=controller;
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const portLine=readFileSync(devToolsPortFile({home,portFile}),'utf8').split(/\r?\n/,1)[0];
    if(!/^\d{1,5}$/.test(portLine))return null;
    const port=Number(portLine);
    if(port<1||port>65535)return null;
    const nativePath=join(installed,'lib','native-host.mjs');
    const {isHubTarget,nativeBundleHash}=await import(pathToFileURL(nativePath).href);
    if(typeof nativeBundleHash!=='function')return null;
    const expectedHash=nativeBundleHash();
    if(typeof expectedHash!=='string'||!/^[a-f\d]{16}$/.test(expectedHash))return null;
    const response=await fetch(`http://127.0.0.1:${port}/json/list`,{redirect:'error',signal});
    if(!response.ok){await response.body?.cancel();return null;}
    const targets=(await response.json()).filter(isHubTarget).flatMap(target=>{
      try{
        const url=new URL(target.webSocketDebuggerUrl);
        if(url.protocol!=='ws:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||
          Number(url.port||80)!==port||url.username||url.password||url.hash)return [];
        // Use the loopback address used for discovery when DevTools advertises localhost.
        if(url.hostname==='localhost')url.hostname='127.0.0.1';
        return [{socketUrl:url.href,origin:new URL(target.url).origin}];
      }catch{return [];}
    });
    const ready=await verifyRendererTargets(targets,version,expectedHash,signal);
    return ready?{id:'agy-powertools',version,healthy:true,verification:'renderer'}:null;
  }catch{return null;}
  finally{clearTimeout(timer);}
}

function isCurrentRuntime(record,pid){
  const current=readRuntimeRecord(record.file);
  if(!Number.isSafeInteger(pid)||pid<=0||!current||current.version!==record.version||
    current.port!==record.port||current.token!==record.token)return false;
  try{process.kill(pid,0);return true;}catch{return false;}
}

export async function waitForRuntime(directory,version,{timeout=25000,verifyRenderer}={}){
  const end=Date.now()+timeout;
  let bootedStatus=null,bootedAt=0,bootedRecord=null,lastCompatibilityError='';
  const clearBootedRuntime=()=>{bootedStatus=null;bootedAt=0;bootedRecord=null;};
  const checkBootedRuntime=()=>{
    if(bootedRecord&&!isCurrentRuntime(bootedRecord,pidFromFile(bootedRecord.file)))clearBootedRuntime();
    return bootedStatus;
  };
  while(Date.now()<end){
    checkBootedRuntime();
    for(const record of runtimeRecords(directory).filter(record=>record.version===version)){
      const signal=AbortSignal.timeout(1500);
      try{
        const response=await fetch(`http://127.0.0.1:${record.port}/health`,{headers:{authorization:`Bearer ${record.token}`},signal});
        const status=await response.json();
        if(status.id==='agy-powertools'&&status.version===version){
          if(status.healthy===true)return status;
          if(status.compatibilityError){
            lastCompatibilityError=String(status.compatibilityError);
            clearBootedRuntime();
          }else if(isCurrentRuntime(record,pidFromFile(record.file))){
            if(!checkBootedRuntime()){
              bootedAt=Date.now();
              bootedRecord=record;
            }
            if(bootedRecord.file===record.file)bootedStatus=status;
          }
        }
      }catch(error){
        if(!verifyRenderer||(error?.name!=='TimeoutError'&&signal.reason?.name!=='TimeoutError'))continue;
        const pid=pidFromFile(record.file);
        let ready,current=isCurrentRuntime(record,pid);
        if(current){
          try{ready=await verifyRenderer();}catch{}
          current=isCurrentRuntime(record,pid);
        }
        if(current){
          if(ready?.id==='agy-powertools'&&ready.version===version&&ready.healthy===true)return ready;
        }else if(bootedRecord?.file===record.file)clearBootedRuntime();
      }
    }
    if(checkBootedRuntime()&&Date.now()-bootedAt>=3500)return bootedStatus;
    await pause(250);
  }
  if(checkBootedRuntime())return bootedStatus;
  throw Error(lastCompatibilityError?`新版本未能正常启动: ${lastCompatibilityError}`:'新版本未能正常启动');
}
