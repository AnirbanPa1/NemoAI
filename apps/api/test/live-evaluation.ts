import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {formatMoney} from '@nemo/contracts';
import {answerQuestion,voiceSetup} from '../src/ai/assistant.ts';
import {createGroq} from '../src/ai/groq.ts';
import {summarize} from '../src/finance.ts';
import {extractRows} from '../src/statements.ts';
import {demoProfile,statementLines} from './fixtures.ts';

if(!process.env.GROQ_API_KEY||process.env.GROQ_DATA_CONTROLS_CONFIRMED!=='true') throw new Error('Set the server’s Groq key and confirm its data controls.');
const context={owner:'synthetic-assessment'};
const recorded=extractRows(statementLines.flat().join('\n'));
const november=extractRows('2026-11-01 Monthly salary +52000.00\n2026-11-04 Rent -14000.00\n2026-11-08 Spotify subscription -299.00');
const latest=extractRows('2026-12-12 Groceries -750.00');
const history:{question:string;answer:string}[]=[];
let captured:unknown;
let metered={requests:0,input:0,output:0};
const provider=createGroq({
  reserve:async()=>{metered.requests++;return new Date().toISOString();},
  record:async(_model,_day,usage)=>{metered.input+=usage.input;metered.output+=usage.output;},
});
const ai={
  ...provider,
  callTool:async (...args:Parameters<typeof provider.callTool>)=>{const result=await provider.callTool(...args);captured=result;return result;},
};
const cases=[
  ['How much money do I have left this month?',['₹32,101']],
  ['Where am I spending most of my money?',['Housing','₹14,000']],
  ['How much should I save from my paycheck?',[]],
  ['Can I afford to spend more this month?',[]],
  ['How much am I spending on subscriptions?',['₹299']],
  ['How can I reduce my monthly expenses?',[]],
  ['What are my biggest financial commitments?',['₹4,500']],
  ['Am I spending more than I earn?',['₹54,000','₹21,899']],
  ['What about last month?',['₹52,000','₹14,299']],
  ['How much would I have left after spending ₹2,000?',['₹30,101']],
  ['What if I increased my savings goal?',[]],
  ['Has that changed since I added my latest expense?',['₹31,351']],
  ['I am starting over with no recorded income, expenses, or budget. Can you tell me what I have left?',[]],
] as const;
if(process.argv[2]){
  try{
    const result=await voiceSetup(ai,await readFile(process.argv[2]),'synthetic-setup.wav','audio/wav',context);
    console.log(JSON.stringify({kind:'voice',result,metered}));
  }catch(error){console.log(JSON.stringify({kind:'voice',error:error instanceof Error?error.message:String(error)}));}
}
for(const [index,[question,expected]] of (process.env.NEMO_VOICE_ONLY==='true'?[]:cases).entries()){
  if(index>0) await delay(16_000);
  captured=undefined;metered={requests:0,input:0,output:0};
  let financials:unknown;
  let answer:string|undefined;
  try{
    const streamed:string[]=[];
    answer=await answerQuestion(ai,{...context,signal:AbortSignal.timeout(100_000)},question,
      index===12?[]:history,'2026-12',async period=>{
        const {recent:_recent,...facts}=summarize(index===12?{...demoProfile,income:[],expenses:{},commitments:[],savings:undefined,debt:undefined}:demoProfile,
          {transactions:index===12?[]:[...recorded,...november,...(index===11?latest:[])],incomes:[],budgets:[],goals:[],contributions:[]},period);
        financials={period,income:formatMoney(facts.actualIncome,facts.currency),expenses:formatMoney(facts.actualExpenses,facts.currency),
          remaining:formatMoney(facts.actualRemaining,facts.currency),subscriptions:formatMoney(facts.subscriptions,facts.currency),
          largestCategory:facts.breakdown[0],commitments:facts.commitments};
        return {...facts,commitments:facts.commitments.map(({amount,includedInExpenses})=>({label:'Education payment',amount,includedInExpenses})),intentions:['Build savings'],challenges:[]};
      },text=>streamed.push(text));
    if(streamed.join('')!==answer) throw new Error('Stream differed from final answer.');
    if(index!==12) history.push({question,answer});
    console.log(JSON.stringify({index:index+1,question,expected,matched:expected.every(value=>answer?.includes(value)),tool:captured,financials,answer,metered}));
  }catch(error){
    console.log(JSON.stringify({index:index+1,question,expected,tool:captured,financials,error:error instanceof Error?error.message:String(error),metered}));
  }
}
