import {AudioModule,RecordingPresets,setAudioModeAsync,useAudioRecorder,useAudioRecorderState} from 'expo-audio';
import {File} from 'expo-file-system';
import {useEffect,useRef,useState} from 'react';
import {AppState,Platform,View} from 'react-native';
import type {Profile} from '@nemo/contracts';
import {call,errorText} from './client';
import {Button,Chip,Copy,Heading,Issue,Nemo,styles} from './ui';

export type VoiceDraft={transcript:string;draft:Partial<Profile>;questions:string[]};
export function Voice({enabled,enable,apply}:{enabled:boolean;enable:()=>Promise<void>;apply:(draft:Partial<Profile>)=>void}){
  const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recording=useAudioRecorderState(recorder,200);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<VoiceDraft>();
  const [fields,setFields]=useState<(keyof Profile)[]>([]);
  const [error,setError]=useState('');
  const request=useRef<AbortController>(null);
  const [transcribing,setTranscribing]=useState(false);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>{if(state==='background') request.current?.abort();});
    return ()=>{listener.remove();request.current?.abort();};
  },[]);
  const cleanup=(uri:string|null)=>{
    if(!uri) return;
    if(Platform.OS==='web') URL.revokeObjectURL(uri);
    else { try {new File(uri).delete();} catch {/* Temporary file may already be removed. */} }
  };
  useEffect(()=>{
    if(!recording.isRecording) return;
    const listener=AppState.addEventListener('change',state=>{
      if(state==='background') void recorder.stop().then(()=>cleanup(recorder.uri)).catch(()=>{});
    });
    return ()=>listener.remove();
  },[recording.isRecording,recorder]);
  const run=async(task:()=>Promise<void>)=>{
    setBusy(true);setError('');
    try{await task();}catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  const start=()=>run(async()=>{
    const permission=await AudioModule.requestRecordingPermissionsAsync();
    if(!permission.granted) throw new Error('Allow microphone access in device settings or continue manually.');
    setResult(undefined);
    await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
    await recorder.prepareToRecordAsync();
    recorder.record({forDuration:120});
  });
  const finish=(upload:boolean)=>run(async()=>{
    if(recording.isRecording) await recorder.stop();
    const uri=recorder.uri;
    if(!uri) throw new Error('Record a voice note first.');
    try{
      if(!upload) return;
      const data=new FormData();
      if(Platform.OS==='web') data.append('audio',await (await fetch(uri)).blob(),'setup.webm');
      else data.append('audio',new File(uri));
      const controller=new AbortController();
      request.current=controller;
      setTranscribing(true);
      try{
        const next=await call<VoiceDraft>('/voice',{method:'POST',body:data,signal:controller.signal});
        if(!controller.signal.aborted){setResult(next);setFields(Object.keys(next.draft) as (keyof Profile)[]);}
      }catch(error){if(!controller.signal.aborted) throw error;}
      finally{request.current=null;setTranscribing(false);}
    }finally{
      cleanup(uri);
      await setAudioModeAsync({allowsRecording:false});
    }
  });
  return <View style={styles.surface}>
    <Nemo size={75} state={recording.isRecording?'listening':busy?'thinking':result?'happy':'idle'}/>
    <Heading>Set up with your voice</Heading>
    {!enabled?<><Copy small>Voice setup sends your recording to Groq for transcription and extracts draft answers. You choose what to save.</Copy><Button onPress={()=>void run(enable)} busy={busy}>Enable AI and voice</Button></>:<>
      <Copy small>Include the currency and pay frequency for amounts. Keep account numbers, addresses and passwords out of your recording.</Copy>
      {transcribing&&<Button subtle onPress={()=>request.current?.abort()}>Cancel transcription</Button>}
      {recording.isRecording?<><Copy>Recording · {Math.floor(recording.durationMillis/1000)}s</Copy><Button onPress={()=>void finish(true)} busy={busy}>Stop and transcribe</Button><Button subtle onPress={()=>void finish(false)}>Cancel recording</Button></>:<>
        <Button onPress={()=>void start()} busy={busy}>{result?'Record another note':'Start recording'}</Button>
        {!result&&!busy&&recording.durationMillis>=119000&&<Button subtle onPress={()=>void finish(true)}>Transcribe finished recording</Button>}
      </>}
      {result&&<>
        <Heading>Transcript</Heading><Copy>{result.transcript}</Copy>
        {result.questions.map(question=><Copy small key={question}>{question}</Copy>)}
        {Object.entries(result.draft).map(([key,value])=><View key={key} style={styles.stack}>
          <Chip label={key.replace(/^./,letter=>letter.toUpperCase())} selected={fields.includes(key as keyof Profile)} onPress={()=>setFields(list=>list.includes(key as keyof Profile)?list.filter(item=>item!==key):[...list,key as keyof Profile])}/>
          <Copy small>{Array.isArray(value) ? value.map(item=>typeof item==='string'?item:JSON.stringify(item)).join(' · ') : typeof value==='object'?JSON.stringify(value):String(value)}{['savings','debt','expenses','income','commitments'].includes(key)?' (amounts in minor units)':''}</Copy>
        </View>)}
        <Copy small>Selected fields replace that section of your draft. You can edit them before completing setup.</Copy>
        <Button disabled={!fields.length} onPress={()=>{apply(Object.fromEntries(fields.map(key=>[key,result.draft[key]])));setResult(undefined);}}>Use selected answers</Button>
      </>}
    </>}
    <Issue message={error}/>
  </View>;
}
