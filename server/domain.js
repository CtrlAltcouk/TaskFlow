import {randomUUID} from 'node:crypto'
import {hierarchy,taskRollup,planWorkItemMove} from './hierarchy.ts'
import {defaults} from './store.js'
export const workspaceId='household'
export class Problem extends Error{constructor(status,message){super(message);this.status=status}}
export const fail=(status,message)=>{throw new Problem(status,message)}
const check=(ok,msg)=>{if(!ok)fail(400,msg)}
const own=(obj,key)=>Object.hasOwn(obj,key)
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const integer=x=>Number.isSafeInteger(x)&&x>0
const text=(x,max,required=false)=>{if(x==null&&!required)return null;check(typeof x==='string'&&x.length<=max&&(!required||x.trim().length),'Invalid text field.');return x.trim()||null}
const date=x=>{if(x==null||x==='')return null;check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Invalid date.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Invalid date.');return x}
const pct=x=>{check(Number.isInteger(x)&&x>=0&&x<=100,'Progress must be between 0 and 100.');return x}
const now=()=>new Date().toISOString(),today=()=>now().slice(0,10)
const workStatus=x=>{check(['todo','doing','blocked','done'].includes(x),'Invalid work item status.');return x}
const personName=(s,id)=>s.people.find(p=>p.id===id)?.name
const participantIds=(s,v)=>{check(Array.isArray(v)&&v.length<=100&&new Set(v).size===v.length&&v.every(id=>typeof id==='string'&&personName(s,id)),'Invalid task participants.');return v.slice()}
const assignee=(t,id)=>{if(id==null||id==='')return null;check(t.participantIds.includes(id),'Assignee must be assigned to this task.');return id}
const next=s=>{check(integer(s.nextId)&&s.nextId<Number.MAX_SAFE_INTEGER,'ID limit reached.');return s.nextId++}
export const version=s=>{check(Number.isSafeInteger(s.revision)&&s.revision<Number.MAX_SAFE_INTEGER,'Version limit reached.');return '0x'+(++s.revision).toString(16).toUpperCase().padStart(16,'0')}
export const taskById=(s,id)=>s.tasks.find(t=>t.id===id)||fail(404,'Task not found.')
export function assertVersion(t,header){if(!header)fail(428,'Task version is required. Reopen the task.');if(header.toUpperCase()!==('"'+t.version+'"').toUpperCase())fail(409,'This task changed. Reload it before trying again.')}
export function taskView(s,t){const {participantIds,...data}=t;return {...data,ownerId:workspaceId,ownerUsername:'Household',canManage:true,canEdit:true,isParticipant:true,participants:participantIds.map(id=>({id,displayName:personName(s,id)}))}}
export function taskList(s,filter){return s.tasks.filter(t=>!filter||filter===workspaceId||t.participantIds.includes(filter)).map(t=>{const {timeline,workItems,...summary}=taskView(s,t);return summary})}
function fields(b){check(obj(b),'Invalid task.');check(['gantt','hierarchy'].includes(b.taskType),'Invalid task type.');return {taskType:b.taskType,title:text(b.title,300,true),description:text(b.description,10000),requestor:text(b.requestor,200,true),sector:text(b.sector,120,true),subGroup:text(b.subGroup,160,true),urgency:text(b.urgency,80,true),rank:text(b.rank,80),status:text(b.status,80,true),progress:text(b.progress,120,true),completion:pct(b.completion),targetDate:date(b.targetDate),completedDate:date(b.completedDate)}}
function resetAssignments(t){for(const w of [...t.timeline,...t.workItems])if(w.assigneeId&&!t.participantIds.includes(w.assigneeId))w.assigneeId=null}
export function rollup(t){
  if(t.taskType==='hierarchy'){try{Object.assign(t,taskRollup(hierarchy(t.workItems).overall))}catch(e){fail(400,e.message)}}
  else if(t.participantIds.length>1){const items=t.timeline.filter(w=>w.kind==='subtask'),done=items.length>0&&items.every(w=>w.progress===100);t.completion=done?100:items.length?Math.min(99,Math.round(items.reduce((n,w)=>n+w.progress,0)/items.length)):0;t.status=done?'Closed':'Open';t.progress=done?'Completed':t.completion>0?'In Progress':'Not Started'}
  if(t.taskType==='hierarchy'||t.participantIds.length>1)t.completedDate=t.completion===100?t.completedDate||today():null
}
function save(s,t){rollup(t);t.version=version(s);t.updatedAt=now();return taskView(s,t)}
export function createTask(s,b){const f=fields(b),t={...f,id:next(s),participantIds:participantIds(s,b.participantIds||[]),timeline:[],workItems:[],createdAt:now()};s.tasks.push(t);return save(s,t)}
export function updateTask(s,id,b,header){const t=taskById(s,id);assertVersion(t,header);const f=fields(b);check(f.taskType===t.taskType,'Task type cannot change.');Object.assign(t,f);if(own(b,'participantIds'))t.participantIds=participantIds(s,b.participantIds);resetAssignments(t);return save(s,t)}
export function removeTask(s,id,header){const t=taskById(s,id);assertVersion(t,header);s.tasks=s.tasks.filter(x=>x.id!==id);version(s)}
function stamp(w,done){if(done)w.completedAt=w.completedAt||now();else w.completedAt=null}
function subFields(t,b,old={}){check(obj(b),'Invalid sub-task.');const a={description:text(b.description,500,true),owner:text(b.owner,200),progress:pct(b.progress),planStart:date(b.planStart),planEnd:date(b.planEnd),actualStart:date(b.actualStart),actualEnd:date(b.actualEnd),assigneeId:own(b,'assigneeId')?assignee(t,b.assigneeId):old.assigneeId||null};check(!a.planStart||!a.planEnd||a.planStart<=a.planEnd,'Planned end is before start.');check(!a.actualStart||!a.actualEnd||a.actualStart<=a.actualEnd,'Actual end is before start.');return a}
const gantt=t=>check(t.taskType==='gantt','This task does not have a Gantt timeline.')
const sortNext=items=>items.reduce((n,w)=>Math.max(n,w.sortOrder||0),0)+10
function findTimeline(s,id,kind){for(const t of s.tasks){const w=t.timeline.find(w=>w.id===id&&w.kind===kind);if(w)return {t,w}}fail(404,'Timeline item not found.')}
export function timelineCreate(s,id,kind,b,header){const t=taskById(s,id);gantt(t);if(kind==='subtask')assertVersion(t,header);const w={id:next(s),kind,sortOrder:sortNext(t.timeline),...(kind==='heading'?{description:text(b.label,240,true)}:subFields(t,b))};if(kind==='subtask')stamp(w,w.progress===100);t.timeline.push(w);return save(s,t)}
export function timelineChange(s,id,kind,b,header,remove=false){const {t,w}=findTimeline(s,id,kind);if(kind==='subtask')assertVersion(t,header);if(remove)t.timeline=t.timeline.filter(x=>x!==w);else if(kind==='heading')w.description=text(b.label,240,true);else{Object.assign(w,subFields(t,b,w));stamp(w,w.progress===100)}return save(s,t)}
export function timelineOrder(s,id,b){const t=taskById(s,id);gantt(t);check(Array.isArray(b.items)&&b.items.length===t.timeline.length,'Timeline order must contain all items.');const seen=new Set();t.timeline=b.items.map((v,i)=>{const w=t.timeline.find(x=>x.id===v.id&&x.kind===v.kind);check(w&&!seen.has(w.id),'Invalid timeline order.');seen.add(w.id);return {...w,sortOrder:(i+1)*10}});return save(s,t)}
const treeOf=t=>{try{return hierarchy(t.workItems)}catch(e){fail(400,e.message)}}
const itemFields=(t,b,old={})=>({title:text(b.title,300,true),description:text(b.description,10000),owner:text(b.owner,200),status:workStatus(b.status),assigneeId:own(b,'assigneeId')?assignee(t,b.assigneeId):old.assigneeId||null})
const orderGroup=(tree,ids,parent)=>ids.forEach((id,i)=>{const w=tree.byId.get(id);w.parentId=parent;w.sortOrder=(i+1)*10})
function setBranch(branch,status){for(const w of branch){w.status=status;stamp(w,status==='done')}}
export function workChange(s,id,path,method,b,header,query){
  const t=taskById(s,id);check(t.taskType==='hierarchy','This task is not hierarchical.');assertVersion(t,header);const tree=treeOf(t),wId=Number(path),w=tree.byId.get(wId)
  if(!path&&method==='POST'){check(b.parentId===null||tree.byId.has(b.parentId),'Invalid parent.');const siblings=tree.children.get(b.parentId)||[];const item={...itemFields(t,b),id:next(s),parentId:b.parentId,sortOrder:sortNext(siblings)};stamp(item,item.status==='done');if(b.parentId!==null&&!siblings.length)setBranch([tree.byId.get(b.parentId)],'todo');t.workItems.push(item)}
  else if(path==='move'&&method==='PUT'){let plan;try{plan=planWorkItemMove(t.workItems,b.id,b.parentId,b.beforeId)}catch(e){fail(400,e.message)}for(const group of plan.groups)orderGroup(tree,group.ids,group.parentId)}
  else if(path==='order'&&method==='PUT'){const siblings=tree.children.get(b.parentId)||[];check(b.parentId===null||tree.byId.has(b.parentId),'Invalid parent.');check(Array.isArray(b.ids)&&b.ids.length===siblings.length&&new Set(b.ids).size===b.ids.length&&b.ids.every(id=>siblings.some(x=>x.id===id)),'Invalid sibling order.');orderGroup(tree,b.ids,b.parentId)}
  else if(path==='complete'&&method==='PUT'){check(typeof b.completed==='boolean'&&(b.id===null||tree.byId.has(b.id)),'Invalid completion request.');const branch=tree.branch(b.id);check(branch.length<=1||b.confirmBranch===true,'Confirm the entire branch.');setBranch(branch,b.completed?'done':'todo')}
  else if(w&&method==='PUT'){const f=itemFields(t,b,w),branch=tree.branch(w.id),before=tree.summaries.get(w.id).status;if(branch.length>1&&f.status!==before){check(b.confirmBranch===true,'Confirm the entire branch.');setBranch(branch,f.status)}Object.assign(w,f);stamp(w,w.status==='done')}
  else if(w&&method==='DELETE'){const branch=tree.branch(w.id);check(branch.length<=1||query.get('confirmBranch')==='true','Confirm the entire branch.');const ids=new Set(branch.map(x=>x.id));t.workItems=t.workItems.filter(x=>!ids.has(x.id))}
  else fail(404,'Work item operation not found.')
  treeOf(t);return save(s,t)
}
export function changePerson(s,id,b,remove=false){
  const p=id?s.people.find(x=>x.id===id):null;if(id&&!p)fail(404,'Person not found.')
  if(remove){s.people=s.people.filter(x=>x!==p);for(const t of s.tasks)if(t.participantIds.includes(id)){t.participantIds=t.participantIds.filter(x=>x!==id);resetAssignments(t);save(s,t)};version(s);return}
  const name=text(b.name,120,true);check(!s.people.some(x=>x!==p&&x.name.toLowerCase()===name.toLowerCase()),'This person already exists.')
  if(p){p.name=name;for(const t of s.tasks)if(t.participantIds.includes(id))save(s,t)}else s.people.push({id:randomUUID(),name});version(s)
}
export function lookupChange(s,type,b,remove=false){check(own(defaults,type),'Unknown lookup type.');const value=text(b.value,200,true),list=s.lookups[type];if(remove){check(list.length>1,'Keep at least one lookup value.');check(!(['status','progress'].includes(type)&&defaults[type].includes(value)),'Built-in workflow values cannot be removed.');s.lookups[type]=list.filter(x=>x!==value)}else if(!list.includes(value))list.push(value);version(s)}
export function exportBackup(s){return {format:'taskflow',version:1,exportedAt:now(),people:s.people,lookups:s.lookups,tasks:s.tasks}}
export function restoreBackup(s,backup){
  check(obj(backup)&&backup.format==='taskflow'&&backup.version===1,'Only TaskFlow version 1 backups are supported.')
  check(Array.isArray(backup.people)&&backup.people.length<=100&&Array.isArray(backup.tasks)&&backup.tasks.length<=10000&&obj(backup.lookups),'Invalid backup.')
  const candidate={schema:1,revision:s.revision,nextId:s.nextId,people:[],lookups:{},tasks:[]},ids=new Set(),names=new Set()
  for(const p of backup.people){check(obj(p)&&typeof p.id==='string'&&/^[0-9a-f-]{36}$/i.test(p.id)&&!candidate.people.some(x=>x.id===p.id),'Invalid person ID.');const name=text(p.name,120,true);check(!names.has(name.toLowerCase()),'Duplicate person.');names.add(name.toLowerCase());candidate.people.push({id:p.id,name})}
  for(const type of Object.keys(defaults)){const values=backup.lookups[type];check(Array.isArray(values)&&values.length>0&&values.length<=1000,'Invalid lookup values.');candidate.lookups[type]=values.map(v=>text(v,200,true));if(type==='status'||type==='progress')check(defaults[type].every(v=>candidate.lookups[type].includes(v)),'Missing workflow values.')}
  let headings=0,subtasks=0,workItems=0
  function register(id){check(integer(id)&&!ids.has(id),'Duplicate or invalid record ID.');ids.add(id);candidate.nextId=Math.max(candidate.nextId,id+1);return id}
  function stampRestore(w,raw,done){if(done&&raw.completedAt!=null){check(typeof raw.completedAt==='string'&&Number.isFinite(+new Date(raw.completedAt)),'Invalid completion timestamp.');w.completedAt=new Date(raw.completedAt).toISOString()}else w.completedAt=null}
  for(const raw of backup.tasks){check(obj(raw)&&Array.isArray(raw.timeline)&&Array.isArray(raw.workItems)&&raw.timeline.length<=10000&&raw.workItems.length<=10000,'Invalid task records.');const t={...fields(raw),id:register(raw.id),participantIds:participantIds(candidate,raw.participantIds),timeline:[],workItems:[],createdAt:now()};check(t.taskType==='gantt'?!raw.workItems.length:!raw.timeline.length,'Mixed task types.')
    for(const w of raw.timeline){check(obj(w)&&['heading','subtask'].includes(w.kind)&&Number.isSafeInteger(w.sortOrder),'Invalid timeline item.');const item={id:register(w.id),kind:w.kind,sortOrder:w.sortOrder,...(w.kind==='heading'?{description:text(w.description,240,true)}:subFields(t,w))};if(w.kind==='heading')headings++;else{subtasks++;stampRestore(item,w,item.progress===100)}t.timeline.push(item)}
    for(const w of raw.workItems){check(obj(w)&&(w.parentId===null||integer(w.parentId))&&Number.isSafeInteger(w.sortOrder),'Invalid hierarchy item.');const item={...itemFields(t,w),id:register(w.id),parentId:w.parentId,sortOrder:w.sortOrder};stampRestore(item,w,item.status==='done');t.workItems.push(item);workItems++}
    treeOf(t);save(candidate,t);candidate.tasks.push(t)
  }
  Object.assign(s,candidate);version(s);return {imported:{tasks:s.tasks.length,headings,subtasks,workItems},lookups:{skipped:0}}
}
