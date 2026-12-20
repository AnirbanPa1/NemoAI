import {router} from 'expo-router';
import {StyleSheet,Text,View} from 'react-native';
import {apiRoot} from '../src/client';
import {Button,Nemo,Screen,color,styles} from '../src/ui';

export default function Welcome(){
  return <Screen>
    <View style={welcomeStyles.hero}>
      <Text style={welcomeStyles.brand}>nemo</Text>
      <Text accessibilityRole="header" style={welcomeStyles.heading}>Meet your money companion.</Text>
      <View style={welcomeStyles.art}><View style={welcomeStyles.halo}/><Nemo size={210} state="welcoming"/></View>
      <Text style={welcomeStyles.description}>Track spending, make a plan, and ask Nemo about your money.</Text>
    </View>
    {/* <View style={styles.stack}><Button arrow onPress={()=>router.push('/tour')}>Get started</Button><Button subtle onPress={()=>router.push('/auth')}>Log in</Button></View> */}
    <View style={welcomeStyles.actions}>
      <View style={{ flex: 1 }}>
        <Button
          arrow
          onPress={() => router.push({
            pathname: '/auth',
            params: { mode: 'signup' },
          })}
        >
          Get started
        </Button>
      </View>

      <View style={{ flex: 1 }}>
        <Button
          subtle
          onPress={() => router.push('/auth')}
        >
          Log in
        </Button>
      </View>
    </View>
    {/^http:\/\/192\.168\./.test(apiRoot)&&<Text style={[styles.small,{textAlign:'center'}]}>This local preview needs the Nemo API running on a computer on the same Wi-Fi.</Text>}
  </Screen>;
}

const welcomeStyles=StyleSheet.create({
  hero:{backgroundColor:color.green,backgroundImage:'linear-gradient(155deg, #192F24, #51734B)',borderRadius:34,alignItems:'center',overflow:'hidden',padding:24,gap:11},
  brand:{color:color.lime,fontSize:21,fontWeight:'800',letterSpacing:-0.7},
  heading:{color:color.white,fontSize:43,letterSpacing:-2.6,fontWeight:'700',lineHeight:46,textAlign:'center',maxWidth:360},
  art:{minHeight:200,alignSelf:'stretch',alignItems:'center',justifyContent:'center'},
  halo:{position:'absolute',width:180,height:180,borderRadius:90,backgroundColor:'#DDECA6BF',borderWidth:8,borderColor:'#A9BE78'},
  actions:{flexDirection:'row',alignItems:'stretch',gap: 10},
  description:{color:color.white,textAlign:'center',fontSize:15,lineHeight:22,maxWidth:280},
});
