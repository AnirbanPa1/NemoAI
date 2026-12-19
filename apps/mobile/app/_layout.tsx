import {Stack,router} from 'expo-router';
import {QueryClientProvider} from '@tanstack/react-query';
import {StatusBar} from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import {reloadAppAsync} from 'expo';
import {Platform} from 'react-native';
import {useEffect,useState} from 'react';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {apiRoot,auth,errorText,queryClient,renderHostedApi,SessionProvider,useAccount,useSession} from '../src/client';
import {Button,color,Copy,Issue,Loading,Screen,Title} from '../src/ui';
import {setReminders} from '../src/reminders';

void SplashScreen.preventAutoHideAsync().catch(()=>{});
function Navigation(){
  const {ready,session,recovery}=useSession();
  const account=useAccount();
  const [restoreTimedOut,setRestoreTimedOut]=useState(false);
  const [leaving,setLeaving]=useState(false);
  const [actionError,setActionError]=useState('');
  const complete=!!account.data?.profile.complete;
  const needsAccount=!!session&&!recovery&&!account.data;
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
      if(data?.route==='/plan') router.navigate('/plan');
      if(data?.route==='/home') router.navigate({pathname:'/home',params:data.previous?{previous:'1'}:{}});
      Notifications.clearLastNotificationResponse();
    };
    const last=Notifications.getLastNotificationResponse();
    if(last) open(last);
    const listener=Notifications.addNotificationResponseReceivedListener(open);
    return ()=>listener.remove();
  },[session,recovery,complete]);
  useEffect(()=>{
    if(session&&account.data&&complete) void setReminders(account.data.preferences,false).catch(()=>{});
  },[session?.user.id,complete]);
  if(!ready){
    if(!restoreTimedOut) return <Loading/>;
    return <Screen><Title>Couldn’t restore your session</Title>
      <Copy>Check your internet connection, then try reopening Nemo.</Copy>
      <Issue message={actionError}/>
      <Button onPress={()=>void reloadAppAsync().catch(problem=>setActionError(errorText(problem)))}>Reload app</Button>
    </Screen>;
  }
  if(needsAccount){
    if(account.isPending) return renderHostedApi?<Screen><Title>Connecting to Nemo</Title>
      <Copy>The server may take about a minute to wake up.</Copy>
    </Screen>:<Loading/>;
    const signOut=async()=>{
      setLeaving(true);setActionError('');
      try{
        const {error}=await auth.auth.signOut({scope:'local'});
        if(error) throw error;
      }catch(problem){setActionError(errorText(problem));}
      finally{setLeaving(false);}
    };
    return <Screen><Title>Couldn’t load your account</Title>
      <Issue message={errorText(account.error)}/>
      {/^http:\/\/192\.168\./.test(apiRoot)&&<Copy>Check that Nemo’s API is running on your computer and that your phone is on the same Wi-Fi.</Copy>}
      <Issue message={actionError}/>
      <Button disabled={leaving} onPress={()=>{setActionError('');void account.refetch();}}>Try again</Button>
      <Button subtle busy={leaving} onPress={()=>void signOut()}>Sign out</Button>
    </Screen>;
  }
  return <Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:color.paper},animation:'fade'}}>
    <Stack.Protected guard={!session||recovery}><Stack.Screen name="index"/><Stack.Screen name="auth"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&!complete}><Stack.Screen name="setup"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&complete}><Stack.Screen name="(tabs)"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery&&complete}><Stack.Screen name="financial-profile"/></Stack.Protected>
    <Stack.Protected guard={!!session&&!recovery}><Stack.Screen name="statements"/></Stack.Protected>
  </Stack>;
}
export default function Root(){return <GestureHandlerRootView style={{flex:1}}><QueryClientProvider client={queryClient}><SessionProvider><StatusBar style="dark"/><Navigation/></SessionProvider></QueryClientProvider></GestureHandlerRootView>;}
