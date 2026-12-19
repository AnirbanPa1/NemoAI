import { z } from 'zod';

export const categories = ['Housing','Groceries','Transportation','Utilities and bills','Shopping','Entertainment','Subscriptions','Healthcare','Other'] as const;
export const frequencies = ['weekly','biweekly','twice-monthly','monthly','quarterly','annually','irregular'] as const;
export const date = z.iso.date();
export const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const money = z.number().int().min(0).max(100_000_000_000);
export const positive = money.min(1);
export const label = z.string().trim().min(1).max(100);
export const id = z.uuid();
export const income = z.object({ name: label, amount: money, frequency: z.enum(frequencies) }).strict();
export const commitment = z.object({ name: label, amount: money, includedInExpenses: z.boolean() }).strict();
export const profile = z.object({
  step: z.number().int().min(0).max(7).default(0),
  complete: z.boolean().default(false),
  name: label.optional(),
  age: z.number().int().positive().max(120).optional(),
  employment: z.enum(['Employed','Self-employed','Student','Unemployed','Retired','Other']).optional(),
  occupation: label.optional(),
  currency: z.enum(['INR','USD','GBP','EUR']).default('INR'),
  income: z.array(income.extend({amount:money.optional()})).max(30).default([]),
  expenses: z.record(label, money).default({}),
  customCategories: z.array(label).max(30).default([]),
  savings: money.optional(),
  debt: money.optional(),
  commitments: z.array(commitment.extend({amount:money.optional()})).max(30).default([]),
  intentions: z.array(label).max(20).default([]),
  challenges: z.array(label).max(20).default([]),
  voiceFields: z.array(z.string()).max(20).default([]),
}).strict().superRefine((value, ctx) => {
  if (value.complete && (!value.name || !value.age || !value.employment)) {
    ctx.addIssue({ code:'custom', message:'Name, age and employment are required to finish setup.' });
  }
});
export const transaction = z.object({
  type: z.enum(['income','expense','transfer','refund']), date, amount: positive,
  category: label, description: z.string().trim().min(1).max(200)
}).strict();
export const budget = z.object({ month, category: label.nullable(), amount: positive }).strict();
export const goal = z.object({ name:label, target:positive, initial:money.default(0), deadline:date.optional() }).strict();
export const contribution = z.object({ goalId:id, date, amount:positive }).strict();
export const preferences = z.object({
  budget: z.boolean().default(false), savings: z.boolean().default(false),
  spending: z.boolean().default(false), summary: z.boolean().default(false),
  ai: z.boolean().default(false),
}).strict();
export const recordSchemas = { income, transaction, budget, goal, contribution } as const;
export type Kind = keyof typeof recordSchemas;
export type Profile = z.infer<typeof profile>;
export type MoneyRecord<T> = T & { id: string };
export type RecordOf<K extends Kind> = MoneyRecord<z.infer<(typeof recordSchemas)[K]>> & { source?:'manual'|'statement' };
export type Preferences = z.infer<typeof preferences>;
export function formatMoney(value:number|null|undefined,currency:string){
  return value == null ? '—' : new Intl.NumberFormat(currency==='INR'?'en-IN':'en',{
    style:'currency',currency,minimumFractionDigits:value%100===0?0:2,maximumFractionDigits:2
  }).format(value/100);
}
export function parseAmount(raw:string){
  const clean=raw.trim();
  if(!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) throw new Error('Enter an amount with up to two decimal places.');
  const [integer,fraction='']=clean.split('.');
  return Number(integer)*100+Number(fraction.padEnd(2,'0'));
}
export const statementRow = transaction.extend({ id, ambiguous:z.boolean().default(false), included:z.boolean().default(true) });
export const reviewedRows = z.array(statementRow).max(2000);
export type StatementRow = z.infer<typeof statementRow>;
export const intentions = ['Build savings','Reduce unnecessary spending','Manage monthly expenses','Reduce debt','Save for a major purchase','Improve overall financial wellness'];
export const challenges = ['Difficulty saving money','Spending more than planned','Not knowing how to allocate a paycheck','Difficulty managing expenses','Not having a clear financial plan'];
