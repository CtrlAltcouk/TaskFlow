import { canWork } from './shared-tasks.js'
import { createHierarchy } from './hierarchy.js'
import { api } from './api.js'
import { openHeadingDialog, openSubtaskDialog, openTaskDialog, subtaskPayload, configureTaskType } from './dialogs.js'
import { can, canEdit, currentOwner, state, taskPayload, timeline } from './model.js'
import { accountInitials, initialisePlatformHeader, syncThemeControl } from './platform-header.js'
import { loadTaskForEdit, taskVersionHeaders } from './task-editor.js'
import { esc, renderDashboard, renderGantt, renderSettings, renderTasks } from './ui.js'

const app=document.getElementById('app')
const hierarchyUI=createHierarchy({api,editable:()=>state.detail?.canEdit??state.detail?.canManage??canEdit(),canManage:()=>state.detail?.canManage??canEdit(),mayWrite:()=>can('taskflow.task.manage'),actorId:()=>state.me?.id,onEditTask:(id)=>void openTaskEditor(id),onTask:(task)=>{state.detail=task;state.tasks=state.tasks.map(t=>t.id===task.id?{...t,...task}:t);render()},onBack:()=>{state.view='tasks';state.detail=null;void loadTasks()}})
const taskDialog=document.getElementById('task-dialog')
const subtaskDialog=document.getElementById('subtask-dialog')
const headingDialog=document.getElementById('heading-dialog')

function ownerLabel(owner){return owner.relationship==='self'?(state.me?.displayName||owner.accountId):(owner.displayName||owner.accountId)}
function renderOwnerPicker(){const wrap=document.getElementById('owner-wrap'),select=document.getElementById('owner-select');wrap.classList.toggle('hidden',state.owners.length<=1);select.innerHTML=state.owners.map((owner)=>`<option value="${esc(owner.id)}" ${owner.id===state.ownerId?'selected':''}>${esc(ownerLabel(owner))}</option>`).join('')}
function render(){document.querySelectorAll('.tab-btn').forEach((button)=>button.classList.toggle('active',button.dataset.view===state.view||(state.view==='gantt'&&button.dataset.view==='tasks')));document.getElementById('new-task').classList.toggle('hidden',state.view!=='tasks'||!canEdit());document.getElementById('restore').classList.toggle('hidden',!canEdit());if(state.view==='dashboard')app.innerHTML=renderDashboard(state);else if(state.view==='settings')app.innerHTML=renderSettings(state,can('taskflow.lookup.manage'));else if(state.view==='gantt')app.innerHTML=state.detail?.taskType==='hierarchy'?hierarchyUI.render(state.detail):renderGantt(state,state.detail?.canEdit??state.detail?.canManage??canEdit(),state.detail?.canManage??canEdit());else app.innerHTML=renderTasks(state,canEdit());hierarchyUI.mount()}
async function refreshPeople(){state.owners=(await api('team')).owners;if(!state.owners.some(p=>p.id===state.ownerId))state.ownerId=state.me.id;renderOwnerPicker()}
async function loadLookups(){state.lookups=(await api('lookups')).lookups}
async function loadTasks(){state.tasks=(await api(`tasks?ownerId=${encodeURIComponent(state.ownerId)}`)).tasks;render()}
async function openGantt(id){state.detail=(await api(`tasks/${id}`)).task;state.view='gantt';state.openFilter=null;render()}
async function openTaskEditor(id){openTaskDialog(taskDialog,await loadTaskForEdit(api,id))}
async function refreshDetail(result){
  if(state.detail?.id!==result.task?.id)return
  state.detail=result.task
  state.tasks=state.tasks.map(task=>task.id===result.task.id?{...task,...result.task}:task)
  render()
}
function subtaskWriteOptions(){return {headers:taskVersionHeaders(state.detail)}}
async function handleWorkConflict(error){
  if(!state.detail||![409,428].includes(error?.status))return false
  subtaskDialog.close()
  await openGantt(state.detail.id)
  alert(error.message)
  return true
}
window.addEventListener('focus',async()=>{
  if(document.querySelector('dialog[open]'))return
  const detail=state.detail
  try{
    if(state.view==='tasks'&&state.ownerId&&!state.openFilter&&document.activeElement?.id!=='filter-search')await loadTasks()
    else if(detail){
      const fresh=(await api(`tasks/${detail.id}`)).task
      if(state.detail===detail&&!document.querySelector('dialog[open]')&&fresh.version!==detail.version)await refreshDetail({task:fresh})
    }
  }catch(error){
    if(state.detail===detail&&detail&&[403,404].includes(error.status)){state.detail=null;state.view='tasks';await loadTasks()}
  }
})
async function handleTaskWriteConflict(error){if(error?.status!==409&&error?.status!==428)return false;taskDialog.close();state.editingTask=null;await loadTasks();alert(`${error.message}\n\nThe task list has been refreshed. Reopen the task to review the latest version before making your change again.`);return true}

app.addEventListener('input',(event)=>{if(event.target.id==='filter-search'){state.filters.search=event.target.value;render()}})
app.addEventListener('change',(event)=>{
  if(event.target.closest('.hierarchy')){void hierarchyUI.change(event);return}
  const option=event.target.closest?.('[data-filter-option]')
  if(!option)return
  const type=option.dataset.filterOption
  const selected=Array.isArray(state.filters[type])?[...state.filters[type]]:[]
  const value=option.value
  state.filters[type]=option.checked?[...new Set([...selected,value])]:selected.filter((item)=>item!==value)
  state.openFilter=type
  render()
})
app.addEventListener('click',async(event)=>{
  if(await hierarchyUI.click(event))return
  const el=event.target.closest('button,[data-open-task],th[data-sort]');if(!el)return;event.stopPropagation()
  try{
    if(el.dataset.toggleFilter){state.openFilter=state.openFilter===el.dataset.toggleFilter?null:el.dataset.toggleFilter;return render()}
    if(el.dataset.clearFilter){state.filters[el.dataset.clearFilter]=[];state.openFilter=el.dataset.clearFilter;return render()}
    if(el.dataset.sort){state.sort=state.sort.col===el.dataset.sort?{col:el.dataset.sort,dir:state.sort.dir==='asc'?'desc':'asc'}:{col:el.dataset.sort,dir:'asc'};return render()}
    if(el.dataset.editTask)return await openTaskEditor(el.dataset.editTask)
    if(el.dataset.openTask)return await openGantt(Number(el.dataset.openTask))
    if(el.hasAttribute('data-back')){state.view='tasks';state.detail=null;return render()}
    if(el.hasAttribute('data-add-subtask'))return openSubtaskDialog(subtaskDialog)
    if(el.hasAttribute('data-add-heading'))return openHeadingDialog(headingDialog)
    if(el.dataset.completeSubtask){
      const item=timeline().find(row=>String(row.id)===el.dataset.completeSubtask&&row.kind==='subtask')
      if(!item||!canWork(state.detail,item,state.me.id,state.detail.canManage??canEdit(),can('taskflow.task.manage')))return
      const {description,owner,planStart,planEnd,actualStart,actualEnd}=item
      const options={...subtaskWriteOptions(),method:'PUT',body:JSON.stringify({description,owner,planStart,planEnd,actualStart,actualEnd,progress:Number(item.progress)===100?0:100})}
      return await refreshDetail(await api(`subtasks/${item.id}`,options))
    }
    if(el.dataset.editSubtask)return openSubtaskDialog(subtaskDialog,timeline().find((item)=>item.kind==='subtask'&&Number(item.id)===Number(el.dataset.editSubtask)))
    if(el.dataset.deleteSubtask&&confirm('Delete this sub-task?'))return await refreshDetail(await api(`subtasks/${el.dataset.deleteSubtask}`,{...subtaskWriteOptions(),method:'DELETE'}))
    if(el.dataset.editHeading)return openHeadingDialog(headingDialog,timeline().find((item)=>item.kind==='heading'&&Number(item.id)===Number(el.dataset.editHeading)))
    if(el.dataset.deleteHeading&&confirm('Delete this heading?'))return await refreshDetail(await api(`headings/${el.dataset.deleteHeading}`,{...subtaskWriteOptions(),method:'DELETE'}))
    if(el.dataset.moveIndex){const items=[...timeline()],index=Number(el.dataset.moveIndex),next=index+Number(el.dataset.dir);if(next<0||next>=items.length)return;[items[index],items[next]]=[items[next],items[index]];return await refreshDetail(await api(`tasks/${state.detail.id}/timeline-order`,{...subtaskWriteOptions(),method:'PUT',body:JSON.stringify({items:items.map((item)=>({kind:item.kind,id:Number(item.id)}))})}))}
    if(el.hasAttribute('data-add-person')){const input=document.getElementById('person-name');if(input.value.trim()){await api('people',{method:'POST',body:JSON.stringify({name:input.value.trim()})});await refreshPeople();await loadTasks()}return}
    if(el.dataset.renamePerson){const person=state.owners.find(p=>p.id===el.dataset.renamePerson);const name=prompt('Rename person',person?.displayName||'');if(name?.trim()){await api(`people/${el.dataset.renamePerson}`,{method:'PUT',body:JSON.stringify({name:name.trim()})});await refreshPeople();await loadTasks()}return}
    if(el.dataset.removePerson){if(confirm('Remove this person and clear their task assignments? Tasks will not be deleted.')){await api(`people/${el.dataset.removePerson}`,{method:'DELETE'});await refreshPeople();await loadTasks()}return}
    if(el.dataset.addLookup){const input=document.getElementById(`lookup-${el.dataset.addLookup}`),value=input.value.trim();if(value){await api(`lookups/${el.dataset.addLookup}`,{method:'POST',body:JSON.stringify({value})});await loadLookups();render()}return}
    if(el.dataset.removeLookup&&confirm(`Remove ${el.dataset.value}?`)){await api(`lookups/${el.dataset.removeLookup}`,{method:'DELETE',body:JSON.stringify({value:el.dataset.value})});await loadLookups();render()}
  }catch(error){if(!await handleWorkConflict(error))alert(error.message)}
})

document.addEventListener('click',(event)=>{if(state.openFilter&&!event.target.closest?.('.multi-filter')){state.openFilter=null;render()}})
document.querySelectorAll('.tab-btn').forEach((button)=>button.onclick=()=>{state.view=button.dataset.view;state.detail=null;state.openFilter=null;render()})
document.getElementById('gantt-enabled').onchange=()=>configureTaskType()
document.getElementById('new-task').onclick=()=>openTaskDialog(taskDialog)
document.getElementById('owner-select').onchange=async(event)=>{state.ownerId=event.target.value;state.detail=null;state.view='tasks';state.openFilter=null;await loadTasks()}
document.getElementById('cancel-task').onclick=()=>taskDialog.close();document.getElementById('cancel-subtask').onclick=()=>subtaskDialog.close();document.getElementById('cancel-heading').onclick=()=>headingDialog.close()

document.getElementById('task-form').onsubmit=async(event)=>{
  event.preventDefault()
  try{
    const body=taskPayload()
    if(!document.getElementById('task-people-field').classList.contains('hidden')){
      body.participantIds=[...document.querySelectorAll('#task-people input:checked')].map(input=>input.value)
    }
    if(!body.title||!body.requestor||!body.sector||!body.subGroup||!body.urgency||!body.status||!body.progress)throw new Error('Complete all required fields.')
    const result=state.editingTask
      ?await api(`tasks/${state.editingTask.id}`,{method:'PUT',headers:taskVersionHeaders(state.editingTask),body:JSON.stringify(body)})
      :await api('tasks',{method:'POST',body:JSON.stringify({...body,ownerId:currentOwner().id})})
    if(state.detail?.id===result.task.id)state.detail=result.task
    taskDialog.close()
    await loadTasks()
  }catch(error){if(await handleTaskWriteConflict(error))return;alert(error.message)}
}
document.getElementById('delete-task').onclick=async()=>{if(!state.editingTask||!confirm('Delete this task? This cannot be undone.'))return;try{await api(`tasks/${state.editingTask.id}`,{method:'DELETE',headers:taskVersionHeaders(state.editingTask)});taskDialog.close();await loadTasks()}catch(error){if(await handleTaskWriteConflict(error))return;alert(error.message)}}
document.getElementById('subtask-form').onsubmit=async(event)=>{event.preventDefault();try{const body=subtaskPayload(),result=state.editingSubtask?await api(`subtasks/${state.editingSubtask.id}`,{...subtaskWriteOptions(),method:'PUT',body:JSON.stringify(body)}):await api(`tasks/${state.detail.id}/subtasks`,{...subtaskWriteOptions(),method:'POST',body:JSON.stringify(body)});subtaskDialog.close();await refreshDetail(result)}catch(error){if(!await handleWorkConflict(error))alert(error.message)}}
document.getElementById('delete-subtask').onclick=async()=>{if(state.editingSubtask&&confirm('Delete this sub-task?')){const result=await api(`subtasks/${state.editingSubtask.id}`,{...subtaskWriteOptions(),method:'DELETE'});subtaskDialog.close();await refreshDetail(result)}}
document.getElementById('heading-form').onsubmit=async(event)=>{event.preventDefault();try{const body={label:document.getElementById('heading-label').value.trim()},result=state.editingHeading?await api(`headings/${state.editingHeading.id}`,{...subtaskWriteOptions(),method:'PUT',body:JSON.stringify(body)}):await api(`tasks/${state.detail.id}/headings`,{...subtaskWriteOptions(),method:'POST',body:JSON.stringify(body)});headingDialog.close();await refreshDetail(result)}catch(error){alert(error.message)}}
document.getElementById('delete-heading').onclick=async()=>{if(state.editingHeading&&confirm('Delete this heading?')){const result=await api(`headings/${state.editingHeading.id}`,{...subtaskWriteOptions(),method:'DELETE'});headingDialog.close();await refreshDetail(result)}}

document.getElementById('theme').onclick=()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;syncThemeControl(next);try{localStorage.setItem('taskflow-theme',next)}catch{}}
document.getElementById('export').onclick=async()=>{try{const owner=currentOwner(),backup=await api(`backup?ownerId=${encodeURIComponent(owner.id)}`),blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`taskflow-backup-${new Date().toISOString().slice(0,10)}.json`;link.click();URL.revokeObjectURL(url)}catch(error){alert(error.message)}}
document.getElementById('restore').onclick=()=>document.getElementById('restore-input').click()
document.getElementById('restore-input').onchange=async(event)=>{const input=event.target,file=input.files?.[0];if(!file)return;try{const backup=JSON.parse(await file.text());const owner=currentOwner(),count=Array.isArray(backup?.tasks)?backup.tasks.length:'unknown',when=backup?.exportedAt?new Date(backup.exportedAt).toLocaleString():'unknown date';if(!confirm(`Restore ${count} task${count===1?'':'s'} from the backup dated ${when}?\n\nThis replaces all current TaskFlow tasks, people and settings. Export a backup first.`))return;const result=await api('restore',{method:'POST',body:JSON.stringify({ownerId:owner.id,backup})});await refreshPeople();await loadLookups();await loadTasks();alert(`Restore complete. Imported ${result.imported.tasks} tasks, ${result.imported.headings} headings and ${result.imported.subtasks} sub-tasks.${result.lookups.skipped?`\n${result.lookups.skipped} lookup values were not changed because they are shared settings.`:''}`)}catch(error){alert(error.message||'Failed to restore the backup file.')}finally{input.value=''}}

async function boot(){try{const savedTheme=localStorage.getItem('taskflow-theme');if(savedTheme==='light'||savedTheme==='dark')document.documentElement.dataset.theme=savedTheme;syncThemeControl(document.documentElement.dataset.theme);void initialisePlatformHeader();state.me=await api('me');const team=await api('team');state.owners=team.owners;state.ownerId=state.me.id;renderOwnerPicker();await loadLookups();await loadTasks()}catch(error){app.innerHTML=`<div class="state error">${esc(error.message)}</div>`}}
boot()
