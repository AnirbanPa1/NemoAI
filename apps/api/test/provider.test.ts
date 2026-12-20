import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '@nemo/contracts';
import {answerQuestion,voiceSetup} from '../src/ai/assistant.ts';
import {createGroq} from '../src/ai/groq.ts';
import {suggestCategories} from '../src/ai/statement-categories.ts';
import type {Meter} from '../src/ai/types.ts';
import {extractRows} from '../src/statements.ts';
import {summarize} from '../src/finance.ts';

process.env.GROQ_API_KEY='synthetic-test-key';
process.env.GROQ_DATA_CONTROLS_CONFIRMED='true';
const context={owner:'synthetic-owner'};
const meter:Meter={reserve:async()=>new Date().toISOString(),record:async()=>{}};
const ai=createGroq(meter);
const {recent:_recent,...emptySummary}=summarize(profile.parse({currency:'INR'}),
  {transactions:[],incomes:[],budgets:[],goals:[],contributions:[]},'2026-12');
const emptyFacts={...emptySummary,intentions:[],challenges:[]};

const questions=[
  'How much money do I have left this month?',
  'Where am I spending most of my money?',
  'How much should I save from my paycheck?',
  'Can I afford to spend more this month?',
  'How much am I spending on subscriptions?',
  'How can I reduce my monthly expenses?',
  'What are my biggest financial commitments?',
  'Am I spending more than I earn?',
];
test('provider tools receive current scoped facts and preserve follow-up context',async t=>{
  const history:{question:string;answer:string}[]=[];
  let summaryCalls=0;
  const captured:Record<string,unknown>[]=[];
  t.mock.method(globalThis,'fetch',async (url:string, options:RequestInit)=>{
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    const request=JSON.parse(String(options.body));
    captured.push(request);
    if(request.tools){
      return Response.json({choices:[{message:{tool_calls:[{id:'test-call',type:'function',function:{
        name:'read_finances',arguments:JSON.stringify({month:'2026-12',purchaseAmount:request.messages.at(-1).content.includes('afford')?'500.25':null})
      }}]}}]});
    }
    return Response.json({choices:[{message:{content:'Synthetic response based on the test tool.'}}]});
  });
  for(const question of questions){
    const answer=await answerQuestion(ai,context,question,history.slice(-2),'2026-12',async month=>{
      assert.equal(month,'2026-12');
      summaryCalls++;
      return {...emptyFacts,actualIncome:5400000,actualExpenses:2189900,actualRemaining:3210100,subscriptions:29900,breakdown:[{category:'Housing',amount:1400000}]};
    });
    history.push({question,answer});
  }
  assert.equal(summaryCalls,8);
  const followUp=captured[2]?.messages as {role:string;content:string}[];
  assert.equal(followUp[1]?.content,questions[0]);
  const purchase=captured[7]?.messages as {role:string;content:string}[];
  const facts=JSON.parse(purchase.at(-1)!.content);
  assert.deepEqual(facts.purchase,{amount:'₹500.25',recordedAfter:'₹31,600.75',estimatedAfter:null});
  assert.equal(facts.actualIncome,'₹54,000');
  assert.equal(facts.actualExpenses,'₹21,899');
  assert.equal(facts.actualRemaining,'₹32,101');
  assert.deepEqual(facts.breakdown,[{category:'Housing',amount:'₹14,000'}]);
});

test('stream chunks follow validated financial lookup and combine into the persisted reply',async t=>{
  const totals:number[]=[];
  const measured=createGroq({...meter,record:async (_model,_day,usage)=>{totals.push(usage.input+usage.output);}});
  t.mock.method(globalThis,'fetch',async (_:string, options:RequestInit)=>{
    const request=JSON.parse(String(options.body));
    if(!request.stream) return Response.json({choices:[{message:{tool_calls:[{id:'tool',type:'function',function:{name:'read_finances',arguments:'{"month":"2026-12","purchaseAmount":null}'}}]}}]});
    assert.equal(JSON.parse(request.messages.at(-1).content).actualRemaining,null);
    const events=['There is ', 'no recorded remainder.'].map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n');
    return new Response(events.join('')+'data: {"choices":[],"x_groq":{"usage":{"prompt_tokens":10,"completion_tokens":2}}}\n\ndata: [DONE]\n\n');
  });
  const received:string[]=[];
  const output=await answerQuestion(measured,context,'What is left?',[],'2026-12',
    async()=>emptyFacts,value=>received.push(value));
  assert.deepEqual(received,[
    'There isn’t enough recorded income and expense data to calculate cash flow for December 2026.\n\n',
    'There is no recorded remainder.',
  ]);
  assert.equal(output,received.join(''));
  assert.deepEqual(totals,[12]);
});

test('voice extraction omits unknown facts and validates the shared setup contract',async t=>{
  t.mock.method(globalThis,'fetch',async (url:string, options:RequestInit)=>{
    if(url.endsWith('/transcriptions')){
      assert.equal((options.body as FormData).get('model'),'whisper-large-v3-turbo');
      return Response.json({text:'I am a student and I earn ten thousand. My email is demo@example.com.'});
    }
    const request=JSON.parse(String(options.body));
    assert.equal(request.model,'openai/gpt-oss-20b');
    assert.equal(request.response_format.json_schema.strict,true);
    assert.equal(request.messages[1].content.includes('demo@example.com'),false);
    return Response.json({choices:[{message:{content:JSON.stringify({
      name:'null',age:null,employment:'Student',occupation:null,currency:null,income:[],expenses:[{category:'grocery shopping',amount:'3000.25'}],savings:null,debt:null,
      commitments:[],intentions:[],challenges:[],questions:['How often are you paid?'],
    })}}]});
  });
  const voice=await voiceSetup(ai,Buffer.from('synthetic audio bytes'),'setup.m4a','audio/mp4',context);
  assert.deepEqual(voice.draft,{employment:'Student',expenses:{Groceries:300025}});
  assert.equal(voice.questions[0],'How often are you paid?');
});

test('renders valid fact references and withholds unsupported monetary claims during streaming',async()=>{
  const outgoing:string[]=[];
  const force={...ai,callTool:async()=>({id:'fact',name:'read_finances',arguments:'{"month":"2026-12","purchaseAmount":null}'}),
    stream:async (_messages:unknown,_context:unknown,emit:(text:string)=>void)=>{
      for(const chunk of ['Recorded cash flow: [[actual','Remaining]]. ','You have ₹9,','999 available. ','Budget [[budgets.77.remaining]].'])emit(chunk);
      return '';
    }};
  const result=await answerQuestion(force,context,'How much is left?',[],'2026-12',async()=>({...emptyFacts,actualRemaining:3210100}),text=>outgoing.push(text));
  assert.match(result,/₹32,101/);
  assert.doesNotMatch(outgoing.join(''),/9,999|budgets\.77/);
  assert.equal(result,outgoing.join(''));
});

test('honors provider retry-after and counts every bounded retry',async t=>{
  let attempts=0;
  let reserved=0;
  const provider=createGroq({...meter,reserve:async()=>{reserved++;return new Date().toISOString();}});
  t.mock.method(globalThis,'fetch',async ()=>{
    attempts++;
    return new Response(null,{status:429,headers:{'retry-after':attempts===1?'0':'30'}});
  });
  await assert.rejects(provider.generate([{role:'user',content:'test'}],context),{statusCode:429,retryAfter:30});
  assert.equal(attempts,2);
  assert.equal(reserved,2);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(provider.generate([{role:'user',content:'test'}],{...context,signal:controller.signal}),{name:'AbortError'});
  assert.equal(attempts,2);
});

test('cancels during retry backoff without starting another provider request',async t=>{
  const controller=new AbortController();
  let attempts=0;
  t.mock.method(globalThis,'fetch',async ()=>{
    attempts++;
    setImmediate(()=>controller.abort());
    return new Response(null,{status:429,headers:{'retry-after':'1'}});
  });
  await assert.rejects(ai.generate([{role:'user',content:'test'}],{...context,signal:controller.signal}),{name:'AbortError'});
  assert.equal(attempts,1);
});

test('blocks inference until the operator confirms data controls',async t=>{
  const prior=process.env.GROQ_DATA_CONTROLS_CONFIRMED;
  process.env.GROQ_DATA_CONTROLS_CONFIRMED='false';
  const fetchMock=t.mock.method(globalThis,'fetch',async ()=>{throw new Error('No outbound request expected');});
  try{
    await assert.rejects(ai.generate([{role:'user',content:'test'}],context),{statusCode:503});
    assert.equal(fetchMock.mock.callCount(),0);
  } finally {
    if(prior===undefined) delete process.env.GROQ_DATA_CONTROLS_CONFIRMED;
    else process.env.GROQ_DATA_CONTROLS_CONFIRMED=prior;
  }
});

test('sends only generic statement hints and accepts only supported categories',async t=>{
  const rows=extractRows('2026-12-01 PARKING private-address account 1234567890 -95.00');
  assert.equal(rows.length,1);
  t.mock.method(globalThis,'fetch',async (_url:string,options:RequestInit)=>{
    const payload=JSON.parse(String(options.body));
    assert.deepEqual(JSON.parse(payload.messages[1].content),[{index:0,keywords:'parking'}]);
    assert.equal(String(options.body).includes('1234567890'),false);
    assert.equal(String(options.body).includes('2026-12-01'),false);
    return Response.json({choices:[{message:{content:'{"items":[{"index":0,"category":"Transportation"}]}'}}]});
  });
  await suggestCategories(ai,rows,context);
  assert.equal(rows[0]?.category,'Transportation');
  assert.equal(rows[0]?.amount,9500);
});
