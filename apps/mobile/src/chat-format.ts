type ReplyLine =
  | {kind:'paragraph'|'heading';text:string}
  | {kind:'bullet';marker:string;text:string}
  | {kind:'row';label:string;value:string;note:string};

const cells=(line:string)=>line.replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(cell=>cell.trim().replace(/\\\|/g,'|'));
const isSeparator=(line:string)=>line.includes('|')&&cells(line).every(cell=>/^:?-{2,}:?$/.test(cell));

export function replyLines(answer:string):ReplyLine[]{
  const lines=answer.trim().split(/\r?\n/);
  const output:ReplyLine[]=[];
  let headers:string[]|undefined;
  for(const [index,raw] of lines.entries()){
    const line=raw.trim();
    if(!line||/^`{3}/.test(line)) continue;
    if(isSeparator(line)) continue;
    if(line.includes('|')&&isSeparator(lines[index+1]?.trim()??'')){
      headers=cells(line);
      continue;
    }
    if((headers||line.startsWith('|'))&&line.includes('|')){
      const [label='',value='',...notes]=cells(line);
      const note=notes.map((text,index)=>{
        const heading=headers?.[index+2];
        return heading&&!/^(note|details?)$/i.test(heading)?heading+': '+text:text;
      }).join(' · ');
      if(label||value) output.push({kind:'row',label,value,note});
      continue;
    }
    headers=undefined;
    const heading=line.match(/^#{1,6}\s+(.+)$/);
    if(heading){output.push({kind:'heading',text:heading[1]!});continue;}
    const bullet=line.match(/^([-*+]|\d+[.)])\s+(.+)$/);
    if(bullet){
      output.push({kind:'bullet',marker:/^\d/.test(bullet[1]!)?bullet[1]!:'•',text:bullet[2]!});
      continue;
    }
    output.push({kind:'paragraph',text:line.replace(/^>\s?/,'')});
  }
  return output;
}

export function inlineText(value:string){
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/g)
    .map(part=>({
      strong:part.startsWith('**')&&part.endsWith('**')||part.startsWith('__')&&part.endsWith('__'),
      text:part.replace(/^\*\*|\*\*$|^__|__$|^`|`$/g,''),
    }));
}

export function spokenReply(answer:string){
  return replyLines(answer).map(line=>{
    const text=line.kind==='row'?[line.label,line.value,line.note].filter(Boolean).join('. '):line.text;
    return inlineText(text).map(part=>part.text).join('');
  }).join('\n');
}
