import {router,useLocalSearchParams} from 'expo-router';
import {View} from 'react-native';
import {month} from '@nemo/contracts';
import {errorText,formatMoney,localMonth} from '../src/client';
import {monthName,shiftMonth,useSummary} from '../src/finance';
import {Back,Button,Copy,Heading,Issue,Loading,Screen,Title,styles} from '../src/ui';

export default function MonthlySummary(){
  const params=useLocalSearchParams<{month?:string}>();
  const requested=month.safeParse(params.month);
  const period=requested.success?requested.data:shiftMonth(localMonth(),-1);
  const summary=useSummary(period);
  const data=summary.data;
  const close=()=>router.canGoBack()?router.back():router.replace('/home');
  if(summary.isPending) return <Loading/>;
  if(!data) return <Screen><Back onPress={close}/><Issue message={errorText(summary.error)}/><Button onPress={()=>void summary.refetch()}>Try again</Button></Screen>;
  const money=(amount:number|null)=>formatMoney(amount,data.currency);
  const largest=data.breakdown.find(item=>item.amount>0);
  return <Screen><Back onPress={close}/><Title>{monthName(period)}</Title><Copy>Recorded monthly summary</Copy>
    <View style={styles.surface}>
      <Copy>Income {money(data.actualIncome)}</Copy><Copy>Net expenses {money(data.actualExpenses)}</Copy><Copy>Cash flow {money(data.actualRemaining)}</Copy>
      {largest&&<Copy>Largest expense category · {largest.category} {money(largest.amount)}</Copy>}
      <Copy>Savings contributions {money(data.savingsContributions)}</Copy>
      <Copy small>Cash flow is the difference between recorded income and expenses. It does not show your bank balance.</Copy>
    </View>
    <Heading>Budgets</Heading>
    {!data.budgets.length&&<Copy small>No budgets for this month.</Copy>}
    {data.budgets.map(item=><View key={item.id} style={styles.surface}><Copy>{item.category??'Monthly budget'}</Copy><Copy small>{money(item.spent)} spent of {money(item.amount)}</Copy></View>)}
    <Button subtle onPress={()=>router.navigate({pathname:'/activity',params:{month:period}})}>See this month’s activity</Button>
  </Screen>;
}
