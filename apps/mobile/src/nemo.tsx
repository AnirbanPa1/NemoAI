import {useCallback,useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,AppState,Easing,Image,View,useWindowDimensions} from 'react-native';
import {useFocusEffect} from 'expo-router';
import Svg,{Circle,Defs,Ellipse,Path,RadialGradient,Stop} from 'react-native-svg';
import body from '../assets/nemo-rig.png';

const expressions={
  idle:[1,0,0,0,'smile'],
  welcoming:[1.08,0,-2,-8,'grin'],
  happy:[0.72,0,0,-4,'grin'],
  listening:[1.12,4,-1,-6,'small'],
  thinking:[0.92,9,-9,-10,'small'],
  responding:[1,-4,1,-4,'grin'],
  speaking:[1,0,0,-3,'open'],
  encouraging:[0.84,3,0,-1,'smile'],
  concerned:[0.93,-4,5,6,'frown'],
  celebrating:[0.47,0,-3,-12,'open'],
  recovery:[1.03,0,5,3,'frown'],
} as const;
export type NemoState=keyof typeof expressions;

const smooth=Easing.inOut(Easing.sin);
function animate(value:Animated.Value,toValue:number,duration:number){
  return Animated.timing(value,{toValue,duration,easing:smooth,useNativeDriver:true,isInteraction:false});
}
const shadow='#2B705326';

export function Nemo({size=128,state='idle'}:{size?:number;state?:NemoState}){
  const {width}=useWindowDimensions();
  const dimension=Math.min(size,width*.65);
  const art=dimension*1.27;
  const unit=art/1280;
  const [active,setActive]=useState(AppState.currentState==='active'||AppState.currentState===null);
  const [reduced,setReduced]=useState(true);
  const greeted=useRef(false);
  useEffect(()=>{
    const lifecycle=AppState.addEventListener('change',status=>setActive(status==='active'));
    const preference=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(()=>{});
    return ()=>{lifecycle.remove();preference.remove();};
  },[]);
  const breath=useRef(new Animated.Value(0)).current;
  const blink=useRef(new Animated.Value(1)).current;
  const gaze=useRef(new Animated.Value(0)).current;
  const mouth=useRef(new Animated.Value(0)).current;
  const reaction=useRef(new Animated.Value(0)).current;
  const [eyeHeight,lookX,lookY,browY,shape]=expressions[state];
  const lids=useRef(new Animated.Value(eyeHeight)).current;
  const expressionX=useRef(new Animated.Value(lookX*unit)).current;
  const expressionY=useRef(new Animated.Value(lookY*unit)).current;
  const brows=useRef(new Animated.Value(browY*unit)).current;
  useEffect(()=>{
    const values=[[lids,eyeHeight],[expressionX,lookX*unit],[expressionY,lookY*unit],[brows,browY*unit]] as const;
    if(!active||reduced){for(const [value,target] of values)value.setValue(target);return;}
    const transition=Animated.parallel(values.map(([value,target])=>animate(value,target,175)));
    transition.start();
    return ()=>transition.stop();
  },[active,reduced,lids,expressionX,expressionY,brows,eyeHeight,lookX,lookY,browY,unit]);
  useFocusEffect(useCallback(()=>{
    if(!active||reduced) return;
    const breathing=Animated.loop(Animated.sequence([animate(breath,1,1850),animate(breath,0,1850)]));
    const blinking=Animated.loop(Animated.sequence([Animated.delay(3100),animate(blink,.06,85),animate(blink,1,130),Animated.delay(1550)]));
    const looking=Animated.loop(Animated.sequence([Animated.delay(2500),animate(gaze,1,260),Animated.delay(1100),animate(gaze,0,300)]));
    const talking=Animated.loop(Animated.sequence([animate(mouth,1,110),animate(mouth,.28,145),animate(mouth,.75,110),animate(mouth,0,180)]));
    const greeting=state==='welcoming'&&!greeted.current;
    const delight=Animated.sequence([animate(reaction,1,280),animate(reaction,-.24,200),animate(reaction,0,230)]);
    breathing.start();blinking.start();looking.start();
    if(state==='speaking') talking.start();
    if(state==='celebrating'||greeting){delight.start();greeted.current=true;}
    return ()=>{
      breathing.stop();blinking.stop();looking.stop();talking.stop();delight.stop();
      breath.setValue(0);blink.setValue(1);gaze.setValue(0);mouth.setValue(0);reaction.setValue(0);
    };
  },[active,reduced,state,breath,blink,gaze,mouth,reaction]));

  return <View accessible accessibilityLabel={`Nemo, ${state==='recovery'?'ready to try again':state}`} style={{width:dimension,height:dimension,alignItems:'center',justifyContent:'center'}}>
    <View style={{position:'absolute',bottom:dimension*.12,width:dimension*.54,height:dimension*.06,borderRadius:40,backgroundColor:shadow}}/>
    <Animated.View style={{width:art,height:art,transform:[
      {translateY:reaction.interpolate({inputRange:[-.24,0,1],outputRange:[dimension*.026,0,-dimension*(state==='celebrating'?.16:.04)]})},
      {scaleY:Animated.add(breath.interpolate({inputRange:[0,1],outputRange:[1,1.018]}),Animated.multiply(reaction,.07))},
      {rotate:reaction.interpolate({inputRange:[-.24,0,1],outputRange:['2deg','0deg','-6deg']})}
    ]}}>
      <Image source={body} style={{width:art,height:art}}/>
      {[[438,590],[728,566]].map(([x,y],index)=><Animated.View key={x} style={{position:'absolute',left:(x!-59)*unit,top:(y!-60)*unit,width:118*unit,height:120*unit,transform:[
        {translateX:Animated.add(expressionX,Animated.multiply(gaze,7*unit))},
        {translateY:expressionY},{scaleY:Animated.multiply(lids,blink)}
      ]}}><Eye index={index}/></Animated.View>)}
      {[[423,461],[727,440]].map(([x,y],index)=><Animated.View key={x} style={{position:'absolute',left:(x!-33)*unit,top:(y!-24)*unit,width:66*unit,height:48*unit,transform:[{translateY:brows}]}}>
        <Svg width="100%" height="100%" viewBox="0 0 66 48"><Path d={index===0?'M 10 35 Q 22 13 52 12':'M 11 15 Q 33 10 55 27'} fill="none" stroke="#126857" strokeWidth={13} strokeLinecap="round"/></Svg>
      </Animated.View>)}
      <Animated.View style={{position:'absolute',left:540*unit,top:611*unit,width:109*unit,height:74*unit,transform:[{scaleY:mouth.interpolate({inputRange:[0,1],outputRange:[state==='speaking'?.38:1,1]})}]}}>
        <Svg width="100%" height="100%" viewBox="0 0 109 74">
          {shape==='open'?<><Ellipse cx={54} cy={34} rx={32} ry={25} fill="#412820"/><Ellipse cx={54} cy={48} rx={16} ry={7} fill="#F4978C"/></>:
          <Path d={shape==='frown'?'M 24 44 Q 53 19 82 40':shape==='small'?'M 47 39 Q 55 44 64 40':'M 12 26 C 28 65 76 68 96 22'} stroke="#412820" strokeWidth={shape==='small'?10:13} strokeLinecap="round" fill={shape==='grin'?'#412820':'none'}/>}
        </Svg>
      </Animated.View>
      {state==='celebrating'&&<Animated.View style={{position:'absolute',inset:0,opacity:reaction.interpolate({inputRange:[0,.65,1],outputRange:[0,1,1],extrapolate:'clamp'})}}>
        <Svg width="100%" height="100%" viewBox="0 0 1280 1280"><Path d="M180 270l18 39 39 18-39 18-18 39-18-39-39-18 39-18z M970 190l16 34 34 16-34 16-16 34-16-34-34-16 34-16z M1060 810l12 28 27 11-27 12-12 27-11-27-28-12 28-11z" fill="#FACA52"/></Svg>
      </Animated.View>}
    </Animated.View>
  </View>;
}

function Eye({index}:{index:number}){
  const fill=`nemo-eye-${index}`;
  return <Svg width="100%" height="100%" viewBox="0 0 118 120">
    <Defs><RadialGradient id={fill} cx="54%" cy="38%" rx="65%" ry="67%"><Stop offset="0" stopColor="#211C1A"/><Stop offset=".75" stopColor="#2C201B"/><Stop offset="1" stopColor="#54352C"/></RadialGradient></Defs>
    <Ellipse cx={59} cy={60} rx={58} ry={59} fill={`url(#${fill})`}/>
    <Circle cx={50} cy={32} r={18} fill="#FFFBF8"/>
    <Circle cx={84} cy={50} r={7.5} fill="#FFFBF8"/>
  </Svg>;
}
