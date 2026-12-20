import {Stack,router} from 'expo-router';
import {QueryClientProvider} from '@tanstack/react-query';
import {StatusBar} from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import {reloadAppAsync} from 'expo';
import {ActivityIndicator,Image,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {useEffect,useState,type ReactNode} from 'react';
import {id,month} from '@nemo/contracts';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaView} from 'react-native-safe-area-context';
import {CircleAlert} from 'lucide-react-native';
import {apiRoot,auth,errorText,localMonth,queryClient,renderHostedApi,SessionProvider,useAccount,useSession} from '../src/client';
import {Button,color,Copy,Heading,Issue,styles} from '../src/ui';
import {clearReminders} from '../src/reminders';
import {shiftMonth} from '../src/finance';
import {useSpendingAlerts} from '../src/spending-alerts';
import nemoWave from '../assets/nemo-wave.png';

void SplashScreen.preventAutoHideAsync().catch(()=>{});
function Navigation({openNotes}:{openNotes:()=>void}){
  const {ready,session,recovery}=useSession();
  const account=useAccount();
  const [restoreTimedOut,setRestoreTimedOut]=useState(false);
  const [leaving,setLeaving]=useState(false);
  const [actionError,setActionError]=useState('');
  const complete=!!account.data?.profile.complete;
  const needsAccount=!!session&&!recovery&&!account.data;
  const owner=session?.user.id;
  const preferences=account.data?.preferences;
  useSpendingAlerts(owner,complete&&!recovery&&!!preferences?.spending);
  useEffect(()=>{void SplashScreen.hideAsync().catch(()=>{});},[]);
  useEffect(()=>{
    if(ready) return;
    const timer=setTimeout(()=>setRestoreTimedOut(true),18_000);
    return ()=>clearTimeout(timer);
  },[ready]);
  useEffect(()=>{if(ready&&recovery) router.replace('/auth');},[ready,recovery]);
  useEffect(()=>{
    if(!session||recovery||!complete||Platform.OS==='web') return;
    const open=(response:Notifications.NotificationResponse)=>{
      const data=response.notification.request.content.data;
      if(data?.owner===session.user.id){
        if(data.kind==='monthlyBudget') router.navigate({pathname:'/plan',params:{month:localMonth(),section:'budget'}});
        if(data.kind==='goal'&&id.safeParse(data.goal).success) router.navigate({pathname:'/plan',params:{goal:String(data.goal)}});
        if(data.kind==='budgetAlert'&&id.safeParse(data.budget).success&&month.safeParse(data.month).success) router.navigate({pathname:'/plan',params:{month:String(data.month),budget:String(data.budget)}});
        if(data.kind==='summary'){
          const date=new Date(response.notification.date);
          const notificationMonth=Number.isFinite(date.getTime())?localMonth(date):localMonth();
          router.navigate({pathname:'/monthly-summary',params:{month:shiftMonth(notificationMonth,-1)}});
        }
      }
      Notifications.clearLastNotificationResponse();
    };
    const last=Notifications.getLastNotificationResponse();
    if(last) open(last);
    const listener=Notifications.addNotificationResponseReceivedListener(open);
    return ()=>listener.remove();
  },[session,recovery,complete]);
  useEffect(()=>{if(ready&&!owner)void clearReminders().catch(()=>{});},[ready,owner]);
  if(!ready){
    if(!restoreTimedOut) return <StartupPage title="Starting Nemo" message="Restoring your session." pending openNotes={openNotes}/>;
    return <StartupPage title="Couldn’t restore your session" message="Check your internet connection, then try reopening Nemo." openNotes={openNotes}>
      <Issue message={actionError}/>
      <Button onPress={()=>void reloadAppAsync().catch(problem=>setActionError(errorText(problem)))}>Reload app</Button>
    </StartupPage>;
  }
  if(needsAccount){
    if(account.isPending) return <StartupPage title="Connecting to Nemo"
      message={renderHostedApi?'The demo server may take about a minute to wake up.':'Loading your account.'} pending openNotes={openNotes}/>;
    const signOut=async()=>{
      setLeaving(true);setActionError('');
      try{
        const {error}=await auth.auth.signOut({scope:'local'});
        if(error) throw error;
      }catch(problem){setActionError(errorText(problem));}
      finally{setLeaving(false);}
    };
    return <StartupPage title="Couldn’t load your account" openNotes={openNotes}>
      <Issue message={errorText(account.error)}/>
      {/^http:\/\/192\.168\./.test(apiRoot)&&<Copy>Check that Nemo’s API is running on your computer and that your phone is on the same Wi-Fi.</Copy>}
      <Issue message={actionError}/>
      <Button disabled={leaving} onPress={()=>{setActionError('');void account.refetch();}}>Try again</Button>
      <Button subtle busy={leaving} onPress={()=>void signOut()}>Sign out</Button>
    </StartupPage>;
  }
  return <Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:color.paper},animation:'fade'}}>
    <Stack.Protected guard={!session||recovery}><Stack.Screen name="index"/><Stack.Screen name="auth"/></Stack.Protected>
    <Stack.Protected guard={!session&&!recovery}><Stack.Screen name="tour"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&!complete}><Stack.Screen name="setup"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&complete}><Stack.Screen name="(tabs)"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&complete}><Stack.Screen name="financial-profile"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&complete}><Stack.Screen name="monthly-summary"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery}><Stack.Screen name="statements"/></Stack.Protected>
  </Stack>;
}


function StartupPage({title,message,pending=false,openNotes,children}:{
  title:string;message?:string;pending?:boolean;openNotes:()=>void;children?:ReactNode;
}){
  return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={startupStyles.page}>
      <View style={startupStyles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open developer notes" onPress={openNotes}
          style={({pressed})=>[startupStyles.notesButton,pressed&&{backgroundColor:color.mint}]}>
          <CircleAlert size={23} color={color.green}/>
        </Pressable>
      </View>
      <View style={startupStyles.center}>
        <View style={startupStyles.mascot}><Image source={nemoWave} accessible={false} resizeMode="contain" style={startupStyles.artwork}/></View>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={startupStyles.title}>{title}</Text>
        {message&&<Text style={startupStyles.message}>{message}</Text>}
        {pending&&<ActivityIndicator size="small" color={color.green} accessibilityLabel="Loading" style={startupStyles.spinner}/>}
        {children&&<View style={startupStyles.controls}>{children}</View>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

function DeveloperNotes({visible,close}:{visible:boolean;close:()=>void}){
  return <Modal animationType="fade" transparent visible={visible} onRequestClose={close} presentationStyle="overFullScreen">
    <SafeAreaView style={startupStyles.overlay}>
      <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={close}/>
      <View accessibilityViewIsModal style={startupStyles.dialog}>
        <Heading>Developer notes</Heading>
        <ScrollView style={startupStyles.notesScroll} contentContainerStyle={startupStyles.notes}>
          <Copy>Nemo is a zero-budget evaluation demo using Render Free, Supabase, and Groq’s free tier. Use synthetic financial data when testing.</Copy>
          <View style={startupStyles.note}>
            <Text style={startupStyles.noteTitle}>Startup</Text>
            <Copy small>Render sleeps after 15 minutes of inactivity. The first request can take about a minute while the server wakes.</Copy>
          </View>
          <View style={startupStyles.note}>
            <Text style={startupStyles.noteTitle}>AI quotas</Text>
            <Copy small>Groq quotas may temporarily pause chat, voice transcription, and AI-assisted categorization. Manual finance tools remain available while the API is online.</Copy>
          </View>
          <View style={startupStyles.note}>
            <Text style={startupStyles.noteTitle}>Bank statements</Text>
            <Copy small>Render accepts PDFs up to 10 MB and 30 pages. Large scans can take longer or time out. Vercel Functions cap request bodies at 4.5 MB and would need a separate upload path for larger PDFs.</Copy>
          </View>
        </ScrollView>
        <Button onPress={close}>Close</Button>
      </View>
    </SafeAreaView>
  </Modal>;
}

const startupStyles=StyleSheet.create({
  page:{flexGrow:1,width:'100%',maxWidth:600,alignSelf:'center',paddingHorizontal:20,paddingVertical:12},
  toolbar:{alignItems:'flex-end'},
  notesButton:{width:48,height:48,borderRadius:24,borderWidth:1,borderColor:color.line,backgroundColor:color.white,alignItems:'center',justifyContent:'center'},
  center:{flex:1,alignItems:'center',justifyContent:'center',paddingVertical:32,gap:10},
  mascot:{width:130,height:130,borderRadius:65,backgroundColor:color.mint,alignItems:'center',justifyContent:'center',marginBottom:6},
  artwork:{width:148,height:148},
  title:{...styles.title,textAlign:'center',fontSize:30,letterSpacing:-1.1},
  message:{...styles.text,color:color.secondary,textAlign:'center',maxWidth:310},
  spinner:{marginTop:10},
  controls:{width:'100%',maxWidth:360,gap:8,marginTop:4},
  overlay:{flex:1,justifyContent:'center',alignItems:'center',padding:18,backgroundColor:'#172B2188'},
  dialog:{...styles.surface,width:'100%',maxWidth:450,maxHeight:'92%',padding:18,gap:12},
  notesScroll:{flexGrow:0,flexShrink:1},
  notes:{gap:12},
  note:{gap:3},
  noteTitle:{color:color.ink,fontSize:15,fontWeight:'700'},
});

export default function Root(){
  const [notesOpen,setNotesOpen]=useState(false);
  return <GestureHandlerRootView style={{flex:1}}>
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <StatusBar style="dark"/>
        <Navigation openNotes={()=>setNotesOpen(true)}/>
        <DeveloperNotes visible={notesOpen} close={()=>setNotesOpen(false)}/>
      </SessionProvider>
    </QueryClientProvider>
  </GestureHandlerRootView>;
}
