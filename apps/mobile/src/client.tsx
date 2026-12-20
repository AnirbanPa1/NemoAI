import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import * as Linking from 'expo-linking';
import {createClient,type Session} from '@supabase/supabase-js';
import {QueryClient,useQuery,useQueryClient} from '@tanstack/react-query';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {AppState,Platform} from 'react-native';
import type {Preferences,Profile} from '@nemo/contracts';
import {fetch as expoFetch} from 'expo/fetch';
import {clearSetupDraft,clearStatementDrafts} from './setup-draft';

async function withTimeout<T>(work:(signal:AbortSignal)=>Promise<T>,ms:number,message:string,parent?:AbortSignal|null):Promise<T>{
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined;
  let cancel=()=>{};
  const stopped=new Promise<never>((_,reject)=>{
    cancel=()=>{
      reject(new Error('Request cancelled.'));
      controller.abort();
    };
    timer=setTimeout(()=>{
      reject(new Error(message));
      controller.abort();
    },ms);
  });
  parent?.addEventListener('abort',cancel,{once:true});
  if(parent?.aborted) cancel();
  try{
    return await Promise.race([stopped,Promise.resolve().then(()=>{
      if(controller.signal.aborted) throw new Error('Request cancelled.');
      return work(controller.signal);
    })]);
  }finally{
    clearTimeout(timer);
    parent?.removeEventListener('abort',cancel);
  }
}

const project = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(project && publicKey && process.env.EXPO_PUBLIC_API_URL);
export const authRedirect = () => Platform.OS==='web' && typeof window!=='undefined'
  ? window.location.origin+'/auth' : 'nemofinance://auth';
export const auth = createClient(project || 'https://unconfigured.invalid', publicKey || 'unconfigured',{
  global:{fetch:(input,init)=>withTimeout(signal=>fetch(input,{...init,signal}),15_000,
    'The authentication service took too long to respond. Check your connection and try again.',init?.signal)},
  auth:{detectSessionInUrl:Platform.OS==='web', persistSession:true, autoRefreshToken:true,flowType:'pkce',
    storage:Platform.OS==='web' ? undefined : {getItem:SecureStore.getItemAsync,setItem:SecureStore.setItemAsync,removeItem:SecureStore.deleteItemAsync}}
});
export const queryClient = new QueryClient({defaultOptions:{queries:{retry:1,staleTime:20_000}}});
export const apiRoot = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/,'') ?? 'http://localhost:3000';
export const renderHostedApi = /^https:\/\/[^/]+\.onrender\.com(?:\/|$)/i.test(apiRoot);
const AuthContext = createContext<{session:Session|null; ready:boolean; recovery:boolean; endRecovery:()=>void}>({session:null,ready:false,recovery:false,endRecovery:()=>{}});
export function SessionProvider({children}:{children:ReactNode}){
  const [session,setSession] = useState<Session|null>(null);
  const [ready,setReady] = useState(false);
  const [recovery,setRecovery] = useState(false);
  useEffect(()=>{
    let subject:string|undefined;
    const {data:{subscription}} = auth.auth.onAuthStateChange((event,current)=>{
      if(subject&&subject!==current?.user.id){try{clearSetupDraft(subject);clearStatementDrafts(subject);}catch{/* Local storage can be unavailable. */}}
      if (subject !== current?.user.id) queryClient.clear();
      subject = current?.user.id;
      setSession(current);
      if(event==='PASSWORD_RECOVERY') setRecovery(true);
      if(event==='SIGNED_OUT') setRecovery(false);
      setReady(true);
    });
    const handle = async (url:string) => {
      if (!url.startsWith('nemofinance://')) return;
      const {queryParams}=Linking.parse(url);
      if(typeof queryParams?.code==='string') await auth.auth.exchangeCodeForSession(queryParams.code);
    };
    const links = Linking.addEventListener('url',({url})=>{void handle(url);});
    void Linking.getInitialURL().then(url=>{if(url) void handle(url);});
    const refresh = AppState.addEventListener('change',state=>{
      if(state==='active') void auth.auth.startAutoRefresh(); else void auth.auth.stopAutoRefresh();
    });
    return ()=>{subscription.unsubscribe();links.remove();refresh.remove();};
  },[]);
  return <AuthContext.Provider value={{session,ready,recovery,endRecovery:()=>setRecovery(false)}}>{children}</AuthContext.Provider>;
}
export const useSession = ()=>useContext(AuthContext);
class ApiResponseError extends Error {
  constructor(message:string,readonly status:number){super(message);}
}

export async function call<T>(path:string, options:RequestInit = {}):Promise<T>{
  const response=await authenticatedFetch(path,options);
  return response.json();
}
export async function authenticatedFetch(path:string,options:RequestInit = {},streaming=false){
  if(!configured) throw new Error('Nemo needs an API and authentication project. See the setup guide.');
  const {data:{session}} = await auth.auth.getSession();
  if(!session) throw new Error('Sign in to continue.');
  if(options.signal?.aborted) throw new Error('Request cancelled.');
  // const response = await (streaming ? expoFetch : fetch)(apiRoot+'/v1'+path,{
  //   ...options,headers:{Authorization:'Bearer '+session.access_token,
  //     ...(options.body && !(options.body instanceof FormData) ? {'Content-Type':'application/json'} : {}),...options.headers}
  // });

  const isMultipart = options.body instanceof FormData;

  const fetcher =
    streaming || (Platform.OS !== 'web' && isMultipart)
      ? expoFetch
      : fetch;

  const response = await fetcher(
    apiRoot + '/v1' + path,
    {
      ...options,
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        ...(options.body && !isMultipart
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...options.headers,
      },
    }
  );
  if(response.status===401) {
    await auth.auth.signOut({scope:'local'});
    throw new Error('Your session expired. Sign in again.');
  }
  if(!response.ok){
    const data = await response.json().catch(()=>null);
    throw new ApiResponseError(data?.error ?? 'Nemo could not reach your workspace.',response.status);
  }
  return response;
}
export const put = (body:unknown):RequestInit => ({method:'PUT',body:JSON.stringify(body)});
export const post = (body:unknown):RequestInit => ({method:'POST',body:JSON.stringify(body)});
export const erase = {method:'DELETE'};
export async function upload<T>(path:string,form:FormData,onProgress:(progress:number|null)=>void) {
  if(!configured) throw new Error('Nemo needs a configured API.');
  const {data:{session}}=await auth.auth.getSession();
  if(!session) throw new Error('Sign in to continue.');
  return new Promise<T>((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open('POST',apiRoot+'/v1'+path);
    request.timeout=60_000;
    request.setRequestHeader('Authorization','Bearer '+session.access_token);
    request.upload.onprogress=event=>onProgress(event.lengthComputable?event.loaded/event.total:null);
    request.onload=()=>{
      try{
        const data=JSON.parse(request.responseText);
        if(request.status>=200&&request.status<300) resolve(data);
        else reject(new Error(data.error??'Upload failed. Try again.'));
      }catch{reject(new Error('Nemo could not finish the upload.'));}
    };
    request.onerror=()=>reject(new Error('Network interrupted the upload. Try again.'));
    request.ontimeout=()=>reject(new Error('Upload timed out. Try again.'));
    request.send(form);
  });
}
export type Account = {profile:Profile;preferences:Preferences};
async function loadAccount(signal:AbortSignal):Promise<Account>{
  while(!signal.aborted){
    try{
      const response=await authenticatedFetch('/account',{signal});
      if(!renderHostedApi || response.headers.get('content-type')?.includes('application/json')) return response.json();
    }catch(problem){
      const starting=problem instanceof ApiResponseError && [502,503,504].includes(problem.status);
      if(!renderHostedApi || !starting) throw problem;
    }
    await new Promise(resolve=>setTimeout(resolve,2500));
  }
  throw new Error('Request cancelled.');
}
export function useAccount(){
  const {session}=useSession();
  return useQuery({queryKey:['account',session?.user.id],enabled:!!session,networkMode:'always',retry:false,
    queryFn:({signal})=>withTimeout(loadAccount,renderHostedApi?90_000:12_000,
      'Nemo timed out while connecting to your workspace.',signal)});
}
export function useRefresh(){
  const client=useQueryClient();
  return async (...keys:string[])=>Promise.all([...new Set(keys.includes('summary')?[...keys,'budget-alerts']:keys)]
    .map(key=>client.invalidateQueries({queryKey:[key]})));
}
export function localDate(date=new Date()){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export const localMonth = (date?:Date)=>localDate(date).slice(0,7);
export {formatMoney,parseAmount} from '@nemo/contracts';
export const errorText=(error:unknown)=>error instanceof Error ? error.message : 'Something went wrong. Please try again.';
