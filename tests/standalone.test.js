import test from 'node:test'
import assert from 'node:assert/strict'
import {createTaskFlow} from '../server/index.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const form={taskType:'gantt',title:'House project',description:null,requestor:'Household',sector:'Home',subGroup:'Projects',urgency:'Normal',rank:null,status:'Open',progress:'Not Started',completion:0,targetDate:null,completedDate:null}
test('direct shared access, Gantt, hierarchy, assignments, restore and persistence',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'taskflow-')),dbPath=join(dir,'test.sqlite')
  let server
  async function start(){server=createTaskFlow({dbPath});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port}
  const stop=()=>new Promise(r=>server.close(r))
  let base=await start()
  const req=async(path,method='GET',data,version)=>{const headers={'x-taskflow-request':'1','content-type':'application/json',...(version?{'if-match':'"'+version+'"'}:{})};const r=await fetch(base+'/api/v1/'+path,{method,headers,...(data===undefined?{}:{body:JSON.stringify(data)})});return {status:r.status,data:r.status===204?null:await r.json()}}
  try{
    const index=await fetch(base);assert.equal(index.status,200);assert.match(await index.text(),/<title>TaskFlow<\/title>/)
    assert.equal((await req('tasks')).data.tasks.length,0)
    await req('people','POST',{name:'Person A'});await req('people','POST',{name:'Person B'})
    const ids=(await req('team')).data.owners.slice(1).map(p=>p.id)
    let g=(await req('tasks','POST',{...form,participantIds:ids})).data.task;assert.equal(g.participants.length,2)
    assert.equal((await req('tasks?ownerId='+ids[1])).data.tasks.length,1)
    g=(await req('tasks/'+g.id+'/headings','POST',{label:'Planning'},g.version)).data.task
    const sub={description:'Measure',progress:0,assigneeId:ids[1],planStart:'2027-01-02',planEnd:'2027-01-02'}
    const old=g.version
    g=(await req('tasks/'+g.id+'/subtasks','POST',sub,g.version)).data.task;assert.equal(g.timeline.length,2)
    assert.equal((await req('tasks/'+g.id+'/subtasks','POST',sub,old)).status,409)
    g=(await req('subtasks/'+g.timeline[1].id,'PUT',{...sub,progress:100},g.version)).data.task;assert.equal(g.completion,100);assert.ok(g.timeline[1].completedAt);assert.equal(g.timeline[1].completedByName,undefined)
    let h=(await req('tasks','POST',{...form,title:'Tree',taskType:'hierarchy'})).data.task
    const item={title:'Root',status:'todo',parentId:null}
    h=(await req('tasks/'+h.id+'/work-items','POST',item,h.version)).data.task
    const root=h.workItems[0].id
    h=(await req('tasks/'+h.id+'/work-items','POST',{...item,title:'Child',parentId:root},h.version)).data.task
    const child=h.workItems[1].id
    assert.equal((await req('tasks/'+h.id+'/work-items/move','PUT',{id:root,parentId:child,beforeId:null},h.version)).status,400)
    h=(await req('tasks/'+h.id+'/work-items/complete','PUT',{id:child,completed:true},h.version)).data.task;assert.equal(h.completion,100)
    h=(await req('tasks/'+h.id+'/work-items/move','PUT',{id:child,parentId:null,beforeId:root},h.version)).data.task;assert.equal(h.workItems.find(w=>w.id===child).parentId,null)
    const backup=(await req('backup')).data;assert.equal(backup.tasks.length,2)
    assert.equal((await req('restore','POST',{backup:{...backup,tasks:[...backup.tasks,backup.tasks[0]]}})).status,400)
    assert.equal((await req('tasks')).data.tasks.length,2)
    assert.equal((await req('restore','POST',{backup})).status,200)
    const denied=await fetch(base+'/api/v1/people',{method:'POST',headers:{'content-type':'application/json'},body:'{"name":"bad"}'});assert.equal(denied.status,403)
    await stop();base=await start();assert.equal((await req('tasks')).data.tasks.length,2)
  }finally{if(server.listening)await stop();rmSync(dir,{recursive:true,force:true})}
})
