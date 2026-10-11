import { createServer } from 'node:http';
import { createHmac, createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { validateNewPassword } from '../../src/lib/admin/password-policy.ts';
import { createTestDatabase, asRole } from './database.mjs';
import { commerceHttp } from './commerce-http.mjs';

// Test-only Auth/PostgREST HTTP simulator. It is NOT a Supabase service.
// Authorization and data reads still execute the production migrations' real RLS.
export async function startProviderFixture({port=0}={}) {
  const db = await createTestDatabase();
  const signingKey = randomBytes(32);
  const users = new Map();
  for (const name of ['admin','customer']) {
    const user = (await db.query('insert into auth.users(id) values(gen_random_uuid()) returning id')).rows[0];
    const session = (await db.query('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1) returning id',[user.id])).rows[0];
    const record = { id:user.id,session_id:session.id,email:`${name}@fixture.invalid`,password:'fixture-password-only',is_anonymous:false,aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString() };
    users.set(name,record);
    if (name==='admin') await db.query('insert into zaya_private.admin_memberships(user_id) values($1)',[user.id]);
  }
  let base;
  let queryQueue=Promise.resolve();
  function serialize(action) {
    const next=queryQueue.then(action);
    queryQueue=next.catch(()=>{});
    return next;
  }
  const diagnostics=[];
  const handleCommerce=commerceHttp(db,serialize,diagnostics);
  function verify(token) {
    try {
      const [header,body,signature] = token.split('.');
      const expected = createHmac('sha256',signingKey).update(`${header}.${body}`).digest();
      const actual = Buffer.from(signature,'base64url');
      if (expected.length!==actual.length || !timingSafeEqual(actual,expected)) return null;
      const claims = JSON.parse(Buffer.from(body,'base64url').toString());
      if (claims.exp<=Math.floor(Date.now()/1000)) return null;
      return claims;
    } catch { return null; }
  }
  const hits = [];
  const recoveries = [];
  const refreshTokens = new Map();
  let passwordUpdates = 0;
  function publicUser(user) { return {id:user.id,email:user.email,is_anonymous:user.is_anonymous,aud:user.aud,role:user.role,app_metadata:user.app_metadata,user_metadata:user.user_metadata,created_at:user.created_at}; }
  async function issueSession(user,method='password',expired=false) {
    const session=(await serialize(()=>db.query('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1) returning id',[user.id]))).rows[0];
    const timestamp=Math.floor(Date.now()/1000);
    const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
    const header=encode({alg:'HS256',typ:'JWT'});
    const body=encode({sub:user.id,session_id:session.id,aud:'authenticated',role:'authenticated',iss:`${base}/auth/v1`,iat:timestamp,exp:timestamp+(expired?-60:3600),amr:[{method,timestamp}]});
    const token=`${header}.${body}.${createHmac('sha256',signingKey).update(`${header}.${body}`).digest('base64url')}`;
    const refresh=randomBytes(32).toString('base64url'); refreshTokens.set(refresh,{user,method,sessionId:session.id});
    user.session_id=session.id;
    return {access_token:token,refresh_token:refresh,token_type:'bearer',expires_in:expired?-60:3600,user:publicUser(user)};
  }
  const server = createServer(async (request,response)=>{
    const url = new URL(request.url,base);
    hits.push({method:request.method,path:url.pathname});
    response.setHeader('Content-Type','application/json');
    response.setHeader('Cache-Control','no-store');
    const send = (status,body)=>{response.statusCode=status; response.end(JSON.stringify(body));};
    const claims = verify(request.headers.authorization?.replace(/^Bearer /,'' ) ?? '');
    try {
      if(await handleCommerce(request,response,url,claims)) return;
      if (url.pathname==='/auth/v1/.well-known/jwks.json') return send(200,{keys:[]});
      if (url.pathname==='/auth/v1/recover' && request.method==='POST') {
        let raw=''; for await(const chunk of request) raw+=chunk;
        const body=JSON.parse(raw);
        const user=[...users.values()].find(u=>u.email===body.email);
        if(user) recoveries.push({code:randomBytes(32).toString('hex'),challenge:body.code_challenge,method:body.code_challenge_method,redirectTo:url.searchParams.get('redirect_to'),user,used:false,expired:false});
        return send(200,{});
      }
      if (url.pathname==='/auth/v1/token' && request.method==='POST') {
        let body=''; for await(const chunk of request) body+=chunk;
        const input=JSON.parse(body);
        if(url.searchParams.get('grant_type')==='pkce') {
          const recovery=recoveries.find(r=>r.code===input.auth_code);
          if(!recovery || recovery.used || recovery.expired || recovery.method!=='s256' || createHash('sha256').update(input.code_verifier||'').digest('base64url')!==recovery.challenge) return send(400,{code:'otp_expired',msg:'Invalid or expired recovery'});
          recovery.used=true;
          return send(200,await issueSession(recovery.user,'recovery'));
        }
        if(url.searchParams.get('grant_type')==='refresh_token') {
          const entry=refreshTokens.get(input.refresh_token);
          if(!entry || !(await serialize(()=>db.query('select 1 from auth.sessions where id=$1',[entry.sessionId]))).rows.length) return send(400,{code:'refresh_token_not_found',msg:'Invalid session'});
          refreshTokens.delete(input.refresh_token);
          return send(200,await issueSession(entry.user,entry.method));
        }
        const user = [...users.values()].find(u=>u.email===input.email && u.password===input.password);
        if (!user) return send(400,{code:'invalid_credentials',msg:'Invalid login credentials'});
        return send(200,await issueSession(user));
      }
      if (!claims) return send(401,{code:'bad_jwt',message:'Invalid session'});
      const user=[...users.values()].find(u=>u.id===claims.sub);
      if (!user || !(await serialize(()=>db.query('select 1 from auth.sessions where id=$1 and user_id=$2',[claims.session_id,claims.sub]))).rows.length) return send(401,{code:'session_not_found',message:'Session not found'});
      if (url.pathname==='/auth/v1/user') {
        if(request.method==='PUT') {
          let raw=''; for await(const chunk of request) raw+=chunk;
          const input=JSON.parse(raw);
          if(validateNewPassword(input.password,input.password)) return send(422,{code:'weak_password',msg:'Weak password'});
          user.password=input.password; passwordUpdates++;
        }
        return send(200,publicUser(user));
      }
      if (url.pathname==='/auth/v1/logout') {
        await serialize(()=>db.query('delete from auth.sessions where id=$1',[claims.session_id]));
        return send(200,{});
      }
      const queries = {
        '/rest/v1/rpc/current_admin_access': 'select public.current_admin_access() as allowed',
        '/rest/v1/booking_settings': 'select deposit_percentage,balance_due_days,cancellation_days,nonpayment_refund_percentage_of_deposit,nonpayment_retention_percentage_of_deposit,customer_self_cancellation_enabled,business_timezone from public.booking_settings where singleton',
        '/rest/v1/categories': 'select id,name,is_active from public.categories order by sort_order',
        '/rest/v1/products': 'select id,name,price_cents,is_active,deleted_at from public.products order by sort_order',
      };
      const sql=queries[url.pathname];
      if (!sql) return send(404,{message:'Fixture endpoint not implemented'});
      const result=await serialize(()=>asRole(db,'authenticated',claims,async()=>await db.query(sql)));
      if (url.pathname.endsWith('/current_admin_access')) return send(200,result.rows[0].allowed);
      if (url.pathname.endsWith('/booking_settings')) return send(200,result.rows[0]);
      return send(200,result.rows);
    } catch { send(500,{message:'Fixture query failed'}); }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  base=`http://127.0.0.1:${server.address().port}`;
  return { db,users,base,hits,recoveries,diagnostics,get passwordUpdates(){return passwordUpdates;},issueRecovery:(name,options={})=>issueSession(users.get(name),options.method||'recovery',options.expired||false),async close(){await new Promise(resolve=>server.close(resolve));await db.close();} };
}
