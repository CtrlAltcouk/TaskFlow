import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
export const defaults={requestors:['Household','Other'],sectors:['Home','Personal','Home Lab','Other'],subGroups:['Projects','Maintenance','Shopping','Planning','Other'],rank:['!','High','Medium','Low'],urgency:['High','Project','Normal','Low'],status:['Open','Closed'],progress:['Not Started','In Progress','Waiting on Others','Completed','Deferred','Invalid']}
export function openStore(path){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700})
  const db=new DatabaseSync(path)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;')
  db.exec("CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL CHECK(json_valid(payload))); CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL CHECK(json_valid(detail)));")
  db.prepare('INSERT OR IGNORE INTO workspace(id,payload) VALUES(1,?)').run(JSON.stringify({schema:1,nextId:1,revision:0,tasks:[],people:[],lookups:defaults}))
  function read(){return JSON.parse(db.prepare('SELECT payload FROM workspace WHERE id=1').get().payload)}
  function write(action,fn){
    db.exec('BEGIN IMMEDIATE')
    try{const state=read(),result=fn(state);db.prepare('UPDATE workspace SET payload=? WHERE id=1').run(JSON.stringify(state));db.prepare('INSERT INTO audit(at,action,detail) VALUES(?,?,?)').run(new Date().toISOString(),action,JSON.stringify({revision:state.revision}));db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  return {read,write,close:()=>db.close()}
}
