import {router} from 'expo-router';
import {useState} from 'react';
import {Alert,Switch,View} from 'react-native';
import type {Preferences} from '@nemo/contracts';
import {auth,authRedirect,call,erase,errorText,put,useAccount,useRefresh,useSession} from '../../src/client';
import {clearReminders,setReminders} from '../../src/reminders';
import {useSummary} from '../../src/finance';
import {unregisterPushDevice} from '../../src/push-device';
import {Button,Copy,Heading,Issue,Loading,Nemo,Screen,Title,styles} from '../../src/ui';

const labels={budget:'Monthly budget reminders',savings:'Savings goal reminders',spending:'Spending limit alerts',summary:'Monthly financial summaries',ai:'AI data sharing'};
export default function Profile(){
  const {session}=useSession();
  const account=useAccount();
  const summary=useSummary();
  const refresh=useRefresh();
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [working,setWorking]=useState<Preferences>();
  const data=account.data;
  const prefs=working??data?.preferences;
  const run=async(task:()=>Promise<void>)=>{
    setBusy(true);setError('');setStatus('');
    try{await task();}catch(problem){setError(errorText(problem));}finally{setBusy(false);setWorking(undefined);}
  };
  const toggle=(key:keyof Preferences)=>{
    if(!prefs||busy) return;
    const next={...prefs,[key]:!prefs[key]};
    setWorking(next);
    void run(async()=>{
      await call('/preferences',put(next));
      if(key!=='ai'&&session){const note=await setReminders(next,true,session.user.id,summary.data?.goals.find(item=>item.remaining>0)?.id);if(note)setStatus(note);}
      await refresh('account');
    });
  };
  const row=(key:keyof Preferences)=><View key={key} style={[styles.spread,{minHeight:48}]}><View style={{flex:1}}><Copy>{labels[key]}</Copy></View><Switch accessibilityLabel={labels[key]} value={prefs?.[key]??false} disabled={busy} onValueChange={()=>toggle(key)} trackColor={{true:'#729363'}}/></View>;
  if(account.isPending) return <Loading/>;
  if(!data) return <Screen tab><Title>Profile</Title><Issue message={errorText(account.error)}/><Button onPress={()=>void account.refetch()}>Try again</Button></Screen>;
  return <Screen tab>
    <View style={styles.spread}><View style={{flex:1}}><Title>Profile</Title><Copy>{data.profile.name}</Copy><Copy small>{session?.user.email}</Copy></View><Nemo size={78}/></View>
    <Button subtle onPress={()=>router.push('/financial-profile')}>Edit personal and financial profile</Button>
    <Button subtle onPress={()=>router.push('/statements')}>Manage bank statements</Button>
    <Button subtle onPress={()=>router.navigate({pathname:'/nemo',params:{history:'1'}})}>Manage conversations</Button>
    <View style={styles.surface}><Heading>Notifications</Heading>{(['budget','savings','spending','summary'] as const).map(row)}
      <Copy small>Reminders use this device’s time. Opening a monthly summary shows recorded finances for that period.</Copy>
      <Button subtle onPress={()=>router.push('/monthly-summary')}>View last month’s summary</Button>
    </View>
    <View style={styles.surface}><Heading>Privacy</Heading>
      {row('ai')}
      <Copy small>Opting in shares questions and selected financial summaries with Groq. Voice setup also sends your recording for transcription. Statement categorization can share generic spending keywords. Read aloud uses your device’s speech engine. Disabling AI data sharing stops new AI requests.</Copy>
      <Copy small>Statement files and conversations are stored in your account. You can delete each statement file or conversation separately. Deleting a statement does not remove its confirmed transactions.</Copy>
    </View>
    <Issue message={error}/>{status&&<Copy small>{status}</Copy>}
    <View style={styles.surface}><Heading>Account</Heading>
      <Button subtle busy={busy} onPress={()=>void run(async()=>{
        if(!session?.user.email) throw new Error('Your account does not have an email address.');
        const {error}=await auth.auth.resetPasswordForEmail(session.user.email,{redirectTo:authRedirect()});
        if(error) throw error;
        setStatus('Check your email for the password reset link.');
      })}>Send password reset email</Button>
      <Button subtle disabled={busy} onPress={()=>void run(async()=>{
        if(session)await unregisterPushDevice(session.user.id).catch(()=>{});
        await clearReminders();
        const {error}=await auth.auth.signOut({scope:'local'});
        if(error) throw error;
      })}>Log out</Button>
      <Button subtle disabled={busy} onPress={()=>Alert.alert('Delete your account?','Your financial records, statements, and conversations will be permanently removed.',[
        {text:'Cancel',style:'cancel'},{text:'Delete account',style:'destructive',onPress:()=>void run(async()=>{
          await call('/account',erase);await clearReminders();await auth.auth.signOut({scope:'local'});
        })}
      ])}>Delete account</Button>
    </View>
  </Screen>;
}
