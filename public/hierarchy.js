import { canWork,participantList,workAttribution,assigneeOptions } from './shared-tasks.js'
import { esc,badge as statusBadge,progressBar,fmtDate } from './ui.js'
import { taskVersionHeaders } from './task-editor.js'
import { project,chartLayout,CARD,dropPlacement } from './hierarchy-model.js'

export function createHierarchy({api,editable,canManage=editable,mayWrite,actorId,onTask,onBack,onEditTask}){
  let task=null,tree=null,focusId=null,layout='list',collapsed=new Set(),outstanding=false,zoom=1,centerNext=true,viewPosition=null,chart=null,busy=false,editing=null,parent=null,dragId=null
  const $=id=>document.getElementById(id),labels={todo:'To Do',doing:'In Progress',blocked:'Blocked',done:'Completed'}
  const root=()=>({id:null,title:task.title,description:task.description,owner:task.requestor})
  const find=id=>id===null?root():tree.byId.get(id)
  const focus=()=>find(focusId)||root(),children=n=>tree.children.get(n.id)||[],stats=n=>n.id===null?tree.overall:tree.summaries.get(n.id),status=n=>stats(n).status
  const bar=progressBar,badge=n=>statusBadge({todo:'Not Started',doing:'In Progress',blocked:'Waiting on Others',done:'Completed'}[status(n)])
  const key=id=>id===null?'root':id,idOf=value=>value==='root'?null:Number(value)
  function pathTo(id){const path=[];while(id!==null){const n=find(id);if(!n)break;path.unshift(n);id=n.parentId}return [root(),...path]}
  const itemEditable=n=>n.id===null?canManage():canWork(task,n,actorId(),canManage(),mayWrite())
  function branchEditable(n){
    if(!itemEditable(n))return false
    const pending=[...children(n)]
    while(pending.length){const item=pending.pop();if(!itemEditable(item))return false;pending.push(...children(item))}
    return true
  }
  function check(n){return branchEditable(n)?`<input type="checkbox" data-h-check="${key(n.id)}" ${stats(n).pct===100?'checked':''} aria-label="Complete ${esc(n.title)}" title="Complete or reopen this branch">`:''}
  function actions(n){if(!editable())return n.id!==null&&itemEditable(n)?`<div class="tt-actions"><button class="btn-edit" data-h-edit="${n.id}">Edit</button></div>`:'';const siblings=tree.children.get(n.parentId)||[],index=siblings.findIndex(s=>s.id===n.id);return `<div class="tt-actions"><button class="btn-edit" data-h-add="${key(n.id)}" aria-label="Add child to ${esc(n.title)}">+ Child</button>${n.id===null?'':`<button class="btn-edit" data-h-edit="${n.id}">Edit</button><button class="btn-delete" data-h-delete="${n.id}">Delete</button>${layout==='list'?`<button class="btn-move" data-h-move="${n.id}" data-dir="-1" ${index<=0?'disabled':''} aria-label="Move ${esc(n.title)} up">▲</button><button class="btn-move" data-h-move="${n.id}" data-dir="1" ${index>=siblings.length-1?'disabled':''} aria-label="Move ${esc(n.title)} down">▼</button>`:''}`}</div>`}
  function toolbar(){return `<div class="tt-workbar"><div class="tt-view-toggle" role="group" aria-label="Task view"><button data-h-layout="list" aria-pressed="${layout==='list'}">☷ Task Tree</button><button data-h-layout="diagram" aria-pressed="${layout==='diagram'}">⌘ Hierarchy Diagram</button></div><div class="tt-tools"><label class="tt-filter"><input type="checkbox" id="h-outstanding" ${outstanding?'checked':''}> Outstanding only</label><button class="btn-secondary" data-h-expand>Expand all</button><button class="btn-secondary" data-h-collapse>Collapse all</button>${editable()?`<button class="btn-primary" data-h-add="${key(focus().id)}">+ Add work item</button>`:''}</div></div>`}
  function breadcrumb(){return `<nav class="tt-trail" aria-label="Task breadcrumb"><button class="btn-secondary" data-h-back ${focusId===null?'disabled':''}>← Back</button>${pathTo(focusId).map((n,i)=>`${i?'<span>›</span>':''}<button data-h-open="${key(n.id)}">${i?esc(n.title):'⌂ Main task'}</button>`).join('')}</nav>`}
  function empty(n){return `<div class="tt-empty"><h3>${children(n).length?'No outstanding work in this branch':'No child items yet'}</h3><p>${children(n).length?'Clear Outstanding only to see completed items.':'Add a child to break this work down further.'}</p>${editable()?`<button class="btn-primary" data-h-add="${key(n.id)}">+ Add work item</button>`:''}</div>`}
  function listView(){let html='',visible=0;const stack=children(focus()).slice().reverse().map(n=>({n,depth:0}));while(stack.length){const {n,depth}=stack.pop();if(outstanding&&stats(n).pct===100)continue;visible++;const cs=children(n),closed=collapsed.has(n.id);html+=`<div class="tt-row ${stats(n).pct===100?'tt-complete':''}" data-h-row="${n.id}" style="padding-left:${12+depth*25}px">${editable()?`<button type="button" class="tt-drag-handle" draggable="true" data-h-drag="${n.id}" aria-label="Drag ${esc(n.title)} to move or nest" title="Drag to reorder, nest in another item, or make top-level">⠿</button>`:''}<button class="tt-toggle" data-h-toggle="${n.id}" ${cs.length?'':'disabled'} aria-expanded="${Boolean(cs.length&&!closed)}" aria-label="${closed?'Expand':'Collapse'} ${esc(n.title)}">${cs.length?(closed?'▸':'▾'):'·'}</button>${check(n)}<div class="tt-row-title"><button class="tt-title-link" data-h-open="${n.id}">${esc(n.title)}</button><div class="tt-sub">${esc(n.owner||'Unassigned')} · ${cs.length?cs.length+' child items':'End item'}</div>${workAttribution(task,n,stats(n).pct===100)}</div>${badge(n)}${bar(stats(n).pct)}${actions(n)}</div>`;if(!closed)stack.push(...cs.slice().reverse().map(n=>({n,depth:depth+1})))}return `<section class="tt-panel"><div class="tt-list-scroll"><div class="tt-list-content"><div class="tt-list-head"><span class="tt-h-name">Work item / Owner</span><span class="tt-h-status">Status</span><span class="tt-h-progress">Done %</span><span class="tt-h-actions">Actions</span></div>${visible?html:empty(focus())}<div class="tt-root-drop" data-h-root-drop>Drop here to move to top level</div></div></div><div class="tt-panel-note">Open a title to focus on its branch. Parents use equally weighted descendant end items. Drag ⠿ above/below an item to reorder, or onto its centre to make it a child. Drop in the top-level area to move it out of a branch. The ▲ / ▼ buttons still work. A branch checkbox completes or reopens all descendants.</div></section>`}
  function diagramNode({n,x,y}){const cs=children(n),s=stats(n);return `<article class="tt-node ${n.id===focusId?'tt-node-root':''}" data-state="${status(n)}" style="left:${x}px;top:${y}px" aria-label="${esc(n.title)}"><div class="tt-node-top">${check(n)}<button class="tt-node-title" data-h-open="${key(n.id)}" title="${esc(n.title)} — focus on this branch">${esc(n.title)}</button></div><div class="tt-node-meta"><span class="owner-badge" title="${esc(n.owner||'')}">${esc(n.owner||'Unassigned')}</span>${badge(n)}</div>${bar(s.pct)}${workAttribution(task,n,s.pct===100)}${actions(n)}<div class="tt-node-bottom"><span>${cs.length?cs.length+' child items':'End item'} · ${s.done}/${s.total} done</span>${cs.length?`<button data-h-toggle="${key(n.id)}" aria-expanded="${!collapsed.has(n.id)}">${collapsed.has(n.id)?'▸ Expand':'▾ Collapse'}</button>`:''}</div></article>`}
  function diagramView(){chart=chartLayout(focus(),n=>collapsed.has(n.id)?[]:children(n).filter(c=>!outstanding||stats(c).pct<100));return `<section class="tt-panel tt-diagram-panel"><div class="tt-diagram-toolbar"><span>Connected hierarchy · ${chart.nodes.length} visible items · Top to bottom</span><button class="btn-edit" data-h-zoom="out" aria-label="Zoom out">−</button><output id="h-zoom-label">${Math.round(zoom*100)}%</output><button class="btn-edit" data-h-zoom="in" aria-label="Zoom in">+</button><button class="btn-edit" data-h-zoom="fit">Fit Diagram</button><button class="btn-edit" data-h-zoom="actual">100%</button></div><div class="tt-viewport" id="h-viewport" tabindex="0" role="region" aria-label="Scrollable hierarchy diagram"><div class="tt-canvas" id="h-canvas"><div class="tt-stage" id="h-stage" style="width:${chart.width}px;height:${chart.height}px"><svg class="tt-connectors" width="${chart.width}" height="${chart.height}" aria-hidden="true">${chart.edges.map(e=>`<path d="M ${e.x1} ${e.y1} V ${e.y1+CARD.gapY/2} H ${e.x2} V ${e.y2}"/><circle cx="${e.x2}" cy="${e.y2}" r="2.5"/>`).join('')}</svg>${chart.nodes.map(diagramNode).join('')}</div></div></div><div class="tt-panel-note">Drag the background in any direction to explore, or scroll / swipe. 100% opens readable detail; Fit Diagram shows the whole structure. Open a title to focus on a branch.</div></section>`}
  function render(value){const oldViewport=$('h-viewport');if(task?.id!==value.id){focusId=null;collapsed=new Set();centerNext=true;viewPosition=null;zoom=1;layout='list';outstanding=false}else if(oldViewport){viewPosition={left:oldViewport.scrollLeft,top:oldViewport.scrollTop}}task=value;tree=project(task.workItems||[]);if(focusId!==null&&!find(focusId))focusId=null;const n=focus(),s=stats(root());return `<section class="hierarchy ${layout==='diagram'?'hierarchy--diagram':''}" aria-busy="${busy}"><div class="breadcrumb"><button class="btn-back" data-h-exit>← Back to Tasks</button><span>/ Hierarchical Task #${task.id}</span></div><div class="task-header-card"><div class="task-header-title">${esc(task.title)} ${editable()?'<button class="btn-edit" data-h-task-edit>Edit task</button>':''}</div><div class="task-header-desc">${esc(task.description||'')}</div><div class="task-meta">${[['Sector',task.sector],['Sub-Group',task.subGroup],['Requestor',task.requestor],['Target',fmtDate(task.targetDate)]].map(([label,value])=>`<div class="meta-item"><span class="meta-label">${label}</span><span class="meta-value">${esc(value)}</span></div>`).join('')}<div class="meta-item"><span class="meta-label">Status</span>${badge(root())}</div>${participantList(task)}</div><div class="overall-prog"><span class="overall-prog-label">Overall</span>${bar(s.pct)}<span class="tt-sub">${s.done} / ${s.total} end items complete · ${s.total-s.done} outstanding</span></div></div><div class="tt-page">${toolbar()+breadcrumb()}${n.id!==null?`<section class="tt-branch"><div><div class="tt-eyebrow">Focused branch · Level ${pathTo(n.id).length-1}</div><h2>${esc(n.title)}</h2><p>${esc(n.description||'')} · ${stats(n).pct}% complete</p></div>${actions(n)}${check(n)}</section>`:''}${layout==='list'?listView():diagramView()}</div></section>`}
  function refresh(){onTask(task)}
  function fitZoom(){const vp=$('h-viewport');return Math.min(1,(vp.clientWidth-20)/chart.width,(vp.clientHeight-20)/chart.height)}
  function setZoom(value,mode='keep'){
    const vp=$('h-viewport'),stage=$('h-stage'),canvas=$('h-canvas')
    if(!vp||!chart||!stage||!canvas)return
    const old=zoom,oldLeft=parseFloat(stage.style.left)||0
    const cx=(vp.scrollLeft+vp.clientWidth/2-oldLeft)/old,cy=(vp.scrollTop+vp.clientHeight/2)/old
    zoom=Math.max(.01,Math.min(2,value))
    const w=Math.ceil(chart.width*zoom),h=Math.ceil(chart.height*zoom)
    const left=Math.max(0,(vp.clientWidth-w)/2)
    canvas.style.width=Math.max(w,vp.clientWidth)+'px';canvas.style.height=Math.max(h,vp.clientHeight)+'px'
    stage.style.transform=`scale(${zoom})`;stage.style.left=left+'px';stage.style.top='0px'
    $('h-zoom-label').textContent=Math.round(zoom*100)+'%'
    if(mode==='center'){vp.scrollLeft=left+w/2-vp.clientWidth/2;vp.scrollTop=0}
    else if(mode==='restore'&&viewPosition){vp.scrollLeft=viewPosition.left;vp.scrollTop=viewPosition.top}
    else{vp.scrollLeft=left+cx*zoom-vp.clientWidth/2;vp.scrollTop=cy*zoom-vp.clientHeight/2}
  }
  function mount(){
    const host=document.querySelector('.hierarchy')
    if(host&&layout==='list'){host.addEventListener('dragstart',dragStart);host.addEventListener('dragover',dragOver);host.addEventListener('drop',dragDrop);host.addEventListener('dragend',dragEnd)}
    document.querySelectorAll('[data-h-check]').forEach(el=>{const s=stats(find(idOf(el.dataset.hCheck)));el.indeterminate=s.done>0&&s.done<s.total})
    const vp=$('h-viewport');if(!vp)return
    setZoom(zoom,centerNext||!viewPosition?'center':'restore');centerNext=false
    let pan=null
    const endPan=e=>{
      if(!pan||(e&&e.pointerId!==pan.id))return
      const id=pan.id;pan=null;vp.classList.remove('tt-panning')
      if(vp.hasPointerCapture(id))vp.releasePointerCapture(id)
    }
    vp.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'||e.button!==0||!e.isPrimary||e.target.closest('button,input,select,label,a,textarea,[contenteditable]'))return
      // The scaled stage and its background must not begin native text selection.
      e.preventDefault()
      pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:vp.scrollLeft,top:vp.scrollTop}
      vp.setPointerCapture(e.pointerId);vp.classList.add('tt-panning')
    })
    vp.addEventListener('pointermove',e=>{
      if(!pan||pan.id!==e.pointerId)return
      if(!(e.buttons&1)){endPan(e);return}
      e.preventDefault();vp.scrollLeft=pan.left-(e.clientX-pan.x);vp.scrollTop=pan.top-(e.clientY-pan.y)
    })
    for(const event of ['pointerup','pointercancel','lostpointercapture'])vp.addEventListener(event,endPan)
    vp.addEventListener('dragstart',e=>e.preventDefault())
  }
  function clearDragMarks(){
    document.querySelectorAll('.tt-drop-before,.tt-drop-after,.tt-drop-inside,.tt-drop-root,.tt-drag-source').forEach(el=>{
      el.classList.remove('tt-drop-before','tt-drop-after','tt-drop-inside','tt-drop-root','tt-drag-source')
    })
  }
  function dragStart(event){
    const handle=event.target.closest('[data-h-drag]')
    if(!handle||busy||!editable()||layout!=='list'){event.preventDefault();return}
    dragId=Number(handle.dataset.hDrag)
    event.dataTransfer.effectAllowed='move'
    event.dataTransfer.setData('text/plain',String(dragId))
    document.querySelector('.hierarchy')?.classList.add('tt-drag-active')
    handle.closest('[data-h-row]')?.classList.add('tt-drag-source')
  }
  function dropAt(event){
    if(dragId===null||busy)return null
    const rootZone=event.target.closest('[data-h-root-drop]')
    if(rootZone)return {element:rootZone,zone:'root',move:dropPlacement(tree,dragId,null,'root')}
    const row=event.target.closest('[data-h-row]')
    if(!row)return null
    const targetId=Number(row.dataset.hRow),bounds=row.getBoundingClientRect()
    const relative=bounds.height?(event.clientY-bounds.top)/bounds.height:.5
    const zone=relative<.25?'before':relative>.75?'after':'inside'
    return {element:row,zone,move:dropPlacement(tree,dragId,targetId,zone)}
  }
  function dragOver(event){
    if(dragId===null)return
    const dest=dropAt(event)
    clearDragMarks()
    if(!dest?.move){event.dataTransfer.dropEffect='none';return}
    event.preventDefault()
    event.dataTransfer.dropEffect='move'
    dest.element.classList.add(dest.zone==='root'?'tt-drop-root':'tt-drop-'+dest.zone)
    document.querySelector('[data-h-row="'+dragId+'"]')?.classList.add('tt-drag-source')
  }
  function dragEnd(){
    dragId=null
    document.querySelector('.hierarchy')?.classList.remove('tt-drag-active')
    clearDragMarks()
  }
  async function dragDrop(event){
    const dest=dropAt(event)
    if(!dest?.move){dragEnd();return}
    event.preventDefault()
    const move=dest.move
    dragEnd()
    if(move.parentId===null&&focusId!==null)focusId=null
    if(move.parentId!==null)collapsed.delete(move.parentId)
    try{await write('/move','PUT',move)}catch{ /* write reports conflicts and errors */ }
  }
  async function write(path,method,body){if(busy)return;busy=true;try{const result=await api(`tasks/${task.id}/work-items${path}`,{method,headers:taskVersionHeaders(task),...(body===undefined?{}:{body:JSON.stringify(body)})});task=result.task;busy=false;onTask(task)}catch(error){if(error.status===409||error.status===428){$('hierarchy-dialog').close();const result=await api(`tasks/${task.id}`);task=result.task;busy=false;onTask(task);alert('This task changed. The latest work has been loaded; review it before trying again.')}else alert(error.message);throw error}finally{busy=false}}
  function openDialog(parentId,itemId=null){const n=itemId===null?null:find(itemId);if(!editable())return;editing=itemId;parent=parentId;assigneeOptions($('h-assignee'),task,n,canManage());$('h-dialog-title').textContent=n?'Edit work item':'Add work item';$('h-title').value=n?.title||'';$('h-description').value=n?.description||'';$('h-owner').value=n?.owner||'';$('h-status').value=n?status(n):'todo';$('h-status').disabled=Boolean(n&&!branchEditable(n));$('h-status-help').textContent=n&&children(n).length?'Changing a parent status applies to every item in its branch after confirmation.':'Choose a status or use the completion checkbox.';$('h-location').textContent=pathTo(n?n.id:parentId).map(n=>n.title).join(' / ');$('hierarchy-dialog').showModal()}
  $('hierarchy-form').onsubmit=async e=>{e.preventDefault();if(busy)return;const title=$('h-title').value.trim();if(!title)return;const body={title,description:$('h-description').value.trim()||null,owner:$('h-owner').value.trim()||null,status:$('h-status').value,...(!$('h-assignee').disabled&&task.participants?.length?{assigneeId:$('h-assignee').value||null}:{})};if(editing!==null&&children(find(editing)).length&&body.status!==status(find(editing))){if(!confirm('Apply this status to every item in this branch?'))return;body.confirmBranch=true}try{await write(editing===null?'':`/${editing}`,editing===null?'POST':'PUT',editing===null?{...body,parentId:parent}:body);$('hierarchy-dialog').close()}catch{}}
  $('h-cancel').onclick=()=>$('hierarchy-dialog').close()
  async function click(e){if(!e.target.closest('.hierarchy'))return false;const b=e.target.closest('button');if(!b)return true;try{if(b.hasAttribute('data-h-task-edit'))onEditTask(task.id);else if(b.hasAttribute('data-h-exit'))onBack();else if(b.dataset.hLayout){layout=b.dataset.hLayout;if(layout==='diagram'){zoom=1;centerNext=true;viewPosition=null}refresh()}else if(b.dataset.hZoom){setZoom(b.dataset.hZoom==='fit'?fitZoom():b.dataset.hZoom==='actual'?1:zoom+(b.dataset.hZoom==='in'?.1:-.1),b.dataset.hZoom==='fit'?'center':'keep')}else if(b.dataset.hAdd)openDialog(idOf(b.dataset.hAdd));else if(b.dataset.hEdit)openDialog(null,Number(b.dataset.hEdit));else if(b.dataset.hDelete){const id=Number(b.dataset.hDelete),n=find(id);if(confirm(`Delete “${n.title}”${children(n).length?' and ALL its descendants':''}?`))await write(`/${id}?confirmBranch=true`,'DELETE')}else if(b.dataset.hMove){const n=find(Number(b.dataset.hMove)),ids=children({id:n.parentId}).map(n=>n.id),i=ids.indexOf(n.id),next=i+Number(b.dataset.dir);if(next>=0&&next<ids.length){[ids[i],ids[next]]=[ids[next],ids[i]];await write('/order','PUT',{parentId:n.parentId,ids})}}else if(b.dataset.hToggle){const id=idOf(b.dataset.hToggle);collapsed.has(id)?collapsed.delete(id):collapsed.add(id);refresh()}else if(b.dataset.hOpen){focusId=idOf(b.dataset.hOpen);centerNext=true;refresh()}else if(b.hasAttribute('data-h-back')){focusId=find(focusId)?.parentId??null;centerNext=true;refresh()}else if(b.hasAttribute('data-h-expand')){collapsed.clear();refresh()}else if(b.hasAttribute('data-h-collapse')){collapsed=new Set([null,...tree.byId.keys()]);centerNext=true;refresh()}}catch{}return true}
  async function change(e){const el=e.target;if(el.id==='h-outstanding'){outstanding=el.checked;refresh()}else if(el.dataset.hCheck){const id=idOf(el.dataset.hCheck),n=find(id);if(children(n).length&&!confirm(`${el.checked?'Complete':'Reopen'} “${n.title}” and all its descendants?`)){refresh();return}try{await write('/complete','PUT',{id,completed:el.checked,confirmBranch:true})}catch{}}}
  window.addEventListener('resize',()=>{if($('h-viewport'))setZoom(zoom)})
  return {render,mount,click,change}
}
