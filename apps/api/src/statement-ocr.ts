import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createWorker, OEM, PSM } from 'tesseract.js';
import type { PDFParse } from 'pdf-parse';
import { ServiceError } from './errors.ts';

const resolve = createRequire(import.meta.url).resolve;

export async function recognizePages(parser: PDFParse, pages: number[]) {
  const results = new Map<number,string>();
  if (!pages.length) return results;
  const signal = AbortSignal.timeout(90_000);
  const pending = createWorker('eng',OEM.LSTM_ONLY,{
    langPath:join(dirname(resolve('@tesseract.js-data/eng')),'4.0.0_best_int'),
    cacheMethod:'none',
  });
  let worker:Awaited<typeof pending>|undefined;
  let onAbort: (()=>void)|undefined;
  const timeout = new Promise<never>((_,reject)=>{
    onAbort=()=>reject(new ServiceError(408,'OCR took too long. Try a clearer scan or split the PDF into smaller files.'));
    signal.addEventListener('abort',onAbort,{once:true});
  });
  try {
    worker = await Promise.race([pending,timeout]);
    await Promise.race([worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK}),timeout]);
    for (const page of pages) {
      const image = await Promise.race([parser.getScreenshot({
        partial:[page],desiredWidth:1700,imageDataUrl:false,imageBuffer:true,
      }),timeout]);
      const rendered = image.pages[0];
      if (!rendered) continue;
      const result = await Promise.race([worker.recognize(Buffer.from(rendered.data)),timeout]);
      results.set(page,result.data.text);
    }
    return results;
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(422,'Nemo could not read this scan. Try a clearer PDF or enter the transactions manually.');
  } finally {
    if (onAbort) signal.removeEventListener('abort',onAbort);
    if (worker) await worker.terminate().catch(()=>{});
    else void pending.then(created=>created.terminate()).catch(()=>{});
  }
}
