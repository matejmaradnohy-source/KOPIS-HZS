const http=require('http'),fs=require('fs'),crypto=require('crypto'),{DatabaseSync}=require('node:sqlite');
const E=process.env,PORT=E.PORT||3000,BASE=E.BASE_URL||`http://localhost:${PORT}`,DEV=E.DEV_LOGIN==='1'&&/localhost/.test(BASE);
const db=new DatabaseSync(E.DB||'kopis.db');
db.exec(`create table if not exists v(id text primary key,typ,auto,stanice,status int default 7,incident int);
create table if not exists i(id integer primary key,cas,typ,adresa,popis,oznamovatel,telefon,open int default 1);
create table if not exists log(id integer primary key,cas,kdo,incident int,text);`);
for(const l of fs.readFileSync('technika.csv','utf8').trim().split(/\r?\n/).slice(1)){const c=l.split(',');db.prepare('insert or ignore into v(id,typ,auto,stanice) values(?,?,?,?)').run(...c.slice(0,4))}
try{db.exec("alter table i add column podtyp text default ''")}catch{}
const sessions=new Map(),states=new Set(),clients=new Set(),ST={1:'VÝJEZD',2:'NA MÍSTĚ',3:'LOKALIZACE',4:'LIKVIDACE',5:'ODJEZD Z MÍSTA',6:'PŘÍJEZD NA ZÁKLADNU',7:'POHOTOVOST'};
const q=(s,...a)=>db.prepare(s).all(...a),run=(s,...a)=>db.prepare(s).run(...a),now=()=>new Date().toISOString();
const log=(kdo,inc,text)=>run('insert into log(cas,kdo,incident,text) values(?,?,?,?)',now(),kdo,inc,text);
const push=()=>clients.forEach(c=>c.write('data: x\n\n'));
const send=(r,code,d)=>{r.writeHead(code,{'content-type':'application/json'});r.end(JSON.stringify(d))};
function login(res,name,write){const t=crypto.randomUUID();sessions.set(t,{name,write,exp:Date.now()+36e5});res.writeHead(302,{location:'/','set-cookie':`s=${t};HttpOnly;SameSite=Lax;Path=/${BASE.startsWith('https')?';Secure':''}`});res.end()}
function body(req){return new Promise((ok,no)=>{let b='';req.on('data',d=>{b+=d;if(b.length>1e4)req.destroy()});req.on('end',()=>{try{ok(JSON.parse(b||'{}'))}catch(e){no(e)}})})}
function status(who,id,s){const v=q('select * from v where id=?',id)[0];if(!v||!ST[s])throw Error('Neznámé vozidlo nebo stav');
 if(s!=7&&!v.incident)throw Error('Vozidlo není přiřazeno k události');
 run('update v set status=?,incident=? where id=?',s,s==7?null:v.incident,id);log(who,v.incident,`Status ${s} — ${ST[s]} (${id})`)}
function action(who,a,d){const s=x=>String(x??'').slice(0,500);
 const open=id=>{if(!q('select 1 from i where id=? and open=1',id)[0])throw Error('Událost není otevřená')};
 if(a==='new'){if(!s(d.typ)||!s(d.adresa))throw Error('Vyplňte typ a adresu');const r=run('insert into i(cas,typ,adresa,popis,oznamovatel,telefon) values(?,?,?,?,?,?)',now(),s(d.typ),s(d.adresa),s(d.popis),s(d.oznamovatel),s(d.telefon));run('update i set podtyp=? where id=?',s(d.podtyp),r.lastInsertRowid);log(who,Number(r.lastInsertRowid),'Zahájeno zpracování události')}
 else if(a==='edit'){open(d.incident);if(!s(d.typ)||!s(d.adresa))throw Error('Vyplňte typ a adresu');run('update i set typ=?,podtyp=?,adresa=?,popis=?,oznamovatel=?,telefon=? where id=?',s(d.typ),s(d.podtyp),s(d.adresa),s(d.popis),s(d.oznamovatel),s(d.telefon),d.incident);log(who,d.incident,'Událost upravena')}
 else if(a==='dispatch'){open(d.incident);const v=q('select * from v where id=?',s(d.vehicle))[0];if(!v||v.incident)throw Error('Vozidlo není volné');run('update v set incident=?,status=1 where id=?',d.incident,v.id);log(who,d.incident,`Vystaven příkaz k výjezdu: ${v.typ}, ${v.id}`)}
 else if(a==='status')status(who,s(d.vehicle),d.status);
 else if(a==='msg'){open(d.incident);if(s(d.text))log(who,d.incident,s(d.text))}
 else if(a==='close'){open(d.incident);for(const v of q('select id from v where incident=?',d.incident))status(who,v.id,7);run('update i set open=0 where id=?',d.incident);log(who,d.incident,'Událost uzavřena')}
 else throw Error('Neznámá akce')}
http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,BASE),p=u.pathname,tok=/(?:^|; )s=([\w-]+)/.exec(req.headers.cookie||'')?.[1];
 let me=sessions.get(tok);if(me&&me.exp<Date.now())me=null;
 if(p==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(fs.readFileSync('public/index.html'))}
 if(p==='/tablet'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(fs.readFileSync('public/tablet.html'))}
 if(p==='/dev'&&DEV)return login(res,'TEST',true);
 if(p==='/login'){const st=crypto.randomUUID();states.add(st);res.writeHead(302,{location:'https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:E.DISCORD_CLIENT_ID,redirect_uri:BASE+'/callback',response_type:'code',scope:'identify guilds.members.read',state:st}),'set-cookie':`st=${st};HttpOnly;SameSite=Lax;Path=/`});return res.end()}
 if(p==='/callback'){const st=u.searchParams.get('state');if(!states.delete(st)||!(req.headers.cookie||'').includes('st='+st))return send(res,403,{error:'Neplatné přihlášení'});
  const t=await(await fetch('https://discord.com/api/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:E.DISCORD_CLIENT_ID,client_secret:E.DISCORD_CLIENT_SECRET,grant_type:'authorization_code',code:u.searchParams.get('code'),redirect_uri:BASE+'/callback'})})).json();
  const m=await(await fetch(`https://discord.com/api/users/@me/guilds/${E.DISCORD_GUILD_ID}/member`,{headers:{authorization:'Bearer '+t.access_token}})).json();
  const has=r=>!!r&&m.roles?.includes(r),write=has(E.ROLE_OPERATOR);if(!write&&!has(E.ROLE_READER))return send(res,403,{error:'Nemáte potřebnou roli'});
  return login(res,m.nick||m.user.global_name||m.user.username,write)}
 // rozhraní pro GINA / tablety
 if(p.startsWith('/api/gina/')){if(!E.GINA_TOKEN||req.headers.authorization!=='Bearer '+E.GINA_TOKEN)return send(res,401,{error:'Neplatný token'});
  if(req.method==='POST'){const d=await body(req);status('GINA',String(d.vehicle),d.status);push()}
  return send(res,200,{incidents:q('select id,cas,typ,podtyp,adresa,popis from i where open=1'),vehicles:q('select id,status,incident from v')})}
 if(!me)return send(res,401,{error:'Nepřihlášen'});
 if(p==='/api/types')return send(res,200,JSON.parse(fs.readFileSync('typy.json','utf8')));
 if(p==='/api/events'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});res.write(':\n\n');clients.add(res);return req.on('close',()=>clients.delete(res))}
 if(p==='/api/state')return send(res,200,{me,vehicles:q('select * from v order by id'),incidents:q('select * from i order by id desc'),log:q('select * from log order by id desc limit 500')});
 if(req.method==='POST'&&p.startsWith('/api/do/')){if(!me.write||req.headers['x-kopis']!=='1')return send(res,403,{error:'Jen pro operátora'});action(me.name,p.slice(8),await body(req));push();return send(res,200,{ok:1})}
 send(res,404,{error:'Nenalezeno'})
}catch(e){send(res,400,{error:e.message})}}).listen(PORT,()=>console.log('KOPIS běží na '+BASE));
