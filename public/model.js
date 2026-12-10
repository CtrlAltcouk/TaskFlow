import { options } from './ui.js'

export const state={
  me:null,owners:[],ownerId:null,tasks:[],lookups:{},view:'tasks',detail:null,
  filters:{search:'',status:[],sector:[],urgency:[],progress:[]},openFilter:null,sort:{col:'id',dir:'asc'},
  editingTask:null,editingSubtask:null,editingHeading:null,
}

export const can=(permission)=>Boolean(state.me?.permissions?.includes(permission))
export const currentOwner=()=>state.owners.find((owner)=>owner.id===state.ownerId)||state.owners[0]
export const canEdit=()=>can('taskflow.task.manage')&&(state.ownerId===state.me?.id||can('taskflow.team.manage'))
export const timeline=()=>state.detail?.timeline||[]

export function setSelect(id,values,selected='',blank='— select —'){
  document.getElementById(id).innerHTML=options(values,selected,blank)
}

export function taskPayload(){
  const taskType=document.getElementById('gantt-enabled').checked?'gantt':'hierarchy'
  const automatic=document.getElementById('completion').disabled
  const completion=Math.max(0,Math.min(100,Number(document.getElementById('completion').value||0)))
  const rawCompleted=document.getElementById('completedDate').value
  return {
    taskType,
    title:document.getElementById('title').value.trim(),
    description:document.getElementById('description').value.trim()||null,
    requestor:document.getElementById('requestor').value,
    sector:document.getElementById('sector').value,
    subGroup:document.getElementById('subGroup').value,
    urgency:document.getElementById('urgency').value,
    rank:document.getElementById('rank').value||null,
    status:automatic?'Open':completion===100?'Closed':document.getElementById('status').value,
    progress:automatic?'Not Started':document.getElementById('progress').value,
    completion,
    targetDate:document.getElementById('targetDate').value||null,
    completedDate:completion===100?(rawCompleted||new Date().toISOString().slice(0,10)):(rawCompleted||null),
  }
}
