import {Tabs} from 'expo-router';
import {PlatformPressable} from 'expo-router/react-navigation';
import type {BottomTabBarButtonProps} from 'expo-router/tabs';
import {useEffect} from 'react';
import {CircleUserRound,House,List,MessageCircle,Target} from 'lucide-react-native';
import {StyleSheet,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {tabBarGap} from '../../src/tab-bar';
import {color} from '../../src/ui';
import {useAccount,useSession} from '../../src/client';
import {useSummary} from '../../src/finance';
import {setReminders} from '../../src/reminders';
import {usePushDevice} from '../../src/push-device';

export const unstable_settings={initialRouteName:'home'};
export default function Workspace(){
  const {bottom,left,right}=useSafeAreaInsets();
  const {width}=useWindowDimensions();
  const owner=useSession().session?.user.id;
  const prefs=useAccount().data?.preferences;
  const summary=useSummary();
  const goal=summary.data?.goals.find(item=>item.remaining>0)?.id;
  const loaded=!!summary.data;
  usePushDevice(owner,!!prefs?.spending);
  useEffect(()=>{
    if(prefs&&owner&&loaded) void setReminders(prefs,false,owner,goal).catch(()=>{});
  },[prefs,owner,goal,loaded]);
  const margin=Math.max(width*0.03,(width-540)/2,left,right);
  return <Tabs backBehavior="history" screenOptions={{
    headerShown:false,sceneStyle:{backgroundColor:color.paper},
    tabBarActiveTintColor:color.ink,tabBarInactiveTintColor:color.secondary,
    tabBarStyle:[tabStyles.bar,{start:margin,end:margin,bottom:bottom+tabBarGap}],
    tabBarBackground:()=><View style={tabStyles.pill}/>,
    tabBarButton:props=><DockButton {...props}/>,
    tabBarItemStyle:tabStyles.item,tabBarLabelStyle:tabStyles.label,
  }}>
  <Tabs.Screen name="home" options={{title:'Home',tabBarIcon:({focused})=><TabIcon icon={House} focused={focused}/>}}/>
  <Tabs.Screen name="activity" options={{title:'Activity',tabBarIcon:({focused})=><TabIcon icon={List} focused={focused}/>}}/>
  <Tabs.Screen name="nemo" options={{title:'Nemo',tabBarHideOnKeyboard:true,tabBarIcon:({focused})=><TabIcon icon={MessageCircle} focused={focused} accent/>}}/>
  <Tabs.Screen name="plan" options={{title:'Plan',tabBarIcon:({focused})=><TabIcon icon={Target} focused={focused}/>}}/>
  <Tabs.Screen name="profile" options={{title:'Profile',tabBarIcon:({focused})=><TabIcon icon={CircleUserRound} focused={focused}/>}}/>
</Tabs>;}

function DockButton(props:BottomTabBarButtonProps){
  return <PlatformPressable {...props} android_ripple={{color:'#264A3722',borderless:false}}
    pressOpacity={0.72} style={[props.style,tabStyles.hitArea]}/>;
}

function TabIcon({icon:Icon,focused,accent=false}:{icon:typeof House;focused:boolean;accent?:boolean}){
  return <View style={[tabStyles.icon,focused?tabStyles.selected:accent&&tabStyles.accent]}>
    <Icon size={19} strokeWidth={2} color={focused?color.white:accent?color.ink:color.secondary}/>
  </View>;
}

const tabStyles=StyleSheet.create({
  bar:{position:'absolute',height:62,backgroundColor:'transparent',borderTopWidth:0,elevation:0,paddingHorizontal:5,paddingTop:5,paddingBottom:0,borderRadius:30,overflow:'hidden'},
  pill:{flex:1,backgroundColor:color.white,borderColor:color.line,borderWidth:1,borderRadius:30},
  item:{borderRadius:24},
  hitArea:{borderRadius:30,overflow:'hidden'},
  label:{fontWeight:'700',fontSize:10},
  icon:{width:43,height:25,alignItems:'center',justifyContent:'center',borderRadius:20},
  selected:{backgroundColor:color.green},
  accent:{backgroundColor:color.lime},
});
