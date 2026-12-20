import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { ServiceError } from '../errors.ts';
import type { AIService, Message, Meter, RequestContext } from './types.ts';

const baseUrl = 'https://api.groq.com/openai/v1/';
const usage = z.object({ prompt_tokens:z.number().int().nonnegative(), completion_tokens:z.number().int().nonnegative() });
const tools = z.array(z.object({ id:z.string(), function:z.object({name:z.string(),arguments:z.string()}) }));
const completion = z.object({
  choices:z.array(z.object({message:z.object({content:z.string().nullish(),tool_calls:tools.optional()})})).min(1),
  usage:z.unknown().optional(),
});
const chunk = z.object({
  choices:z.array(z.object({delta:z.object({content:z.string().nullish()})})).optional(),
  usage:z.unknown().optional(),
  x_groq:z.object({usage:z.unknown().optional()}).nullish(),
});

function read<T extends z.ZodType>(schema:T, data:unknown):z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new ServiceError(502,'Groq returned an unexpected response. Please try again.');
  return result.data;
}

function asMessages(messages:Message[]) {
  return messages.map(message => {
    if (message.role === 'tool') return {role:'tool',tool_call_id:message.callId,content:message.content};
    if ('toolCalls' in message) return {role:'assistant',tool_calls:message.toolCalls.map(call=>({
      id:call.id,type:'function',function:{name:call.name,arguments:call.arguments},
    }))};
    return message;
  });
}

function retryAfter(header:string|null) {
  if (!header) return undefined;
  const seconds = /^\d+(\.\d+)?$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
  return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : undefined;
}

export function createGroq(meter: Meter): AIService {
  const reasoning = () => process.env.GROQ_REASONING_MODEL || 'openai/gpt-oss-120b';
  const extraction = () => process.env.GROQ_EXTRACTION_MODEL || 'openai/gpt-oss-20b';
  const speech = () => process.env.GROQ_TRANSCRIPTION_MODEL || 'whisper-large-v3-turbo';

  async function send(path:string, model:string, body:FormData|object, context:RequestContext) {
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key) throw new ServiceError(503,'Groq is not configured. Set the Groq API key on the server.');
    if (process.env.GROQ_DATA_CONTROLS_CONFIRMED !== 'true') {
      throw new ServiceError(503,'Nemo AI is disabled until Groq data controls are configured.');
    }
    const multipart = body instanceof FormData;
    const overall = AbortSignal.any([AbortSignal.timeout(48_000), ...(context.signal ? [context.signal] : [])]);
    for (let attempt=0; attempt<3; attempt++) {
      overall.throwIfAborted();
      const day = await meter.reserve(model,{...context,signal:overall});
      overall.throwIfAborted();
      let response:Response|undefined;
      try {
        response = await fetch(baseUrl+path,{
          method:'POST', signal:overall, body:multipart?body:JSON.stringify(body),
          headers:{Authorization:'Bearer '+key,...(multipart?{}:{'Content-Type':'application/json'})},
        });
      } catch {
        context.signal?.throwIfAborted();
        if (overall.aborted) throw new ServiceError(504,'Groq took too long to respond. Please try again.');
      }
      if (response?.ok) return {response,day};

      const status = response?.status;
      const wait = retryAfter(response?.headers.get('retry-after') ?? null);
      if(status===400&&response&&typeof body==='object'&&'tools' in body){
        const issue=z.object({error:z.object({code:z.string().optional()})}).safeParse(await response.json().catch(()=>null));
        if(issue.success&&issue.data.error.code==='tool_use_failed'){
          throw new ServiceError(422,'Groq could not select the financial lookup.');
        }
      }
      await response?.body?.cancel().catch(()=>{});
      const retryable = status === undefined || [408,429,500,502,503,504].includes(status);
      if (retryable && attempt < 2 && (wait ?? 0) <= 3) {
        await delay(Math.max(wait === undefined ? 0 : wait*1000,300*2**attempt + Math.random()*150),undefined,{signal:overall})
          .catch(error=>{context.signal?.throwIfAborted(); if(overall.aborted) throw new ServiceError(504,'Groq took too long to respond. Please try again.'); throw error;});
        continue;
      }
      if (status === 429) throw new ServiceError(429,'Groq reached its free-tier limit. Try again after its quota resets.',wait ?? 30);
      if (status === 401 || status === 403) throw new ServiceError(503,'Groq access is unavailable. Check the server API key and project settings.');
      if (status === 413) throw new ServiceError(413,'This input is too large for Groq. Try a shorter message or recording.');
      throw new ServiceError(502,'Groq could not finish the request. Please try again.');
    }
    throw new ServiceError(502,'Groq could not finish the request.');
  }

  async function readJson(response: Response, context: RequestContext) {
    try { return await response.json() as unknown; }
    catch { context.signal?.throwIfAborted(); throw new ServiceError(502,'Groq returned an interrupted or invalid response.'); }
  }

  async function track(model:string, day:string, values:unknown) {
    const parsed=usage.safeParse(values);
    if (parsed.success) await meter.record(model,day,{input:parsed.data.prompt_tokens,output:parsed.data.completion_tokens});
  }

  function payload(messages:Message[],model:string,maximum:number) {
    const wire = asMessages(messages);
    if (Buffer.byteLength(JSON.stringify(wire)) > 16_000) {
      throw new ServiceError(400,'This AI request is too long. Shorten the message or recording and try again.');
    }
    return {model,messages:wire,max_completion_tokens:maximum,
      ...(model.startsWith('openai/gpt-oss-')?{reasoning_effort:'low'}:{})};
  }

  async function complete(messages:Message[], model:string, context:RequestContext, maximum:number, options:object = {}) {
    const {response,day} = await send('chat/completions',model,{...payload(messages,model,maximum),...options},context);
    const parsed = read(completion,await readJson(response,context));
    await track(model,day,parsed.usage);
    return parsed.choices[0]!.message;
  }

  function requireText(value:string|null|undefined) {
    if (!value?.trim()) throw new ServiceError(502,'Groq returned an empty answer. Please try again.');
    return value;
  }

  return {
    async generate(messages,context) {
      return requireText((await complete(messages,reasoning(),context,1200)).content);
    },
    async callTool(messages,tool,context) {
      const selected = await complete(messages,reasoning(),context,600,{
        tools:[{type:'function',function:tool}],parallel_tool_calls:false,
        tool_choice:{type:'function',function:{name:tool.name}},
      });
      const call = selected.tool_calls?.[0];
      if (selected.tool_calls?.length !== 1 || !call || call.function.name !== tool.name) {
        throw new ServiceError(422,'Groq could not select the financial lookup.');
      }
      return {id:call.id,name:call.function.name,arguments:call.function.arguments};
    },
    async extract(messages,name,schema,context) {
      const result = await complete(messages,extraction(),context,2200,{
        response_format:{type:'json_schema',json_schema:{name,strict:true,schema:z.toJSONSchema(schema,{target:'draft-7'})}},
      });
      try { return read(schema,JSON.parse(requireText(result.content))); }
      catch { throw new ServiceError(502,'Groq could not extract a valid result. Try again or continue manually.'); }
    },
    async transcribe(audio,filename,mime,context) {
      const model = speech();
      const form = new FormData();
      form.set('model',model);
      form.set('response_format','json');
      form.set('file',new Blob([new Uint8Array(audio)],{type:mime}),filename);
      const {response} = await send('audio/transcriptions',model,form,context);
      return read(z.object({text:z.string().trim().min(1)}),await readJson(response,context)).text;
    },
    async stream(messages,context,onDelta) {
      const model = reasoning();
      const {response,day} = await send('chat/completions',model,{
        ...payload(messages,model,1200),stream:true,
      },context);
      if (!response.body) throw new ServiceError(502,'Groq’s response stream was unavailable.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let output = '';
      let tokens:z.infer<typeof usage>|undefined;
      try {
        for (;;) {
          const {value,done} = await reader.read();
          if (done) break;
          buffer += decoder.decode(value,{stream:true});
          if (buffer.length > 64_000) throw new ServiceError(502,'Groq returned an invalid response stream.');
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') return requireText(output);
            const event = chunk.safeParse(JSON.parse(data));
            if (!event.success) continue;
            tokens = usage.safeParse(event.data.usage).data ?? usage.safeParse(event.data.x_groq?.usage).data ?? tokens;
            const content = event.data.choices?.[0]?.delta.content;
            if (content) { output += content; onDelta(content); }
          }
        }
      } catch (error) {
        context.signal?.throwIfAborted();
        if (error instanceof ServiceError) throw error;
      } finally {
        await reader.cancel().catch(()=>{});
        await track(model,day,tokens);
      }
      throw new ServiceError(502,'Groq’s response was interrupted. Send the question again to retry.');
    },
  };
}
