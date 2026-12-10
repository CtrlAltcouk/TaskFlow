const TASK_VERSION=/^0x[0-9A-Fa-f]{16}$/

export async function loadTaskForEdit(api,id){
  const taskId=Number(id)
  if(!Number.isSafeInteger(taskId)||taskId<=0)throw new Error('Invalid task id.')
  const result=await api(`tasks/${taskId}`)
  if(!result?.task)throw new Error('Task not found.')
  return result.task
}

export function taskVersionHeaders(task){
  const version=task?.version
  if(typeof version!=='string'||!TASK_VERSION.test(version))throw new Error('This task does not have a valid version. Reopen it before saving or deleting.')
  return {'if-match':`"0x${version.slice(2).toUpperCase()}"`}
}
