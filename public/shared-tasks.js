import { esc } from './ui.js'

export function canWork(task,item,actorId,canManage,mayWrite){
  return canManage || Boolean(mayWrite && task?.isParticipant && (!item.assigneeId || item.assigneeId===actorId))
}

export function participantList(task){
  if(!task.participants?.length)return ''
  return `<div class="meta-item"><span class="meta-label">Assigned to</span><span class="meta-value">${task.participants.map(p=>esc(p.displayName)).join(', ')}</span></div>`
}

export function workAttribution(task,item,showComplete=true){
  const assigned=task.participants?.find(p=>p.id===item.assigneeId)
  const at=item.completedAt && new Date(item.completedAt)
  return [
    assigned?`<span class="shared-work-note">Assigned to ${esc(assigned.displayName)}</span>`:'',
    showComplete&&at&&Number.isFinite(at.valueOf())?`<span class="shared-work-note">✓ Completed — <time datetime="${esc(at.toISOString())}" title="${esc(at.toLocaleString('en-GB'))}">${esc(at.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}))}</time></span>`:''
  ].join('')
}

export function assigneeOptions(select,task,item,manager){
  const people=task?.participants||[]
  select.replaceChildren(new Option('Anyone on this task',''),...people.map(person=>new Option(person.displayName,person.id)))
  select.value=item?.assigneeId||''
  select.disabled=!manager
  select.closest('.form-group').classList.toggle('hidden',!people.length)
}
