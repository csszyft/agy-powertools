import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtempSync,readdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {combineFetchErrors,createNativeBindingHintCache,createNativeDeclarationCache,declaredNativeNames,describeFetchError,readLocalBundle} from '../lib/native-cache.mjs';

test('2.40 reads and revalidates /main.js over HTTP without following redirects',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-http-cache-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const requests=[];
  const server=createServer((req,res)=>{
    requests.push([req.url,req.headers['if-none-match']]);
    if(requests.length===1)return res.writeHead(200,{etag:'"v1"'}).end('const HubView=1;');
    if(requests.length===2)return res.writeHead(304).end();
    if(req.url==='/main.js')return res.writeHead(302,{location:'/other.js'}).end();
    res.end('const Other=1;');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin=`http://127.0.0.1:${server.address().port}`;
  const discover=createNativeDeclarationCache({directory});
  const first=await discover(origin,{version:'2.40.0'});
  assert.deepEqual(first,['HubView']);
  const cached=await discover(origin,{version:'2.40.0'});
  assert.deepEqual(cached,first);
  assert.equal(cached.sourceHash,first.sourceHash);
  await assert.rejects(readLocalBundle(origin),{status:302,message:/无法读取原生界面组件.*HTTP 302/});
  assert.deepEqual(requests,[['/main.js',undefined],['/main.js','"v1"'],['/main.js',undefined]]);
});

test('component cache reuses validated names across reconnects and processes, but refreshes changed builds',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-cache-'));let parses=0;
  let source='var Alpha=1;',etag='"a"';const calls=[];
  const request=async(origin,headers)=>{calls.push({origin,headers});return headers['If-None-Match']===etag?{status:304}:{status:200,source,headers:{etag}};};
  const parse=text=>{parses++;return declaredNativeNames(text);};
  try{
    const discover=createNativeDeclarationCache({directory,request,parse});
    assert.deepEqual(await discover('https://127.0.0.1:1',{version:'2.32.1'}),['Alpha']);
    assert.deepEqual(await discover('https://127.0.0.1:2',{version:'2.32.1'}),['Alpha']);assert.equal(parses,1);
    const next=createNativeDeclarationCache({directory,request,parse});
    assert.deepEqual(await next('https://127.0.0.1:3',{version:'2.32.1'}),['Alpha']);assert.equal(parses,1);
    source='const Beta=2;';etag='"b"';
    assert.deepEqual(await next('https://127.0.0.1:3',{version:'2.32.1'}),['Beta']);assert.equal(parses,2);
    assert.deepEqual(await next('https://127.0.0.1:3',{version:'2.33.0'}),['Beta']);assert.equal(parses,3);
    assert.deepEqual(calls.at(-1).headers,{});
    await next('https://127.0.0.1:3',{version:'2.33.0',force:true});assert.equal(parses,4);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('component cache checks source hashes without validators and rejects corrupt stored names',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-cache-'));let parses=0,requests=0;
  const request=async()=>{requests++;return{status:200,source:'let Current=1;',headers:{}};};
  const parse=text=>{parses++;return declaredNativeNames(text);};
  try{
    const discover=createNativeDeclarationCache({directory,request,parse});
    await discover('https://127.0.0.1:1',{version:'2.32.1'});await discover('https://127.0.0.1:1',{version:'2.32.1'});
    assert.equal(requests,2);assert.equal(parses,1);
    const file=join(directory,readdirSync(directory)[0]),record=JSON.parse(readFileSync(file,'utf8'));record.names=['Wrong'];writeFileSync(file,JSON.stringify(record));
    assert.deepEqual(await createNativeDeclarationCache({directory,request,parse})('https://127.0.0.1:1',{version:'2.32.1'}),['Current']);assert.equal(parses,2);
    const broken=createNativeDeclarationCache({directory,request:async()=>{throw Error('offline');}});
    await assert.rejects(()=>broken('https://127.0.0.1:1',{version:'2.32.1'}),/offline/);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('concurrent component discovery shares one download and storage failure does not block startup',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-cache-'));const file=join(directory,'file');writeFileSync(file,'not a directory');let requests=0;
  const discover=createNativeDeclarationCache({directory:file,request:async()=>{requests++;await new Promise(r=>setTimeout(r,5));return{status:200,source:'var Ready=1;',headers:{}};}});
  try{const values=await Promise.all([discover('https://127.0.0.1:1',{version:'2.32.1'}),discover('https://127.0.0.1:1',{version:'2.32.1'})]);assert.equal(requests,1);assert.deepEqual(values,[['Ready'],['Ready']]);}
  finally{rmSync(directory,{recursive:true,force:true});}
});

test('component discovery falls back to page-context fetch when direct Node request fails (SSH window origin)',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-fallback-'));let fallbackCalls=0;
  const discover=createNativeDeclarationCache({directory,request:async()=>{throw Object.assign(new Error('connect ECONNREFUSED'),{code:'ECONNREFUSED'});}});
  try{
    const names=await discover('https://127.0.0.1:45678',{
      version:'2.33.0',
      fallbackFetch:async()=>{fallbackCalls++;return{status:200,source:'const PageBound=1;',headers:{}};}
    });
    assert.equal(fallbackCalls,1);
    assert.deepEqual(names,['PageBound']);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('fetch error descriptions keep error type and code, and combined errors retain both failures',()=>{
  const range=new RangeError('Max decompressed message size exceeded');
  assert.equal(describeFetchError(range),'RangeError: Max decompressed message size exceeded');
  const coded=Object.assign(new Error('connect failed'),{code:'ECONNREFUSED'});
  assert.equal(describeFetchError(coded),'ECONNREFUSED: connect failed');
  const already=Object.assign(new Error('connect ECONNREFUSED'),{code:'ECONNREFUSED'});
  assert.equal(describeFetchError(already),'connect ECONNREFUSED');
  const combined=combineFetchErrors(range,coded);
  assert.equal(combined.message,'RangeError: Max decompressed message size exceeded（回退请求失败: ECONNREFUSED: connect failed）');
  assert.equal(combined.cause,range);
  assert.equal(combined.primaryError,range);
  assert.equal(combined.fallbackError,coded);
});

test('fallback-first fetch preserves both errors when page and direct requests fail',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-errors-'));
  try{
    const primaryError=new RangeError('Max decompressed message size exceeded');
    const fallbackError=Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:45678'),{code:'ECONNREFUSED'});
    const discover=createNativeDeclarationCache({directory,request:async()=>{throw fallbackError;}});
    await assert.rejects(
      ()=>discover('https://127.0.0.1:45678',{version:'2.40.0',preferFallback:true,fallbackFetch:async()=>{throw primaryError;}}),
      error=>{
        assert.match(error.message,/RangeError/);
        assert.match(error.message,/Max decompressed message size exceeded/);
        assert.match(error.message,/回退请求失败/);
        assert.match(error.message,/ECONNREFUSED/);
        assert.equal(error.cause,primaryError);
        assert.equal(error.primaryError,primaryError);
        assert.equal(error.fallbackError,fallbackError);
        return true;
      }
    );
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('HTTP failures trigger fallback and retain both errors in request order',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-status-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const origin='https://127.0.0.1:45678';
  const failure=new Error('connection failed');
  const fail=async()=>{throw failure;};
  for(const preferFallback of [false,true]){
    for(const [first,second] of [[fail,403],[fail,500],[500,fail]]){
      const [primary,secondary]=[first,second].map(value=>value===fail?fail:async()=>({status:value}));
      const discover=createNativeDeclarationCache({directory,request:preferFallback?secondary:primary});
      await assert.rejects(discover(origin,{preferFallback,fallbackFetch:preferFallback?primary:secondary}),error=>{
        assert.equal(error.cause,error.primaryError);
        for(const [actual,expected] of [[error.primaryError,first],[error.fallbackError,second]]){
          if(expected===fail)assert.equal(actual,failure);
          else {
            assert.equal(actual.status,expected);
            assert.ok(error.message.includes('HTTP '+expected));
          }
        }
        return true;
      });
    }
  }
  const discover=createNativeDeclarationCache({directory,request:async()=>({status:500})});
  assert.deepEqual(await discover(origin,{fallbackFetch:async()=>({status:200,source:'const Page=1;'})}),['Page']);
});

test('fallback-first fetch succeeds through direct request when page fetch fails',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-errors-'));
  try{
    const primaryError=new RangeError('Max decompressed message size exceeded');
    const discover=createNativeDeclarationCache({directory,request:async()=>({status:200,source:'const Direct=1;',headers:{}})});
    const names=await discover('https://127.0.0.1:45678',{version:'2.40.0',preferFallback:true,fallbackFetch:async()=>{throw primaryError;}});
    assert.deepEqual(names,['Direct']);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('direct-first fetch preserves both errors when direct and page requests fail',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-component-errors-'));
  try{
    const primaryError=Object.assign(new Error('connect ECONNREFUSED'),{code:'ECONNREFUSED'});
    const fallbackError=new RangeError('Max decompressed message size exceeded');
    const discover=createNativeDeclarationCache({directory,request:async()=>{throw primaryError;}});
    await assert.rejects(
      ()=>discover('https://127.0.0.1:45678',{version:'2.40.0',preferFallback:false,fallbackFetch:async()=>{throw fallbackError;}}),
      error=>{
        assert.match(error.message,/ECONNREFUSED/);
        assert.match(error.message,/回退请求失败/);
        assert.match(error.message,/RangeError/);
        assert.match(error.message,/Max decompressed message size exceeded/);
        assert.equal(error.cause,primaryError);
        assert.equal(error.primaryError,primaryError);
        assert.equal(error.fallbackError,fallbackError);
        return true;
      }
    );
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('binding hint cache validates version/sourceHash/bindingsHash, persists across restarts, and clears cleanly',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-binding-hints-'));
  const source='var Alpha=1; function Beta(){}';
  const discover=createNativeDeclarationCache({directory,request:async()=>({status:200,source,headers:{etag:'"v1"'}})});
  try{
    const names=await discover('https://127.0.0.1:1',{version:'2.39.0'});
    assert.deepEqual(names,['Alpha','Beta']);
    assert.match(names.sourceHash,/^[a-f0-9]{64}$/);

    const hints=createNativeBindingHintCache({directory});
    assert.equal(hints.read({version:'2.39.0',sourceHash:names.sourceHash,bindingsHash:'1234567890abcdef'}),null);
    assert.equal(hints.write({
      version:'2.39.0',
      sourceHash:names.sourceHash,
      bindingsHash:'1234567890abcdef',
      closedScope:true,
      resolvedNames:['Alpha','Beta','__agyInvalid','bad-name'],
      hookNames:['Beta','return']
    }),true);

    const reloaded=createNativeBindingHintCache({directory}).read({
      version:'2.39.0',
      sourceHash:names.sourceHash,
      bindingsHash:'1234567890abcdef'
    });
    assert.deepEqual(reloaded,{closedScope:true,resolvedNames:['Alpha','Beta'],hookNames:['Beta','return']});

    // Changed sourceHash or bindingsHash must auto-invalidate stale hints
    assert.equal(hints.read({version:'2.39.0',sourceHash:'0'.repeat(64),bindingsHash:'1234567890abcdef'}),null);
    assert.equal(hints.read({version:'2.39.0',sourceHash:names.sourceHash,bindingsHash:'fedcba0987654321'}),null);

    createNativeBindingHintCache({directory}).clear({version:'2.39.0'});
    assert.equal(hints.read({version:'2.39.0',sourceHash:names.sourceHash,bindingsHash:'1234567890abcdef'}),null);
    assert.equal(createNativeBindingHintCache({directory}).read({version:'2.39.0',sourceHash:names.sourceHash,bindingsHash:'1234567890abcdef'}),null);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
