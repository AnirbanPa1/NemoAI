import postgres from 'postgres';
import { readdir, readFile } from 'node:fs/promises';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const sql = postgres(process.env.DATABASE_URL,{prepare:false,max:1});
try {
  const directory = new URL('../migrations/', import.meta.url);
  const filenames=(await readdir(directory)).filter(name=>name.endsWith('.sql')).sort();
  const migrations=await Promise.all(filenames.map(name=>readFile(new URL(name,directory),'utf8')));
  await sql.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(64932170)`;
    for(const migration of migrations) await tx.unsafe(migration);
  });
} finally {
  await sql.end();
}
