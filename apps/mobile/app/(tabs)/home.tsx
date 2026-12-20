import {router,useLocalSearchParams} from 'expo-router';
import {useEffect,useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight,ChevronDown,ChevronLeft,ChevronRight,ChevronUp,FileUp} from 'lucide-react-native';
import {errorText,formatMoney,localMonth,useAccount} from '../../src/client';
import {monthName,shiftMonth,useSummary} from '../../src/finance';
import {useWorkspace} from '../../src/workspace';
import {Button,Copy,Heading,Issue,Loading,Nemo,Progress,Screen,Title,color,styles} from '../../src/ui';

const chartColors=['#31533C','#628258','#829E65','#B0C481'];
const categoryPreview=3;
export default function Home(){
  const {previous}=useLocalSearchParams<{previous?:string}>();
  const {period,setPeriod}=useWorkspace();
  const [spendingExpanded,setSpendingExpanded]=useState(false);
  const [estimatesExpanded,setEstimatesExpanded]=useState(false);
  const [insightExpanded,setInsightExpanded]=useState(false);
  useEffect(()=>{
    if(previous){setPeriod(shiftMonth(localMonth(),-1));router.setParams({previous:undefined});}
  },[previous,setPeriod]);
  const summary=useSummary(period);
  const account=useAccount();
  const data=summary.data;
  if(summary.isPending) return <Loading/>;
  if(!data) return <Screen tab><Title>Home</Title><Issue message={errorText(summary.error)}/><Button onPress={()=>void summary.refetch()}>Try again</Button></Screen>;

  const money = (value: number | null) =>
    formatMoney(value, data.currency);

  const hasRecordedActivity =
    data.recordedCoverage.incomeEntries > 0 ||
    data.recordedCoverage.expenseEntries > 0 ||
    data.recordedCoverage.statementEntries > 0;

  const useEstimates = !hasRecordedActivity;

  const displayedIncome = useEstimates
    ? data.estimateIncome
    : data.actualIncome;

  const displayedExpenses = useEstimates
    ? data.estimateExpenses
    : data.actualExpenses;

  const displayedRemaining = useEstimates
    ? data.estimatedRemaining
    : data.actualRemaining;

  const partialEstimate =
    data.missingExpenseCategories > 0 ||
    data.unpricedIncomeSources > 0 ||
    data.commitments.some(
      item => !item.includedInExpenses && item.amount === null
    ) ||
    data.estimateIncome === null ||
    data.estimateExpenses === null;

  const partialRecorded =
    data.actualIncome === null ||
    data.actualExpenses === null;

  const spent = (
    useEstimates
      ? (data.estimateBreakdown ?? [])
      : data.breakdown
  ).filter(item => item.amount > 0);
  const topCategories=spent.slice(0,chartColors.length);
  const otherAmount=spent.slice(chartColors.length).reduce((sum,item)=>sum+item.amount,0);
  const over=data.budgets.find(item=>item.remaining<0);
  const overall=data.budgets.find(item=>item.category===null);
  const activeGoal=data.goals.find(item=>item.remaining>0);
  const name=account.data?.profile.name?.trim().split(/\s+/)[0];
  const insight = useEstimates
    ? spent[0]
      ? `${spent[0].category} is your largest estimated monthly expense at ${money(spent[0].amount)}.`
      : displayedIncome !== null
        ? `Your estimated monthly income is ${money(displayedIncome)}.`
        : 'Complete your financial profile to get personalized insights.'
    : over
      ? `${over.category ?? 'Monthly budget'} is ${money(-over.remaining)} over budget.`
      : spent[0]
        ? `${spent[0].category} was your largest recorded spending category.`
        : 'Add transactions to discover your spending patterns.';
  return <Screen tab contentStyle={homeStyles.content}>
    <View style={styles.spread}>
      <View style={homeStyles.flex}><Title>{name?'Hi, '+name+'.':'Home'}</Title></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Talk to Nemo" onPress={()=>router.navigate('/nemo')} style={homeStyles.mascot}>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Nemo size={42} state={over?'concerned':data.goals.some(goal=>goal.remaining===0)?'happy':(displayedRemaining ?? 0) > 0 ? 'encouraging' : 'idle'}/></View>
      </Pressable>
    </View>

      <View style={homeStyles.hero}>
        <View style={homeStyles.period}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => setPeriod(shiftMonth(period, -1))}
            style={homeStyles.chevron}
          >
            <ChevronLeft size={17} color={color.white} />
          </Pressable>

          <Text style={homeStyles.heroLabel}>
            {monthName(data.month)}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => setPeriod(shiftMonth(period, 1))}
            style={homeStyles.chevron}
          >
            <ChevronRight size={17} color={color.white} />
          </Pressable>
        </View>

        <Text style={homeStyles.heroLabel}>
          {useEstimates
            ? 'Estimated monthly surplus'
            : 'Recorded cash flow'}
        </Text>

        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          minimumFontScale={0.55}
          style={[styles.amount, homeStyles.balance]}
        >
          {money(displayedRemaining)}
        </Text>

        <Text style={homeStyles.heroLabel}>
          {useEstimates
            ? 'Based on your financial profile'
            : 'Recorded income minus recorded expenses'}
        </Text>

        <View style={homeStyles.metrics}>
          <View style={homeStyles.metric}>
            <Text style={homeStyles.heroLabel}>
              {useEstimates ? 'Expected income' : 'Income'}
            </Text>

            <Text style={[styles.amount, homeStyles.metricAmount]}>
              {money(displayedIncome)}
            </Text>
          </View>

          <View style={homeStyles.metric}>
            <Text style={homeStyles.heroLabel}>
              {useEstimates ? 'Expected expenses' : 'Net expenses'}
            </Text>

            <Text style={[styles.amount, homeStyles.metricAmount]}>
              {money(displayedExpenses)}
            </Text>
          </View>
        </View>

        {((useEstimates && partialEstimate) ||
          (!useEstimates && partialRecorded)) && (
          <Text style={homeStyles.coverageNote}>
            {useEstimates
              ? 'Partial estimate · Some planned amounts are missing.'
              : 'Incomplete records · Some financial amounts are not yet recorded.'}
          </Text>
        )}
      </View>
      <View style={homeStyles.actions}>
        <QuickAction label="Add expense" icon={ArrowUpRight} onPress={()=>router.navigate({pathname:'/activity',params:{action:'expense'}})}/>
        <QuickAction label="Add income" icon={ArrowDownLeft} onPress={()=>router.navigate({pathname:'/activity',params:{action:'income'}})}/>
        <QuickAction label="Import PDF" icon={FileUp} onPress={()=>router.push('/statements')}/>
      </View>
    <View style={[styles.surface,homeStyles.section]}>
      <View style={[styles.spread,homeStyles.sectionHeader]}>
        <Heading>
          {useEstimates ? 'Expected spending' : 'Spending'}
        </Heading>
        {spent.length>categoryPreview&&<Pressable accessibilityRole="button" accessibilityLabel={spendingExpanded?'Show fewer spending categories':'Show all spending categories'}
          accessibilityState={{expanded:spendingExpanded}} onPress={()=>setSpendingExpanded(!spendingExpanded)} style={homeStyles.link}>
          <Text style={homeStyles.linkText}>{spendingExpanded?'Show less':'See all'}</Text>
          {spendingExpanded?<ChevronUp size={14} color={color.green}/>:<ChevronDown size={14} color={color.green}/>}
        </Pressable>}
      </View>
      {spent.length?<><View accessible={false} importantForAccessibility="no-hide-descendants" style={homeStyles.chart}>
        {topCategories.map((item,index)=><View key={item.category} style={{flex:item.amount,backgroundColor:chartColors[index]}}/>)}
        {otherAmount>0&&<View style={{flex:otherAmount,backgroundColor:color.line}}/>}
      </View>
      {(spendingExpanded?spent:spent.slice(0,categoryPreview)).map((item,index)=><View style={[styles.spread,homeStyles.categoryRow]} key={item.category}>
        <View style={[homeStyles.labelRow,homeStyles.flex]}><View style={[homeStyles.dot,{backgroundColor:chartColors[index]??color.line}]}/><Text style={[homeStyles.body,homeStyles.flex]}>{item.category}</Text></View>
        <Text style={[homeStyles.body,styles.amount]}>{money(item.amount)}</Text>
      </View>)}</>:<Copy small>
        {useEstimates
          ? displayedExpenses === 0
            ? 'Your estimated expenses are zero.'
            : displayedExpenses === null
              ? 'No expense estimates have been provided.'
              : 'Estimated spending breakdown is unavailable.'
          : displayedExpenses === null
            ? 'No recorded expenses for this period.'
            : 'No positive net spending categories for this period.'}
      </Copy>}
    </View>
    <View style={[styles.surface,homeStyles.section]}>
      <View style={[styles.spread,homeStyles.sectionHeader]}><Heading>Recent activity</Heading>
        <Pressable accessibilityLabel="View all activity for this month" accessibilityRole="button" onPress={()=>router.navigate({pathname:'/activity',params:{month:data.month}})} style={homeStyles.link}>
          <Text style={homeStyles.linkText}>View all</Text><ChevronRight size={14} color={color.green}/>
        </Pressable>
      </View>
      {data.recent.length?data.recent.slice(0,2).map(item=>{
        const Icon=item.type==='expense'?ArrowUpRight:item.type==='transfer'?ArrowLeftRight:ArrowDownLeft;
        return <View key={item.id} style={[styles.spread,homeStyles.activityRow]}>
          <View style={[homeStyles.labelRow,homeStyles.flex]}>
            <View style={homeStyles.activityIcon}><Icon size={15} color={color.green}/></View>
            <View style={homeStyles.flex}><Text numberOfLines={1} style={homeStyles.body}>{item.description}</Text><Text style={homeStyles.meta}>{item.category+' · '+item.date}</Text></View>
          </View>
          <Text style={[homeStyles.body,styles.amount]}>{item.type==='expense'?'−':item.type==='transfer'?'':'+'}{money(item.amount)}</Text>
        </View>;
      }):<Copy small>{useEstimates ? 'Add a transaction or import a statement to start tracking actual finances.' : 'No transactions recorded this month.'}</Copy>}
    </View>
    <View style={[styles.surface,homeStyles.details]}>
      {!useEstimates && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: estimatesExpanded }}
            onPress={() => setEstimatesExpanded(!estimatesExpanded)}
            style={[styles.spread, homeStyles.detailRow]}
          >
            <Text style={[homeStyles.body, homeStyles.flex]}>
              Monthly estimates
            </Text>

            <Text style={[homeStyles.body, styles.amount]}>
              {money(data.estimatedRemaining)}
            </Text>

            {estimatesExpanded
              ? <ChevronUp size={15} color={color.green} />
              : <ChevronDown size={15} color={color.green} />}
          </Pressable>

          {estimatesExpanded && (
            <View style={homeStyles.detailContent}>
              <Copy small>
                Income {money(data.estimateIncome)} ·
                Expenses {money(data.estimateExpenses)}
              </Copy>

              {partialEstimate && (
                <Copy small>
                  Partial estimate · Some planned amounts are missing.
                </Copy>
              )}
            </View>
          )}
        </>
      )}
      <View style={[styles.spread,homeStyles.detailRow]}><Text style={[homeStyles.body,homeStyles.flex]}>Current savings</Text><Text style={[homeStyles.body,styles.amount]}>{money(data.savings)}</Text></View>
      <View style={styles.divider}/>
      <Pressable accessibilityRole="button" onPress={()=>router.navigate('/plan')} style={[styles.spread,homeStyles.detailRow]}>
        <Text style={[homeStyles.body,homeStyles.flex]}>Budgets and goals</Text>
        {overall&&<Text style={[homeStyles.meta,{flexShrink:1}]}>{money(Math.abs(overall.remaining))+(overall.remaining<0?' over budget':' left')}</Text>}
        <ChevronRight size={15} color={color.green}/>
      </Pressable>
      {activeGoal&&<Pressable accessibilityRole="button" accessibilityLabel={`Savings goal ${activeGoal.name}, ${money(activeGoal.remaining)} to go`} onPress={()=>router.navigate({pathname:'/plan',params:{goal:activeGoal.id}})} style={[homeStyles.detailContent,{paddingBottom:12}]}>
        <View style={styles.spread}><Text style={[homeStyles.body,homeStyles.flex]}>{activeGoal.name}</Text><Text style={homeStyles.meta}>{money(activeGoal.remaining)} to go</Text></View>
        <Progress label={activeGoal.name} value={activeGoal.progress}/>
      </Pressable>}
    </View>
    <View style={[styles.surface,homeStyles.insight]}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Nemo insight. '+insight} accessibilityState={{expanded:insightExpanded}} onPress={()=>setInsightExpanded(!insightExpanded)} style={[styles.spread,homeStyles.detailRow]}>
        <View style={homeStyles.flex}><Text style={homeStyles.insightLabel}>Nemo insight</Text><Text style={homeStyles.meta}>{insight}</Text></View>
        {insightExpanded?<ChevronUp size={15} color={color.green}/>:<ChevronDown size={15} color={color.green}/>}
      </Pressable>
      {insightExpanded&&<View style={homeStyles.detailContent}>
        {data.recurringSubscriptions.count>0&&<Copy small>{data.recurringSubscriptions.count} subscription merchants also appeared last month. Their recorded charges total {money(data.recurringSubscriptions.amount)} this month.</Copy>}
        {data.discretionary[0]&&<Copy small>Review {data.discretionary[0].category.toLowerCase()}, where you recorded {money(data.discretionary[0].amount)} in net spending.</Copy>}
        {(useEstimates || over || spent[0]) && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (useEstimates) {
                router.push('/financial-profile');
              } else if (over) {
                router.navigate({
                  pathname: '/plan',
                  params: {
                    month: data.month,
                    budget: over.id,
                  },
                });
              } else {
                router.navigate({
                  pathname: '/activity',
                  params: {
                    month: data.month,
                    category: spent[0]?.category,
                  },
                });
              }
            }}
            style={homeStyles.link}
          >
            <Text style={homeStyles.linkText}>
              {useEstimates
                ? 'Review financial profile'
                : over
                  ? 'Review budget'
                  : 'View matching transactions'}
            </Text>

            <ChevronRight size={14} color={color.green} />
          </Pressable>
        )}
      </View>}
    </View>
  </Screen>;
}

function QuickAction({label,icon:Icon,onPress}:{label:string;icon:typeof ArrowUpRight;onPress:()=>void}){
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[homeStyles.action,pressed&&{backgroundColor:color.mint}]}>
    <Icon size={16} color={color.green}/>
    <Text style={homeStyles.actionLabel}>{label}</Text>
  </Pressable>;
}

const homeStyles=StyleSheet.create({
  content:{gap:9,paddingTop:6},
  flex:{flex:1,minWidth:0},
  mascot:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:22,backgroundColor:color.mint},
  hero:{backgroundColor:color.green,backgroundImage:'linear-gradient(145deg, #244B38, #52744D)',paddingHorizontal:14,paddingBottom:10,borderRadius:20,gap:1},
  period:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginHorizontal:-8},
  chevron:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  heroLabel:{fontSize:13,fontWeight:'600',color:'#F0F5E9',flexShrink:1},
  coverageNote:{fontSize:11,fontWeight:'500',color:'#F0F5E9',marginTop:5,lineHeight:16},
  balance:{color:color.white,fontSize:37,letterSpacing:-1.8},
  metrics:{flexDirection:'row',flexWrap:'wrap',gap:14,borderTopWidth:1,borderTopColor:'#FFFFFF40',paddingTop:6,marginTop:4},
  metric:{flex:1,minWidth:100,gap:1},
  metricAmount:{fontSize:16,color:color.white},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:6},
  action:{flex:1,minWidth:84,minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',borderRadius:14,paddingHorizontal:5,gap:4,backgroundColor:color.white,borderWidth:1,borderColor:color.line},
  actionLabel:{fontSize:12,textAlign:'center',color:color.ink,fontWeight:'700',flexShrink:1},
  section:{paddingHorizontal:12,paddingTop:1,paddingBottom:8,gap:3},
  sectionHeader:{minHeight:40},
  chart:{height:7,flexDirection:'row',overflow:'hidden',borderRadius:4,backgroundColor:color.line,marginBottom:4},
  labelRow:{flexDirection:'row',alignItems:'center',gap:7},
  categoryRow:{minHeight:19},
  dot:{width:7,height:7,borderRadius:4},
  body:{fontSize:14,color:color.ink},
  meta:{fontSize:12,color:color.secondary},
  activityRow:{minHeight:38},
  activityIcon:{width:29,height:29,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:color.mint},
  link:{minHeight:44,flexDirection:'row',alignItems:'center',gap:3},
  linkText:{fontSize:13,color:color.green,fontWeight:'700'},
  details:{gap:0,paddingVertical:0,paddingHorizontal:12},
  detailRow:{minHeight:44,gap:6},
  detailContent:{gap:5,paddingBottom:8},
  insight:{paddingVertical:3,paddingHorizontal:12,backgroundColor:color.mint},
  insightLabel:{fontSize:13,color:color.ink,fontWeight:'700'},
});
