import {createServer} from 'node:http'
import {readFile,stat} from 'node:fs/promises'
import {resolve,dirname,extname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {openStore} from './store.js'
import * as d from './domain.js'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public')
const permissions=['taskflow.task.read','taskflow.task.manage','taskflow.team.read','taskflow.team.manage','taskflow.team.admin','taskflow.lookup.manage']
const workspace={id:d.workspaceId,accountId:'household',displayName:'Everyone',relationship:'self'}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2'}
const safeMethods=new Set(['GET','HEAD'])
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(data===undefined?'':JSON.stringify(data))}
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))d.fail(415,'JSON required.');let size=0,parts=[];for await(const c of req){size+=c.length;if(size>16*1024*1024)d.fail(413,'Request too large.');parts.push(c)}try{const data=JSON.parse(Buffer.concat(parts));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{d.fail(400,'Invalid JSON.')}}
function protect(req){
  if(safeMethods.has(req.method))return
  if(req.headers['x-taskflow-request']!=='1')d.fail(403,'Missing application request header.')
  const origin=req.headers.origin
  if(origin){let u;try{u=new URL(origin)}catch{d.fail(403,'Invalid origin.')}if(!['http:','https:'].includes(u.protocol)||u.host!==req.headers.host)d.fail(403,'Cross-origin write rejected.')}
}
export function createTaskFlow({dbPath=process.env.TASKFLOW_DB||resolve('data/taskflow.sqlite')}={}){
  const store=openStore(dbPath)
  const server=createServer(async(req,res)=>{
    res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');res.setHeader('x-frame-options','DENY');res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    try{
      const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method
      if(p==='/api/health'&&method==='GET'){store.read();return json(res,200,{status:'ok',app:'TaskFlow'})}
      if(!p.startsWith('/api/')){
        if(!safeMethods.has(method))d.fail(405,'Method not allowed.')
        const file=p==='/'?'index.html':p.slice(1)
        if(file!==basename(file)||!mime[extname(file)])d.fail(404,'Not found.')
        const target=resolve(root,file);try{if(!(await stat(target)).isFile())d.fail(404,'Not found.');const data=await readFile(target);res.writeHead(200,{'content-type':mime[extname(file)],'cache-control':'no-cache'});return res.end(method==='HEAD'?undefined:data)}catch(e){if(e.code==='ENOENT')d.fail(404,'Not found.');throw e}
      }
      if(!p.startsWith('/api/v1/'))d.fail(404,'API route not found.')
      protect(req);const route=p.slice(8),q=url.searchParams,b=['POST','PUT'].includes(method)?await body(req):{},h=req.headers['if-match']
      const match=pattern=>route.match(pattern),get=()=>store.read(),write=(fn)=>store.write(method+' '+route,fn),id=x=>Number(x)
      let m
      if(method==='GET'){
        if(route==='me')return json(res,200,{...workspace,permissions,mode:'shared'})
        if(route==='team')return json(res,200,{owners:[workspace,...get().people.map(p=>({id:p.id,displayName:p.name,accountId:p.name,relationship:'person'}))]})
        if(route==='lookups')return json(res,200,{lookups:get().lookups})
        if(route==='tasks')return json(res,200,{tasks:d.taskList(get(),q.get('ownerId'))})
        if(route==='backup')return json(res,200,d.exportBackup(get()))
        if((m=match(/^tasks\/(\d+)$/))){const s=get(),task=d.taskView(s,d.taskById(s,id(m[1])));res.setHeader('etag','"'+task.version+'"');return json(res,200,{task})}
      }
      if(route==='tasks'&&method==='POST')return json(res,201,{task:write(s=>d.createTask(s,b))})
      if((m=match(/^tasks\/(\d+)$/))){
        if(method==='PUT')return json(res,200,{task:write(s=>d.updateTask(s,id(m[1]),b,h))})
        if(method==='DELETE'){write(s=>d.removeTask(s,id(m[1]),h));return json(res,204)}
      }
      if((m=match(/^tasks\/(\d+)\/(subtasks|headings)$/))&&method==='POST')return json(res,201,{task:write(s=>d.timelineCreate(s,id(m[1]),m[2]==='subtasks'?'subtask':'heading',b,h))})
      if((m=match(/^(subtasks|headings)\/(\d+)$/))&&['PUT','DELETE'].includes(method))return json(res,200,{task:write(s=>d.timelineChange(s,id(m[2]),m[1]==='subtasks'?'subtask':'heading',b,h,method==='DELETE'))})
      if((m=match(/^tasks\/(\d+)\/timeline-order$/))&&method==='PUT')return json(res,200,{task:write(s=>d.timelineOrder(s,id(m[1]),b,h))})
      if((m=match(/^tasks\/(\d+)\/work-items(?:\/(move|order|complete|\d+))?$/))&&['POST','PUT','DELETE'].includes(method))return json(res,method==='POST'?201:200,{task:write(s=>d.workChange(s,id(m[1]),m[2]||'',method,b,h,q))})
      if(route==='people'&&method==='POST'){write(s=>d.changePerson(s,null,b));return json(res,201,{ok:true})}
      if((m=match(/^people\/([0-9a-f-]{36})$/i))&&['PUT','DELETE'].includes(method)){write(s=>d.changePerson(s,m[1],b,method==='DELETE'));return json(res,200,{ok:true})}
      if((m=match(/^lookups\/([A-Za-z]+)$/))&&['POST','DELETE'].includes(method)){const data=method==='DELETE'?await body(req):b;write(s=>d.lookupChange(s,m[1],data,method==='DELETE'));return json(res,200,{ok:true})}
      if(route==='restore'&&method==='POST')return json(res,200,write(s=>d.restoreBackup(s,b.backup)))
      d.fail(404,'API route not found.')
    }catch(e){if(res.headersSent){res.destroy();return}if(!e.status)console.error(e);json(res,e.status||500,{error:e.status?e.message:'An unexpected server error occurred.'})}
  })
  server.on('close',()=>store.close())
  return server
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const host=process.env.TASKFLOW_HOST||'127.0.0.1',port=Number(process.env.TASKFLOW_PORT||3000)
  createTaskFlow().listen(port,host,()=>console.log('TaskFlow listening on http://'+host+':'+port))
}
