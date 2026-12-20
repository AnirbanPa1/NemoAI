import {AudioModule,RecordingPresets,setAudioModeAsync,useAudioRecorder,useAudioRecorderState} from 'expo-audio';
import {File} from 'expo-file-system';
import {useEffect,useRef,useState} from 'react';
import {AppState,Platform,View} from 'react-native';
import type {Profile} from '@nemo/contracts';
import {call,errorText} from './client';
import {Button,Copy,Heading,Issue,Nemo,styles} from './ui';
import {VoiceReview} from './voice-review';

export type VoiceDraft={transcript:string;draft:Partial<Profile>;questions:string[]};
export function Voice({enabled,enable,apply,existing}:{enabled:boolean;enable:()=>Promise<void>;apply:(draft:Partial<Profile>)=>void;existing:Profile}){
  const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recording=useAudioRecorderState(recorder,200);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<VoiceDraft>();
  const [showTranscript,setShowTranscript]=useState(false);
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
      const data = new FormData();

        if (Platform.OS === 'web') {
          const blob = await (await fetch(uri)).blob();
          data.append('audio', blob, 'setup.webm');
        } else {
          const file = new File(uri);

          if (!file.exists || file.size === 0) {
            throw new Error('The recording is empty or unavailable.');
          }

          data.append('audio', file);
        }
      const controller=new AbortController();
      request.current=controller;
      setTranscribing(true);
      try{
        const next=await call<VoiceDraft>('/voice',{method:'POST',body:data,signal:controller.signal});
        if(!controller.signal.aborted){setResult(next);setShowTranscript(false);}
      }catch(error){if(!controller.signal.aborted) throw error;}
      finally{request.current=null;setTranscribing(false);}
    }finally{
      cleanup(uri);
      await setAudioModeAsync({allowsRecording:false});
    }
  });
  return <View style={styles.surface}>
    <Nemo size={75} state={error?'recovery':recording.isRecording?'listening':transcribing?'thinking':result?'encouraging':'listening'}/>
    <Heading>Set up with your voice</Heading>
    {!enabled?<><Copy small>Voice setup sends your recording to Groq for transcription and extracts draft answers. You choose what to save.</Copy><Button onPress={()=>void run(enable)} busy={busy}>Enable AI and voice</Button></>:<>
      <Copy small>Include the currency and pay frequency for amounts. Keep account numbers, addresses and passwords out of your recording.</Copy>
      {transcribing&&<Button subtle onPress={()=>request.current?.abort()}>Cancel transcription</Button>}
      {recording.isRecording?<><Copy>Recording · {Math.floor(recording.durationMillis/1000)}s</Copy><Button onPress={()=>void finish(true)} busy={busy}>Stop and transcribe</Button><Button subtle onPress={()=>void finish(false)}>Cancel recording</Button></>:<>
        <Button onPress={()=>void start()} busy={busy}>{result?'Record another note':'Start recording'}</Button>
        {!result&&!busy&&recording.durationMillis>=119000&&<Button subtle onPress={()=>void finish(true)}>Transcribe finished recording</Button>}
      </>}
      {result&&<>
        <Button subtle onPress={()=>setShowTranscript(!showTranscript)}>{showTranscript?'Hide transcript':'Review original transcript'}</Button>
        {showTranscript&&<Copy>{result.transcript}</Copy>}
        {result.questions.map(question=><Copy small key={question}>{question}</Copy>)}
        <VoiceReview draft={result.draft} existing={existing} apply={values=>{apply(values);setResult(undefined);}}/>
      </>}
    </>}
    <Issue message={error}/>
  </View>;
}
