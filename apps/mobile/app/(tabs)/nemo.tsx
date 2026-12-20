import {useQuery} from '@tanstack/react-query';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {useCallback,useEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {ActivityIndicator,Alert,Keyboard,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import {ArrowDown,ArrowUp,ArrowUpRight,Calculator,ChevronRight,FileUp,History,List,Plus,Square,SquarePen,Trash2,Volume2,VolumeX,X} from 'lucide-react-native';
import {authenticatedFetch,call,erase,errorText,localMonth,post,queryClient,useAccount,useRefresh} from '../../src/client';
import {Button,Copy,Heading,Issue,Nemo,color,styles} from '../../src/ui';
import {Purchase} from '../../src/purchase';
import {inlineText,replyLines,spokenReply} from '../../src/chat-format';
import {useTabBarClearance} from '../../src/tab-bar';

type Turn={id:string;question:string;answer:string};
type Thread={id:string;title:string};
type Sheet='history'|'tools'|'purchase'|'prompts';
const examples=['How much money do I have left this month?','Where am I spending most of my money?','How much should I save from my paycheck?','Can I afford to spend more this month?','How much am I spending on subscriptions?','How can I reduce my monthly expenses?','What are my biggest financial commitments?','Am I spending more than I earn?'];
const suggestions=[{label:'What’s left this month?',prompt:examples[0]!},{label:'Where am I spending most?',prompt:examples[1]!}];
export default function Chat(){
  const {history}=useLocalSearchParams<{history?:string}>();
  const {top}=useSafeAreaInsets();
  const tabClearance=useTabBarClearance();
  const [id,setId]=useState<string>();
  const [sheet,setSheet]=useState<Sheet>();
  const [text,setText]=useState('');
  const [composing,setComposing]=useState(false);
  const [keyboardShown,setKeyboardShown]=useState(()=>Keyboard.isVisible());
  const [inputHeight,setInputHeight]=useState(44);
  const [pending,setPending]=useState('');
  const [partial,setPartial]=useState('');
  const active=useRef<AbortController>(null);
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const composer=useRef<ComponentRef<typeof TextInput>>(null);
  const follow=useRef(true);
  const [awayFromLatest,setAwayFromLatest]=useState(false);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    if(Platform.OS==='web') return;
    const show=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillShow':'keyboardDidShow',()=>setKeyboardShown(true));
    const hide=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillHide':'keyboardDidHide',()=>setKeyboardShown(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  const [error,setError]=useState('');
  const [speaking,setSpeaking]=useState<string>();
  const [reading,setReading]=useState<string>();
  const speechSession=useRef(0);
  const stopSpeech=useCallback(()=>{
    speechSession.current++;
    setSpeaking(undefined);
    setReading(undefined);
    return Speech.stop();
  },[]);
  useFocusEffect(useCallback(()=>()=>{void stopSpeech().catch(()=>{});},[stopSpeech]));
  useEffect(()=>{if(history==='1'){setSheet('history');router.setParams({history:undefined});}},[history]);
  const readAloud=async(turn:Turn)=>{
    setError('');
    try {
      await stopSpeech();
      if(reading===turn.id) return;
      const current=++speechSession.current;
      const limit=Math.min(2000,Speech.maxSpeechInputLength);
      const chunks=spokenReply(turn.answer).match(new RegExp(`[\\s\\S]{1,${limit}}`,'g')) ?? [];
      if(!chunks.length) return;
      setReading(turn.id);
      for(const [index,chunk] of chunks.entries()) {
        Speech.speak(chunk,{
          onStart:()=>{if(current===speechSession.current)setSpeaking(turn.id);},
          onDone:()=>{if(index===chunks.length-1&&current===speechSession.current){setSpeaking(undefined);setReading(undefined);}},
          onStopped:()=>{if(current===speechSession.current){setSpeaking(undefined);setReading(undefined);}},
          onError:()=>{if(current===speechSession.current){void stopSpeech().catch(()=>{});setError('Your device could not read this response aloud.');}},
        });
      }
    }catch{setSpeaking(undefined);setReading(undefined);setError('Your device could not start speech.');}
  };
  const account=useAccount();
  const refresh=useRefresh();
  const threads=useQuery({queryKey:['conversations'],enabled:sheet==='history',queryFn:()=>call<Thread[]>('/conversations')});
  const turns=useQuery({queryKey:['turns',id],enabled:!!id,queryFn:()=>call<Turn[]>('/conversations/'+id)});
  const enabled=!!account.data?.preferences.ai;
  const openSheet=(next:Sheet)=>{Keyboard.dismiss();setSheet(next);};
  const selectPrompt=(prompt:string)=>{
    setSheet(undefined);setText(prompt);setError('');
    if(!sheet) composer.current?.focus();
  };
  const selectThread=(next?:string)=>{
    if(active.current) return;
    void stopSpeech().catch(()=>{});
    follow.current=true;setAwayFromLatest(false);setId(next);setSheet(undefined);setText('');setError('');
  };
  const send=async(message:string)=>{
    const question=message.trim();
    if(!enabled||!question||active.current) return;
    follow.current=true;
    setAwayFromLatest(false);
    setError('');setPending(question);setPartial('');setText('');
    const controller=new AbortController();
    active.current=controller;
    try{
      const result=await authenticatedFetch('/chat',{
        ...post({conversationId:id,message:question,period:localMonth()}),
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
      const {conversationId,turn}=response;
      queryClient.setQueryData<Turn[]>(['turns',conversationId],list=>[...(list??[]).filter(item=>item.id!==turn.id),turn]);
      setId(conversationId);
      void refresh('conversations').catch(()=>{});
    }catch(problem){
      setText(draft=>draft||question);
      if(!controller.signal.aborted) setError(errorText(problem));
    }finally{active.current=null;setPending('');setPartial('');}
  };
  const remove=(thread:Thread)=>Alert.alert('Delete conversation?','This removes all messages in this conversation.',[
    {text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void (async()=>{
      try{await call('/conversations/'+thread.id,erase);if(id===thread.id)setId(undefined);queryClient.removeQueries({queryKey:['turns',thread.id]});await refresh('conversations');}
      catch(problem){setError(errorText(problem));}
    })()},
  ]);
  return <SafeAreaView style={styles.screen} edges={['top','left','right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==='web'?undefined:'padding'} keyboardVerticalOffset={top}>
      <View style={[styles.content,chatStyles.header]}>
        <ChatIcon icon={History} label="Conversation history" onPress={()=>openSheet('history')}/>
        <Text accessibilityRole="header" style={chatStyles.chatName}>Nemo</Text>
        <ChatIcon icon={SquarePen} label="New chat" disabled={!!pending} onPress={()=>selectThread()}/>
      </View>
      <View style={chatStyles.flex}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.content,chatStyles.thread]}
          scrollEventThrottle={32} onScroll={({nativeEvent:{contentOffset,contentSize,layoutMeasurement}})=>{
            const nearEnd=contentSize.height-contentOffset.y-layoutMeasurement.height<72;
            if(follow.current!==nearEnd){follow.current=nearEnd;setAwayFromLatest(!nearEnd);}
          }}
          onContentSizeChange={()=>{if(follow.current)scroll.current?.scrollToEnd({animated:false});}}>
          {!id&&!pending&&<View style={chatStyles.empty}>
            <View style={chatStyles.mascot}><Nemo size={118} state="happy"/></View>
            <Text accessibilityRole="header" style={chatStyles.emptyTitle}>Ask Nemo about your money</Text>
            {enabled&&!composing&&<View style={chatStyles.suggestions}>{suggestions.map(({label,prompt})=><Pressable key={label} accessibilityRole="button"
              onPress={()=>selectPrompt(prompt)} style={({pressed})=>[chatStyles.suggestion,pressed&&chatStyles.pressed]}>
              <Text style={chatStyles.suggestionText}>{label}</Text><ArrowUpRight size={15} color={color.green}/>
            </Pressable>)}</View>}
          </View>}
          {id&&turns.isPending&&<View style={chatStyles.status}><ActivityIndicator color={color.green}/><Copy small>Loading conversation…</Copy></View>}
          {turns.isError&&<View style={styles.surface}><Issue message={errorText(turns.error)}/><Button subtle onPress={()=>void turns.refetch()}>Retry conversation</Button></View>}
          {turns.data?.map(turn=><View key={turn.id} style={chatStyles.exchange}>
            <Question text={turn.question}/>
            <View style={chatStyles.assistant}>
              <Reply text={turn.answer}/>
              {Platform.OS!=='web'&&<View style={styles.row}>
                <ChatIcon icon={reading===turn.id?VolumeX:Volume2} label={reading===turn.id?'Stop reading':'Read aloud'} onPress={()=>void readAloud(turn)}/>
                {speaking===turn.id&&<Nemo size={42} state="speaking"/>}
              </View>}
            </View>
          </View>)}
          {!!pending&&<View style={chatStyles.exchange}>
            <Question text={pending}/>
            <View style={chatStyles.assistant}><View style={chatStyles.status}>
              <Nemo size={42} state={partial?'responding':'thinking'}/>
              {!partial&&<Copy small>Nemo is checking your financial information…</Copy>}
            </View>{partial&&<Reply text={partial}/>}</View>
          </View>}
        </ScrollView>
        {!!id&&awayFromLatest&&<View style={chatStyles.jump}>
          <ChatIcon icon={ArrowDown} label="Jump to latest message" onPress={()=>{follow.current=true;setAwayFromLatest(false);scroll.current?.scrollToEnd({animated:true});}}/>
        </View>}
      </View>
      <View style={[styles.content,chatStyles.footer,!keyboardShown&&{paddingBottom:tabClearance+8}]}>
        <Issue message={error}/>
        {!enabled&&<Pressable accessibilityRole="button" onPress={()=>router.navigate('/profile')} style={chatStyles.optIn}>
          <Text style={chatStyles.suggestionText}>Enable AI chat in Privacy</Text><ChevronRight size={15} color={color.green}/>
        </Pressable>}
        <View style={chatStyles.composer}>
          <ChatIcon icon={Plus} label="Chat tools" onPress={()=>openSheet('tools')}/>
          <TextInput ref={composer} accessibilityLabel="Message Nemo" placeholder="Ask Nemo…" placeholderTextColor={color.secondary}
            editable={enabled} multiline rows={Platform.OS==='web'?1:undefined} maxLength={2000} value={text} onChangeText={setText}
            style={[chatStyles.messageInput,{height:text?inputHeight:44}]}
            onContentSizeChange={({nativeEvent:{contentSize}})=>setInputHeight(Math.min(110,Math.max(44,Math.ceil(contentSize.height))))}
            onFocus={()=>setComposing(true)} onBlur={()=>setComposing(false)}
            onKeyPress={event=>{
              if(Platform.OS!=='web'||event.nativeEvent.key!=='Enter'||(event as typeof event&{shiftKey?:boolean}).shiftKey) return;
              event.preventDefault();
              void send(text);
            }}/>
          {pending?<ChatIcon filled icon={Square} label="Stop response" onPress={()=>active.current?.abort()}/>:
            <ChatIcon filled icon={ArrowUp} label="Send message" disabled={!enabled||!text.trim()} onPress={()=>void send(text)}/>}
        </View>
      </View>
    </KeyboardAvoidingView>
    {sheet&&<ChatPanel title={{history:'Conversations',tools:'Chat tools',purchase:'Purchase calculator',prompts:'Example questions'}[sheet]} drawer={sheet==='history'} close={()=>setSheet(undefined)}>
      {sheet==='history'&&(threads.isPending?<Copy small>Loading history…</Copy>:threads.isError?<Issue message={errorText(threads.error)}/>:
        !threads.data?.length?<Copy small>No conversations yet.</Copy>:threads.data.map(item=><View key={item.id} style={[chatStyles.threadRow,id===item.id&&chatStyles.selectedThread]}>
          <Pressable accessibilityRole="button" disabled={!!pending} onPress={()=>selectThread(item.id)} style={chatStyles.threadLink}>
            <Text style={chatStyles.body} numberOfLines={2}>{item.title}</Text>
          </Pressable>
          <ChatIcon icon={Trash2} label={'Delete conversation '+item.title} disabled={!!pending} onPress={()=>remove(item)}/>
        </View>))}
      {sheet==='tools'&&<>
        <ToolRow icon={Calculator} label="Check a purchase" onPress={()=>setSheet('purchase')}/>
        <ToolRow icon={FileUp} label="Import a bank statement" onPress={()=>{setSheet(undefined);router.push('/statements');}}/>
        {enabled&&<ToolRow icon={List} label="Example questions" onPress={()=>setSheet('prompts')}/>}
      </>}
      {sheet==='purchase'&&<Purchase close={()=>setSheet(undefined)} showHeading={false}/>}
      {sheet==='prompts'&&examples.map(example=><ToolRow key={example} icon={ArrowUpRight} label={example} onPress={()=>selectPrompt(example)}/>)}
    </ChatPanel>}
  </SafeAreaView>;
}

function ChatIcon({icon:Icon,label,onPress,filled=false,disabled=false}:{
  icon:typeof Plus;label:string;onPress:()=>void;filled?:boolean;disabled?:boolean;
}){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[chatStyles.icon,filled&&chatStyles.filled,disabled&&chatStyles.disabled,pressed&&{opacity:0.72}]}>
    <Icon size={filled?19:20} color={filled?color.white:color.green}/>
  </Pressable>;
}

function ChatPanel({title,drawer,close,children}:{title:string;drawer:boolean;close:()=>void;children:ReactNode}){
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <KeyboardAvoidingView style={chatStyles.backdrop} behavior={Platform.OS==='ios'?'padding':undefined}>
      <Pressable accessible={false} importantForAccessibility="no" onPress={close} style={StyleSheet.absoluteFill}/>
      <SafeAreaView style={[chatStyles.panel,drawer?chatStyles.drawer:chatStyles.sheet]} accessibilityViewIsModal edges={drawer?['top','bottom','left']:['bottom','left','right']}>
        <View style={styles.spread}><Heading>{title}</Heading><ChatIcon icon={X} label={'Close '+title.toLowerCase()} onPress={close}/></View>
        <ScrollView keyboardShouldPersistTaps="handled" style={chatStyles.panelScroll} contentContainerStyle={chatStyles.panelBody}>{children}</ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

function ToolRow({icon:Icon,label,onPress}:{icon:typeof Plus;label:string;onPress:()=>void}){
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[chatStyles.tool,pressed&&chatStyles.pressed]}>
    <Icon size={19} color={color.green}/><Text style={[chatStyles.body,chatStyles.flex]}>{label}</Text><ChevronRight size={16} color={color.secondary}/>
  </Pressable>;
}

function Question({text}:{text:string}){
  return <View style={chatStyles.question}><Text style={chatStyles.questionText}>{text}</Text></View>;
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
  header:{...styles.spread,paddingVertical:5},
  chatName:{color:color.ink,fontSize:24,fontWeight:'800',letterSpacing:-0.7},
  icon:{width:44,height:44,borderRadius:22,justifyContent:'center',alignItems:'center'},
  filled:{backgroundColor:color.green},
  disabled:{opacity:0.48},
  pressed:{backgroundColor:color.mint},
  thread:{flexGrow:1,gap:22,paddingTop:12,paddingBottom:16},
  empty:{flex:1,justifyContent:'center',alignItems:'center',gap:13,paddingVertical:16},
  mascot:{width:104,height:104,backgroundColor:color.mint,borderRadius:52,alignItems:'center',justifyContent:'center',marginBottom:4},
  emptyTitle:{color:color.ink,fontSize:26,fontWeight:'700',letterSpacing:-0.7,textAlign:'center'},
  suggestions:{flexDirection:'row',justifyContent:'center',flexWrap:'wrap',gap:8},
  suggestion:{minHeight:44,flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:10,backgroundColor:color.white,borderWidth:1,borderColor:color.line,borderRadius:12},
  suggestionText:{color:color.green,fontSize:13,fontWeight:'600'},
  footer:{gap:4,paddingTop:6,paddingBottom:8},
  optIn:{minHeight:44,flexDirection:'row',alignItems:'center',gap:3},
  composer:{flexDirection:'row',alignItems:'flex-end',gap:2,padding:4,borderRadius:26,backgroundColor:color.white,borderWidth:1,borderColor:color.line},
  messageInput:{flex:1,minWidth:0,minHeight:44,maxHeight:110,paddingVertical:11,paddingHorizontal:5,fontSize:16,lineHeight:22,color:color.ink,textAlignVertical:'center'},
  exchange:{gap:13},
  question:{alignSelf:'flex-end',backgroundColor:color.mint,maxWidth:'86%',borderRadius:20,borderBottomRightRadius:7,paddingHorizontal:13,paddingVertical:9},
  questionText:{color:color.ink,fontSize:15,lineHeight:22},
  assistant:{alignItems:'flex-start',gap:1,paddingHorizontal:3},
  status:{flexDirection:'row',alignItems:'center',gap:8},
  jump:{position:'absolute',bottom:6,alignSelf:'center',backgroundColor:color.white,borderWidth:1,borderColor:color.line,borderRadius:24},
  reply:{width:'100%',gap:9},
  body:{color:color.ink,fontSize:15,lineHeight:22},
  strong:{fontWeight:'700'},
  tableRow:{backgroundColor:color.white,borderRadius:10,padding:8,gap:2},
  bullet:{flexDirection:'row',alignItems:'flex-start',gap:8},
  backdrop:{flex:1,justifyContent:'flex-end',backgroundColor:'#172B217A'},
  panel:{backgroundColor:color.paper,padding:15,gap:6},
  drawer:{alignSelf:'flex-start',width:'86%',maxWidth:375,height:'100%',borderTopRightRadius:20,borderBottomRightRadius:20},
  sheet:{alignSelf:'center',width:'100%',maxWidth:620,maxHeight:'85%',borderTopLeftRadius:22,borderTopRightRadius:22},
  panelScroll:{flexGrow:0,flexShrink:1},
  panelBody:{gap:5,paddingBottom:8},
  threadRow:{flexDirection:'row',alignItems:'center',borderRadius:13,backgroundColor:color.white},
  selectedThread:{backgroundColor:color.mint},
  threadLink:{flex:1,minWidth:0,minHeight:44,justifyContent:'center',paddingHorizontal:12,paddingVertical:7},
  tool:{flexDirection:'row',alignItems:'center',gap:11,minHeight:48,paddingHorizontal:12,paddingVertical:7,backgroundColor:color.white,borderRadius:13},
});
