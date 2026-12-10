/** Iterative client projection. SQL remains authoritative; this module never saves data. */
export function project(items){
  const byId=new Map(),children=new Map(),order=[],summaries=new Map()
  for(const item of items){byId.set(item.id,item);const list=children.get(item.parentId)||[];list.push(item);children.set(item.parentId,list)}
  for(const list of children.values())list.sort((a,b)=>a.sortOrder-b.sortOrder||a.id-b.id)
  const stack=[...(children.get(null)||[])].reverse()
  while(stack.length){const n=stack.pop();order.push(n);stack.push(...(children.get(n.id)||[]).slice().reverse())}
  if(order.length!==items.length)throw new Error('Invalid work item hierarchy. Reload the task.')
  const combine=parts=>{const total=parts.reduce((s,p)=>s+p.total,0),done=parts.reduce((s,p)=>s+p.done,0),blocked=parts.reduce((s,p)=>s+p.blocked,0),doing=parts.reduce((s,p)=>s+p.doing,0);return {total,done,blocked,doing,pct:total?(done===total?100:Math.min(99,Math.round(done/total*100))):0,status:total&&done===total?'done':blocked?'blocked':doing||done?'doing':'todo'}}
  for(const n of order.slice().reverse()){const cs=children.get(n.id)||[];summaries.set(n.id,cs.length?combine(cs.map(c=>summaries.get(c.id))):{total:1,done:n.status==='done'?1:0,blocked:n.status==='blocked'?1:0,doing:n.status==='doing'?1:0,pct:n.status==='done'?100:0,status:n.status})}
  return {byId,children,order,summaries,overall:combine((children.get(null)||[]).map(c=>summaries.get(c.id)))}
}
export const CARD={width:230,height:178,gapX:28,gapY:64,pad:32}
export function chartLayout(start,children){
  const {width:W,height:H,gapX:GX,gapY:GY,pad:P}=CARD,order=[],stack=[start],widths=new Map(),nodes=[],edges=[]
  while(stack.length){const n=stack.pop();order.push(n);stack.push(...children(n))}
  for(const n of order.slice().reverse()){const cs=children(n);widths.set(n.id,Math.max(W,cs.reduce((sum,c)=>sum+widths.get(c.id),0)+Math.max(0,cs.length-1)*GX))}
  const positions=[{n:start,left:0,depth:0}];let deepest=0
  while(positions.length){const {n,left,depth}=positions.pop(),width=widths.get(n.id),x=P+left+width/2-W/2,y=P+depth*(H+GY),cs=children(n);deepest=Math.max(deepest,depth);nodes.push({n,x,y,depth});let childLeft=left+(width-(cs.reduce((s,c)=>s+widths.get(c.id),0)+Math.max(0,cs.length-1)*GX))/2
    for(const c of cs){edges.push({x1:x+W/2,y1:y+H,x2:P+childLeft+widths.get(c.id)/2,y2:P+(depth+1)*(H+GY)});positions.push({n:c,left:childLeft,depth:depth+1});childLeft+=widths.get(c.id)+GX}}
  return {nodes,edges,width:widths.get(start.id)+2*P,height:2*P+deepest*(H+GY)+H}
}

/** Plan a drag/drop without mutating the projection. Null means invalid or unchanged. */
export function dropPlacement(tree,sourceId,targetId,zone){
  const item=tree.byId.get(sourceId)
  if(!item)return null
  if(zone!=='root'&&!tree.byId.has(targetId))return null
  if(!['before','after','inside','root'].includes(zone))return null
  const target=targetId===null?null:tree.byId.get(targetId)
  const parentId=zone==='root'?null:zone==='inside'?target.id:target.parentId
  if(parentId===sourceId)return null
  // Never place a branch within one of its own descendants.
  for(let id=parentId;id!==null;id=tree.byId.get(id)?.parentId??null){
    if(id===sourceId)return null
  }
  const siblings=(tree.children.get(parentId)||[]).map(n=>n.id)
  const without=siblings.filter(id=>id!==sourceId)
  let beforeId=null
  if(zone==='before')beforeId=targetId
  if(zone==='after'){
    const position=without.indexOf(targetId)
    if(position<0)return null
    beforeId=without[position+1]??null
  }
  if(beforeId!==null&&!without.includes(beforeId))return null
  const next=without.slice(),position=beforeId===null?next.length:next.indexOf(beforeId)
  next.splice(position,0,sourceId)
  if(parentId===item.parentId&&next.every((id,i)=>id===siblings[i]))return null
  return {id:sourceId,parentId,beforeId}
}
