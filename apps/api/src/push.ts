import {and,eq,inArray,lt,sql} from 'drizzle-orm';
import {preferences,id,month} from '@nemo/contracts';
import {z} from 'zod';
import {accounts,notificationDeliveries as queue,notificationDevices as devices,records,type Db} from './db.ts';

export const expoToken=z.string().regex(/^(?:Expo|Exponent)PushToken\[[\w-]{10,180}\]$/);
const endpoint='https://exp.host/--/api/v2/push/';
const messageResult=z.object({status:z.enum(['ok','error']),id:z.string().optional(),details:z.object({error:z.string().optional()}).optional()});
const eventPayload=z.object({budgetId:id,month,threshold:z.enum(['approaching','reached','exceeded'])});

async function expo(path:string,body:unknown){
  const token=process.env.EXPO_PUSH_ACCESS_TOKEN;
  const response=await fetch(endpoint+path,{method:'POST',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json','Accept':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  if(!response.ok) throw new Error('Push service request failed');
  return response.json();
}

export async function deliverNotifications(db:Db){
  if(process.env.EXPO_PUSH_ENABLED!=='true') return;
  const rows=await db.select({event:queue.event,device:queue.device,status:queue.status,ticket:queue.ticket,attempts:queue.attempts,
    token:devices.token,owner:devices.owner,prefs:accounts.preferences,data:records.data,createdAt:records.createdAt})
    .from(queue).innerJoin(devices,eq(devices.id,queue.device)).innerJoin(records,eq(records.id,queue.event))
    .innerJoin(accounts,eq(accounts.id,devices.owner))
    .where(and(inArray(queue.status,['queued','accepted']),lt(queue.nextCheck,new Date()),eq(devices.owner,records.owner))).limit(6);
  for(const row of rows){
    const where=and(eq(queue.event,row.event),eq(queue.device,row.device));
    const payload=eventPayload.safeParse(row.data);
    if(!payload.success||!preferences.parse(row.prefs).spending||Date.now()-row.createdAt.getTime()>86_400_000){
      await db.update(queue).set({status:'expired'}).where(where);
      continue;
    }
    const retry=new Date(Date.now()+30_000*2**row.attempts);
    // Lease this item before requesting delivery so a concurrent worker will skip it.
    const claim=await db.update(queue).set({nextCheck:retry,attempts:sql`${queue.attempts}+1`})
      .where(and(where,lt(queue.nextCheck,new Date()),eq(queue.status,row.status))).returning({event:queue.event});
    if(!claim.length) continue;
    try{
      if(row.status==='queued'){
        const title=payload.data.threshold==='exceeded'?'You’ve passed a spending limit':payload.data.threshold==='reached'?'You’ve reached a spending limit':'You’re approaching a spending limit';
        const response=await expo('send',[{to:row.token,title,body:'Open Nemo to review your budget.',channelId:'nemo-money',ttl:3600,
          data:{kind:'budgetAlert',owner:row.owner,month:payload.data.month,budget:payload.data.budgetId}}]);
        const ticket=messageResult.parse(response.data?.[0]);
        if(ticket.details?.error==='DeviceNotRegistered') await db.delete(devices).where(eq(devices.id,row.device));
        else if(ticket.status==='ok'&&ticket.id) await db.update(queue).set({status:'accepted',attempts:0,ticket:ticket.id,nextCheck:new Date(Date.now()+900_000)}).where(where);
        else if(ticket.details?.error!=='MessageRateExceeded'||row.attempts>=2) await db.update(queue).set({status:'failed'}).where(where);
      }else if(row.ticket){
        const response=await expo('getReceipts',{ids:[row.ticket]});
        const receipt=messageResult.safeParse(response.data?.[row.ticket]);
        if(receipt.success&&receipt.data.details?.error==='DeviceNotRegistered') await db.delete(devices).where(eq(devices.id,row.device));
        else if(receipt.success||row.attempts>=4) await db.update(queue).set({status:receipt.success&&receipt.data.status==='ok'?'delivered':'failed'}).where(where);
        else await db.update(queue).set({nextCheck:new Date(Date.now()+900_000)}).where(where);
      }
    }catch{
      // Retrying an ambiguous network failure can duplicate a push, so only retry a definite rate-limit ticket.
      await db.update(queue).set({status:'failed'}).where(where);
    }
  }
}
