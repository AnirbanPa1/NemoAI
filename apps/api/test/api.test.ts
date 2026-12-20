import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir,readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq,sql } from 'drizzle-orm';
import { aiUsage, connect, records, type Db } from '../src/db.ts';
import { buildServer } from '../src/server.ts';
import { processNext } from '../src/statements.ts';
import { ServiceError } from '../src/errors.ts';
import { createMeter } from '../src/ai/meter.ts';
import {currentMonth} from '../src/finance.ts';
import { balanceStatementLines,demoProfile,pdf,statementLines } from './fixtures.ts';

const first=randomUUID();
const second=randomUUID();
const headers={authorization:'Bearer first'};
const outside={authorization:'Bearer second'};

test('authenticated financial workflows and PostgreSQL statement lifecycle',async t=>{
  const directory=new URL('../migrations/',import.meta.url);
  const migration=(await Promise.all((await readdir(directory)).filter(name=>name.endsWith('.sql')).sort().map(name=>readFile(new URL(name,directory),'utf8')))).join('\n');
  const actual=process.env.NEMO_TEST_DATABASE_URL;
  const local=actual?undefined:new PGlite();
  const live=actual?connect(actual):undefined;
  const db=live?.db??(drizzle(local!) as unknown as Db);
  if(local){
    await local.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    await local.exec(migration);
    await local.exec('GRANT SELECT ON accounts, records, statement_files, turns, ai_usage, notification_devices, notification_deliveries TO anon, authenticated;');
    await local.exec(migration);
  }else await db.$client.unsafe(migration);
  const app=await buildServer(db,async token=>{
    if(token==='first') return first;
    if(token==='second') return second;
    throw new ServiceError(401,'Invalid token.');
  },false);
  t.after(async()=>{await app.close();await local?.close();await live?.close();});
  const send=(url:string,method:'POST'|'PUT'|'DELETE'|'GET'='GET',payload?:object,auth=headers)=>app.inject({url:'/v1'+url,method,payload,headers:auth});
  await t.test('rejects missing credentials and keeps independent accounts and drafts isolated',async()=>{
    assert.equal((await app.inject('/v1/account')).statusCode,401);
    assert.equal((await send('/account','GET',undefined,{authorization:'Bearer expired'})).statusCode,401);
    const draft={...demoProfile,complete:false,step:4};
    assert.equal((await send('/profile','PUT',draft)).statusCode,200);
    assert.equal((await send('/account')).json().profile.step,4);
    assert.equal((await send('/account','GET',undefined,outside)).json().profile.name,undefined);
    assert.equal((await send('/profile','PUT',{...draft,complete:true})).statusCode,200);
    assert.equal((await send('/profile','PUT',draft)).statusCode,409);
    assert.equal((await send('/preferences','PUT',{spending:true})).json().spending,true);
    assert.equal((await send('/account','GET',undefined,outside)).json().preferences.spending,false);
  });
  if(local) await t.test('revokes direct Supabase API table access even after grants were added',async()=>{
    for(const role of ['anon','authenticated']){
      await local.exec('SET ROLE '+role);
      try{
        for(const table of ['accounts','records','statement_files','turns','ai_usage','notification_devices','notification_deliveries'])
          await assert.rejects(local.query('SELECT * FROM '+table),{code:'42501'});
      }finally{await local.exec('RESET ROLE');}
    }
  });
  await t.test('income and expense CRUD use scoped records and recalculate summaries',async()=>{
    const source={name:'Retail',frequency:'monthly',amount:20_000};
    const created=await send('/records/income','POST',source);
    assert.equal(created.statusCode,201,created.body);
    const incomeId=created.json().id;
    assert.equal((await send('/records/income/'+incomeId,'PUT',{...source,amount:50_000})).json().amount,50_000);
    const entry={type:'expense',date:'2026-12-12',amount:12500,category:'Groceries',description:'Market'};
    const expense=await send('/records/transaction','POST',entry);
    assert.equal(expense.statusCode,201);
    const path='/records/transaction/'+expense.json().id;
    assert.equal((await send(path,'PUT',entry,outside)).statusCode,404);
    assert.equal((await send(path,'DELETE',undefined,outside)).statusCode,404);
    assert.equal((await send(path,'PUT',{...entry,amount:15_000})).statusCode,200);
    assert.equal((await send('/summary?month=2026-12')).json().actualExpenses,15_000);
    assert.equal((await send('/summary?month=2026-12')).json().estimateIncome,5_850_000);
    assert.equal((await send('/records/transaction?period=2026-11')).json().items.length,0);
    assert.equal((await send('/records/transaction?period=2026-12&query=Market')).json().items.length,1);
    assert.equal((await send(path,'DELETE')).statusCode,200);
    assert.equal((await send('/records/income/'+incomeId,'DELETE')).statusCode,200);
  });
  await t.test('budget uniqueness and goal contributions enforce ownership',async()=>{
    const budget={month:'2026-12',category:null,amount:1_500_000};
    const created=await send('/records/budget','POST',budget);
    assert.equal(created.statusCode,201,created.body);
    assert.equal((await send('/records/budget','POST',budget)).statusCode,409);
    const key=created.json().id;
    assert.equal((await send('/records/budget/'+key,'PUT',{...budget,amount:1_600_000})).statusCode,200);
    const goal=await send('/records/goal','POST',{name:'Rainy day',target:100_000,initial:20_000});
    assert.equal(goal.statusCode,201);
    const goalId=goal.json().id;
    const contribution={goalId,date:'2026-12-07',amount:30_000};
    assert.equal((await send('/records/contribution','POST',contribution,outside)).statusCode,404);
    assert.equal((await send('/records/contribution','POST',contribution)).statusCode,201);
    assert.equal((await send('/summary?month=2026-12')).json().goals[0].saved,50_000);
    assert.equal((await send('/records/contribution','POST',{...contribution,amount:50_000})).json().goalCompleted,true);
    assert.equal((await send('/records/contribution','POST',contribution)).json().goalCompleted,false);
    assert.equal((await send('/records/goal/'+goalId,'DELETE',undefined,outside)).statusCode,404);
    assert.equal((await send('/records/budget/'+key,'PUT',budget,outside)).statusCode,404);
    assert.equal((await send('/records/goal/'+goalId,'DELETE')).statusCode,200);
    assert.equal((await send('/records/contribution')).json().items.length,0);
    assert.equal((await send('/records/budget/'+key,'DELETE')).statusCode,200);
  });
  await t.test('spending alerts are produced once after mutations and scoped to the account',async()=>{
    const month=currentMonth();
    const target=await send('/records/budget','POST',{month,category:'Alert test',amount:10_000});
    assert.equal(target.statusCode,201,target.body);
    const entry={type:'expense',date:month+'-14',amount:8_000,category:'Alert test',description:'Synthetic entry'};
    const created=await send('/records/transaction','POST',entry);
    assert.equal(created.statusCode,201,created.body);
    const path='/records/transaction/'+created.json().id;
    assert.deepEqual((await send('/budget-alerts')).json().map((item:{threshold:string})=>item.threshold),['approaching']);
    assert.equal((await send(path,'PUT',{...entry,amount:10_000})).statusCode,200);
    assert.equal((await send(path,'PUT',{...entry,amount:11_000})).statusCode,200);
    assert.equal((await send(path,'PUT',{...entry,amount:1_000})).statusCode,200);
    assert.equal((await send(path,'PUT',{...entry,amount:11_000})).statusCode,200);
    assert.deepEqual(new Set((await send('/budget-alerts')).json().map((item:{threshold:string})=>item.threshold)),new Set(['approaching','reached','exceeded']));
    assert.deepEqual((await send('/budget-alerts','GET',undefined,outside)).json(),[]);
    await send(path,'DELETE');
    await send('/records/budget/'+target.json().id,'DELETE');
  });
  await t.test('authenticates actual PDF preview, extracts multiple pages and prevents duplicate imports',async()=>{
    const upload=(bytes:Buffer)=>{
      const boundary='test-pdf';
      const payload=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),bytes,Buffer.from(`\r\n--${boundary}--\r\n`)]);
      return app.inject({url:'/v1/statements',method:'POST',headers:{...headers,'content-type':`multipart/form-data; boundary=${boundary}`},payload});
    };
    assert.equal((await upload(Buffer.from('invalid'))).statusCode,400);
    const file=pdf(statementLines);
    const uploaded=await upload(file);
    assert.equal(uploaded.statusCode,200,uploaded.body);
    assert.equal(uploaded.json().status,'queued');
    assert.equal((await upload(file)).statusCode,409);
    const key=uploaded.json().id;
    const preview='/statements/'+key+'/preview?page=2';
    assert.equal((await send(preview,'GET',undefined,outside)).statusCode,404);
    assert.equal((await send('/records/transaction')).json().items.length,0);
    await processNext(db);
    const [pending]=(await send('/statements')).json();
    assert.equal(pending.pages,2,JSON.stringify(pending));
    assert.equal(pending.status,'ready',JSON.stringify(pending));
    assert.equal(pending.rows.length,11);
    assert.equal((await send(preview)).headers['content-type'],'image/png');
    const edited=pending.rows.map((row:{category:string})=>({...row,category:row.category==='Housing'?'Rent':row.category}));
    const path='/statements/'+key+'/confirm';
    assert.equal((await send(path,'POST',edited,outside)).statusCode,404);
    assert.equal((await send(path,'POST',edited)).json().imported,11);
    assert.equal((await send(path,'POST',edited)).json().imported,11);
    const overlapping=await upload(pdf([statementLines[1]!]));
    assert.equal(overlapping.statusCode,200);
    await processNext(db);
    const list=(await send('/statements')).json();
    const overlap=list.find((item:{id:string})=>item.id===overlapping.json().id);
    const overlapHints='/statements/'+overlap.id+'/review-hints';
    assert.equal((await send(overlapHints,'GET',undefined,outside)).statusCode,404);
    assert.equal((await send(overlapHints)).json().potentialDuplicates.length,5);
    const merged=await send('/statements/'+overlap.id+'/confirm','POST',overlap.rows);
    assert.deepEqual(merged.json(),{imported:0,duplicates:5});
    assert.equal((await send('/records/transaction')).json().items.length,11);
    assert.equal((await send('/records/transaction')).json().items[0].source,'statement');
    assert.equal((await send('/summary?month=2026-12')).json().actualRemaining,3_210_100);
    const unreadable=await upload(pdf([['No supported transaction records inside this document.']]));
    await processNext(db);
    assert.ok((await send('/statements')).json().some((item:{status:string})=>item.status==='failed'));
    const retry='/statements/'+unreadable.json().id+'/retry';
    assert.equal((await send(retry,'POST',{},outside)).statusCode,409);
    assert.equal((await send(retry,'POST',{})).json().status,'queued');
    await processNext(db);
    const columns=await upload(pdf([balanceStatementLines],true));
    assert.equal(columns.statusCode,200);
    await db.update(records).set({data:sql`${records.data} || '{"status":"extracting","startedAt":"2000-01-01T00:00:00Z"}'::jsonb`}).where(eq(records.id,columns.json().id));
    await processNext(db);
    const recovered=(await send('/statements')).json().find((item:{id:string})=>item.id===columns.json().id);
    assert.equal(recovered.status,'ready',JSON.stringify(recovered));
    assert.deepEqual(recovered.rows.map((row:{amount:number})=>row.amount),[12345600,123456]);
    const scan=await upload(await readFile(new URL('../../../fixtures/statement-scanned.pdf',import.meta.url)));
    assert.equal(scan.statusCode,200,scan.body);
    await processNext(db);
    const scanned=(await send('/statements')).json().find((item:{id:string})=>item.id===scan.json().id);
    assert.equal(scanned.status,'ready',JSON.stringify(scanned));
    assert.deepEqual(scanned.scannedPages,[1]);
    assert.deepEqual(scanned.rows.map((row:{type:string;amount:number;included:boolean})=>[row.type,row.amount,row.included]),[
      ['expense',1_400_000,false],['income',5_400_000,false],
    ]);
    assert.equal((await send('/records/transaction')).json().items.length,11);
  });
  await t.test('requires consent, persists streamed turns, supports follow-ups, and isolates history',async testContext=>{
    assert.equal((await send('/chat','POST',{message:'What did I spend?'})).statusCode,403);
    assert.equal((await send('/preferences','PUT',{ai:true})).statusCode,200);
    process.env.GROQ_API_KEY='synthetic-test-key';
    process.env.GROQ_DATA_CONTROLS_CONFIRMED='true';
    const model='synthetic-chat-'+first;
    process.env.GROQ_REASONING_MODEL=model;
    const requests:{messages:{role:string;content?:string}[];stream?:boolean;tools?:object}[]=[];
    testContext.mock.method(globalThis,'fetch',async (url:string,options:RequestInit)=>{
      assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
      const request=JSON.parse(String(options.body));
      requests.push(request);
      if(request.tools) return Response.json({choices:[{message:{tool_calls:[{id:'synthetic-call',type:'function',function:{
        name:'read_finances',arguments:'{"month":"2026-12","purchaseAmount":null}'
      }}]}}]});
      const context=JSON.parse(request.messages.at(-1).content);
      assert.equal(context.actualRemaining,'₹32,101');
      assert.equal('recent' in context,false);
      assert.equal(JSON.stringify(context).includes('Asha Rao'),false);
      const content='Recorded income minus net expenses is ₹32,101.';
      const usage={prompt_tokens:15,completion_tokens:5};
      if(request.stream) return new Response('data: '+JSON.stringify({choices:[{delta:{content}}]})+
        '\n\ndata: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
      return Response.json({choices:[{message:{content}}],usage});
    });
    const response=await app.inject({url:'/v1/chat',method:'POST',headers:{...headers,accept:'application/x-ndjson'},
      payload:{message:'What is left this month?',period:'2026-12'}});
    assert.equal(response.statusCode,200,response.body);
    const events=response.body.trim().split('\n').map(line=>JSON.parse(line));
    assert.deepEqual(events.map(event=>event.type),['start','delta','delta','done']);
    const conversation=events[3].result.conversationId;
    const followUp=await send('/chat','POST',{conversationId:conversation,message:'And what about subscriptions?',period:'2026-12'});
    assert.equal(followUp.statusCode,200,followUp.body);
    assert.equal(requests[2]?.messages[1]?.content,'What is left this month?');
    const [usage]=await db.select().from(aiUsage).where(eq(aiUsage.scope,'model:'+model)).orderBy(aiUsage.bucket);
    assert.equal(usage?.requests,4);
    assert.equal(usage?.inputTokens,30);
    assert.equal(usage?.outputTokens,10);
    assert.equal((await send('/conversations/'+conversation,'GET',undefined,outside)).statusCode,404);
    assert.equal((await send('/conversations/'+conversation)).json().length,2);
    assert.equal((await send('/conversations/'+conversation,'DELETE')).statusCode,200);
    assert.equal((await send('/conversations/'+conversation)).statusCode,404);
  });
  await t.test('reserves provider attempts atomically and returns a reset time at quota',async ()=>{
    process.env.AI_MODEL_REQUESTS_PER_MINUTE='1';
    try {
      const meter=createMeter(db);
      const model='synthetic-quota-'+first;
      const results=await Promise.allSettled([
        meter.reserve(model,{owner:first}),
        meter.reserve(model,{owner:second}),
      ]);
      assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
      const denied=results.find(result=>result.status==='rejected');
      assert.equal(denied?.reason.statusCode,429);
      assert.ok(denied?.reason.retryAfter>0);
    } finally {delete process.env.AI_MODEL_REQUESTS_PER_MINUTE;}
  });
});
