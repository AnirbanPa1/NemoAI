import {useEffect} from 'react';
import {AppState,Platform} from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {call,erase,put} from './client';

const projectId=process.env.EXPO_PUBLIC_EAS_PROJECT_ID??Constants.easConfig?.projectId??Constants.expoConfig?.extra?.eas?.projectId;
const key=(owner:string)=>'nemo-notifications-device-'+owner;

export async function registeredForPush(owner:string){
  return Platform.OS!=='web'&&!!projectId&&!!(await SecureStore.getItemAsync(key(owner)));
}

export async function unregisterPushDevice(owner:string){
  if(Platform.OS==='web'||!projectId) return;
  const entry=key(owner);
  const device=await SecureStore.getItemAsync(entry);
  if(!device) return;
  await call('/notification-devices/'+device,erase);
  await SecureStore.deleteItemAsync(entry);
}

export function usePushDevice(owner:string|undefined,enabled:boolean){
  useEffect(()=>{
    if(!owner||!projectId||Platform.OS==='web') return;
    let disposed=false;
    let running=false;
    const register=async()=>{
      if(running||disposed) return;
      running=true;
      try{
        if(!enabled||!(await Notifications.getPermissionsAsync()).granted){
          await unregisterPushDevice(owner);
          return;
        }
        const previous=await SecureStore.getItemAsync(key(owner));
        const token=await Notifications.getExpoPushTokenAsync({projectId});
        if(disposed) return;
        const device=await call<{id:string}>('/notification-devices',put({token:token.data,previous:previous??undefined}));
        if(!disposed)await SecureStore.setItemAsync(key(owner),device.id);
      }finally{running=false;}
    };
    const sync=()=>void register().catch(()=>{});
    sync();
    const listener=AppState.addEventListener('change',state=>{if(state==='active')sync();});
    const token=Notifications.addPushTokenListener(sync);
    return ()=>{disposed=true;listener.remove();token.remove();};
  },[owner,enabled]);
}
