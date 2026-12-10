import { assigneeOptions,canWork } from './shared-tasks.js'
import { can,canEdit,state,setSelect } from './model.js'

export function openTaskDialog(dialog,task=null){
  state.editingTask=task
  document.getElementById('task-dialog-title').textContent=task?`Edit Task #${task.id}`:'New Task'
  document.getElementById('title').value=task?.title||''
  document.getElementById('description').value=task?.description||''
  document.getElementById('completion').value=task?.completion??0
  document.getElementById('targetDate').value=task?.targetDate||''
  document.getElementById('completedDate').value=task?.completedDate||''
  setSelect('requestor',state.lookups.requestors,task?.requestor)
  setSelect('sector',state.lookups.sectors,task?.sector)
  setSelect('subGroup',state.lookups.subGroups,task?.subGroup)
  setSelect('urgency',state.lookups.urgency,task?.urgency)
  setSelect('rank',state.lookups.rank,task?.rank,'—')
  setSelect('status',state.lookups.status,task?.status)
  setSelect('progress',state.lookups.progress,task?.progress)
  document.getElementById('delete-task').classList.toggle('hidden',!task||task.canManage===false)
  const choices=document.getElementById('task-people')
  const mayAssign=can('taskflow.team.manage')&&(!task||task.ownerId===state.me.id)
  document.getElementById('task-people-field').classList.toggle('hidden',!mayAssign)
  choices.replaceChildren()
  if(mayAssign){
    const people=new Map(state.owners.filter(p=>p.id!==state.me.id).map(p=>[p.id,p]))
    for(const p of task?.participants||[])if(!people.has(p.id))people.set(p.id,p)
    for(const p of people.values()){
      const label=document.createElement('label'),input=document.createElement('input')
      input.type='checkbox';input.value=p.id;input.checked=Boolean(task?.participants?.some(item=>item.id===p.id))
      label.append(input,p.displayName)
      choices.append(label)
    }
  }
  choices.onchange=()=>configureTaskType(task)
  configureTaskType(task)
  dialog.showModal()
}

export function openSubtaskDialog(dialog,item=null){
  state.editingSubtask=item
  document.getElementById('subtask-dialog-title').textContent=item?'Edit Sub-task':'Add Sub-task'
  document.getElementById('subtask-description').value=item?.description||''
  setSelect('subtask-owner',state.lookups.requestors,item?.owner||'')
  document.getElementById('subtask-progress').value=item?.progress||0
  document.getElementById('plan-start').value=item?.planStart||''
  document.getElementById('plan-end').value=item?.planEnd||''
  document.getElementById('actual-start').value=item?.actualStart||''
  document.getElementById('actual-end').value=item?.actualEnd||''
  const manager=state.detail?.canManage??canEdit()
  assigneeOptions(document.getElementById('subtask-assignee'),state.detail,item,manager)
  // Participants may edit a colleague's sub-task details, but its progress
  // stays with the assigned person (or the task manager).
  document.getElementById('subtask-progress').disabled=Boolean(item&&!canWork(state.detail,item,state.me?.id,manager,can('taskflow.task.manage')))
  document.getElementById('delete-subtask').classList.toggle('hidden',!item||!(state.detail?.canEdit??manager))
  dialog.showModal()
}

export function subtaskPayload(){
  return {
    ...(!document.getElementById('subtask-assignee').disabled&&state.detail?.participants?.length
      ? {assigneeId:document.getElementById('subtask-assignee').value||null}:{}),
    description:document.getElementById('subtask-description').value.trim(),
    owner:document.getElementById('subtask-owner').value||null,
    progress:Number(document.getElementById('subtask-progress').value||0),
    planStart:document.getElementById('plan-start').value||null,
    planEnd:document.getElementById('plan-end').value||null,
    actualStart:document.getElementById('actual-start').value||null,
    actualEnd:document.getElementById('actual-end').value||null,
  }
}

export function openHeadingDialog(dialog,item=null){
  state.editingHeading=item
  document.getElementById('heading-dialog-title').textContent=item?'Edit Heading':'Add Heading'
  document.getElementById('heading-label').value=item?.description||''
  document.getElementById('delete-heading').classList.toggle('hidden',!item)
  dialog.showModal()
}

export function configureTaskType(task=state.editingTask){
  const checkbox=document.getElementById('gantt-enabled')
  if(task){checkbox.checked=task.taskType!=='hierarchy';checkbox.disabled=true}
  else if(!document.getElementById('task-dialog').open){checkbox.checked=true;checkbox.disabled=false}
  const hierarchical=!checkbox.checked
  const picks=[...document.querySelectorAll('#task-people input:checked')]
  const shared=picks.length>1
  document.getElementById('task-type-help').textContent=task?'Task type is fixed after creation.':hierarchical?'Hierarchical: Task Tree and Hierarchy Diagram, with automatic progress.':'Untick to use hierarchical tasks.'
  for(const id of ['completion','status','progress','completedDate'])document.getElementById(id).disabled=hierarchical||shared
}
