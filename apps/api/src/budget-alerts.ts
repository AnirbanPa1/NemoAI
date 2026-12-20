import {randomUUID} from 'node:crypto';
import {and,eq,sql} from 'drizzle-orm';
import {budget,preferences,transaction} from '@nemo/contracts';
import {accounts,notificationDeliveries,notificationDevices,records,type Db} from './db.ts';
import {currentMonth,spendingByCategory} from './finance.ts';

type Database=Pick<Db,'select'|'insert'>;

export async function lockAccount(db:Database,owner:string){
  await db.select({id:accounts.id}).from(accounts).where(eq(accounts.id,owner)).for('update');
}

export async function evaluateBudgetAlerts(db:Database,owner:string,periods:Iterable<string>){
  const changes=new Set(periods);
  if(!changes.size) return;
  const [account]=await db.select({preferences:accounts.preferences}).from(accounts).where(eq(accounts.id,owner));
  if(!account||!preferences.parse(account.preferences).spending) return;
  const scope=eq(records.owner,owner);
  // Budget alerts apply to an active month. Historical imports still update their summaries.
  const month=currentMonth();
  if(!changes.has(month)) return;
  const targets=await db.select({id:records.id,data:records.data}).from(records)
    .where(and(scope,eq(records.kind,'budget'),sql`${records.data}->>'month' = ${month}`));
  if(!targets.length) return;
  const entries=await db.select({data:records.data}).from(records)
    .where(and(scope,eq(records.kind,'transaction'),sql`${records.data}->>'date' >= ${month+'-01'} and left(${records.data}->>'date',7) = ${month}`));
  const totals=spendingByCategory(entries.map(entry=>transaction.parse(entry.data)));
  const whole=[...totals.values()].reduce((sum,amount)=>sum+amount,0);
  for(const target of targets){
    const {category,amount}=budget.parse(target.data);
    const spent=category?totals.get(category)??0:whole;
    const thresholds=(['approaching','reached','exceeded'] as const).filter(threshold=>
      threshold==='approaching'?spent*5>=amount*4:threshold==='reached'?spent>=amount:spent>amount);
    if(!thresholds.length) continue;
    const last=thresholds.at(-1);
    // Record lower thresholds too so a correction or jump cannot emit a weaker duplicate.
    const inserted=await db.insert(records).values(thresholds.map(threshold=>({owner,id:randomUUID(),kind:'budget_alert',
      data:{budgetId:target.id,month,category,threshold,visible:threshold===last}}))).onConflictDoNothing().returning();
    const event=inserted.find(row=>(row.data as {visible:boolean}).visible);
    if(event&&process.env.EXPO_PUSH_ENABLED==='true'){
      const devices=await db.select({id:notificationDevices.id}).from(notificationDevices).where(eq(notificationDevices.owner,owner)).limit(8);
      if(devices.length) await db.insert(notificationDeliveries).values(devices.map(device=>({event:event.id,device:device.id}))).onConflictDoNothing();
    }
  }
}
