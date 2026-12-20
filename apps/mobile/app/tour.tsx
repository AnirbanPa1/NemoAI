import {useCallback,useState} from 'react';
import {router,useFocusEffect} from 'expo-router';
import {BackHandler,Pressable,StyleSheet,Text,View} from 'react-native';
import {Bell,Calculator,ChartNoAxesColumn,FileUp,House,List,MessageCircle,PiggyBank,ReceiptText,Target,Wallet} from 'lucide-react-native';
import {Back,Button,Copy,Nemo,Screen,Title,color,styles} from '../src/ui';

const pages=[
  {
    label:'Home',icon:House,title:'See where your money goes',
    description:'Open Home for a monthly view of what came in, what went out, and what you have left from recorded activity.',
    tools:[[Wallet,'Recorded cash flow'],[ChartNoAxesColumn,'Spending by category']],
  },
  {
    label:'Activity',icon:List,title:'Keep your transactions together',
    description:'Open Activity to add income or expenses. Use Import PDF to preview your statement and review the transactions before saving.',
    tools:[[ReceiptText,'Add or edit transactions'],[FileUp,'Preview and import a PDF']],
  },
  {
    label:'Plan',icon:Target,title:'Make a plan for your money',
    description:'Set spending limits and record progress toward your savings goals in Plan. Manage reminders in Profile.',
    tools:[[PiggyBank,'Budgets and savings goals'],[Bell,'Reminder preferences']],
  },
  {
    label:'Nemo',icon:MessageCircle,title:'Ask Nemo about your money',
    description:'Ask questions about your recorded finances in the Nemo tab. Open Chat tools to see how a purchase might affect your cash flow.',
    tools:[[MessageCircle,'Financial questions and follow-ups'],[Calculator,'Check a purchase']],
  },
] as const;

export default function Tour(){
  const [step,setStep]=useState(0);
  const page=pages[step]!;
  const finish=()=>router.replace({pathname:'/auth',params:{mode:'signup'}});
  const back=useCallback(()=>{
    if(step>0) setStep(step-1);
    else if(router.canGoBack())router.back();
    else router.replace('/');
  },[step]);
  useFocusEffect(useCallback(()=>{
    const listener=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(step===0)return false;
      back();
      return true;
    });
    return ()=>listener.remove();
  },[step,back]));
  const Icon=page.icon;
  const last=step===pages.length-1;

  return <Screen contentStyle={tourStyles.content}>
    <View style={styles.spread}>
      <Back onPress={back}/>
      <Pressable accessibilityRole="button" onPress={finish} style={tourStyles.skip}>
        <Text style={tourStyles.skipText}>Skip tour</Text>
      </Pressable>
    </View>
    <View style={tourStyles.main}>
      <View style={tourStyles.card}>
        <View style={styles.spread}>
          <View style={tourStyles.destination}><Icon color={color.green} size={20}/><Text style={tourStyles.destinationLabel}>{page.label}</Text></View>
          <Nemo state={last?'welcoming':'encouraging'} size={58}/>
        </View>
        {page.tools.map(([Tool,name])=><View key={name} style={tourStyles.tool}>
          <Tool size={19} color={color.green}/>
          <View style={tourStyles.toolLabel}><Copy>{name}</Copy></View>
        </View>)}
      </View>
      <Title>{page.title}</Title>
      <Copy>{page.description}</Copy>
    </View>
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`Page ${step+1} of ${pages.length}`} style={tourStyles.pagination}>
      {pages.map((feature,index)=><View key={feature.label} style={[tourStyles.dot,index===step&&tourStyles.currentDot]}/>)}
    </View>
    <Button arrow onPress={last?finish:()=>setStep(step+1)}>{last?'Create account':'Next'}</Button>
  </Screen>;
}

const tourStyles=StyleSheet.create({
  content:{flexGrow:1,gap:16},
  main:{flexGrow:1,justifyContent:'center',gap:12,paddingVertical:8},
  skip:{minHeight:48,justifyContent:'center',paddingHorizontal:12},
  skipText:{color:color.green,fontSize:15,fontWeight:'700'},
  card:{backgroundColor:color.mint,borderRadius:22,padding:14,gap:8},
  destination:{flexDirection:'row',alignItems:'center',gap:8},
  destinationLabel:{color:color.green,fontSize:16,fontWeight:'700'},
  tool:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:color.white,borderRadius:12,padding:10},
  toolLabel:{flex:1},
  pagination:{flexDirection:'row',justifyContent:'center',alignItems:'center',gap:6,minHeight:18},
  dot:{width:8,height:8,borderRadius:4,backgroundColor:color.line},
  currentDot:{width:24,backgroundColor:color.green},
});
