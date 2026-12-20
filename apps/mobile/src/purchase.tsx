import {useState} from 'react';
import {View} from 'react-native';
import {categories} from '@nemo/contracts';
import type {PurchaseImpact} from '../../api/src/finance';
import {call,errorText,formatMoney,localMonth,parseAmount,post} from './client';
import {Button,Chip,Copy,Heading,Input,Issue,styles} from './ui';

export function Purchase({close,showHeading=true}:{close:()=>void;showHeading?:boolean}){
  const [amount,setAmount]=useState('');
  const [category,setCategory]=useState('');
  const [savings,setSavings]=useState('');
  const [result,setResult]=useState<PurchaseImpact>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const calculate=async()=>{
    setPending(true);setError('');setResult(undefined);
    try{
      const value=parseAmount(amount);
      if(value<=0) throw new Error('Enter a purchase greater than zero.');
      setResult(await call('/purchase-impact',post({month:localMonth(),amount:value,category:category||undefined,plannedSavings:savings.trim()?parseAmount(savings):0})));
    }catch(problem){setError(errorText(problem));}finally{setPending(false);}
  };
  const money=(value:number|null)=>formatMoney(value,result?.currency??'INR');
  return <View style={styles.surface}>
    {showHeading&&<Heading>Check a purchase</Heading>}
    <Input label="Purchase amount" keyboardType="decimal-pad" value={amount} onChangeText={value=>{setAmount(value);setResult(undefined);}}/>
    <Input label="Planned savings to set aside (optional)" keyboardType="decimal-pad" value={savings} onChangeText={value=>{setSavings(value);setResult(undefined);}}/>
    <Copy small>Choose a category to include its spending limit.</Copy>
    <View style={{...styles.row,flexWrap:'wrap'}}>{categories.map(item=><Chip key={item} label={item} selected={category===item} onPress={()=>{setCategory(category===item?'':item);setResult(undefined);}}/>)}</View>
    <Issue message={error}/>
    <Button busy={pending} onPress={()=>void calculate()}>Calculate impact</Button>
    {result&&<>
      <Copy>Estimated monthly remainder {money(result.estimatedRemaining)}</Copy>
      <Copy>Proposed purchase {money(result.amount)}</Copy>
      <Copy>Additional planned savings {money(result.plannedSavings)}</Copy>
      <Copy>Estimated remainder after purchase {money(result.estimatedAfter)}</Copy>
      <Copy>Recorded remainder after purchase {money(result.recordedAfter)}</Copy>
      <Copy small>Recorded savings contributions this month {money(result.savingsContributions)}</Copy>
      {result.budgets.map(item=><Copy key={item.category??'overall'}>{item.category??'Overall budget'} after purchase {money(item.after)}</Copy>)}
      <Copy small>This scenario uses only your recorded activity and entered estimates, which can be incomplete. It ignores future transactions and preserves your savings goals.</Copy>
    </>}
    <Button subtle onPress={close}>Close purchase check</Button>
  </View>;
}
