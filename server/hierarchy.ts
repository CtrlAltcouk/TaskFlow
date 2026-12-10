export type WorkStatus = 'todo'|'doing'|'blocked'|'done'
export interface WorkItem {
  id:number; parentId:number|null; title:string; description:string|null; owner:string|null;
  status:WorkStatus; sortOrder:number; [key:string]:unknown
}
export interface WorkSummary { total:number; done:number; blocked:number; doing:number; completion:number; status:WorkStatus }
/** Flat, iterative representation: no SQL CTE or JavaScript call-stack depth limit. */
export function hierarchy(items:WorkItem[]) {
  const byId=new Map<number,WorkItem>(), children=new Map<number|null,WorkItem[]>()
  for(const item of items){
    if(!Number.isSafeInteger(item.id)||item.id<=0||byId.has(item.id))throw new Error('Invalid or duplicate work item id.')
    byId.set(item.id,item)
    const list=children.get(item.parentId)||[];list.push(item);children.set(item.parentId,list)
  }
  for(const item of items)if(item.parentId!==null&&!byId.has(item.parentId))throw new Error('Parent does not belong to this task.')
  for(const list of children.values())list.sort((a,b)=>a.sortOrder-b.sortOrder||a.id-b.id)
  const order:WorkItem[]=[],stack=[...(children.get(null)||[])].reverse()
  while(stack.length){const item=stack.pop()!;order.push(item);stack.push(...(children.get(item.id)||[]).slice().reverse())}
  if(order.length!==items.length)throw new Error('Circular or orphaned work items.')
  const summaries=new Map<number,WorkSummary>()
  function combine(parts:WorkSummary[]):WorkSummary {
    const total=parts.reduce((sum,p)=>sum+p.total,0),done=parts.reduce((sum,p)=>sum+p.done,0),blocked=parts.reduce((sum,p)=>sum+p.blocked,0),doing=parts.reduce((sum,p)=>sum+p.doing,0)
    return {total,done,blocked,doing,completion:total?(done===total?100:Math.min(99,Math.round(100*done/total))):0,status:total&&done===total?'done':blocked?'blocked':doing||done?'doing':'todo'}
  }
  for(const item of order.slice().reverse()){
    const cs=children.get(item.id)||[]
    summaries.set(item.id,cs.length?combine(cs.map(c=>summaries.get(c.id)!)):{total:1,done:item.status==='done'?1:0,blocked:item.status==='blocked'?1:0,doing:item.status==='doing'?1:0,completion:item.status==='done'?100:0,status:item.status})
  }
  const overall=combine((children.get(null)||[]).map(c=>summaries.get(c.id)!))
  function branch(id:number|null):WorkItem[]{
    if(id!==null&&!byId.has(id))throw new Error('Work item does not belong to this task.')
    const result:WorkItem[]=[],todo=id===null?[...(children.get(null)||[])]:[byId.get(id)!]
    while(todo.length){const n=todo.pop()!;result.push(n);todo.push(...(children.get(n.id)||[]))}return result
  }
  return {byId,children,order,summaries,overall,branch}
}
export function taskRollup(summary:WorkSummary){return {completion:summary.completion,status:summary.total&&summary.done===summary.total?'Closed':'Open',progress:summary.status==='done'?'Completed':summary.status==='blocked'?'Waiting on Others':summary.status==='doing'?'In Progress':'Not Started'}}

/** Build the new sibling orders for one atomic, audited move inside a task. */
export function planWorkItemMove(items:WorkItem[],id:number,parentId:number|null,beforeId:number|null){
  const tree=hierarchy(items),moving=tree.byId.get(id)
  if(!moving)throw new Error('Work item does not belong to this task.')
  if(parentId!==null&&!tree.byId.has(parentId))throw new Error('Parent does not belong to this task.')
  if(parentId===id||tree.branch(id).some(item=>item.id===parentId))
    throw new Error('Cannot move a work item into itself or its descendants.')
  const source=tree.children.get(moving.parentId)||[]
  const destination=tree.children.get(parentId)||[]
  const destinationIds=destination.map(item=>item.id).filter(other=>other!==id)
  if(beforeId!==null&&!destinationIds.includes(beforeId))
    throw new Error('Move position must be a sibling in the destination.')
  const insertAt=beforeId===null?destinationIds.length:destinationIds.indexOf(beforeId)
  destinationIds.splice(insertAt,0,id)
  const sourceIds=source.map(item=>item.id).filter(other=>other!==id)
  const sameParent=moving.parentId===parentId
  const changed=!sameParent||source.length!==destinationIds.length||
    destinationIds.some((value,index)=>value!==source[index].id)
  return {
    changed,fromParentId:moving.parentId,toParentId:parentId,
    groups:sameParent?[{parentId,ids:destinationIds}]:[
      {parentId:moving.parentId,ids:sourceIds},{parentId,ids:destinationIds}
    ],
  }
}
