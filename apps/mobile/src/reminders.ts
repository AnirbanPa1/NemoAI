import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {Platform} from 'react-native';
import type {Preferences} from '@nemo/contracts';

const channelId='nemo-money';
if(Platform.OS!=='web') Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})});
export async function clearReminders(){
  if(Platform.OS!=='web') await Notifications.cancelAllScheduledNotificationsAsync();
}
export async function setReminders(prefs:Preferences,requestPermission:boolean){
  if(Platform.OS==='web') return 'Device reminders are available on Android and iOS.';
  if(Platform.OS==='android') await Notifications.setNotificationChannelAsync(channelId,{name:'Money reminders',importance:Notifications.AndroidImportance.DEFAULT});
  await clearReminders();
  if(!prefs.budget&&!prefs.savings&&!prefs.spending&&!prefs.summary) return;
  let permission=await Notifications.getPermissionsAsync();
  if(!permission.granted&&requestPermission) permission=await Notifications.requestPermissionsAsync();
  if(!permission.granted) return 'Notifications are off in device settings.';
  const reminders=[
    {enabled:prefs.budget,day:1,title:'Set up this month’s budget',body:'Take a minute to plan what you want to spend.',route:'/plan'},
    {enabled:prefs.savings,day:15,title:'Check in on your savings',body:'See how your goals are coming along.',route:'/plan'},
    {enabled:prefs.summary,day:2,title:'Your monthly money review',body:'See the previous month’s recorded activity.',route:'/home',previous:true},
  ];
  for(const item of reminders.filter(item=>item.enabled)) await Notifications.scheduleNotificationAsync({
    content:{title:item.title,body:item.body,data:{route:item.route,previous:item.previous??false}},
    trigger:{type:Notifications.SchedulableTriggerInputTypes.MONTHLY,day:item.day,hour:10,minute:0,channelId},
  });
}
export async function notifyOverspending(owner:string,month:string,budgets:{id:string;remaining:number}[]){
  if(Platform.OS==='web'||!(await Notifications.getPermissionsAsync()).granted) return;
  for(const budget of budgets.filter(item=>item.remaining<0)){
    const key='nemo-alert-'+owner+'-'+month+'-'+budget.id;
    if(await SecureStore.getItemAsync(key)) continue;
    await Notifications.scheduleNotificationAsync({content:{title:'You’ve passed a spending limit',body:'Open Plan to review the budget.',data:{route:'/plan'}},trigger:{channelId}});
    await SecureStore.setItemAsync(key,'1');
  }
}
