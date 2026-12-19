import { z } from 'zod';
import { categories, type StatementRow } from '@nemo/contracts';
import type { AIService, RequestContext } from './types.ts';

// Only these generic words can leave the statement workflow.
const hints = ['parking','toll','bus','taxi','rail','gas','mobile','telephone','broadband',
  'insurance','dental','optical','hospital','physio','clothing','restaurant','cafe','dining',
  'concert','theatre','gaming','streaming','membership','mortgage','produce','market','fuel',
  'council tax','property tax','electricity','heating'] as const;
const patterns = hints.map(word=>[word,new RegExp(`\\b${word}\\b`,'i')] as const);
const output = z.strictObject({items:z.array(z.strictObject({
  index:z.number().int().min(0).max(31),category:z.enum(categories),
})).max(32)});

export async function suggestCategories(ai:AIService, rows:StatementRow[], context:RequestContext) {
  const groups = new Map<string,StatementRow[]>();
  for (const row of rows) {
    if (row.category!=='Other' || !['expense','refund'].includes(row.type)) continue;
    const signalWords = patterns.filter(([,pattern])=>pattern.test(row.description)).map(([word])=>word).join(', ');
    if (!signalWords) continue;
    const existing = groups.get(signalWords);
    if (existing) existing.push(row);
    else if (groups.size < 32) groups.set(signalWords,[row]);
  }
  if (!groups.size) return;
  const signals = [...groups.entries()];
  const classified = await ai.extract([
    {role:'system',content:'Suggest a spending category for each indexed list of generic keywords. Use Other if uncertain. Preserve indexes.'},
    {role:'user',content:JSON.stringify(signals.map(([keywords],index)=>({index,keywords})))},
  ],'statement_categories',output,context);
  const unique = new Set<number>();
  for (const item of output.parse(classified).items) {
    if (unique.has(item.index) || !signals[item.index]) return; // Ignore misaligned model batches.
    unique.add(item.index);
  }
  for (const {index,category} of classified.items) for (const row of signals[index]![1]) row.category=category;
}
