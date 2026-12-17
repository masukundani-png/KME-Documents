import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Runs the migrations on an in-memory Postgres with stand-ins for Supabase's auth and storage, then tries to break the rules.

const OWN='11111111-1111-1111-1111-111111111111',MGR='22222222-2222-2222-2222-222222222222',MGR2='44444444-4444-4444-4444-444444444444',NOBODY='33333333-3333-3333-3333-333333333333';
let pass=0,fail=0;
const db=new PGlite();
async function as(uid){await db.exec('reset role');if(uid){await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');}else{await db.query("select set_config('request.jwt.claim.sub','',false)");await db.exec('set role anon');}}
async function ok(name,fn){try{await fn();pass++;console.log('  ok  ',name)}catch(e){fail++;console.log('  FAIL',name,'-',e.message)}}
async function rejects(name,sql,params,re){await ok(name,async()=>{let err=null;try{await db.query(sql,params||[])}catch(e){err=e}if(!err)throw new Error('expected an error');if(re&&!re.test(err.message))throw new Error('wrong error: '+err.message)})}
async function zero(name,sql,params){await ok(name,async()=>{const r=await db.query(sql,params||[]);if((r.affectedRows??r.rows.length)!==0)throw new Error('expected 0 rows, got '+(r.affectedRows??r.rows.length))})}
(async()=>{
await db.exec(`
create role anon nologin; create role authenticated nologin;
grant usage on schema public to anon, authenticated;
create schema auth; create schema storage;
grant usage on schema auth, storage to anon, authenticated;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects(id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant select, insert on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant execute on function storage.foldername(text) to authenticated;
`);
for (const f of ['0001_profiles.sql', '0002_documents.sql', '0001_profiles.sql']) await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
await db.exec(`insert into auth.users(id,email) values ('${OWN}','owner@x.co'),('${MGR}','mgr@x.co'),('${MGR2}','mgr2@x.co'),('${NOBODY}','none@x.co');`);
await db.exec(`delete from public.profiles where id='${NOBODY}'; update public.profiles set role='Owner' where id='${OWN}';`);
console.log('profiles:',(await db.query('select email,role from public.profiles order by email')).rows.map(r=>r.email+':'+r.role).join(' '));

console.log('\nprofiles');
await as(MGR);
await zero('manager cannot promote self',`update public.profiles set role='Owner' where id='${MGR}'`);
await as(NOBODY);
await ok('user without profile sees no profiles',async()=>{if((await db.query('select * from public.profiles')).rows.length)throw new Error('saw rows')});

console.log('\ndocuments');
await as(MGR);
let d,v;
await rejects('manager cannot create confidential',"insert into public.documents(title,category,confidential) values ('s','HR',true)",[],/Only the Owner can create/);
await ok('manager creates a document; server sets author and draft',async()=>{d=(await db.query("insert into public.documents(title,category,status,owner_id) values ('Policy','Policy','Approved',$1) returning *",[OWN])).rows[0];if(d.status!=='Draft'||d.owner_id!==MGR)throw new Error(JSON.stringify(d))});
await ok('first version is number 1',async()=>{v=(await db.query(`insert into public.document_versions(document_id,number,body_text,note) values ('${d.id}',99,'hello','first') returning *`)).rows[0];if(v.number!==1||v.created_by!==MGR)throw new Error(JSON.stringify(v))});
await rejects('versions are immutable',`update public.document_versions set body_text='x'`,[],/permission denied/);
await rejects('history cannot be written by the app',`insert into public.document_events(document_id,action) values ('${d.id}','Approved by me')`,[],/permission denied/);
await rejects('cannot skip review',`update public.documents set status='Approved' where id='${d.id}'`,[],/cannot move/);
await ok('send for review',async()=>{await db.query(`update public.documents set status='In review' where id='${d.id}'`)});
await rejects('cannot add a version while in review',`insert into public.document_versions(document_id,body_text) values ('${d.id}','x')`,[],/in review/);
await rejects('manager cannot approve',`update public.documents set status='Approved' where id='${d.id}'`,[],/Only the Owner/);
await as(OWN);
await ok('owner approves a document written by someone else',async()=>{await db.query(`update public.documents set status='Approved' where id='${d.id}'`)});
await ok('new version withdraws approval',async()=>{const r=(await db.query(`insert into public.document_versions(document_id,body_text,note) values ('${d.id}','v2','changes') returning number`)).rows[0];const s=(await db.query(`select status from public.documents where id='${d.id}'`)).rows[0].status;if(r.number!==2||s!=='Draft')throw new Error(r.number+' '+s)});
let own;
await ok('owner creates a confidential document',async()=>{own=(await db.query("insert into public.documents(title,category,confidential) values ('Exec pay','HR',true) returning id")).rows[0].id;await db.query(`insert into public.document_versions(document_id,body_text,storage_path,file_name) values ('${own}','secret','${own}/1-a.pdf','a.pdf')`);await db.query("insert into storage.objects(bucket_id,name) values ('documents',$1)",[own+'/1-a.pdf'])});
await ok('owner cannot approve a doc they wrote (after review)',async()=>{await db.query(`update public.documents set status='In review' where id='${own}'`);let err=null;try{await db.query(`update public.documents set status='Approved' where id='${own}'`)}catch(e){err=e}if(!err||!/someone else/.test(err.message))throw new Error('expected someone-else error: '+(err&&err.message))});
await as(MGR);
await ok('manager does not see confidential document',async()=>{const r=(await db.query('select id from public.documents')).rows;if(r.some(x=>x.id===own))throw new Error('leaked');if(r.length!==1)throw new Error('count '+r.length)});
await ok('manager does not see its versions, history or file',async()=>{for(const q of [`select * from public.document_versions where document_id='${own}'`,`select * from public.document_events where document_id='${own}'`,`select * from storage.objects where bucket_id='documents' and name like '${own}/%'`]){if((await db.query(q)).rows.length)throw new Error('leaked: '+q)}});
await zero('manager cannot change it',`update public.documents set title='x' where id='${own}'`);
await zero('manager cannot delete it',`delete from public.documents where id='${own}'`);
await rejects('manager cannot add a version to it',`insert into public.document_versions(document_id,body_text) values ('${own}','x')`,[],/Document not found|row-level security/);
await ok('manager can read the normal document file path pattern',async()=>{await db.query("insert into storage.objects(bucket_id,name) values ('documents',$1)",[d.id+'/1-a.txt'])});
await rejects('manager cannot upload against a confidential document',"insert into storage.objects(bucket_id,name) values ('documents',$1)",[own+'/2-b.txt'],/row-level security/);
await rejects('manager cannot flip confidential',`update public.documents set confidential=true where id='${d.id}'`,[],/Only the Owner/);
await ok('history records who did what',async()=>{const r=(await db.query(`select action from public.document_events where document_id='${d.id}' order by at, id`)).rows.map(x=>x.action);const want=['Created','Moved to in review','Moved to approved','Added version 2 (approval withdrawn)'];for(const w of want)if(!r.includes(w))throw new Error('missing '+w+' in '+r.join('|'))});
await ok('draft with one version can be deleted; others cannot',async()=>{
 const x=(await db.query("insert into public.documents(title,category) values ('Temp','Other') returning id")).rows[0].id;await db.query(`insert into public.document_versions(document_id,body_text) values ('${x}','t')`);
 const r=await db.query(`delete from public.documents where id='${x}'`);if(r.affectedRows!==1)throw new Error('not deleted');
 const r2=await db.query(`delete from public.documents where id='${d.id}'`);if(r2.affectedRows!==0)throw new Error('multi-version draft deleted')});
await ok('archive then cannot edit; restore works',async()=>{await db.query(`update public.documents set status='Archived' where id='${d.id}'`);let err=null;try{await db.query(`update public.documents set title='x' where id='${d.id}'`)}catch(e){err=e}if(!err)throw new Error('edited archived');await db.query(`update public.documents set status='Draft' where id='${d.id}'`)});
console.log('\n'+pass+' passed, '+fail+' failed');process.exit(fail?1:0);
})().catch(e=>{console.error('HARNESS ERROR',e.message);process.exit(2)});
