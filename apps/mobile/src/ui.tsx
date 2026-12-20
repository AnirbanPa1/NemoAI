import {type ReactNode} from 'react';
import {ActivityIndicator,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,type StyleProp,type TextInputProps,type ViewStyle} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {ArrowUpRight,ChevronLeft} from 'lucide-react-native';
import {useTabBarClearance} from './tab-bar';

export const color={paper:'#F5F7F1',white:'#FFFFFF',ink:'#172B21',green:'#264A37',secondary:'#506357',line:'#DCE5DA',mint:'#E6EFE2',lime:'#DDECA6',warning:'#9B3D2D'};
export const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:color.paper},
  content:{padding:18,paddingTop:12,gap:16,width:'100%',maxWidth:620,alignSelf:'center'},
  row:{flexDirection:'row',alignItems:'center',gap:12},
  spread:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  stack:{gap:10},
  title:{color:color.ink,fontSize:34,fontWeight:'700',letterSpacing:-1.8},
  heading:{color:color.ink,fontSize:20,fontWeight:'700',letterSpacing:-0.4},
  text:{color:color.ink,fontSize:16,lineHeight:23},
  small:{color:color.secondary,fontSize:13,lineHeight:19},
  kicker:{color:color.secondary,fontSize:11,fontWeight:'800',letterSpacing:1.7,textTransform:'uppercase'},
  surface:{backgroundColor:color.white,borderWidth:1,borderColor:color.line,borderRadius:20,padding:14,gap:9},
  amount:{fontVariant:['tabular-nums'],fontWeight:'700'},
  button:{minHeight:48,paddingVertical:11,paddingHorizontal:18,borderRadius:28,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:9},
  input:{borderWidth:1,borderColor:color.line,borderRadius:13,minHeight:49,paddingHorizontal:13,paddingVertical:10,fontSize:16,color:color.ink,backgroundColor:color.white},
  divider:{height:1,backgroundColor:color.line},
});
export function Copy({children,small=false}:{children:ReactNode;small?:boolean}){return <Text style={small?styles.small:styles.text}>{children}</Text>;}
export function Title({children}:{children:ReactNode}){return <Text accessibilityRole="header" style={styles.title}>{children}</Text>;}
export function Heading({children}:{children:ReactNode}){return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;}
export function Button({children,onPress,subtle=false,busy=false,disabled=false,arrow=false}:{children:string;onPress:()=>void;subtle?:boolean;busy?:boolean;disabled?:boolean;arrow?:boolean}){
  const foreground=subtle?color.ink:color.white;
  return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} onPress={()=>{if(Platform.OS!=='web') void Haptics.selectionAsync().catch(()=>{});onPress();}} disabled={disabled||busy} style={({pressed})=>[styles.button,{backgroundColor:subtle?color.mint:color.green,opacity:pressed?0.76:disabled?0.5:1}]}>
    {busy?<ActivityIndicator color={foreground}/>:<><Text style={{color:foreground,fontSize:15,fontWeight:'700',textAlign:'center',flexShrink:1}}>{children}</Text>{arrow&&<ArrowUpRight color={foreground} size={17}/>}</>}
  </Pressable>;
}
export function CircleAction({
  icon: Icon,
  label,
  accessibilityLabel,
  onPress,
  danger = false,
  busy = false,
  disabled = false,
}: {
  icon: typeof ArrowUpRight;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  const foreground = danger ? color.warning : color.green;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        disabled: disabled || busy,
        busy,
      }}
      disabled={disabled || busy}
      onPress={() => {
        if (Platform.OS !== 'web') {
          void Haptics.selectionAsync().catch(() => {});
        }

        onPress();
      }}
      style={({ pressed }) => [
        actionStyles.item,
        {
          opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
        },
      ]}
    >
      <View
        style={[
          actionStyles.circle,
          {
            backgroundColor: danger
              ? '#F8E7E3'
              : color.mint,
          },
        ]}
      >
        {busy ? (
          <ActivityIndicator color={foreground} />
        ) : (
          <Icon
            size={24}
            strokeWidth={1.8}
            color={foreground}
          />
        )}
      </View>

      <Text
        style={[
          actionStyles.label,
          {
            color: danger ? color.warning : color.ink,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Chip({label,selected,onPress}:{label:string;selected?:boolean;onPress:()=>void}){
  return <Pressable accessibilityRole="button" accessibilityState={{selected}} onPress={onPress} style={{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:12,borderWidth:1,borderColor:selected?color.green:color.line,backgroundColor:selected?color.mint:color.white}}>
    <Text style={{color:color.ink,fontWeight:selected?'700':'500'}}>{label}</Text>
  </Pressable>;
}
export function Input({label,hideLabel=false,...props}:TextInputProps&{label:string;hideLabel?:boolean}){
  return <View style={{gap:5}}>{!hideLabel&&<Text style={[styles.small,{fontWeight:'700'}]}>{label}</Text>}<TextInput {...props} accessibilityLabel={label} placeholderTextColor={color.secondary} style={[styles.input,props.multiline&&{minHeight:80,textAlignVertical:'top'},props.style]}/></View>;
}
export function Issue({message}:{message?:string}){return message?<Text accessibilityRole="alert" style={{color:color.warning,fontSize:14,lineHeight:21}}>{message}</Text>:null;}
export function Loading(){return <View style={[styles.screen,{justifyContent:'center'}]}><ActivityIndicator color={color.green}/></View>;}
export function Back({onPress}:{onPress:()=>void}){return <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onPress} style={{width:48,height:48,justifyContent:'center'}}><ChevronLeft color={color.ink} size={26}/></Pressable>;}
export function Screen({children,tab=false,contentStyle}:{children:ReactNode;tab?:boolean;contentStyle?:StyleProp<ViewStyle>}){
  const tabClearance=useTabBarClearance();
  return <SafeAreaView style={styles.screen} edges={tab?['top','left','right']:['top','bottom','left','right']}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content,contentStyle,tab&&{paddingBottom:tabClearance+14}]}>{children}</ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
export function Progress({value,label}:{value:number;label:string}){
  const ratio=Math.max(0,Math.min(1,value));
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{min:0,max:100,now:Math.round(ratio*100)}} style={{height:8,backgroundColor:color.mint,borderRadius:6,overflow:'hidden'}}><View style={{width:`${ratio*100}%`,height:8,backgroundColor:value>1?color.warning:color.green,borderRadius:6}}/></View>;
}
const actionStyles = StyleSheet.create({
  item: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  circle: {
    width: 64,
    height: 64,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    textAlign: 'center',
  },
});
export {Nemo} from './nemo';
