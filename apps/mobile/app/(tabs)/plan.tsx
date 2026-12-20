import {useCallback,useEffect,useState} from 'react';
import {Alert,Image,Platform,View} from 'react-native';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import * as Haptics from 'expo-haptics';
import {Target} from 'lucide-react-native';
import {budget,categories,contribution,goal,id,month,type RecordOf} from '@nemo/contracts';
import {call,erase,errorText,formatMoney,localDate,parseAmount,post,put,useRefresh} from '../../src/client';
import {monthName,shiftMonth,useSummary} from '../../src/finance';
import {useWorkspace} from '../../src/workspace';
import {Back,Button,Chip,Copy,Heading,Issue,Input,Loading,Nemo,Progress,Screen,Title,color,styles} from '../../src/ui';
import savingsNemo from '../../assets/nemo-savings.png';

type Edit={kind:'budget';item?:RecordOf<'budget'>}|{kind:'goal';item?:RecordOf<'goal'>}|{kind:'contribution';goalId:string};
export default function Plan(){
  const {period,setPeriod}=useWorkspace();
  const [edit,setEdit]=useState<Edit>();
  const [celebration,setCelebration]=useState<string>();
  const params=useLocalSearchParams<{month?:string;budget?:string;goal?:string;section?:string}>();
  const [focus,setFocus]=useState<{kind:'budget'|'goal';id?:string}>();
  useEffect(()=>{
    const target=month.safeParse(params.month);
    if(target.success)setPeriod(target.data);
    if(id.safeParse(params.budget).success)setFocus({kind:'budget',id:params.budget});
    else if(id.safeParse(params.goal).success)setFocus({kind:'goal',id:params.goal});
    else if(params.section==='budget')setFocus({kind:'budget'});
    if(target.success||params.budget||params.goal||params.section){
      setEdit(undefined);
      router.setParams({month:undefined,budget:undefined,goal:undefined,section:undefined});
    }
  },[params.month,params.budget,params.goal,params.section,setPeriod]);
  useFocusEffect(useCallback(()=>()=>{setCelebration(undefined);setFocus(undefined);},[]));
  const summary=useSummary(period);
  const refresh=useRefresh();
  if(summary.isPending) return <Loading/>;
  const data=summary.data;
  if(!data) return <Screen tab><Title>Plan</Title><Issue message={errorText(summary.error)}/><Button onPress={()=>void summary.refetch()}>Try again</Button></Screen>;
  const money=(value:number)=>formatMoney(value,data.currency);
  if(edit) return <PlanEditor key={edit.kind+('item' in edit?edit.item?.id:'')} edit={edit} month={period} currency={data.currency} close={()=>setEdit(undefined)} update={async completed=>{
    if(completed&&edit.kind==='contribution'){
      setCelebration(edit.goalId);setFocus({kind:'goal',id:edit.goalId});
      if(Platform.OS!=='web')void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    }
    await refresh('summary','records');setEdit(undefined);
  }}/>;
  const budgets=data.budgets.filter(item=>!focus?.id||item.id===focus.id);
  const goals=data.goals.filter(item=>!focus?.id||item.id===focus.id);
  return <Screen tab>
    <View style={styles.spread}><Title>Plan</Title><View style={{backgroundColor:color.mint,borderRadius:25,padding:12}}><Target color={color.green} size={24}/></View></View>
    {focus&&<Button subtle onPress={()=>{setFocus(undefined);setCelebration(undefined);}}>Show all budgets and goals</Button>}
    <View style={[styles.surface,styles.spread]}><Chip label="Previous" onPress={()=>setPeriod(shiftMonth(period,-1))}/><Copy small>{monthName(period)}</Copy><Chip label="Next" onPress={()=>setPeriod(shiftMonth(period,1))}/></View>
    {focus?.kind!=='goal'&&<>
    <View style={styles.spread}><Heading>Budgets</Heading><Chip label="Add budget" onPress={()=>setEdit({kind:'budget'})}/></View>
    {!budgets.length&&<View style={styles.surface}><Copy>{focus?.id?'This budget is no longer available.':'Set a monthly spending limit or create one for a specific category.'}</Copy></View>}
    {budgets.map(item=><View style={styles.surface} key={item.id}><View style={styles.spread}><Heading>{item.category??'Monthly budget'}</Heading><Chip label="Edit" onPress={()=>setEdit({kind:'budget',item})}/></View><Progress value={item.spent/item.amount} label={item.category??'Monthly budget'}/>
      <Copy>{money(item.spent)} spent of {money(item.amount)}</Copy><Copy small>{item.remaining<0?`${money(-item.remaining)} over budget`:`${money(item.remaining)} remaining`}</Copy>
    </View>)}</>}
    {focus?.kind!=='budget'&&<>
    <View style={styles.spread}><Heading>Savings goals</Heading><Chip label="Add goal" onPress={()=>setEdit({kind:'goal'})}/></View>
    {!goals.length&&<View style={styles.surface}><Nemo size={65}/><Copy>{focus?.id?'This savings goal is no longer available.':'Give something you’re saving for a name and a target amount.'}</Copy></View>}
    {goals.map(item=><View style={[styles.surface,{backgroundColor:color.mint}]} key={item.id}><View style={styles.spread}><Heading>{item.name}</Heading><Chip label="Edit" onPress={()=>setEdit({kind:'goal',item})}/></View>
      {item.deadline&&<Copy small>Target date {item.deadline}</Copy>}
      <Progress value={item.progress} label={item.name}/><Copy>{money(item.saved)} saved of {money(item.target)}</Copy>
      {item.remaining===0?<View style={styles.row}>{celebration===item.id?<Nemo state="celebrating" size={68}/>:<Image source={savingsNemo} accessibilityLabel="Nemo holding a savings jar" style={{width:68,height:62,borderRadius:14}}/>}<Copy>Goal reached!</Copy></View>:<Copy small>{money(item.remaining)} to go</Copy>}
      <Button subtle onPress={()=>setEdit({kind:'contribution',goalId:item.id})}>Record contribution</Button>
    </View>)}</>}
  </Screen>;
}
function PlanEditor({edit,month,currency,close,update}:{edit:Edit;month:string;currency:string;close:()=>void;update:(goalCompleted?:boolean)=>Promise<void>}){
  const item='item' in edit?edit.item:undefined;
  const [name,setName]=useState(item&&'name' in item?item.name:'');
  const [amount,setAmount]=useState(item?String(('target' in item?item.target:item.amount)/100):'');
  const [initial,setInitial]=useState(item&&'initial' in item?String(item.initial/100):'');
  const [category,setCategory]=useState(item&&'category' in item?item.category??'':'');
  const [date,setDate]=useState(edit.kind==='contribution'?localDate():item&&'deadline' in item?item.deadline??'':'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const path='/records/'+edit.kind+(item?'/'+item.id:'');
  const run=async(remove=false)=>{
    setBusy(true);setError('');
    try{
      let completed=false;
      if(remove) await call(path,erase);
      else{
        const minor=parseAmount(amount);
        const result=edit.kind==='budget'?budget.safeParse({month,category:category.trim()||null,amount:minor}):
          edit.kind==='goal'?goal.safeParse({name,target:minor,initial:initial?parseAmount(initial):0,deadline:date||undefined}):
          contribution.safeParse({goalId:edit.goalId,date,amount:minor});
        if(!result.success) throw new Error(result.error.issues[0]?.message);
        const saved=await call<{goalCompleted?:boolean}>(path,item?put(result.data):post(result.data));
        completed=saved.goalCompleted===true;
      }
      await update(completed);
    }catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  return <Screen tab>
    <Back onPress={close}/><Title>{edit.kind==='contribution'?'Record contribution':`${item?'Edit':'New'} ${edit.kind}`}</Title>
    {edit.kind==='goal'&&<Input label="Goal name" value={name} onChangeText={setName}/>}
    <Input label={`${edit.kind==='goal'?'Target':'Amount'} (${currency})`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
    {edit.kind==='goal'&&<Input label="Already saved (optional)" keyboardType="decimal-pad" value={initial} onChangeText={setInitial}/>}
    {edit.kind!=='budget'&&<Input label={edit.kind==='goal'?'Target date (YYYY-MM-DD, optional)':'Date (YYYY-MM-DD)'} value={date} onChangeText={setDate}/>}
    {edit.kind==='budget'&&<><Copy small>{monthName(month)} · Leave the category blank for an overall monthly budget.</Copy><Input label="Category" value={category} onChangeText={setCategory}/><View style={{...styles.row,flexWrap:'wrap'}}>{['',...categories].map(value=><Chip key={value} label={value||'Overall'} selected={value===category} onPress={()=>setCategory(value)}/>)}</View></>}
    <Issue message={error}/><Button busy={busy} onPress={()=>void run()}>Save</Button>
    {item&&<Button subtle onPress={()=>Alert.alert(`Delete this ${edit.kind}?`,edit.kind==='goal'?'Contributions to this goal will also be removed.':'The spending limit will be removed.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void run(true)}])}>{`Delete ${edit.kind}`}</Button>}
  </Screen>;
}
