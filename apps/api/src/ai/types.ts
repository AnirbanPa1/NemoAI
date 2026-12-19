import type { z } from 'zod';

export type Message =
  | { role: 'system' | 'user' | 'assistant'; content: string }
  | { role: 'assistant'; toolCalls: ToolCall[] }
  | { role: 'tool'; callId: string; content: string };

export type ToolCall = { id: string; name: string; arguments: string };
export type Tool = { name: string; description: string; parameters: object };
export type Usage = { input: number; output: number };
export type RequestContext = { owner: string; signal?: AbortSignal };
export type Meter = {
  reserve(model: string, context: RequestContext): Promise<string>;
  record(model: string, day: string, usage: Usage): Promise<void>;
};

export interface AIService {
  generate(messages: Message[], context: RequestContext): Promise<string>;
  stream(messages: Message[], context: RequestContext, onDelta: (text: string) => void): Promise<string>;
  callTool(messages: Message[], tool: Tool, context: RequestContext): Promise<ToolCall>;
  extract<T extends z.ZodType>(messages: Message[], name: string, schema: T, context: RequestContext): Promise<z.output<T>>;
  transcribe(audio: Buffer, filename: string, mime: string, context: RequestContext): Promise<string>;
}
