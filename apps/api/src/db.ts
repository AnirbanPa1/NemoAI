import { sql } from 'drizzle-orm';
import { bigint, customType, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

const binary = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
export const aiUsage = pgTable('ai_usage', {
  scope:text().notNull(),
  bucket:timestamp({withTimezone:true}).notNull(),
  requests:integer().notNull().default(0),
  inputTokens:bigint('input_tokens',{mode:'number'}).notNull().default(0),
  outputTokens:bigint('output_tokens',{mode:'number'}).notNull().default(0),
}, table => [primaryKey({columns:[table.scope,table.bucket]})]);
export const accounts = pgTable('accounts', {
  id: uuid().primaryKey(),
  profile: jsonb().notNull().default(sql`'{}'`),
  preferences: jsonb().notNull().default(sql`'{}'`),
});
export const records = pgTable('records', {
  id: uuid().primaryKey(),
  owner: uuid().notNull().references(() => accounts.id, { onDelete:'cascade' }),
  kind: text().notNull(),
  source: text().notNull().default('manual'),
  data: jsonb().notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
});
export const files = pgTable('statement_files', {
  id: uuid().primaryKey().references(() => records.id, {onDelete:'cascade'}),
  content: binary().notNull(),
});
export const turns = pgTable('turns', {
  id: uuid().primaryKey(),
  conversation: uuid().notNull().references(() => records.id, {onDelete:'cascade'}),
  question: text().notNull(), answer: text().notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
});
export function connect(url: string) {
  const client = postgres(url, { prepare:false });
  return { db:drizzle(client), close:() => client.end() };
}
export type Db = ReturnType<typeof connect>['db'];
