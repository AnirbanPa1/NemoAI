import {useState} from 'react';
import {View} from 'react-native';
import {frequencies,profile,type Profile} from '@nemo/contracts';
import {formatMoney,parseAmount} from './client';
import {Button,Chip,Copy,Heading,Input,Issue,styles} from './ui';

const personal={name:'Name',age:'Age',employment:'Employment',occupation:'Occupation',currency:'Currency'} as const;
const employment=['Employed','Self-employed','Student','Unemployed','Retired','Other'];
type Option={id:string;label:string;values:string[];fields:string[];choices?:readonly string[];previous?:string;apply:(draft:Profile,values:string[])=>Profile};

const major=(value?:number)=>value===undefined?'':(value/100).toString();
function dollar(value:string){
  if(!value.trim()) return undefined;
  const amount=parseAmount(value);
  if(amount===undefined) throw new Error('Enter a valid amount with up to two decimal places.');
  return amount;
}
const same=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();

function suggestions(values:Partial<Profile>,existing:Profile){
  const options:Option[]=[];
  for(const [key,label] of Object.entries(personal) as [keyof typeof personal,string][]){
    const value=values[key];
    if(value===undefined||value===existing[key]) continue;
    options.push({id:key,label,values:[String(value)],fields:[label],previous:existing[key]===undefined?undefined:String(existing[key]),
      choices:key==='employment'?employment:key==='currency'?['INR','USD','GBP','EUR']:undefined,
      apply:(draft,[next])=>({...draft,[key]:key==='age'?Number(next):next})});
  }
  for(const [key,label] of [['savings','Current savings'],['debt','Existing debt']] as const){
    const value=values[key];
    if(value===undefined||value===existing[key]) continue;
    options.push({id:key,label,values:[major(value)],fields:[`Amount (${existing.currency})`],previous:existing[key]===undefined?undefined:formatMoney(existing[key],existing.currency),
      apply:(draft,[next])=>({...draft,[key]:dollar(next??'')})});
  }
  for(const [name,value] of Object.entries(values.expenses??{})){
    const category=Object.keys(existing.expenses).find(key=>same(key,name))??name;
    const previous=existing.expenses[category];
    if(value===previous) continue;
    options.push({id:'expense-'+category,label:category+' expense',values:[major(value)],fields:[`Amount (${existing.currency})`],
      previous:previous===undefined?undefined:formatMoney(previous,existing.currency),apply:(draft,[next])=>{
        const expenses={...draft.expenses};
        const amount=dollar(next??'');
        if(amount===undefined) delete expenses[category];else expenses[category]=amount;
        return {...draft,expenses};
      }});
  }
  for(const [index,item] of (values.income??[]).entries()){
    const prior=existing.income.find(entry=>same(entry.name,item.name));
    options.push({id:'income-'+index,label:'Income source',values:[item.name,major(item.amount),item.frequency],fields:['Source',`Amount (${existing.currency})`,'Pay frequency'],choices:frequencies,
      previous:prior?`${prior.name} · ${formatMoney(prior.amount,existing.currency)} · ${prior.frequency}`:undefined,
      apply:(draft,[name,amount,frequency])=>{
        const next={name:name??'',amount:dollar(amount??''),frequency:frequency as typeof item.frequency};
        const match=draft.income.find(entry=>same(entry.name,next.name));
        if(match&&!prior) throw new Error('That income source already exists. Use the matching suggestion or edit it in Income sources.');
        if(prior&&match&&match.name!==prior.name) throw new Error('Two income sources have that name.');
        return {...draft,income:prior?draft.income.map(entry=>same(entry.name,prior.name)?next:entry):[...draft.income,next]};
      }});
  }
  for(const [index,item] of (values.commitments??[]).entries()){
    const prior=existing.commitments.find(entry=>same(entry.name,item.name));
    options.push({id:'commitment-'+index,label:'Monthly commitment',values:[item.name,major(item.amount),item.includedInExpenses?'Already included':'Separate'],fields:['Commitment',`Amount (${existing.currency})`,'Included in expense estimates'],choices:['Already included','Separate'],
      previous:prior?`${prior.name} · ${formatMoney(prior.amount,existing.currency)}`:undefined,
      apply:(draft,[name,amount,included])=>{
        const next={name:name??'',amount:dollar(amount??''),includedInExpenses:included==='Already included'};
        const match=draft.commitments.find(entry=>same(entry.name,next.name));
        if(match&&(!prior||match.name!==prior.name)) throw new Error('That commitment already exists.');
        return {...draft,commitments:prior?draft.commitments.map(entry=>same(entry.name,prior.name)?next:entry):[...draft.commitments,next]};
      }});
  }
  for(const [key,label] of [['intentions','Goal'],['challenges','Challenge'],['customCategories','Expense category']] as const){
    for(const [index,value] of (values[key]??[]).entries()){
      if(existing[key].some(entry=>same(value,entry))) continue;
      options.push({id:key+'-'+index,label,values:[value],fields:[label],apply:(draft,[next])=>({...draft,[key]:[...new Set([...draft[key],next?.trim()??''])]})});
    }
  }
  return options;
}

export function VoiceReview({draft,existing,apply}:{draft:Partial<Profile>;existing:Profile;apply:(values:Partial<Profile>)=>void}){
  const options=suggestions(draft,existing);
  const [edits,setEdits]=useState<Record<string,string[]>>({});
  const [enabled,setEnabled]=useState<Record<string,boolean>>({});
  const [error,setError]=useState('');
  const selected=(option:Option)=>enabled[option.id]??option.previous===undefined;
  const change=(option:Option,index:number,value:string)=>setEdits(entries=>({...entries,[option.id]:(entries[option.id]??option.values).map((entry,i)=>i===index?value:entry)}));
  const accept=()=>{
    try{
      const next=options.filter(selected).reduce((current,item)=>item.apply(current,edits[item.id]??item.values),existing);
      const currencyDiffers=draft.currency&&existing.currency!==draft.currency;
      const containsMoney=options.filter(selected).some(item=>item.fields.some(field=>field.startsWith('Amount')));
      if(currencyDiffers&&containsMoney&&next.currency!==draft.currency) throw new Error('The recording uses a different currency. Skip those amounts or select the recording’s currency.');
      if(next.currency!==existing.currency&&(existing.savings!==undefined||existing.debt!==undefined||existing.income.some(item=>item.amount!==undefined)||
        existing.commitments.some(item=>item.amount!==undefined)||Object.keys(existing.expenses).length)){
        throw new Error('Keep your current currency while your draft contains existing amounts. Skip answers stated in another currency.');
      }
      const valid=profile.parse(next);
      const values=Object.fromEntries(Object.entries(valid).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(existing[key as keyof Profile])));
      apply(values);
    }catch(problem){setError(problem instanceof Error&&problem.name!=='ZodError'?problem.message:'Check the fields you selected. Names, dates and amounts must fit the profile’s limits.');}
  };
  return <>
    {draft.currency&&draft.currency!==existing.currency&&<Copy small>Recording currency {draft.currency} · Draft currency {existing.currency}</Copy>}
    {options.map(option=><View key={option.id} style={styles.surface}>
      <Heading>{option.label}</Heading>
      {option.previous!==undefined&&<Copy small>Current answer · {option.previous}</Copy>}
      {option.fields.map((label,index)=>{
        const value=(edits[option.id]??option.values)[index]??'';
        const choices=index===option.fields.length-1?option.choices:undefined;
        return choices?<View key={label} style={styles.stack}><Copy small>{label}</Copy><View style={{...styles.row,flexWrap:'wrap'}}>{choices.map(choice=><Chip key={choice} label={choice.replaceAll('-',' ')} selected={value===choice} onPress={()=>change(option,index,choice)}/>)}</View></View>
          :<Input key={label} label={label} value={value} keyboardType={label.startsWith('Amount')?'decimal-pad':label==='Age'?'number-pad':'default'} onChangeText={input=>change(option,index,input)}/>;
      })}
      <Chip label={selected(option)?'Use this answer':option.previous!==undefined?'Keep current answer':'Skip this answer'} selected={selected(option)} onPress={()=>setEnabled(values=>({...values,[option.id]:!selected(option)}))}/>
    </View>)}
    {!options.length&&<Copy small>No new setup answers were found in this recording.</Copy>}
    <Issue message={error}/>
    <Button disabled={!options.some(selected)} onPress={accept}>Apply selected answers</Button>
  </>;
}
