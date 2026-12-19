import {useQuery} from '@tanstack/react-query';
import {router,useFocusEffect} from 'expo-router';
import {useCallback,useEffect,useRef,useState,type ComponentRef} from 'react';
import {Alert,KeyboardAvoidingView,Platform,ScrollView,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import {authenticatedFetch,call,erase,errorText,localMonth,post,queryClient,useAccount,useRefresh} from '../../src/client';
import {Button,Chip,Copy,Heading,Input,Issue,Nemo,Title,color,styles} from '../../src/ui';
import {Purchase} from '../../src/purchase';
import {inlineText,replyLines,spokenReply} from '../../src/chat-format';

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
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const follow=useRef(true);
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
      const chunks=spokenReply(turn.answer).match(new RegExp(`[\\s\\S]{1,${limit}}`,'g')) ?? [];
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
    follow.current=true;
    setHistory(false);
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
  return <SafeAreaView style={styles.screen} edges={['top','left','right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==='ios'?'padding':undefined}>
      <View style={[styles.content,chatStyles.header]}>
        <View style={styles.spread}><Title>Nemo</Title><Nemo size={43} state={pending?'thinking':turns.data?.length?'happy':'idle'}/></View>
        <View style={chatStyles.toolbar}>
          <Chip label={history?'Close history':'History'} selected={history} onPress={()=>{
            follow.current=history;
            setHistory(!history);
            if(!history) scroll.current?.scrollTo({y:0,animated:false});
          }}/>
          <Chip label="New chat" onPress={()=>{if(!pending){follow.current=true;setId(undefined);setHistory(false);setText('');setError('');}}}/>
          {!purchase&&<Chip label="Check a purchase" onPress={()=>{follow.current=false;setPurchase(true);scroll.current?.scrollTo({y:0,animated:false});}}/>}
        </View>
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content,chatStyles.thread]}
        scrollEventThrottle={32} onScroll={({nativeEvent:{contentOffset,contentSize,layoutMeasurement}})=>{
          follow.current=contentSize.height-contentOffset.y-layoutMeasurement.height<60;
        }}
        onContentSizeChange={()=>{if(follow.current)scroll.current?.scrollToEnd({animated:false});}}>
    {history&&<View style={styles.surface}><Heading>Conversations</Heading>
      {threads.isPending?<Copy small>Loading history…</Copy>:threads.isError?<Issue message={errorText(threads.error)}/>:!threads.data?.length?<Copy small>No conversations yet.</Copy>:threads.data.map(item=><View key={item.id} style={styles.stack}>
        <Button subtle onPress={()=>{if(!pending){follow.current=true;setId(item.id);setHistory(false);setError('');}}}>{item.title}</Button>
        <Chip label="Delete conversation" onPress={()=>{if(!pending)remove(item);}}/>
      </View>)}
    </View>}
    {purchase&&<Purchase close={()=>setPurchase(false)}/>}
    {!enabled&&<View style={styles.surface}><Copy>Enable AI data sharing to let Nemo answer using your financial information.</Copy><Button subtle onPress={()=>router.navigate('/profile')}>Open privacy settings</Button></View>}
    {id&&turns.isPending&&<Copy small>Loading conversation…</Copy>}{turns.isError&&<Issue message={errorText(turns.error)}/>}
    {turns.data?.map(turn=><View key={turn.id} style={styles.stack}><Question text={turn.question}/><View style={styles.surface}>
      <Reply text={turn.answer}/>
      {Platform.OS!=='web'&&<View style={{alignSelf:'flex-start'}}><Chip label={speaking===turn.id?'Stop reading':'Read aloud'} onPress={()=>void readAloud(turn)}/></View>}
    </View></View>)}
    {!!pending&&<View style={styles.stack}><Question text={pending}/><View style={styles.surface}>
      {partial?<Reply text={partial}/>:<Copy small>Nemo is checking your financial information…</Copy>}
    </View></View>}
    {!id&&enabled&&!pending&&<View style={styles.stack}>
      {(more?examples:examples.slice(0,3)).map(item=><Chip key={item} label={item} onPress={()=>void send(item)}/>)}
      <Button subtle onPress={()=>setMore(!more)}>{more?'Fewer examples':'More example questions'}</Button>
    </View>}
    <Issue message={error}/>
      </ScrollView>
      {enabled&&<View style={[styles.content,chatStyles.composer]}>
        <View style={chatStyles.flex}>
          <Input hideLabel label="Message Nemo" placeholder="Ask a money question…" multiline maxLength={2000} value={text} onChangeText={setText} style={chatStyles.messageInput}/>
        </View>
        {pending?<Button subtle onPress={()=>active.current?.abort()}>Stop</Button>:<Button disabled={!text.trim()} onPress={()=>void send(text)}>Send</Button>}
      </View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Question({text}:{text:string}){
  return <View style={[styles.surface,chatStyles.question]}><Text style={chatStyles.questionText}>{text}</Text></View>;
}

function RichText({text}:{text:string}){
  return <>{inlineText(text).map((part,index)=>part.strong?<Text key={index} style={chatStyles.strong}>{part.text}</Text>:part.text)}</>;
}

function Reply({text}:{text:string}){
  return <View style={chatStyles.reply}>{replyLines(text).map((line,index)=>{
    if(line.kind==='row') return <View key={index} style={chatStyles.tableRow}>
      <View style={styles.spread}>
        <Text style={[chatStyles.body,chatStyles.flex]}><RichText text={line.label}/></Text>
        <Text style={[chatStyles.body,styles.amount]}><RichText text={line.value}/></Text>
      </View>
      {!!line.note&&<Copy small><RichText text={line.note}/></Copy>}
    </View>;
    if(line.kind==='bullet') return <View key={index} style={chatStyles.bullet}>
      <Text style={chatStyles.body}>{line.marker}</Text><Text style={[chatStyles.body,chatStyles.flex]}><RichText text={line.text}/></Text>
    </View>;
    return <Text key={index} style={[chatStyles.body,line.kind==='heading'&&chatStyles.strong]}><RichText text={line.text}/></Text>;
  })}</View>;
}

const chatStyles=StyleSheet.create({
  flex:{flex:1,minWidth:0},
  header:{gap:5,paddingTop:6,paddingBottom:8},
  toolbar:{flexDirection:'row',flexWrap:'wrap',gap:6},
  thread:{gap:12,paddingTop:6,paddingBottom:12},
  composer:{flexDirection:'row',alignItems:'flex-end',gap:8,paddingTop:6,paddingBottom:5},
  messageInput:{minHeight:48,maxHeight:104},
  question:{alignSelf:'flex-end',backgroundColor:color.green,borderWidth:0,maxWidth:'88%',padding:11},
  questionText:{color:color.white,fontSize:15,lineHeight:21},
  reply:{gap:6},
  body:{color:color.ink,fontSize:15,lineHeight:21},
  strong:{fontWeight:'700'},
  tableRow:{backgroundColor:color.paper,borderRadius:10,padding:8,gap:2},
  bullet:{flexDirection:'row',alignItems:'flex-start',gap:8},
});
