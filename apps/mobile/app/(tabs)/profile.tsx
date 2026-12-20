import {router} from 'expo-router';
import {useRef,useState} from 'react';
import {Alert,I18nManager,Pressable,StyleSheet,View} from 'react-native';
import Animated,{interpolateColor,useAnimatedStyle,useDerivedValue,withTiming} from 'react-native-reanimated';
import type {Preferences} from '@nemo/contracts';
import {auth,authRedirect,call,erase,errorText,put,queryClient,useAccount,useSession,type Account} from '../../src/client';
import {clearReminders,setReminders} from '../../src/reminders';
import {useSummary} from '../../src/finance';
import {unregisterPushDevice} from '../../src/push-device';
import {
  UserRoundPen,
  FileText,
  MessagesSquare,
  KeyRound,
  LogOut,
  Trash2,
} from 'lucide-react-native';
import {
  Button,
  CircleAction,
  Copy,
  Heading,
  Issue,
  Loading,
  Nemo,
  Screen,
  Title,
  color,
  styles,
} from '../../src/ui';

const labels={budget:'Monthly budget reminders',savings:'Savings goal reminders',spending:'Spending limit alerts',summary:'Monthly financial summaries',ai:'AI data sharing'};
const switchColors={off:'#EBF0EC',outline:'#7B9182'};
const thumbTravel=I18nManager.isRTL?-20:20;

function PreferenceSwitch({label,checked,disabled,onPress}:{label:string;checked:boolean;disabled:boolean;onPress:()=>void}){
  const progress=useDerivedValue(()=>withTiming(checked?1:0,{duration:160}));
  const track=useAnimatedStyle(()=>({
    backgroundColor:interpolateColor(progress.value,[0,1],[switchColors.off,color.green]),
    borderColor:interpolateColor(progress.value,[0,1],[switchColors.outline,color.green]),
  }));
  const thumb=useAnimatedStyle(()=>({
    backgroundColor:interpolateColor(progress.value,[0,1],[color.secondary,color.white]),
    transform:[{translateX:progress.value*thumbTravel}],
  }));

  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{checked,disabled}}
    disabled={disabled} onPress={onPress} style={[styles.spread,switchStyles.row]}>
    <View style={switchStyles.label}><Copy>{label}</Copy></View>
    <Animated.View style={[switchStyles.track,track]}>
      <Animated.View style={[switchStyles.thumb,thumb]}/>
    </Animated.View>
  </Pressable>;
}

export default function Profile(){
  const {session}=useSession();
  const account=useAccount();
  const summary=useSummary();
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [working,setWorking]=useState<Preferences>();
  const data=account.data;
  const prefs=working??data?.preferences;
  const run=async(task:()=>Promise<void>)=>{
    if(running.current) return;
    running.current=true;
    setBusy(true);setError('');setStatus('');
    try{await task();}catch(problem){setError(errorText(problem));}finally{running.current=false;setBusy(false);setWorking(undefined);}
  };
  const toggle=(key:keyof Preferences)=>{
    if(!prefs||!session||running.current) return;
    const next={...prefs,[key]:!prefs[key]};
    setWorking(next);
    void run(async()=>{
      const saved=await call<Preferences>('/preferences',put(next));
      try{
        if(key!=='ai'){
          const goal=summary.data?.goals.find(item=>item.remaining>0)?.id;
          const note=await setReminders(saved,saved[key],session.user.id,goal);
          if(note)setStatus(note);
        }
      }catch{
        setStatus('Preference saved. This device couldn’t update its reminders.');
      }finally{
        const queryKey=['account',session.user.id];
        await queryClient.cancelQueries({queryKey,exact:true});
        queryClient.setQueryData<Account>(queryKey,current=>current&&{...current,preferences:saved});
      }
    });
  };
  const row=(key:keyof Preferences)=><PreferenceSwitch key={key} label={labels[key]} checked={prefs?.[key]??false} disabled={busy} onPress={()=>toggle(key)}/>;
  if(account.isPending) return <Loading/>;
  if(!data) return <Screen tab><Title>Profile</Title><Issue message={errorText(account.error)}/><Button onPress={()=>void account.refetch()}>Try again</Button></Screen>;
  return <Screen tab>
    <View style={styles.spread}><View style={{flex:1}}><Title>Profile</Title><Copy>{data.profile.name}</Copy><Copy small>{session?.user.email}</Copy></View><Nemo size={78}/></View>
    {/* <Button subtle onPress={()=>router.push('/financial-profile')}>Edit personal and financial profile</Button>
    <Button subtle onPress={()=>router.push('/statements')}>Manage bank statements</Button>
    <Button subtle onPress={()=>router.navigate({pathname:'/nemo',params:{history:'1'}})}>Manage conversations</Button> */}
      <View style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        paddingVertical: 8,
      }}>
        <CircleAction
          icon={UserRoundPen}
          label="Edit profile"
          accessibilityLabel="Edit personal and financial profile"
          onPress={() => router.push('/financial-profile')}
        />

        <CircleAction
          icon={FileText}
          label="Statements"
          accessibilityLabel="Manage bank statements"
          onPress={() => router.push('/statements')}
        />

        <CircleAction
          icon={MessagesSquare}
          label="Conversations"
          accessibilityLabel="Manage conversations"
          onPress={() => router.navigate({
            pathname: '/nemo',
            params: { history: '1' },
          })}
        />
      </View>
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
    {/* <View style={styles.surface}><Heading>Account</Heading>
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
    </View> */}
    <View style={styles.surface}>
      <Heading>Account</Heading>

      <View style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        paddingVertical: 8,
      }}>
        <CircleAction
          icon={KeyRound}
          label="Reset password"
          accessibilityLabel="Send password reset email"
          busy={busy}
          onPress={() => void run(async () => {
            if (!session?.user.email) {
              throw new Error(
                'Your account does not have an email address.'
              );
            }

            const { error } =
              await auth.auth.resetPasswordForEmail(
                session.user.email,
                { redirectTo: authRedirect() }
              );

            if (error) throw error;

            setStatus(
              'Check your email for the password reset link.'
            );
          })}
        />

        <CircleAction
          icon={LogOut}
          label="Log out"
          disabled={busy}
          onPress={() => void run(async () => {
            if (session) {
              await unregisterPushDevice(session.user.id)
                .catch(() => {});
            }

            await clearReminders();

            const { error } = await auth.auth.signOut({
              scope: 'local',
            });

            if (error) throw error;
          })}
        />

        <CircleAction
          icon={Trash2}
          label="Delete account"
          danger
          disabled={busy}
          onPress={() => Alert.alert(
            'Delete your account?',
            'Your financial records, statements, and conversations will be permanently removed.',
            [
              {
                text: 'Cancel',
                style: 'cancel',
              },
              {
                text: 'Delete account',
                style: 'destructive',
                onPress: () => void run(async () => {
                  await call('/account', erase);
                  await clearReminders();
                  await auth.auth.signOut({
                    scope: 'local',
                  });
                }),
              },
            ]
          )}
        />
      </View>
    </View>
  </Screen>;
}

const switchStyles=StyleSheet.create({
  row:{minHeight:48},
  label:{flex:1},
  track:{width:46,height:26,borderWidth:1,borderRadius:13,justifyContent:'center'},
  thumb:{marginStart:3,width:18,height:18,borderRadius:9},
});
