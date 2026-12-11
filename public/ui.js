import { canWork,participantList,workAttribution } from './shared-tasks.js'
import { buildGanttScale, dateToPercent, ganttBar, ganttHeaderLabels, inclusiveDays } from './gantt.js'

export const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const slug=(v)=>String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'')
export const badge=(v)=>`<span class="badge ${slug(v)}">${esc(v)}</span>`
export const fmtDate=(v)=>v?new Date(`${v}T00:00:00Z`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit',timeZone:'UTC'}):'—'
export const progressBar=(pct)=>`<div class="progress-wrap"><div class="progress-track"><div class="progress-fill ${pct>=100?'done':''}" style="width:${Math.min(100,pct)}%"></div></div><span class="progress-pct">${pct}%</span></div>`
export function options(values,selected='',blank='— select —'){return `<option value="">${blank}</option>${(values||[]).map((v)=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(v)}</option>`).join('')}`}

export function filterIncludes(selected,value){return !Array.isArray(selected)||selected.length===0||selected.includes(value)}
export function multiFilterLabel(label,selected){const count=Array.isArray(selected)?selected.length:0;return count===0?`All ${label}`:count===1?selected[0]:`${count} selected`}
function multiFilter(state,type,label,values){
  const selected=Array.isArray(state.filters[type])?state.filters[type]:[]
  const open=state.openFilter===type
  return `<div class="multi-filter" data-filter-dropdown="${type}"><button type="button" class="multi-filter-trigger ${open?'open':''}" data-toggle-filter="${type}" aria-expanded="${open}"><span>${esc(multiFilterLabel(label,selected))}</span>${selected.length?`<span class="multi-filter-count">${selected.length}</span>`:''}<span class="multi-filter-caret">▾</span></button><div class="multi-filter-panel ${open?'':'hidden'}" data-filter-panel="${type}"><div class="multi-filter-header"><strong>${esc(label)}</strong><button type="button" data-clear-filter="${type}" ${selected.length?'':'disabled'}>Clear</button></div>${(values||[]).map((value)=>`<label class="multi-filter-item"><input type="checkbox" data-filter-option="${type}" value="${esc(value)}" ${selected.includes(value)?'checked':''}><span class="multi-filter-box" aria-hidden="true">${selected.includes(value)?'✓':''}</span><span>${esc(value)}</span></label>`).join('')}</div></div>`
}

function sortedFiltered(state){
  const f=state.filters
  const rows=state.tasks.filter((t)=>{
    if(!filterIncludes(f.status,t.status))return false
    if(!filterIncludes(f.sector,t.sector))return false
    if(!filterIncludes(f.urgency,t.urgency))return false
    if(!filterIncludes(f.progress,t.progress))return false
    if(f.search&&!`${t.title} ${t.description||''} ${t.requestor} ${t.subGroup}`.toLowerCase().includes(f.search.toLowerCase()))return false
    return true
  })
  const {col,dir}=state.sort
  return rows.sort((a,b)=>{let av=a[col],bv=b[col];if(['id','completion'].includes(col)){av=Number(av);bv=Number(bv)}else{av=String(av||'').toLowerCase();bv=String(bv||'').toLowerCase()}return dir==='asc'?(av>bv?1:av<bv?-1:0):(av<bv?1:av>bv?-1:0)})
}
function th(state,col,label){const marker=state.sort.col===col?(state.sort.dir==='asc'?' ▲':' ▼'):'';return `<th data-sort="${col}">${label}${marker}</th>`}

export function renderTasks(state,canEdit){
  const tasks=sortedFiltered(state),today=new Date().toISOString().slice(0,10),soon=new Date(Date.now()+14*86400000).toISOString().slice(0,10)
  const rows=tasks.map((t)=>{const cls=t.status!=='Closed'&&t.targetDate?(t.targetDate<today?'row-overdue':t.targetDate<=soon?'row-approaching':''):''
    return `<tr class="${cls}" data-open-task="${t.id}"><td>${t.id}</td><td><div class="task-name">${esc(t.title)}</div>${t.participants?.length?`<div class="shared-work-note">${t.participants.map(p=>esc(p.displayName)).join(', ')}</div>`:''}</td><td class="task-desc">${esc(t.description||'')}</td><td>${esc(t.requestor)}</td><td class="sector-col">${esc(t.sector)}</td><td>${esc(t.subGroup)}</td><td>${badge(t.urgency)}</td><td>${esc(t.rank||'')}</td><td>${badge(t.status)}</td><td>${badge(t.progress)}</td><td>${progressBar(t.completion)}</td><td class="date-cell">${t.targetDate?fmtDate(t.targetDate):'N/A'}</td><td class="date-cell">${fmtDate(t.completedDate)}</td><td class="actions-cell">${(t.canEdit??(canEdit&&t.canManage!==false))?`<button class="btn-edit" data-edit-task="${t.id}">Edit</button>`:''} <button class="btn-gantt" data-open-task="${t.id}">${t.taskType==='hierarchy'?'Task Tree':'Gantt'}</button></td></tr>`}).join('')
  return `<div class="filter-bar"><input id="filter-search" placeholder="🔍 Search tasks…" value="${esc(state.filters.search)}">${multiFilter(state,'sector','Sectors',state.lookups.sectors)}${multiFilter(state,'urgency','Urgency',state.lookups.urgency)}${multiFilter(state,'status','Statuses',state.lookups.status)}${multiFilter(state,'progress','Progress',state.lookups.progress)}</div><div class="table-wrap"><table class="task-tbl"><thead><tr>${th(state,'id','ID')}${th(state,'title','Task')}<th>Description</th><th>Requestor</th><th>Sector</th><th>Sub-Group</th>${th(state,'urgency','Urgency')}<th>Rank</th>${th(state,'status','Status')}${th(state,'progress','Progress')}${th(state,'completion','Done%')}<th>Target</th><th>Completed</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="14" style="text-align:center;padding:40px;color:var(--muted)">No tasks found.</td></tr>'}</tbody></table><div class="results-count">Showing ${tasks.length} of ${state.tasks.length} tasks</div></div>`
}

export function renderDashboard(state){
  const tasks=state.tasks,total=tasks.length,open=tasks.filter(t=>t.status==='Open').length,closed=tasks.filter(t=>t.status==='Closed').length,avg=total?Math.round(tasks.reduce((n,t)=>n+t.completion,0)/total):0
  const progress={};tasks.forEach(t=>progress[t.progress]=(progress[t.progress]||0)+1);const colors={'Completed':'#4CAF50','In Progress':'#38BDF8','Waiting on Others':'var(--brand-pink)','Deferred':'#888','Invalid':'#FF6B6B','Not Started':'#555'}
  const progressRows=Object.entries(progress).sort((a,b)=>b[1]-a[1]).map(([name,count])=>`<div class="prog-list-item"><div class="prog-dot" style="background:${colors[name]||'#888'}"></div><span class="prog-name">${esc(name)}</span><strong>${count}</strong></div>`).join('')
  const sectors={};tasks.forEach(t=>sectors[t.sector]=(sectors[t.sector]||0)+1);const max=Math.max(1,...Object.values(sectors));const sectorRows=Object.entries(sectors).sort((a,b)=>b[1]-a[1]).map(([name,count])=>`<div><div class="sector-bar-top"><span>${esc(name)}</span><span>${count}</span></div><div class="sector-bar-track"><div class="sector-bar-fill" style="width:${count/max*100}%"></div></div></div>`).join('')
  return `<div class="dashboard-wrap"><div class="stat-cards"><div class="stat-card"><div class="stat-value">${total}</div><div class="stat-label">Total Tasks</div></div><div class="stat-card"><div class="stat-value">${open}</div><div class="stat-label">Open</div></div><div class="stat-card"><div class="stat-value">${closed}</div><div class="stat-label">Closed</div></div><div class="stat-card"><div class="stat-value">${avg}%</div><div class="stat-label">Average Complete</div></div></div><div class="dash-panels"><section class="dash-panel"><h4>Progress</h4>${progressRows||'<span class="date-cell">No data</span>'}</section><section class="dash-panel"><h4>Tasks by Sector</h4>${sectorRows||'<span class="date-cell">No data</span>'}</section></div></div>`
}

export function renderSettings(state,editable){
  const labels={requestors:'Requestors',sectors:'Sectors',subGroups:'Sub-Groups',rank:'Rank',urgency:'Urgency',status:'Status',progress:'Progress'}
  const panels=Object.entries(labels).map(([type,label])=>`<section class="settings-panel"><h4>${label}</h4><div class="lookup-list">${(state.lookups[type]||[]).map((v)=>`<div class="lookup-item"><span>${esc(v)}</span>${editable?`<button class="btn-move" data-remove-lookup="${type}" data-value="${esc(v)}">×</button>`:''}</div>`).join('')}</div><div class="lookup-add"><input id="lookup-${type}" placeholder="Add ${label.toLowerCase()}"><button class="btn-primary" data-add-lookup="${type}">Add</button></div></section>`).join('')
  return `<div class="settings-wrap"><div class="notice" style="margin-bottom:10px"><strong>Shared settings</strong><br>These settings are shared across your household. Everyone on the trusted network can edit them.</div><div class="settings-grid"><section class="settings-panel"><h4>People</h4><div class="lookup-list">${state.owners.filter(p=>p.id!==state.me?.id).map(p=>`<div class="lookup-item"><span>${esc(p.displayName)}</span><button class="btn-move" data-rename-person="${esc(p.id)}">Edit</button><button class="btn-move" data-remove-person="${esc(p.id)}">×</button></div>`).join('')}</div><div class="lookup-add"><input id="person-name" placeholder="Add a person" maxlength="120"><button class="btn-primary" data-add-person>Add</button></div></section>${panels}</div></div>`
}

function subtaskStatus(item,today){
  if(!item.planEnd)return ''
  if(Number(item.progress)>=100)return 'Complete'
  if(today>item.planEnd||(item.actualEnd&&item.actualEnd>item.planEnd))return 'Late'
  return 'On Time'
}

function ganttChart(task){
  const timeline=task.timeline||[],subs=timeline.filter(i=>i.kind==='subtask'&&i.planStart),scale=buildGanttScale(subs);if(!scale)return ''
  const headers=ganttHeaderLabels(scale)
  const today=new Date().toISOString().slice(0,10),todayPct=dateToPercent(today,scale,false)??0
  let subtaskNumber=0
  const rows=timeline.map((item)=>{if(item.kind==='heading')return `<div class="gantt-row gantt-heading-row"><div class="gantt-heading-label">▸ ${esc(item.description)}</div></div>`;if(!item.planStart)return ''
    subtaskNumber+=1
    const plan=ganttBar(item.planStart,item.planEnd,scale),actual=ganttBar(item.actualStart,item.actualEnd,scale),done=Number(item.progress)>=100
    return `<div class="gantt-row"><div class="gantt-label" title="${esc(item.description)}">${subtaskNumber}. ${esc(item.description)}</div><div class="gantt-bars">${plan?`<div class="gantt-bar-plan" style="left:${plan.left}%;width:${plan.width}%"></div>`:''}${actual?`<div class="gantt-bar-actual ${done?'done':''}" style="left:${actual.left}%;width:${actual.width}%"></div>`:''}<div class="gantt-today" style="left:${todayPct}%"></div></div></div>`}).join('')
  return `<div class="section-hdr">Gantt Timeline</div><div class="gantt-wrap"><div class="gantt-hdr-row"><div class="gantt-label"></div><div class="gantt-timeline-hdr">${headers.map(({date,left})=>`<div class="gantt-col-hdr gantt-date-label" style="left:${left}%">${date.getUTCDate()} ${date.toLocaleString('en-GB',{month:'short',timeZone:'UTC'})} '${String(date.getUTCFullYear()).slice(2)}</div>`).join('')}<div class="gantt-today-hdr" style="left:${todayPct}%">▼ TODAY</div></div></div>${rows}<div class="gantt-legend"><span class="legend-item"><i class="legend-dot" style="background:var(--plan)"></i>Planned</span><span class="legend-item"><i class="legend-dot" style="background:var(--actual)"></i>Actual (in progress)</span><span class="legend-item"><i class="legend-dot" style="background:var(--green)"></i>Actual (complete)</span><span class="legend-item"><i class="today-legend-line"></i>Today</span></div></div>`
}

export function renderGantt(state,canEdit,canManage=canEdit){
  const t=state.detail;if(!t)return '<div class="state">Task not found.</div>'
  const timeline=t.timeline||[],today=new Date().toISOString().slice(0,10)
  let subtaskNumber=0
  const rows=timeline.map((item,index)=>{
    const moves=`${index>0?`<button class="btn-move" data-move-index="${index}" data-dir="-1" title="Move up">▲</button>`:''}${index<timeline.length-1?`<button class="btn-move" data-move-index="${index}" data-dir="1" title="Move down">▼</button>`:''}`
    if(item.kind==='heading')return `<tr class="subtask-heading-row"><td colspan="11">▸ ${esc(item.description)}</td><td>${canEdit?`<div class="subtask-actions"><button class="btn-edit" data-edit-heading="${item.id}">Edit</button><button class="btn-delete" data-delete-heading="${item.id}">Delete</button>${moves}</div>`:''}</td></tr>`
    subtaskNumber+=1
    const completable=canWork(t,item,state.me?.id,canManage,state.me?.permissions?.includes('taskflow.task.manage'))
    const done=Number(item.progress)>=100,planDays=inclusiveDays(item.planStart,item.planEnd),actualDays=inclusiveDays(item.actualStart,item.actualEnd),status=subtaskStatus(item,today)
    return `<tr><td class="id-col">${subtaskNumber}</td><td>${esc(item.description)}${workAttribution(t,item)}</td><td>${item.owner?`<span class="owner-badge">${esc(item.owner)}</span>`:''}</td><td><span class="subtask-progress ${done?'done':''}">${Number(item.progress||0)}%</span></td><td class="date-cell">${fmtDate(item.planStart)}</td><td class="date-cell">${fmtDate(item.planEnd)}</td><td class="days-cell">${planDays??'—'}</td><td class="date-cell">${fmtDate(item.actualStart)}</td><td class="date-cell">${fmtDate(item.actualEnd)}</td><td class="days-cell">${actualDays??'—'}</td><td>${status?badge(status):''}</td><td>${canEdit||completable?`<div class="subtask-actions">${completable&&t.participants?.length?`<button class="btn-edit" data-complete-subtask="${item.id}">${done?'Reopen':'Complete'}</button>`:''}${canEdit?`<button class="btn-edit" data-edit-subtask="${item.id}">Edit</button><button class="btn-delete" data-delete-subtask="${item.id}">Delete</button>${moves}`:''}</div>`:''}</td></tr>`
  }).join('')
  return `<div class="breadcrumb"><button class="btn-back" data-back>← Back to Tasks</button><span class="bread-sep">/</span><span class="bread-cur">Task #${t.id} — ${esc(t.title)}</span></div><div class="task-header-card"><div class="task-header-title">${esc(t.title)}</div>${t.description?`<div class="task-header-desc">${esc(t.description)}</div>`:''}<div class="task-meta"><div class="meta-item"><span class="meta-label">Issue No.</span><span class="meta-value">${t.id}</span></div><div class="meta-item"><span class="meta-label">Sector</span><span class="meta-value">${esc(t.sector)}</span></div><div class="meta-item"><span class="meta-label">Sub-Group</span><span class="meta-value">${esc(t.subGroup)}</span></div><div class="meta-item"><span class="meta-label">Urgency</span><span class="meta-value">${badge(t.urgency)}</span></div><div class="meta-item"><span class="meta-label">Status</span><span class="meta-value">${badge(t.status)}</span></div><div class="meta-item"><span class="meta-label">Progress</span><span class="meta-value">${badge(t.progress)}</span></div><div class="meta-item"><span class="meta-label">Target</span><span class="meta-value">${t.targetDate?fmtDate(t.targetDate):'N/A'}</span></div><div class="meta-item"><span class="meta-label">Requestor</span><span class="meta-value">${esc(t.requestor)}</span></div>${participantList(t)}</div><div class="overall-prog"><span class="overall-prog-label">Overall</span>${progressBar(t.completion)}</div></div><div class="section-hdr subtask-section-hdr"><strong>Sub-tasks</strong>${canEdit?'<button class="btn-new subtask-add" data-add-subtask>+ Add Sub-task</button><button class="btn-secondary heading-add" data-add-heading>+ New Heading</button>':'<span></span><span></span>'}</div><div class="subtask-wrap"><table class="subtask-tbl"><thead><tr><th>#</th><th>Description</th><th>Owner</th><th>Progress</th><th>Plan Start</th><th>Plan End</th><th>Plan Days</th><th>Actual Start</th><th>Actual End</th><th>Actual Days</th><th>Status</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="12" style="text-align:center;padding:20px;color:var(--muted)">No sub-tasks yet. Click + Add Sub-task to begin.</td></tr>'}</tbody></table></div>${ganttChart(t)}`
}
