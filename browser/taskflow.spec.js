import {test,expect} from '@playwright/test'
import {createTaskFlow} from '../server/index.js'
let server,base
test.beforeAll(async()=>{
  server=createTaskFlow({dbPath:':memory:'})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  base='http://127.0.0.1:'+server.address().port
})
test.afterAll(async()=>{if(server)await new Promise(r=>server.close(r))})
test('opens task list directly and preserves the main task workflows',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base)
  await expect(page).toHaveTitle('TaskFlow')
  const logo=page.getByRole('img',{name:'TaskFlow',exact:true})
  await expect(logo).toBeVisible()
  await expect.poll(()=>logo.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true)
  const svg=await (await page.request.get(base+'/taskflow-wordmark.svg')).text()
  expect(svg).toContain('fill="#ffffff"')
  expect(svg).toContain('fill="#f7a4a2"')
  await expect(page.locator('#new-task')).toBeVisible()
  await expect(page.locator('.task-tbl')).toBeVisible()
  await page.locator('[data-view="settings"]').click()
  await page.locator('#person-name').fill('Person A')
  await page.locator('[data-add-person]').click()
  await expect(page.locator('.settings-panel').filter({has:page.getByRole('heading',{name:'People',exact:true})}).getByText('Person A',{exact:true})).toBeVisible()
  await page.locator('#person-name').fill('Person B')
  await page.locator('[data-add-person]').click()
  await expect(page.locator('.settings-panel').filter({has:page.getByRole('heading',{name:'People',exact:true})}).getByText('Person B',{exact:true})).toBeVisible()
  await page.locator('[data-view="tasks"]').click()
  async function create(title,tree){
    await page.locator('#new-task').click()
    await page.locator('#title').fill(title)
    await page.locator('#requestor').selectOption('Household')
    await page.locator('#sector').selectOption('Home')
    await page.locator('#subGroup').selectOption('Projects')
    await page.locator('#urgency').selectOption('Normal')
    await page.locator('#status').selectOption('Open')
    await page.locator('#progress').selectOption('Not Started')
    if(tree)await page.locator('#gantt-enabled').uncheck()
    for(const check of await page.locator('#task-people input').all())await check.check()
    await page.locator('#task-form button[type=submit]').click()
    await expect(page.locator('.task-name').filter({hasText:title})).toBeVisible()
  }
  await create('Gantt example',false)
  await page.locator('tr').filter({hasText:'Gantt example'}).getByRole('button',{name:'Gantt',exact:true}).click()
  await expect(page.locator('[data-add-subtask]')).toBeVisible()
  await page.locator('[data-add-subtask]').click()
  await page.locator('#subtask-description').fill('Measure room')
  await page.locator('#plan-start').fill('2027-01-03')
  await page.locator('#plan-end').fill('2027-01-03')
  await page.locator('#subtask-form button[type=submit]').click()
  await expect(page.getByText('Measure room').first()).toBeVisible()
  await page.locator('[data-complete-subtask]').click()
  await expect(page.getByText('100%',{exact:true}).first()).toBeVisible()
  await page.locator('[data-back]').click()
  await create('Tree example',true)
  await page.locator('tr').filter({hasText:'Tree example'}).getByRole('button',{name:'Task Tree',exact:true}).click()
  await page.locator('[data-h-add]').first().click()
  await page.locator('#h-title').fill('First work item')
  await page.locator('#hierarchy-form button[type=submit]').click()
  await expect(page.getByText('First work item',{exact:true}).first()).toBeVisible()
  await page.locator('[data-h-layout="diagram"]').click()
  await expect(page.locator('#h-viewport')).toBeVisible()
  await page.locator('[data-view="dashboard"]').click()
  await expect(page.getByText('Total Tasks',{exact:true})).toBeVisible()
  await page.reload()
  await expect(page.locator('.task-name')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('large hierarchy opens at readable zoom, pans in both axes, and fits on request',async({page})=>{
  await page.setViewportSize({width:1920,height:1080})
  const headers={'x-taskflow-request':'1','content-type':'application/json'}
  let response=await page.request.post(base+'/api/v1/tasks',{headers,data:{taskType:'hierarchy',title:'Wide diagram regression',description:null,requestor:'Household',sector:'Home',subGroup:'Projects',urgency:'Normal',rank:null,status:'Open',progress:'Not Started',completion:0,targetDate:null,completedDate:null}})
  expect(response.ok()).toBeTruthy()
  let {task}=await response.json()
  async function add(title,parentId){
    response=await page.request.post(base+'/api/v1/tasks/'+task.id+'/work-items',{headers:{...headers,'if-match':'"'+task.version+'"'},data:{title,parentId,status:'todo'}})
    expect(response.ok()).toBeTruthy()
    task=(await response.json()).task
    return task.workItems.at(-1).id
  }
  let branch
  for(let i=0;i<14;i++){const id=await add('Room '+i,null);if(i===7)branch=id}
  for(let i=0;i<5;i++)branch=await add('Nested '+i,branch)
  await page.goto(base)
  await page.locator('tr').filter({hasText:'Wide diagram regression'}).getByRole('button',{name:'Task Tree',exact:true}).click()
  await page.locator('[data-h-layout="diagram"]').click()
  const vp=page.locator('#h-viewport')
  await expect(page.locator('#h-zoom-label')).toHaveText('100%')
  const dims=await vp.evaluate(el=>({w:el.clientWidth,h:el.clientHeight,sw:el.scrollWidth,sh:el.scrollHeight,left:el.scrollLeft,top:el.scrollTop}))
  expect(dims.w).toBeGreaterThan(1800)
  expect(dims.h).toBeGreaterThan(650)
  expect(dims.sw).toBeGreaterThan(dims.w)
  expect(dims.sh).toBeGreaterThan(dims.h)
  await vp.scrollIntoViewIfNeeded()
  const rect=await vp.boundingBox()
  const x=rect.x+250,y=Math.max(rect.y+20,100)+160
  // Use a known empty column of the initial canvas, not a task control.
  const point=await vp.evaluate((el,p)=>{
    const r=el.getBoundingClientRect()
    for(let yy=Math.max(r.top+100,160);yy<Math.min(r.bottom-30,innerHeight-30);yy+=25){
      for(let xx=r.left+220;xx<Math.min(r.right-40,innerWidth-40);xx+=35){
        const hit=document.elementFromPoint(xx,yy)
        if(hit&&el.contains(hit)&&!hit.closest('.tt-node,button,input'))return {x:xx,y:yy}
      }
    }
    throw Error('No visible background point')
  },{x,y})
  await page.mouse.move(point.x,point.y)
  await page.mouse.down()
  await expect(vp).toHaveClass(/tt-panning/)
  await page.mouse.move(point.x-120,point.y-80,{steps:8})
  await page.mouse.up()
  await expect(vp).not.toHaveClass(/tt-panning/)
  const after=await vp.evaluate(el=>({left:el.scrollLeft,top:el.scrollTop}))
  expect(after.left).toBeGreaterThan(dims.left+50)
  expect(after.top).toBeGreaterThan(40)
  expect(await page.evaluate(()=>getSelection().toString())).toBe('')
  await page.locator('[data-h-zoom="fit"]').click()
  const fit=await vp.evaluate(el=>({w:el.clientWidth,h:el.clientHeight,sw:el.scrollWidth,sh:el.scrollHeight}))
  expect(fit.sw-fit.w).toBeLessThanOrEqual(2)
  expect(fit.sh-fit.h).toBeLessThanOrEqual(2)
  await page.locator('[data-h-zoom="actual"]').click()
  await expect(page.locator('#h-zoom-label')).toHaveText('100%')
  // The diagram must still allow normal task controls.
  await page.locator('.tt-node-root [data-h-add]').click()
  await expect(page.locator('#hierarchy-dialog')).toBeVisible()
  await page.locator('#h-cancel').click()
  await page.locator('[data-h-layout="list"]').click()
  await expect(page.locator('.tt-list-content')).toBeVisible()
})
