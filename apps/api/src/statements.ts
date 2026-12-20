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
import {evaluateBudgetAlerts} from './budget-alerts.ts';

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
const datePrefix=/^(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}[- /][a-z]{3,9}[- /]\d{4}|[a-z]{3,9} \d{1,2},? \d{4})(?:\s+|$)/i;
const amountToken=/^([-+−]?)\s*([₹$£€])?\s*((?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})\.\d{2})(?:\s*(CR|DR))?$/i;
const trailingAmount=/\s+([-+−]?\s*[₹$£€]?\s*[\d,]+\.\d{2}(?:\s*(?:CR|DR))?)$/i;
const columnSplit=/\t| {2,}/;
const collapsedDebitCredit=/^date (?:description|particulars|narration) (debit|credit|withdrawal|deposit) (debit|credit|withdrawal|deposit) balance$/i;
const threeListedAmounts=/^(.*?)\s+([-—–]|[-+−]?[₹$£€]?\s*[\d,]+\.\d{2})\s+([-—–]|[-+−]?[₹$£€]?\s*[\d,]+\.\d{2})\s+([-+−]?[₹$£€]?\s*[\d,]+\.\d{2})$/;
const normalDate=(value:string)=>{
  if(/^\d{4}-/.test(value)) return value;
  const parts=value.toLowerCase().split(/[- /,]+/);
  const [first,second,year]=parts;
  const american=/^[a-z]/.test(first??'');
  const rawMonth=american?first:second;
  const month=/^[a-z]/.test(rawMonth??'')?abbreviatedMonths.indexOf(rawMonth!.slice(0,3))+1:Number(rawMonth);
  return `${year}-${String(month).padStart(2,'0')}-${(american?second:first)?.padStart(2,'0')}`;
};
export function extractRows(text: string,currency?:Profile['currency']) {
  const rows: StatementRow[] = [];
  let columns:string[]|undefined;
  let rowWithoutAmount:{date:string;description:string}|undefined;
  for (const line of text.split(/\r?\n/)) {
    const raw=line.trim();
    let cells=raw.split(columnSplit).map(cell=>cell.trim());
    if(/^date\b/i.test(raw)&&/\bbalance\b|\bdebit\b|\bcredit\b/i.test(raw)){
      const joined=raw.toLowerCase().replace(/\s+/g,' ');
      const labels=(cells.length===1&&collapsedDebitCredit.test(joined)?joined.split(' '):cells).map(cell=>cell.toLowerCase());
      columns=labels;
      rowWithoutAmount=undefined;
      continue;
    }
    const dated=datePrefix.exec(raw);
    if(!dated&&!rowWithoutAmount) continue;
    const date=dated?normalDate(dated[1]!):rowWithoutAmount!.date;
    let description=dated?raw.slice(dated[0].length):raw;
    let inferred:'CR'|'DR'|undefined;
    let value='';
    if(dated&&cells.length===1&&columns?.length===5&&collapsedDebitCredit.test(columns.join(' '))){
      const listed=threeListedAmounts.exec(description);
      if(listed)cells=[dated[1]!,...listed.slice(1)];
    }
    if(columns&&columns.length>=3&&columns.length===cells.length&&dated){
      const debit=columns.findIndex(cell=>/debit|withdrawal/.test(cell));
      const credit=columns.findIndex(cell=>/credit|deposit/.test(cell));
      const balance=columns.findIndex(cell=>/balance/.test(cell));
      const amount=columns.findIndex(cell=>/amount/.test(cell));
      const expense=cells[debit]?.match(amountToken);
      const deposit=cells[credit]?.match(amountToken);
      const noAmount=(match:RegExpMatchArray|null|undefined)=>!match||Number(match[3]?.replaceAll(',',''))===0;
      const validDebit=noAmount(expense)&&(!cells[debit]||/^[-—–]$/.test(cells[debit])||!!expense);
      const validCredit=noAmount(deposit)&&(!cells[credit]||/^[-—–]$/.test(cells[credit])||!!deposit);
      if(debit>=0&&credit>=0){
        if(!validDebit&&validCredit&&expense){value=expense[0];inferred='DR';}
        else if(!validCredit&&validDebit&&deposit){value=deposit[0];inferred='CR';}
        else continue;
      }else if(amount>=0) value=cells[amount]??'';
      else if(balance>=0) continue;
      description=cells.slice(1).filter((_,i)=>![debit,credit,balance,amount].includes(i+1)).join(' ');
    }else{
      // When a column header exists, collapsed/misaligned values are unsafe to interpret.
      if(columns){rowWithoutAmount=undefined;continue;}
      const suffix=trailingAmount.exec(' '+description);
      if(!suffix){
        if(dated&&description) rowWithoutAmount={date,description};
        else rowWithoutAmount=undefined;
        continue;
      }
      description=(' '+description).slice(0,suffix.index).trim();
      // With no usable column header, two terminal amounts may be amount and balance.
      if(trailingAmount.test(description)){rowWithoutAmount=undefined;continue;}
      value=suffix[1]!;
      if(!dated) description=[rowWithoutAmount!.description,description].filter(Boolean).join(' ');
    }
    rowWithoutAmount=undefined;
    const match=amountToken.exec(value);
    if(!match||!description) continue;
    const [,sign,symbol,amount,explicitMarker] = match;
    const marker=explicitMarker?.toUpperCase()??inferred;
    if(currency&&symbol&&symbols[symbol as keyof typeof symbols]!==currency) throw new ServiceError(400,'The statement currency differs from your financial profile.');
    const [whole, cents] = amount!.replace(/,/g,'').split('.');
    const ambiguous = (!sign&&!marker)||!!(explicitMarker&&inferred&&marker!==inferred)||(sign==='+'&&marker==='DR')||((sign==='-'||sign==='−')&&marker==='CR');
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
  if (!file) {
    await db.update(records).set({data:{...job.data,status:'failed',error:'The original PDF is unavailable. Remove this import and choose the file again.'}}).where(scoped(job.owner,job.id));
    return;
  }
  const parser = new PDFParse({data:new Uint8Array(file.content),maxImageSize:4_000_000});
  let pageCount:number|undefined;
  try {
    const {total}=await parser.getInfo();
    if (total > 30) throw new ServiceError(400,'This statement exceeds the 30-page limit.');
    pageCount=total;
    const result = await parser.getText({cellSeparator:'\t'});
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
    const unreadablePages = pages.filter(page=>!page.rows.length).map(page=>page.page);
    if (!rows.length) throw new ServiceError(400,'No supported transaction rows were found. Choose a clearer PDF with signed amounts or labeled debit and credit columns, or enter the activity manually.');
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
export async function retryStatement(db:Db,owner:string,id:string){
  const [row]=await db.update(records)
    .set({data:sql`(${records.data} - 'error' - 'startedAt') || '{"status":"queued"}'::jsonb`})
    .where(and(scoped(owner,id),sql`${records.data}->>'status' = 'failed'`))
    .returning({id:records.id});
  if(!row) throw new ServiceError(409,'Only a failed statement can be retried.');
  return {id:row.id,status:'queued'};
}
async function ledgerMatches(db:Pick<Db,'select'>,owner:string,items:z.infer<typeof transaction>[]){
  if(!items.length) return new Map<string,number>();
  const dates=[...new Set(items.map(item=>item.date))];
  const existing=await db.select({data:records.data}).from(records).where(and(eq(records.owner,owner),eq(records.kind,'transaction'),
    sql`${records.data}->>'date' in (${sql.join(dates.map(date=>sql`${date}`),sql`, `)})`));
  const counts=new Map<string,number>();
  for(const item of existing){
    const key=fingerprint(transaction.parse(item.data));
    counts.set(key,(counts.get(key)??0)+1);
  }
  return counts;
}
export async function reviewHints(db:Db,owner:string,id:string){
  const [record]=await db.select({data:records.data}).from(records).where(scoped(owner,id));
  if(!record) throw new ServiceError(404,'Statement not found.');
  const rows=(record.data as Statement).rows??[];
  const counts=await ledgerMatches(db,owner,rows);
  return {potentialDuplicates:rows.filter(row=>counts.has(fingerprint(row))).map(row=>row.id)};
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
    const counts=await ledgerMatches(tx,owner,candidates);
    const fresh = candidates.filter(item => {
      const key = fingerprint(item);
      const prior = counts.get(key) ?? 0;
      if (prior === 0) return true;
      counts.set(key,prior-1);
      return false;
    });
    if (fresh.length) await tx.insert(records).values(fresh.map(item=>({id:randomUUID(),owner,kind:'transaction',data:item,source:'statement'})));
    await evaluateBudgetAlerts(tx,owner,fresh.map(item=>item.date.slice(0,7)));
    await tx.update(records).set({data:{...data,status:'confirmed',rows:input,imported:fresh.length,duplicates:candidates.length-fresh.length}}).where(scoped(owner,id));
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
