import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { categories, challenges, goal as goalSchema, id, intentions, label, money, month, positive, preferences, profile, recordSchemas, reviewedRows, type Kind, type RecordOf } from '@nemo/contracts';
import { z } from 'zod';
import { accounts, aiUsage, notificationDevices, records, turns, type Db } from './db.ts';
import { currentMonth, offsetMonth, purchaseImpact, summarize } from './finance.ts';
import { required, ServiceError } from './errors.ts';
import { answerQuestion, voiceSetup } from './ai/assistant.ts';
import { createGroq } from './ai/groq.ts';
import { createMeter } from './ai/meter.ts';
import type { AIService } from './ai/types.ts';
import { confirm, enqueue, preview, reviewHints, retryStatement } from './statements.ts';
import {evaluateBudgetAlerts,lockAccount} from './budget-alerts.ts';
import {expoToken} from './push.ts';

export type Verify = (token:string) => Promise<string>;
export const verifySupabase: Verify = async token => {
  const response = await fetch(required('SUPABASE_URL')+'/auth/v1/user',{
    headers:{apikey:required('SUPABASE_ANON_KEY'),authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new ServiceError(401,'Please sign in again.');
  return z.object({id}).parse(await response.json()).id;
};
const paramId = z.object({id});
const decodeRecord = <K extends Kind>(kind:K,row:typeof records.$inferSelect) =>
  ({...recordSchemas[kind].parse(row.data),id:row.id,source:row.source==='statement'?'statement':'manual'}) as unknown as RecordOf<K>;
const owned = (owner:string,kind:string,key?:string) =>
  and(eq(records.owner,owner),eq(records.kind,kind),key ? eq(records.id,key) : undefined);
const exposed = (row:typeof records.$inferSelect) => ({...(row.data as object),id:row.id});
const commitmentLabels=[
  [/\b(?:mortgage|home loan)\b/i,'Home loan'],[/\b(?:car|auto|vehicle)\b/i,'Vehicle payment'],
  [/\b(?:education|student|tuition)\b/i,'Education payment'],[/\b(?:credit card|card repayment)\b/i,'Credit card repayment'],
  [/\b(?:rent|housing)\b/i,'Housing payment'],[/\b(?:insurance|premium)\b/i,'Insurance payment'],
] as const;

export async function buildServer(db:Db,verify:Verify = verifySupabase, logger = true, ai:AIService = createGroq(createMeter(db))) {
  const app = Fastify({logger,bodyLimit:1024*1024});
  await app.register(cors,{origin:process.env.WEB_ORIGIN?.split(',') ?? false});
  await app.register(rateLimit,{max:240,timeWindow:'1 minute'});
  await app.register(multipart,{limits:{files:1,fileSize:10*1024*1024}});
  app.setErrorHandler((error,request,reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({error:error.issues[0]?.message ?? 'Invalid request.'});
    if (error instanceof ServiceError) {
      if (error.retryAfter !== undefined) reply.header('Retry-After',String(error.retryAfter));
      return reply.code(error.statusCode).send({error:error.message});
    }
    const code = (error as {statusCode?:number}).statusCode;
    if (code && code < 500) return reply.code(code).send({error:error instanceof Error ? error.message : 'Invalid request.'});
    if ((error as {cause?:{code?:string}}).cause?.code === '23505') return reply.code(409).send({error:'A record already exists for this period and category.'});
    request.log.error({errorType:error instanceof Error ? error.name : typeof error},'Request failed');
    return reply.code(500).send({error:'Something went wrong. Please try again.'});
  });
  app.get('/health', async (_request,reply) => {
    await db.execute(sql`select 1`);
    if(process.env.RENDER_GIT_COMMIT) reply.header('X-Nemo-Revision',process.env.RENDER_GIT_COMMIT);
    return {ok:true};
  });
  await app.register(async api => {
    api.decorateRequest('owner','');
    api.addHook('preHandler',async request => {
      const token = request.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) throw new ServiceError(401,'Sign in to continue.');
      request.owner = id.parse(await verify(token));
      await db.insert(accounts).values({id:request.owner}).onConflictDoNothing();
    });
    async function account(owner:string) {
      const [row] = await db.select().from(accounts).where(eq(accounts.id,owner));
      if (!row) throw new ServiceError(404,'Account not found.');
      return {profile:profile.parse(row.profile),preferences:preferences.parse(row.preferences)};
    }
    async function snapshot(owner:string, period:string) {
      async function list<K extends Kind>(kind:K) {
        const periodFilter = kind === 'transaction'
          ? sql`${records.data}->>'date' >= ${offsetMonth(period,-1)+'-01'} and ${records.data}->>'date' < ${offsetMonth(period,1)+'-01'}` : undefined;
        const rows = await db.select().from(records).where(and(owned(owner,kind),periodFilter));
        return rows.map(row => decodeRecord(kind,row));
      }
      const [state, transactions, incomes, budgets, goals, contributions] = await Promise.all([
        account(owner), list('transaction'),list('income'),list('budget'),list('goal'),list('contribution')
      ]);
      return summarize(state.profile,{transactions,incomes,budgets,goals,contributions},period);
    }
    api.get('/account',request => account(request.owner));
    const updateProfile=(owner:string,update:(prior:z.infer<typeof profile>)=>z.infer<typeof profile>)=>
      db.transaction(async tx => {
        const [previous] = await tx.select({profile:accounts.profile}).from(accounts).where(eq(accounts.id,owner)).for('update');
        const prior = profile.parse(previous?.profile ?? {});
        const next=update(prior);
        if (prior.complete && !next.complete) throw new ServiceError(409,'Financial setup has already been completed.');
        if (prior.currency !== next.currency) {
          const [entry] = await tx.select({id:records.id}).from(records).where(and(eq(records.owner,owner),sql`${records.kind} in ('transaction','income','budget','goal','statement')`)).limit(1);
          const priorAmounts=prior.income.some(item=>item.amount!==undefined)||Object.keys(prior.expenses).length||prior.savings!==undefined||prior.debt!==undefined||prior.commitments.some(item=>item.amount!==undefined);
          if (entry || (prior.complete && priorAmounts)) {
            throw new ServiceError(409,'Currency cannot change after financial amounts have been saved.');
          }
        }
        await tx.update(accounts).set({profile:next}).where(eq(accounts.id,owner));
        return next;
      });
    api.put('/profile',request=>updateProfile(request.owner,()=>profile.parse(request.body)));
    api.patch('/profile/currency',request=>{
      const {currency}=z.object({currency:z.enum(['INR','USD','GBP','EUR'])}).parse(request.body);
      return updateProfile(request.owner,prior=>({...prior,currency}));
    });
    api.put('/preferences',async request => {
      const next = preferences.parse(request.body);
      await db.update(accounts).set({preferences:next}).where(eq(accounts.id,request.owner));
      return next;
    });
    api.delete('/account',async request => {
      const key = required('SUPABASE_SERVICE_ROLE_KEY');
      const response = await fetch(required('SUPABASE_URL')+'/auth/v1/admin/users/'+request.owner,{
        method:'DELETE',headers:{apikey:key,authorization:'Bearer '+key},signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new ServiceError(502,'The authentication provider could not delete your account.');
      await db.transaction(async tx=>{
        await tx.delete(aiUsage).where(eq(aiUsage.scope,'account:'+request.owner));
        await tx.delete(accounts).where(eq(accounts.id,request.owner));
      });
      return {ok:true};
    });
    api.get('/summary',request => snapshot(request.owner,z.object({month:month.default(currentMonth())}).parse(request.query).month));
    api.get('/budget-alerts',async request=>{
      if(!(await account(request.owner)).preferences.spending) return [];
      const result=await db.select().from(records).where(and(owned(request.owner,'budget_alert'),
        sql`${records.data}->>'month' = ${currentMonth()} and ${records.data}->>'visible' = 'true'`))
        .orderBy(desc(records.createdAt)).limit(30);
      return result.map(exposed);
    });
    api.put('/notification-devices',{config:{rateLimit:{max:8,timeWindow:'1 minute'}}},async request=>{
      if(process.env.EXPO_PUSH_ENABLED!=='true') throw new ServiceError(503,'Remote notifications are unavailable. Device reminders still work.');
      const {token,previous}=z.object({token:expoToken,previous:id.optional()}).parse(request.body);
      return db.transaction(async tx=>{
        await lockAccount(tx,request.owner);
        if(previous) await tx.delete(notificationDevices).where(and(eq(notificationDevices.id,previous),
          eq(notificationDevices.owner,request.owner),sql`${notificationDevices.token} <> ${token}`));
        const [same]=await tx.select().from(notificationDevices).where(eq(notificationDevices.token,token));
        if(same?.owner===request.owner) return {id:same.id};
        const own=await tx.select({id:notificationDevices.id}).from(notificationDevices).where(eq(notificationDevices.owner,request.owner)).limit(8);
        if(own.length>=8) throw new ServiceError(409,'This account has reached its notification device limit.');
        if(same) await tx.delete(notificationDevices).where(eq(notificationDevices.id,same.id));
        const newId=randomUUID();
        await tx.insert(notificationDevices).values({id:newId,owner:request.owner,token});
        return {id:newId};
      });
    });
    api.delete('/notification-devices/:id',async request=>{
      await db.delete(notificationDevices).where(and(eq(notificationDevices.owner,request.owner),eq(notificationDevices.id,paramId.parse(request.params).id)));
      return {ok:true};
    });
    api.post('/purchase-impact',async request => {
      const input=z.object({month:month.default(currentMonth()),amount:positive,category:label.optional(),plannedSavings:money.default(0)}).parse(request.body);
      return purchaseImpact(await snapshot(request.owner,input.month),input.amount,input.category,input.plannedSavings);
    });
    for (const kind of Object.keys(recordSchemas) as Kind[]) {
      const schema = recordSchemas[kind];
      api.get('/records/'+kind,async request => {
        const {page,query,period,category,type} = z.object({page:z.coerce.number().int().min(0).max(10000).default(0),query:z.string().max(100).optional(),
          period:month.optional(),category:z.string().max(100).optional(),type:z.enum(['income','expense','refund','transfer']).optional()}).parse(request.query);
        const conditions = [owned(request.owner,kind)];
        if (kind === 'transaction') {
          if (period) conditions.push(sql`left(${records.data}->>'date',7) = ${period}`);
          if (category) conditions.push(sql`${records.data}->>'category' = ${category}`);
          if (type) conditions.push(sql`${records.data}->>'type' = ${type}`);
          if (query) conditions.push(ilike(sql`${records.data}->>'description'`,'%'+query.replace(/[\\%_]/g,'\\$&')+'%'));
        }
        const rows = await db.select().from(records).where(and(...conditions))
          .orderBy(desc(sql`${records.data}->>'date'`),desc(records.createdAt),desc(records.id)).limit(31).offset(page*30);
        return {items:rows.slice(0,30).map(row => decodeRecord(kind,row)),next:rows.length>30 ? page+1 : null};
      });
      api.post('/records/'+kind,async (request,reply) => {
        const data = schema.parse(request.body);
        const row = await db.transaction(async tx => {
          let goalCompleted=false;
          if(kind==='transaction'||kind==='budget') await lockAccount(tx,request.owner);
          if (kind === 'contribution' && 'goalId' in data) {
            const [goal] = await tx.select({data:records.data}).from(records).where(owned(request.owner,'goal',data.goalId)).for('update');
            if (!goal) throw new ServiceError(404,'Savings goal not found.');
            const limits=goalSchema.parse(goal.data);
            const [total]=await tx.select({saved:sql<number>`coalesce(sum((${records.data}->>'amount')::bigint),0)`.mapWith(Number)})
              .from(records).where(and(owned(request.owner,'contribution'),sql`${records.data}->>'goalId' = ${data.goalId}`));
            const saved=limits.initial+(total?.saved??0);
            goalCompleted=saved<limits.target&&saved+data.amount>=limits.target;
          }
          const [created] = await tx.insert(records).values({id:randomUUID(),owner:request.owner,kind,data}).returning();
          if(kind==='budget'&&'month' in data) await evaluateBudgetAlerts(tx,request.owner,[data.month]);
          if(kind==='transaction'&&'date' in data) await evaluateBudgetAlerts(tx,request.owner,[data.date.slice(0,7)]);
          return {...exposed(created!),...(kind==='contribution'?{goalCompleted}:{})};
        });
        return reply.code(201).send(row);
      });
      if (kind !== 'contribution') api.put('/records/'+kind+'/:id',async request => {
        const data = schema.parse(request.body);
        const scope=owned(request.owner,kind,paramId.parse(request.params).id);
        return db.transaction(async tx=>{
          if(kind==='transaction'||kind==='budget') await lockAccount(tx,request.owner);
          const [before]=await tx.select({data:records.data}).from(records).where(scope);
          const [row]=await tx.update(records).set({data}).where(scope).returning();
          if(!row) throw new ServiceError(404,'Record not found.');
          if(kind==='budget'&&'month' in data) await evaluateBudgetAlerts(tx,request.owner,[data.month]);
          if(kind==='transaction'&&'date' in data) {
            const prior=z.object({date:z.string()}).parse(before?.data);
            await evaluateBudgetAlerts(tx,request.owner,[prior.date.slice(0,7),data.date.slice(0,7)]);
          }
          return exposed(row);
        });
      });
      api.delete('/records/'+kind+'/:id',async request => {
        const key = paramId.parse(request.params).id;
        await db.transaction(async tx => {
          if(kind==='transaction'||kind==='budget') await lockAccount(tx,request.owner);
          const [row] = await tx.delete(records).where(owned(request.owner,kind,key)).returning({data:records.data});
          if (!row) throw new ServiceError(404,'Record not found.');
          if (kind === 'goal') await tx.delete(records).where(and(owned(request.owner,'contribution'),sql`${records.data}->>'goalId' = ${key}`));
          if (kind === 'budget') await tx.delete(records).where(and(owned(request.owner,'budget_alert'),sql`${records.data}->>'budgetId' = ${key}`));
          if (kind === 'transaction') await evaluateBudgetAlerts(tx,request.owner,[z.object({date:z.string()}).parse(row.data).date.slice(0,7)]);
        });
        return {ok:true};
      });
    }
    api.post('/voice',{config:{rateLimit:{max:8,timeWindow:'1 minute'}}},async (request,reply) => {
      const controller = new AbortController();
      reply.raw.once('close',()=>controller.abort());
      if (!(await account(request.owner)).preferences.ai) throw new ServiceError(403,'Enable AI data sharing in Profile first.');
      const file = await request.file();
      if (!file || !/^(audio\/|video\/mp4)/.test(file.mimetype)) throw new ServiceError(400,'An audio recording is required.');
      const extension = file.filename.toLowerCase().match(/\.(m4a|mp4|mp3|wav|ogg|webm|flac|mpeg|mpga)$/)?.[1];
      if (!extension) throw new ServiceError(400,'Choose a supported audio recording.');
      return voiceSetup(ai,await file.toBuffer(),'recording.'+extension,file.mimetype,{owner:request.owner,signal:controller.signal});
    });
    api.post('/statements',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async request => {
      const file = await request.file();
      if (!file || file.mimetype !== 'application/pdf') throw new ServiceError(400,'A PDF is required.');
      return enqueue(db,request.owner,file.filename,await file.toBuffer());
    });
    api.get('/statements',async request => (await db.select().from(records).where(owned(request.owner,'statement')).orderBy(desc(records.createdAt)).limit(50)).map(exposed));
    api.get('/statements/:id/preview',async (request,reply) => {
      const page = z.object({page:z.coerce.number().int().min(1).max(30).default(1)}).parse(request.query).page;
      return reply.type('image/png').header('Cache-Control','private, no-store').send(await preview(db,request.owner,paramId.parse(request.params).id,page));
    });
    api.post('/statements/:id/confirm',request => confirm(db,request.owner,paramId.parse(request.params).id,reviewedRows.parse(request.body)));
    api.get('/statements/:id/review-hints',request=>reviewHints(db,request.owner,paramId.parse(request.params).id));
    api.post('/statements/:id/retry',request => retryStatement(db,request.owner,paramId.parse(request.params).id));
    api.delete('/statements/:id',async request => {
      const [row] = await db.delete(records).where(owned(request.owner,'statement',paramId.parse(request.params).id)).returning({id:records.id});
      if (!row) throw new ServiceError(404,'Statement not found.');
      return {ok:true};
    });
    api.get('/conversations',async request => (await db.select().from(records).where(owned(request.owner,'conversation')).orderBy(desc(records.createdAt)).limit(100)).map(exposed));
    async function conversation(owner:string,key:string) {
      const [thread] = await db.select().from(records).where(owned(owner,'conversation',key));
      if (!thread) throw new ServiceError(404,'Conversation not found.');
      return thread;
    }
    api.get('/conversations/:id',async request => {
      const key = paramId.parse(request.params).id;
      await conversation(request.owner,key);
      return (await db.select().from(turns).where(eq(turns.conversation,key)).orderBy(desc(turns.createdAt)).limit(100)).reverse();
    });
    api.delete('/conversations/:id',async request => {
      const [row] = await db.delete(records).where(owned(request.owner,'conversation',paramId.parse(request.params).id)).returning({id:records.id});
      if (!row) throw new ServiceError(404,'Conversation not found.');
      return {ok:true};
    });
    api.post('/chat',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async (request,reply) => {
      const controller = new AbortController();
      reply.raw.once('close',()=>controller.abort());
      const {conversationId,message,period} = z.object({conversationId:id.optional(),message:z.string().trim().min(1).max(2000),period:month.default(currentMonth())}).parse(request.body);
      const state = await account(request.owner);
      if (!state.preferences.ai) throw new ServiceError(403,'Enable AI data sharing in Profile first.');
      const key = conversationId ?? randomUUID();
      if (conversationId) await conversation(request.owner,key);
      const previous = conversationId ? (await db.select().from(turns).where(eq(turns.conversation,key)).orderBy(desc(turns.createdAt)).limit(6)).reverse() : [];
      const run=async (delta?:(value:string)=>void)=>{
        const answer = await answerQuestion(ai,{owner:request.owner,signal:controller.signal},message,previous,period,async requested => {
          const {recent:_recent,breakdown,discretionary,budgets,goals,commitments,incomeSources,...facts} = await snapshot(request.owner,requested);
          const categoryIds = new Map<string,string>();
          const safeCategory = (name:string) => {
            if (categories.some(category=>category===name)) return name;
            if (!categoryIds.has(name)) categoryIds.set(name,`Custom category ${categoryIds.size+1}`);
            return categoryIds.get(name)!;
          };
          return {...facts,
            breakdown:breakdown.slice(0,15).map(({category,amount})=>({category:safeCategory(category),amount})),
            discretionary:discretionary.slice(0,5).map(({category,amount})=>({category:safeCategory(category),amount})),
            budgets:budgets.slice(0,15).map(({category,amount,spent,remaining})=>({category:category===null?null:safeCategory(category),amount,spent,remaining})),
            goals:goals.slice(0,8).map(({target,saved,remaining})=>({target,saved,remaining})),
            commitments:commitments.sort((a,b)=>(b.amount??0)-(a.amount??0)).slice(0,8).map(({name,amount,includedInExpenses},index)=>({
              label:commitmentLabels.find(([pattern])=>pattern.test(name))?.[1]??`Monthly commitment ${index+1}`,amount,includedInExpenses
            })),
            incomeSources:incomeSources.slice(0,12).map(({amount,frequency})=>({amount,frequency})),
            intentions:state.profile.intentions.filter(item=>intentions.includes(item)),
            challenges:state.profile.challenges.filter(item=>challenges.includes(item))};
        },delta);
        controller.signal.throwIfAborted();
        const turn = await db.transaction(async tx => {
          controller.signal.throwIfAborted();
          if (!conversationId) await tx.insert(records).values({id:key,owner:request.owner,kind:'conversation',data:{title:message.slice(0,80)}});
          const [saved] = await tx.insert(turns).values({id:randomUUID(),conversation:key,question:message,answer}).returning();
          controller.signal.throwIfAborted();
          return saved;
        });
        return {conversationId:key,turn};
      };
      if(!request.headers.accept?.includes('application/x-ndjson')) return run();
      const pipe=new PassThrough();
      const emit=(event:object)=>{if(!controller.signal.aborted) pipe.write(JSON.stringify(event)+'\n');};
      emit({type:'start'});
      void run(value=>emit({type:'delta',value})).then(
        result=>emit({type:'done',result}),
        error=>emit({type:'error',message:error instanceof ServiceError?error.message:'Nemo could not finish this response.',
          retryAfter:error instanceof ServiceError?error.retryAfter:undefined}),
      ).finally(()=>pipe.end());
      return reply.type('application/x-ndjson').header('Cache-Control','no-store').header('X-Accel-Buffering','no').send(pipe);
    });
  },{prefix:'/v1'});
  return app;
}
declare module 'fastify' { interface FastifyRequest { owner:string } }
