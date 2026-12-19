import { connect } from './db.ts';
import { required } from './errors.ts';
import { buildServer, verifySupabase } from './server.ts';
import { processNext } from './statements.ts';
import { createGroq } from './ai/groq.ts';
import { createMeter, pruneUsage } from './ai/meter.ts';

const {db,close} = connect(required('DATABASE_URL'));
const ai = createGroq(createMeter(db));
const app = await buildServer(db,verifySupabase,true,ai);
const prune = () => pruneUsage(db).catch(()=>app.log.warn('AI usage cleanup failed'));
void prune();
const usageTimer = setInterval(()=>void prune(),12*60*60*1000);
let working:Promise<void> | undefined;
const timer = setInterval(() => {
  if (working) return;
  working = processNext(db,ai).catch(() => app.log.error('Statement worker failed')).finally(() => {working=undefined;});
}, 1500);
app.addHook('onClose',async () => {clearInterval(timer);clearInterval(usageTimer);await working;await close();});
for (const signal of ['SIGTERM','SIGINT'] as const) process.once(signal,() => void app.close());
await app.listen({host:'0.0.0.0',port:Number(process.env.PORT ?? 3000)});
