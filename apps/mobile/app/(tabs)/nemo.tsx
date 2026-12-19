import {useQuery} from '@tanstack/react-query';
import {router,useFocusEffect} from 'expo-router';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Platform,Text,View} from 'react-native';
import * as Speech from 'expo-speech';
import {History,Plus} from 'lucide-react-native';
import {authenticatedFetch,call,erase,errorText,localMonth,post,queryClient,useAccount,useRefresh} from '../../src/client';
import {Button,Chip,Copy,Heading,Input,Issue,Nemo,Screen,Title,color,styles} from '../../src/ui';
import {Purchase} from '../../src/purchase';

type Turn={id:string;question:string;answer:string};
type Thread={id:string;title:string};
const examples=['How much money do I have left this month?','Where am I spending most of my money?','How much should I save from my paycheck?','Can I afford to spend more this month?','How much am I spending on subscriptions?','How can I reduce my monthly expenses?','What are my biggest financial commitments?','Am I spending more than I earn?'];
export default function Chat(){
  const [id,setId]=useState<string>();
  const [history,setHistory]=useState(false);
  const [text,setText]=useState('');
  const [pending,setPending]=useState('');
  const [partial,setPartial]=useState('');
  const active=useRef<AbortController>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  const [error,setError]=useState('');
  const [speaking,setSpeaking]=useState<string>();
  const speechSession=useRef(0);
  const stopSpeech=useCallback(()=>{
    speechSession.current++;
    setSpeaking(undefined);
    return Speech.stop();
  },[]);
  useFocusEffect(useCallback(()=>()=>{void stopSpeech().catch(()=>{});},[stopSpeech]));
  const readAloud=async(turn:Turn)=>{
    setError('');
    try {
      await stopSpeech();
      if(speaking===turn.id) return;
      const current=++speechSession.current;
      setSpeaking(turn.id);
      const limit=Math.min(2000,Speech.maxSpeechInputLength);
      const chunks=turn.answer.match(new RegExp(`[\\s\\S]{1,${limit}}`,'g')) ?? [];
      for(const [index,chunk] of chunks.entries()) {
        Speech.speak(chunk,{
          onDone:()=>{if(index===chunks.length-1&&current===speechSession.current) setSpeaking(undefined);},
          onError:()=>{if(current===speechSession.current){setSpeaking(undefined);setError('Your device could not read this response aloud.');}},
        });
      }
    }catch{setSpeaking(undefined);setError('Your device could not start speech.');}
  };
  const [more,setMore]=useState(false);
  const [purchase,setPurchase]=useState(false);
  const account=useAccount();
  const refresh=useRefresh();
  const threads=useQuery({queryKey:['conversations'],enabled:history,queryFn:()=>call<Thread[]>('/conversations')});
  const turns=useQuery({queryKey:['turns',id],enabled:!!id,queryFn:()=>call<Turn[]>('/conversations/'+id)});
  const send=async(message:string)=>{
    if(!message.trim()||pending) return;
    if(/afford|purchase|buy\b|spend more/i.test(message)) setPurchase(true);
    setError('');setPending(message.trim());setPartial('');
    const controller=new AbortController();
    active.current=controller;
    try{
      const result=await authenticatedFetch('/chat',{
        ...post({conversationId:id,message,period:localMonth()}),
        headers:{Accept:'application/x-ndjson'},signal:controller.signal
      },true);
      const reader=result.body?.getReader();
      if(!reader) throw new Error('Nemo could not open a response stream.');
      const decoder=new TextDecoder();
      let buffer='';
      let response:{conversationId:string;turn:Turn}|undefined;
      try{
        for(;;){
          const {value,done}=await reader.read();
          if(done) break;
          buffer+=decoder.decode(value,{stream:true});
          const lines=buffer.split('\n');
          buffer=lines.pop()??'';
          for(const line of lines){
            if(!line) continue;
            const event=JSON.parse(line);
            if(event.type==='delta') setPartial(previous=>previous+event.value);
            if(event.type==='error') {
              const wait=typeof event.retryAfter==='number'&&event.retryAfter>0&&event.retryAfter<=60 ? ` Try again in about ${event.retryAfter} seconds.` : '';
              throw new Error(event.message+wait);
            }
            if(event.type==='done') response=event.result;
          }
        }
      }finally{await reader.cancel().catch(()=>{});}
      if(!response) throw new Error('Nemo’s response was interrupted. Try again.');
      queryClient.setQueryData<Turn[]>(['turns',response.conversationId],list=>[...(list??[]),response.turn]);
      setId(response.conversationId);setText('');
      await refresh('conversations');
    }catch(problem){if(!controller.signal.aborted) setError(errorText(problem));}finally{active.current=null;setPending('');setPartial('');}
  };
  const remove=(thread:Thread)=>Alert.alert('Delete conversation?','This removes all messages in this conversation.',[
    {text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void (async()=>{
      try{await call('/conversations/'+thread.id,erase);if(id===thread.id)setId(undefined);queryClient.removeQueries({queryKey:['turns',thread.id]});await refresh('conversations');}
      catch(problem){setError(errorText(problem));}
    })()},
  ]);
  const enabled=account.data?.preferences.ai;
  return <Screen tab>
    <View style={styles.spread}><View><Text style={styles.kicker}>Your money companion</Text><Title>Nemo</Title></View><Nemo size={76} state={pending?'thinking':turns.data?.length?'happy':'idle'}/></View>
    <View style={styles.row}><History size={18} color={color.green}/><Chip label={history?'Close history':'History'} selected={history} onPress={()=>setHistory(!history)}/><Plus size={18} color={color.green}/><Chip label="New chat" onPress={()=>{if(!pending){setId(undefined);setHistory(false);setText('');setError('');}}}/></View>
    {history&&<View style={styles.surface}><Heading>Conversations</Heading>
      {threads.isPending?<Copy small>Loading history…</Copy>:threads.isError?<Issue message={errorText(threads.error)}/>:!threads.data?.length?<Copy small>No conversations yet.</Copy>:threads.data.map(item=><View key={item.id} style={styles.stack}>
        <Button subtle onPress={()=>{if(!pending){setId(item.id);setHistory(false);setError('');}}}>{item.title}</Button>
        <Chip label="Delete conversation" onPress={()=>{if(!pending)remove(item);}}/>
      </View>)}
    </View>}
    {!id&&!pending&&<View style={{...styles.surface,backgroundColor:color.mint}}><Heading>What’s on your mind?</Heading><Copy>Ask about your spending, what’s left this month, or a purchase you’re thinking about.</Copy></View>}
    {!enabled&&<View style={styles.surface}><Copy>Enable AI data sharing to let Nemo answer using your financial information.</Copy><Button subtle onPress={()=>router.navigate('/profile')}>Open privacy settings</Button></View>}
    {id&&turns.isPending&&<Copy small>Loading conversation…</Copy>}{turns.isError&&<Issue message={errorText(turns.error)}/>}
    {turns.data?.map(turn=><View key={turn.id} style={styles.stack}><View style={{...styles.surface,alignSelf:'flex-end',backgroundColor:color.green,borderWidth:0,maxWidth:'88%'}}><Text style={{color:color.white,fontSize:16,lineHeight:23}}>{turn.question}</Text></View><View style={styles.surface}>
      <Copy>{turn.answer}</Copy>
      {Platform.OS!=='web'&&<Chip label={speaking===turn.id?'Stop reading':'Read aloud'} onPress={()=>void readAloud(turn)}/>}
    </View></View>)}
    {!!pending&&<View style={styles.surface}><Copy>{pending}</Copy>{partial?<Copy>{partial}</Copy>:<Copy small>Nemo is checking your financial information…</Copy>}<Chip label="Stop response" onPress={()=>active.current?.abort()}/></View>}
    {!id&&enabled&&!pending&&<View style={styles.stack}>
      {(more?examples:examples.slice(0,3)).map(item=><Chip key={item} label={item} onPress={()=>void send(item)}/>)}
      <Button subtle onPress={()=>setMore(!more)}>{more?'Fewer examples':'More example questions'}</Button>
    </View>}
    {purchase?<Purchase close={()=>setPurchase(false)}/>:<Button subtle onPress={()=>setPurchase(true)}>Check a purchase</Button>}
    <Issue message={error}/>
    {enabled&&<><Input label="Message Nemo" placeholder="Ask a money question…" multiline maxLength={2000} value={text} onChangeText={setText}/><Button busy={!!pending} disabled={!text.trim()} onPress={()=>void send(text)}>Send message</Button></>}
  </Screen>;
}
