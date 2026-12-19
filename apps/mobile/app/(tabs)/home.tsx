import {router,useLocalSearchParams} from 'expo-router';
import {useEffect} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight,CalendarDays,ChevronLeft,ChevronRight,FileUp} from 'lucide-react-native';
import {errorText,formatMoney,localMonth,useAccount,useSession} from '../../src/client';
import {monthName,shiftMonth,useSummary} from '../../src/finance';
import {notifyOverspending} from '../../src/reminders';
import {useWorkspace} from '../../src/workspace';
import {Button,Copy,Heading,Issue,Loading,Nemo,Progress,Screen,Title,color,styles} from '../../src/ui';

const chartColors=['#31533C','#628258','#829E65','#B0C481'];
const categoryColors=['#E6EFE0','#EEF2DC','#EAF0E8','#F0F2E6'];
export default function Home(){
  const {previous}=useLocalSearchParams<{previous?:string}>();
  const {period,setPeriod}=useWorkspace();
  useEffect(()=>{
    if(previous){setPeriod(shiftMonth(localMonth(),-1));router.setParams({previous:undefined});}
  },[previous,setPeriod]);
  const summary=useSummary(period);
  const account=useAccount();
  const {session}=useSession();
  const data=summary.data;
  useEffect(()=>{
    if(data&&data.month===localMonth()&&account.data?.preferences.spending&&session) void notifyOverspending(session.user.id,data.month,data.budgets).catch(()=>{});
  },[data,account.data?.preferences.spending,session?.user.id]);
  if(summary.isPending) return <Loading/>;
  if(!data) return <Screen tab><Title>Home</Title><Issue message={errorText(summary.error)}/><Button onPress={()=>void summary.refetch()}>Try again</Button></Screen>;
  const money=(value:number|null)=>formatMoney(value,data.currency);
  const spent=data.breakdown.filter(item=>item.amount>0);
  const total=spent.reduce((sum,item)=>sum+item.amount,0);
  const over=data.budgets.find(item=>item.remaining<0);
  const insight=over?`You’ve passed your ${over.category?.toLowerCase()??'monthly'} budget by ${money(-over.remaining)}.`:
    spent[0]?`${spent[0].category} is your largest recorded spending category this month.`:
    'Record a transaction or import a statement to start building a clearer picture.';
  const name=account.data?.profile.name?.split(' ')[0];
  const topCategories=spent.slice(0,chartColors.length);
  const otherCategories=spent.slice(chartColors.length);
  const otherAmount=otherCategories.reduce((sum,item)=>sum+item.amount,0);
  return <Screen tab>
    <View style={styles.spread}>
      <View style={homeStyles.flex}><Title>{name?`Hi, ${name}.`:'Home'}</Title></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Talk to Nemo" onPress={()=>router.navigate('/nemo')} style={homeStyles.mascot}>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Nemo size={58} state={over?'concerned':'idle'}/></View>
      </Pressable>
    </View>
    <View style={homeStyles.hero}>
      <View style={[styles.spread,homeStyles.period]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={()=>setPeriod(shiftMonth(period,-1))} style={homeStyles.chevron}><ChevronLeft size={19} color={color.white}/></Pressable>
        <View style={styles.row}><CalendarDays size={15} color={color.lime}/><Text style={homeStyles.heroLabel}>{monthName(data.month)}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={()=>setPeriod(shiftMonth(period,1))} style={homeStyles.chevron}><ChevronRight size={19} color={color.white}/></Pressable>
      </View>
      <View style={{gap:4}}>
        <Text style={homeStyles.heroLabel}>Recorded cash flow</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.55} style={[styles.amount,homeStyles.balance]}>{money(data.actualRemaining)}</Text>
        {data.actualRemaining===null&&<Text style={homeStyles.heroNote}>Record income and spending to see the difference.</Text>}
      </View>
      <View style={homeStyles.metrics}>
        <View style={homeStyles.metric}><View style={styles.row}><ArrowDownLeft color={color.lime} size={16}/><Text style={homeStyles.heroLabel}>Income</Text></View><Text style={[styles.amount,homeStyles.metricAmount]}>{money(data.actualIncome)}</Text></View>
        <View style={homeStyles.metric}><View style={styles.row}><ArrowUpRight color={color.lime} size={16}/><Text style={homeStyles.heroLabel}>Net expenses</Text></View><Text style={[styles.amount,homeStyles.metricAmount]}>{money(data.actualExpenses)}</Text></View>
      </View>
    </View>
    <View style={homeStyles.actions}>
      <QuickAction label="Add expense" icon={ArrowUpRight} onPress={()=>router.navigate({pathname:'/activity',params:{action:'expense'}})}/>
      <QuickAction label="Add income" icon={ArrowDownLeft} onPress={()=>router.navigate({pathname:'/activity',params:{action:'income'}})}/>
      <QuickAction label="Import PDF" icon={FileUp} onPress={()=>router.push('/statements')}/>
    </View>
    <View style={{...styles.surface,backgroundColor:color.mint,borderWidth:0}}>
      <View style={styles.row}><Nemo size={58} state={over?'concerned':'happy'}/><View style={{flex:1,gap:4}}><Text style={styles.kicker}>Nemo noticed</Text><Copy>{insight}</Copy></View></View>
      {data.recurringSubscriptions.count>0&&<Copy small>{`${data.recurringSubscriptions.count} subscription merchants also appeared last month. Their recorded charges total ${money(data.recurringSubscriptions.amount)} this month.`}</Copy>}
      {data.discretionary[0]&&<Copy small>{`If you want to free up money, start by reviewing ${data.discretionary[0].category.toLowerCase()}, where you recorded ${money(data.discretionary[0].amount)} in net spending.`}</Copy>}
      <Button subtle arrow onPress={()=>router.navigate('/nemo')}>Talk to Nemo</Button>
    </View>
    <View style={homeStyles.section}>
      <Heading>Spending categories</Heading>
      {spent.length?<>
        <View accessible={false} importantForAccessibility="no-hide-descendants" style={homeStyles.chart}>
          {topCategories.map((item,index)=><View key={item.category} style={{flex:item.amount/total,backgroundColor:chartColors[index]}}/>)}
          {otherAmount>0&&<View style={{flex:otherAmount/total,backgroundColor:color.line}}/>}
        </View>
        <View style={homeStyles.categories}>
          {topCategories.map((item,index)=><View key={item.category} style={[homeStyles.category,{backgroundColor:categoryColors[index]}]}>
            <View style={styles.row}><View style={[homeStyles.dot,{backgroundColor:chartColors[index]}]}/><Text style={[styles.small,homeStyles.flex]}>{item.category}</Text></View>
            <Text style={[styles.amount,homeStyles.categoryAmount]}>{money(item.amount)}</Text>
          </View>)}
        </View>
        {otherCategories.length>0&&<View style={styles.surface}>{otherCategories.map(item=><View style={styles.spread} key={item.category}><Copy small>{item.category}</Copy><Text style={[styles.small,styles.amount]}>{money(item.amount)}</Text></View>)}</View>}
      </>:<View style={styles.surface}><Copy small>No recorded expenses for this period.</Copy></View>}
    </View>
    <View style={homeStyles.section}>
      <View style={styles.spread}><Heading>Recent activity</Heading><Pressable accessibilityLabel="View all activity" accessibilityRole="button" onPress={()=>router.navigate('/activity')} style={homeStyles.link}><Text style={homeStyles.linkText}>View all</Text><ChevronRight size={15} color={color.green}/></Pressable></View>
      <View style={styles.surface}>{data.recent.length?data.recent.map(item=>{
        const Icon=item.type==='expense'?ArrowUpRight:item.type==='transfer'?ArrowLeftRight:ArrowDownLeft;
        return <View key={item.id} style={styles.spread}>
          <View style={[styles.row,homeStyles.flex]}><View style={homeStyles.activityIcon}><Icon size={16} color={color.green}/></View><View style={homeStyles.flex}><Copy>{item.description}</Copy><Copy small>{item.category} · {item.date}</Copy></View></View>
          <Text style={[styles.text,styles.amount]}>{item.type==='expense'?'−':item.type==='transfer'?'':'+'}{money(item.amount)}</Text>
        </View>;
      }):<Copy small>Transactions for this month will appear here.</Copy>}</View>
    </View>
    <View style={styles.surface}>
      <View style={styles.spread}><Heading>Monthly estimates</Heading><Text style={[styles.amount,{color:color.ink,fontSize:18}]}>{money(data.estimatedRemaining)}</Text></View>
      <Copy small>Income {money(data.estimateIncome)} · Expenses {money(data.estimateExpenses)}</Copy>
      {(data.missingExpenseCategories>0||data.unpricedIncomeSources>0)&&<Copy small>These estimates only include the amounts you’ve entered.</Copy>}
      <Copy small>Current savings {money(data.savings)}</Copy>
    </View>
    <Heading>Budget and goals</Heading>
    {data.budgets.length||data.goals.length?<View style={styles.surface}>
      {data.budgets.slice(0,3).map(item=><View key={item.id} style={styles.stack}><Copy>{item.category??'Monthly budget'}</Copy><Progress value={item.spent/item.amount} label={item.category??'Monthly budget'}/><Copy small>{item.remaining<0?`${money(-item.remaining)} over budget`:`${money(item.remaining)} remaining`}</Copy></View>)}
      {data.goals.slice(0,3).map(item=><View key={item.id} style={styles.stack}><Copy>{item.name}</Copy><Progress value={item.progress} label={item.name}/><Copy small>{money(item.saved)} of {money(item.target)}</Copy></View>)}
    </View>:<Copy small>Create a budget or savings goal to see progress here.</Copy>}
    <Button subtle arrow onPress={()=>router.navigate('/plan')}>Open Plan</Button>
  </Screen>;
}

function QuickAction({label,icon:Icon,onPress}:{label:string;icon:typeof ArrowUpRight;onPress:()=>void}){
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[homeStyles.action,pressed&&{opacity:0.72}]}>
    <View style={homeStyles.activityIcon}><Icon size={18} color={color.green}/></View>
    <Text style={homeStyles.actionLabel}>{label}</Text>
  </Pressable>;
}

const homeStyles=StyleSheet.create({
  flex:{flex:1},
  mascot:{width:62,height:62,alignItems:'center',justifyContent:'center',borderRadius:32,backgroundColor:color.mint},
  hero:{backgroundColor:color.green,backgroundImage:'linear-gradient(145deg, #244B38, #52744D)',padding:18,borderRadius:30,gap:19},
  period:{backgroundColor:'#172B2148',borderRadius:26},
  chevron:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  heroLabel:{fontSize:14,fontWeight:'600',color:color.white,flexShrink:1},
  heroNote:{fontSize:13,color:'#F0F5E9',lineHeight:19},
  balance:{color:color.white,fontSize:48,letterSpacing:-2.6},
  metrics:{flexDirection:'row',flexWrap:'wrap',gap:8},
  metric:{flex:1,minWidth:108,backgroundColor:'#172B2159',borderRadius:18,padding:12,gap:4},
  metricAmount:{fontSize:20,color:color.white},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:8},
  action:{flex:1,minWidth:86,alignItems:'center',justifyContent:'center',borderRadius:21,padding:9,gap:6,backgroundColor:color.white,borderWidth:1,borderColor:color.line},
  actionLabel:{fontSize:13,textAlign:'center',color:color.ink,fontWeight:'700'},
  section:{gap:10},
  chart:{height:12,flexDirection:'row',overflow:'hidden',borderRadius:8,backgroundColor:color.line},
  categories:{flexDirection:'row',flexWrap:'wrap',gap:8},
  category:{width:'48%',flexGrow:1,gap:8,padding:13,borderRadius:19},
  categoryAmount:{fontSize:20,color:color.ink},
  dot:{width:9,height:9,borderRadius:5},
  activityIcon:{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center',backgroundColor:color.mint},
  link:{minHeight:44,flexDirection:'row',alignItems:'center',gap:3},
  linkText:{fontSize:13,color:color.green,fontWeight:'700'},
});
