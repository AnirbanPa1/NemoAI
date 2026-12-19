import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { PDFParse } from 'pdf-parse';
import { preferences, profile, reviewedRows, statementRow, transaction, type StatementRow } from '@nemo/contracts';
import type { z } from 'zod';
import { accounts, files, records, type Db } from './db.ts';
import { ServiceError } from './errors.ts';
import { recognizePages } from './statement-ocr.ts';
import { suggestCategories } from './ai/statement-categories.ts';
import type { AIService } from './ai/types.ts';
import type { Profile } from '@nemo/contracts';

type Statement = {name:string; hash:string; currency?:Profile['currency']; status:'queued'|'extracting'|'categorizing'|'ready'|'confirmed'|'failed'; rows?:StatementRow[]; pages?:number; scannedPages?:number[]; unreadablePages?:number[]; error?:string; imported?:number};
function scoped(owner:string, id:string) {
  return and(eq(records.owner,owner),eq(records.id,id),eq(records.kind,'statement'));
}
export function fingerprint(item: z.infer<typeof transaction>) {
  return [item.date,item.type,item.amount,item.description.trim().replace(/\s+/g,' ').toLowerCase()].join('|');
}
function categoryFor(description: string) {
  if (/rent|housing/i.test(description)) return 'Housing';
  if (/grocery|grocer|supermarket/i.test(description)) return 'Groceries';
  if (/uber|metro|fuel|train/i.test(description)) return 'Transportation';
  if (/electric|internet|water bill/i.test(description)) return 'Utilities and bills';
  if (/netflix|spotify|subscription/i.test(description)) return 'Subscriptions';
  if (/pharmacy|clinic/i.test(description)) return 'Healthcare';
  if (/cinema|museum/i.test(description)) return 'Entertainment';
  if (/shop|retail/i.test(description)) return 'Shopping';
  return 'Other';
}
const symbols={ '₹':'INR', '$':'USD', '£':'GBP', '€':'EUR' } as const;
const abbreviatedMonths=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
export function extractRows(text: string,currency?:Profile['currency']) {
  const rows: StatementRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}-[a-z]{3}-\d{4})\s+(.+?)\s+([-+−]?)\s*(₹|\$|£|€)?\s*((?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})\.\d{2})(?:\s+(CR|DR))?$/i);
    if (!match) continue;
    const [,rawDate,description,sign,symbol,amount,marker] = match;
    if(currency&&symbol&&symbols[symbol as keyof typeof symbols]!==currency) throw new ServiceError(400,'The statement currency differs from your financial profile.');
    let date=rawDate!;
    if(/^[0-9]{1,2}-[a-z]/i.test(date)){
      const [day,mon,year]=date.toLowerCase().split('-');
      const month=abbreviatedMonths.indexOf(mon??'')+1;
      date=`${year}-${String(month).padStart(2,'0')}-${day?.padStart(2,'0')}`;
    }
    const [whole, cents] = amount!.replace(/,/g,'').split('.');
    const ambiguous = (!sign&&!marker)||(sign==='+'&&marker?.toUpperCase()==='DR')||((sign==='-'||sign==='−')&&marker?.toUpperCase()==='CR');
    const type = /transfer/i.test(description!) ? 'transfer' : /refund/i.test(description!) ? 'refund' :
      marker?.toUpperCase() === 'CR' || sign === '+' ? 'income' : 'expense';
    const parsed = statementRow.safeParse({id:randomUUID(),date,description,amount:Number(whole)*100+Number(cents),
      type,category:type === 'income' ? 'Income' : categoryFor(description!),ambiguous,included:!ambiguous});
    if (parsed.success) rows.push(parsed.data);
  }
  return reviewedRows.parse(rows);
}
export async function enqueue(db:Db, owner:string, name:string, buffer:Buffer) {
  if (buffer.subarray(0,5).toString() !== '%PDF-') throw new ServiceError(400,'Choose a valid PDF statement.');
  const hash=createHash('sha256').update(buffer).digest('hex');
  return db.transaction(async tx => {
    const [account]=await tx.select({profile:accounts.profile}).from(accounts).where(eq(accounts.id,owner)).for('update');
    if(!account) throw new ServiceError(404,'Account not found.');
    const data:Statement={name:name.slice(0,120),hash,status:'queued',currency:profile.parse(account.profile).currency};
    const id = randomUUID();
    const inserted = await tx.insert(records).values({id,owner,kind:'statement',data}).onConflictDoNothing().returning({id:records.id});
    if (!inserted.length) throw new ServiceError(409,'This file was already uploaded.');
    await tx.insert(files).values({id,content:buffer});
    return {id,...data};
  });
}
export async function processNext(db:Db, ai?:AIService) {
  const job = await db.transaction(async tx => {
    const [row] = await tx.select().from(records).where(and(eq(records.kind,'statement'),sql`(${records.data}->>'status' = 'queued' or (${records.data}->>'status' in ('extracting','categorizing') and (${records.data}->>'startedAt')::timestamptz < now() - interval '10 minutes'))`)).limit(1).for('update',{skipLocked:true});
    if (!row) return;
    const data = {...(row.data as Statement),status:'extracting',startedAt:new Date().toISOString()};
    await tx.update(records).set({data}).where(eq(records.id,row.id));
    return {...row,data};
  });
  if (!job) return;
  const [file] = await db.select().from(files).where(eq(files.id,job.id));
  if (!file) return;
  const parser = new PDFParse({data:new Uint8Array(file.content),maxImageSize:4_000_000});
  let pageCount:number|undefined;
  try {
    const {total}=await parser.getInfo();
    if (total > 30) throw new ServiceError(400,'This statement exceeds the 30-page limit.');
    pageCount=total;
    const result = await parser.getText();
    const pages = result.pages.map(page=>({page:page.num,rows:extractRows(page.text,job.data.currency),length:page.text.trim().length}));
    const scannedPages = pages.filter(page=>page.rows.length===0 && page.length<100).map(page=>page.page);
    const scanned = await recognizePages(parser,scannedPages).catch(error=>{
      if (pages.some(page=>page.rows.length>0)) return new Map<number,string>();
      throw error;
    });
    for (const page of pages) {
      const recognized = scanned.get(page.page);
      if (recognized) page.rows = extractRows(recognized,job.data.currency).map(row=>({...row,included:false}));
    }
    const rows = reviewedRows.parse(pages.flatMap(page=>page.rows));
    const unreadablePages = scannedPages.filter(page=>!pages.find(entry=>entry.page===page)?.rows.length);
    if (!rows.length) throw new ServiceError(400,'No supported transaction rows were found. Try a clearer PDF with a date and one signed amount per row.');
    const metadata = {...job.data,pages:result.total,scannedPages,unreadablePages};
    await db.update(records).set({data:{...metadata,status:'categorizing'}}).where(eq(records.id,job.id));
    if (ai) {
      const [account] = await db.select({preferences:accounts.preferences}).from(accounts).where(eq(accounts.id,job.owner));
      if (account && preferences.parse(account.preferences).ai) {
        // Suggestions are optional. A provider outage must not prevent review of extracted rows.
        await suggestCategories(ai,rows,{owner:job.owner,signal:AbortSignal.timeout(15_000)}).catch(()=>{});
      }
    }
    await db.update(records).set({data:{...metadata,status:'ready',rows:reviewedRows.parse(rows)}}).where(eq(records.id,job.id));
  } catch (error) {
    await db.update(records).set({data:{...job.data,status:'failed',pages:pageCount,
      error:error instanceof ServiceError ? error.message : 'This PDF could not be read. It may be damaged or password-protected.'}}).where(eq(records.id,job.id));
  } finally { await parser.destroy(); }
}
export async function confirm(db:Db,owner:string,id:string,input:StatementRow[]) {
  return db.transaction(async tx => {
    await tx.select({id:accounts.id}).from(accounts).where(eq(accounts.id,owner)).for('update');
    const [row] = await tx.select().from(records).where(scoped(owner,id));
    if (!row) throw new ServiceError(404,'Statement not found.');
    const data = row.data as Statement;
    if (data.status === 'confirmed') return {imported:data.imported ?? 0};
    if (data.status !== 'ready') throw new ServiceError(409,'This statement is still processing or failed.');
    const expected = new Set(data.rows?.map(item => item.id));
    if (input.length !== expected.size || !input.every(item => expected.delete(item.id))) throw new ServiceError(400,'Review each extracted row before confirming.');
    if (input.some(item=>item.included&&item.ambiguous)) throw new ServiceError(400,'Correct the direction on ambiguous transactions before including them.');
    const candidates = input.filter(item => item.included).map(({id:_id,ambiguous:_ambiguous,included:_included,...item}) => transaction.parse(item));
    const existing = candidates.length ? await tx.select({data:records.data}).from(records)
      .where(and(eq(records.owner,owner),eq(records.kind,'transaction'),sql`${records.data}->>'date' in (${sql.join([...new Set(candidates.map(item=>item.date))].map(item=>sql`${item}`),sql`, `)})`)) : [];
    const counts = new Map<string,number>();
    for (const item of existing) {
      const key = fingerprint(transaction.parse(item.data));
      counts.set(key,(counts.get(key) ?? 0)+1);
    }
    const fresh = candidates.filter(item => {
      const key = fingerprint(item);
      const prior = counts.get(key) ?? 0;
      if (prior === 0) return true;
      counts.set(key,prior-1);
      return false;
    });
    if (fresh.length) await tx.insert(records).values(fresh.map(item=>({id:randomUUID(),owner,kind:'transaction',data:item,source:'statement'})));
    await tx.update(records).set({data:{...data,status:'confirmed',rows:input,imported:fresh.length}}).where(scoped(owner,id));
    return {imported:fresh.length,duplicates:candidates.length-fresh.length};
  });
}
export async function preview(db:Db,owner:string,id:string,page:number) {
  const [file] = await db.select({content:files.content}).from(files).innerJoin(records,eq(records.id,files.id)).where(scoped(owner,id));
  if (!file) throw new ServiceError(404,'Statement not found.');
  const parser = new PDFParse({data:new Uint8Array(file.content),maxImageSize:4_000_000});
  try {
    const image = (await parser.getScreenshot({partial:[page],desiredWidth:650,imageDataUrl:false,imageBuffer:true})).pages[0];
    if (!image) throw new ServiceError(404,'Page not found.');
    return Buffer.from(image.data);
  } finally { await parser.destroy(); }
}
