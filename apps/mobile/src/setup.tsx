import {useEffect,useState} from 'react';
import {router} from 'expo-router';
import {Text,View} from 'react-native';
import {categories,challenges,frequencies,intentions,profile,type Preferences,type Profile} from '@nemo/contracts';
import {auth,call,errorText,formatMoney,parseAmount,put,useAccount,useRefresh} from './client';
import {Back,Button,Chip,Copy,Heading,Input,Issue,Loading,Nemo,Progress,Screen,Title,styles} from './ui';
import {Voice} from './voice';

const steps=['Choose your setup','About you','Income sources','Monthly expenses','Savings and commitments','Goals and challenges','Bank statement','Review your setup'];
const employment=['Employed','Self-employed','Student','Unemployed','Retired','Other'] as const;
const wrap={flexDirection:'row',flexWrap:'wrap',gap:7} as const;
const toggle=(list:string[],item:string)=>list.includes(item)?list.filter(value=>value!==item):[...list,item];

export function Setup({editing=false}:{editing?:boolean}){
  const state=useAccount();
  const refresh=useRefresh();
  const [draft,setDraft]=useState<Profile>();
  const [page,setPage]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [voice,setVoice]=useState(false);
  const [reviewing,setReviewing]=useState(false);
  const [custom,setCustom]=useState('');
  const [customChallenge,setCustomChallenge]=useState('');
  const [customCategory,setCustomCategory]=useState('');
  useEffect(()=>{
    if(state.data&&!draft){setDraft(state.data.profile);setPage(editing?7:state.data.profile.step);}
  },[state.data,draft,editing]);
  if(state.error) return <Screen><Issue message={errorText(state.error)}/><Button onPress={()=>void state.refetch()}>Try again</Button><Button subtle onPress={()=>void auth.auth.signOut({scope:'local'})}>Log out</Button></Screen>;
  if(!draft||!state.data) return <Loading/>;
  const update=(patch:Partial<Profile>)=>setDraft(previous=>previous?{...previous,...patch}:previous);
  const save=async(next:number,done=false,source=draft)=>{
    setBusy(true);setError('');
    try{
      const nextProfile=profile.safeParse({...source,step:next,complete:editing||done});
      if(!nextProfile.success) throw new Error(nextProfile.error.issues[0]?.message);
      await call('/profile',put(nextProfile.data));
      setDraft(nextProfile.data);setPage(next);
      await refresh('account','summary');
      if(editing&&done) router.back();
    }catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  const amount=(label:string,value:number|undefined,apply:(value:number|undefined)=>void)=>{
    return <MoneyField key={label} label={label} value={value} apply={apply}/>;
  };
  const money=(value:number|undefined)=>formatMoney(value,draft.currency);
  return <Screen>
    <View style={styles.spread}>{(page>0||editing)?<Back onPress={()=>editing&&page===7?router.back():void save(Math.max(0,page-1))}/>:<Nemo size={58}/>}<Text style={styles.kicker}>{editing?'Financial profile':`Setup · ${page+1} of ${steps.length}`}</Text></View>
    <Progress value={(page+1)/steps.length} label="Financial setup progress"/>
    <Title>{steps[page]}</Title>
    {page===0&&<>
      <Copy>Nemo uses your answers to build an overview of your money. You can change your answers later, and a bank statement is optional.</Copy>
      <Button onPress={()=>void save(1)}>Set up manually</Button>
      <Button subtle onPress={()=>setVoice(!voice)}>{voice?'Hide voice setup':'Set up with my voice'}</Button>
    </>}
    {!editing&&page>0&&page<7&&<Button subtle onPress={()=>setVoice(!voice)}>{voice?'Hide voice setup':'Add answers by voice'}</Button>}
    {!editing&&voice&&page<7&&<Voice enabled={state.data.preferences.ai} enable={async()=>{await call<Preferences>('/preferences',put({...state.data!.preferences,ai:true}));await refresh('account');}}
      apply={fields=>{setVoice(false);void save(Math.max(page,1),false,{...draft,...fields,voiceFields:[...new Set([...draft.voiceFields,...Object.keys(fields)])]});}}/>}
    {page===1&&<>
      <Input label="Name" value={draft.name??''} onChangeText={value=>update({name:value||undefined})}/>
      <Input label="Age" keyboardType="number-pad" value={draft.age?.toString()??''} onChangeText={value=>update({age:value?Number(value.replace(/\D/g,'')):undefined})}/>
      <Heading>Employment</Heading><View style={wrap}>{employment.map(item=><Chip key={item} label={item} selected={draft.employment===item} onPress={()=>update({employment:item})}/>)}</View>
      {['Employed','Self-employed','Other'].includes(draft.employment??'')&&<Input label="Occupation (optional)" value={draft.occupation??''} onChangeText={value=>update({occupation:value||undefined})}/>}
      <Heading>Currency</Heading><View style={wrap}>{(['INR','USD','GBP','EUR'] as const).map(item=><Chip key={item} label={item} selected={draft.currency===item} onPress={()=>update({currency:item})}/>)}</View>
    </>}
    {page===2&&<>
      <Copy small>Add recurring income or leave it unknown. Record one-time payments as actual income in Activity.</Copy>
      {draft.income.map((item,index)=><View key={index} style={styles.surface}>
        <Input label={index===0?'Primary income source':'Additional income source'} value={item.name} onChangeText={name=>update({income:draft.income.map((entry,i)=>i===index?{...entry,name}:entry)})}/>
        {amount('Amount per pay period',item.amount,value=>update({income:draft.income.map((entry,i)=>i===index?{...entry,amount:value}:entry)}))}
        <View style={wrap}>{frequencies.map(frequency=><Chip key={frequency} selected={item.frequency===frequency} label={frequency.replaceAll('-',' ')} onPress={()=>update({income:draft.income.map((entry,i)=>i===index?{...entry,frequency}:entry)})}/>)}</View>
        <Button subtle onPress={()=>update({income:draft.income.filter((_,i)=>i!==index)})}>Remove source</Button>
      </View>)}
      <Button subtle onPress={()=>update({income:[...draft.income,{name:'',frequency:'monthly'}]})}>Add income source</Button>
    </>}
    {page===3&&<>
      <Copy small>Leave an amount blank if you don’t know it. Enter 0 if you expect no spending.</Copy>
      {[...new Set([...categories,...draft.customCategories,...Object.keys(draft.expenses)])].map(item=>amount(item,draft.expenses[item],value=>{
        const expenses={...draft.expenses};if(value===undefined) delete expenses[item];else expenses[item]=value;update({expenses});
      }))}
      <Input label="Custom category" value={customCategory} onChangeText={setCustomCategory}/>
      <Button subtle disabled={!customCategory.trim()} onPress={()=>{update({customCategories:[...new Set([...draft.customCategories,customCategory.trim()])]});setCustomCategory('');}}>Add category</Button>
    </>}
    {page===4&&<>
      {amount('Current savings',draft.savings,value=>update({savings:value}))}
      {amount('Total existing debt',draft.debt,value=>update({debt:value}))}
      {draft.commitments.map((item,index)=><View key={index} style={styles.surface}>
        <Input label="Commitment or debt repayment" value={item.name} onChangeText={name=>update({commitments:draft.commitments.map((entry,i)=>i===index?{...entry,name}:entry)})}/>
        {amount('Monthly payment',item.amount,value=>update({commitments:draft.commitments.map((entry,i)=>i===index?{...entry,amount:value}:entry)}))}
        <Chip label={item.includedInExpenses?'Already included in estimates':'Separate from expense estimates'} selected={item.includedInExpenses} onPress={()=>update({commitments:draft.commitments.map((entry,i)=>i===index?{...entry,includedInExpenses:!entry.includedInExpenses}:entry)})}/>
        <Button subtle onPress={()=>update({commitments:draft.commitments.filter((_,i)=>i!==index)})}>Remove commitment</Button>
      </View>)}
      <Button subtle onPress={()=>update({commitments:[...draft.commitments,{name:'',includedInExpenses:false}]})}>Add monthly commitment</Button>
    </>}
    {page===5&&<>
      <Heading>What would you like to work on?</Heading><View style={wrap}>{[...new Set([...intentions,...draft.intentions])].map(item=><Chip key={item} label={item} selected={draft.intentions.includes(item)} onPress={()=>update({intentions:toggle(draft.intentions,item)})}/>)}</View>
      <Input label="Custom goal" value={custom} onChangeText={setCustom}/><Button subtle disabled={!custom.trim()} onPress={()=>{update({intentions:[...new Set([...draft.intentions,custom.trim()])]});setCustom('');}}>Add goal</Button>
      <Heading>What’s difficult right now?</Heading><View style={wrap}>{[...new Set([...challenges,...draft.challenges])].map(item=><Chip key={item} label={item} selected={draft.challenges.includes(item)} onPress={()=>update({challenges:toggle(draft.challenges,item)})}/>)}</View>
      <Input label="Custom challenge" value={customChallenge} onChangeText={setCustomChallenge}/><Button subtle disabled={!customChallenge.trim()} onPress={()=>{update({challenges:[...new Set([...draft.challenges,customChallenge.trim()])]});setCustomChallenge('');}}>Add challenge</Button>
    </>}
    {page===6&&<><Copy>A statement adds actual transactions. Your monthly estimates stay separate. You can review every extracted row before importing.</Copy><Button subtle onPress={()=>router.push('/statements')}>Open statement import</Button></>}
    {page===7&&<>
      {[
        {page:1,title:'Personal information',body:[draft.name,draft.age,draft.employment,draft.occupation,draft.currency].filter(Boolean).join(' · '),keys:['name','age','employment','occupation','currency']},
        {page:2,title:'Income sources',body:draft.income.map(item=>`${item.name} · ${money(item.amount)} / ${item.frequency}`).join('\n'),keys:['income']},
        {page:3,title:'Monthly expense estimates',body:Object.entries(draft.expenses).map(([name,value])=>`${name} · ${money(value)}`).join('\n'),keys:['expenses']},
        {page:4,title:'Savings and commitments',body:`Savings ${money(draft.savings)}\nDebt ${money(draft.debt)}${draft.commitments.map(item=>`\n${item.name} · ${money(item.amount)} per month`).join('')}`,keys:['savings','debt','commitments']},
        {page:5,title:'Goals and challenges',body:[...draft.intentions,...draft.challenges].join('\n'),keys:['intentions','challenges']},
      ].map(item=><View key={item.title} style={styles.surface}><Heading>{item.title}</Heading><Copy>{item.body||'Not provided'}</Copy>{item.keys.some(key=>draft.voiceFields.includes(key))&&<Copy small>Includes information added by voice.</Copy>}<Button subtle onPress={()=>{setReviewing(true);setPage(item.page);}}>Edit</Button></View>)}
      <Button subtle onPress={()=>router.push('/statements')}>Review statement imports</Button>
    </>}
    <Issue message={error}/>
    {page>0&&<Button arrow busy={busy} onPress={()=>void save(Math.min(7,page+1),page===7)}>{page===7?(editing?'Save financial profile':'Finish setup'):page===6?'Continue to review':'Save and continue'}</Button>}
    {(editing||reviewing)&&page!==7&&<Button subtle disabled={busy} onPress={()=>void save(7)}>Save and return to review</Button>}
    {!editing&&<Button subtle onPress={()=>void auth.auth.signOut({scope:'local'})}>Log out</Button>}
  </Screen>;
}
export function MoneyField({label,value,apply}:{label:string;value:number|undefined;apply:(value:number|undefined)=>void}){
  const [text,setText]=useState(value===undefined?'':String(value/100));
  const [last,setLast]=useState(value);
  if(value!==last){setLast(value);setText(value===undefined?'':String(value/100));}
  return <Input label={label} keyboardType="decimal-pad" value={text} onChangeText={next=>{
    if(!/^\d{0,9}(\.\d{0,2})?$/.test(next)) return;
    setText(next);
    if(!next){setLast(undefined);apply(undefined);}
    else if(/^\d/.test(next)){const parsed=parseAmount(next.replace(/\.$/,''));setLast(parsed);apply(parsed);}
  }}/>;
}
