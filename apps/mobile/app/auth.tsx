import {router,useLocalSearchParams} from 'expo-router';
import {isAuthError} from '@supabase/supabase-js';
import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {useForm,Controller} from 'react-hook-form';
import {z} from 'zod';
import {auth,authRedirect,configured,errorText,useSession} from '../src/client';
import {Back,Button,Copy,Input,Issue,Nemo,Screen,Title,color,styles} from '../src/ui';

export default function Authentication(){
  const params=useLocalSearchParams<{mode?:string}>();
  const {recovery,endRecovery}=useSession();
  const [mode,setMode]=useState(params.mode==='signup'?'signup':'login');
  const [visible,setVisible]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [resending,setResending]=useState(false);
  const {control,getValues,handleSubmit,formState:{isSubmitting}}=useForm({defaultValues:{email:'',password:''}});
  const emailSchema=z.email('Enter a valid email address.');
  const showProblem=(problem:unknown)=>{
    if(problem instanceof z.ZodError){setError(problem.issues[0]?.message??'Check your details.');return;}
    if(isAuthError(problem)){
      if(problem.code==='email_not_confirmed'){setError('Confirm your email before signing in. You can request a new link below.');return;}
      if(problem.status===429 || problem.code==='over_email_send_rate_limit'){
        setError('The email service has reached its rate limit. Wait before requesting another link.');return;
      }
      if(problem.code==='email_address_not_authorized'){
        setError('The project’s email service cannot send to this address. Use a Supabase team email or ask the project owner to configure custom SMTP.');return;
      }
    }
    setError(errorText(problem));
  };
  const resend=async()=>{
    setError('');setNotice('');setResending(true);
    try{
      if(!configured) throw new Error('Connect Nemo to an API and Supabase project to continue.');
      const email=emailSchema.parse(getValues('email').trim());
      const {error}=await auth.auth.resend({type:'signup',email,options:{emailRedirectTo:authRedirect()}});
      if(error) throw error;
      setNotice('If this address has a pending signup, check your inbox and spam folder for a new link.');
    }catch(problem){showProblem(problem);}
    finally{setResending(false);}
  };
  const submit=handleSubmit(async fields=>{
    setError('');setNotice('');
    try{
      if(!configured) throw new Error('Connect Nemo to an API and Supabase project to continue.');
      const password=mode==='login'&&!recovery ? z.string().min(1,'Enter your password.').parse(fields.password) : mode==='reset'&&!recovery ? '' : z.string().min(8,'Use at least eight characters.').parse(fields.password);
      if(recovery){
        const {error}=await auth.auth.updateUser({password});if(error) throw error;
        endRecovery();return;
      }
      const email=emailSchema.parse(fields.email.trim());
      const redirectTo=authRedirect();
      if(mode==='reset'){
        const {error}=await auth.auth.resetPasswordForEmail(email,{redirectTo});if(error) throw error;
        setNotice('If an account exists, you’ll receive a password reset email.');
      }else if(mode==='signup'){
        const {data,error}=await auth.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}});if(error) throw error;
        if(!data.session) setNotice('Check your email to finish creating your account.');
      }else{
        const {error}=await auth.auth.signInWithPassword({email,password});if(error) throw error;
      }
    }catch(problem){showProblem(problem);}
  });
  const title=recovery?'Choose a new password':mode==='signup'?'Make yourself at home.':mode==='reset'?'Reset your password':'Welcome back.';
  return <Screen>
    {recovery?null:<Back onPress={()=>router.canGoBack()?router.back():router.replace('/')}/>}
    <Nemo size={95}/><Title>{title}</Title>
    {!recovery&&<Controller control={control} name="email" render={({field})=><Input label="Email address" placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur}/>}/>}
    {(mode!=='reset'||recovery)&&<View style={styles.stack}><Controller control={control} name="password" render={({field})=><Input label="Password" autoCapitalize="none" secureTextEntry={!visible} autoComplete={mode==='signup'||recovery?'new-password':'current-password'} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur}/>}/>
      <Pressable accessibilityRole="button" onPress={()=>setVisible(!visible)} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-end'}}><Text style={{color:color.green,fontWeight:'700'}}>{visible?'Hide password':'Show password'}</Text></Pressable>
    </View>}
    <Issue message={error}/>{notice&&<Copy>{notice}</Copy>}
    <Button busy={isSubmitting} disabled={resending} onPress={()=>void submit()}>{recovery?'Save password':mode==='reset'?'Send reset link':mode==='signup'?'Create account':'Log in'}</Button>
    {!recovery&&mode!=='reset'&&<Button subtle busy={resending} disabled={isSubmitting} onPress={()=>void resend()}>Resend confirmation email</Button>}
    {!recovery&&<Button subtle disabled={resending||isSubmitting} onPress={()=>{setMode(mode==='login'?'signup':'login');setError('');setNotice('');}}>{mode==='login'?'Create an account':'Back to login'}</Button>}
    {!recovery&&mode==='login'&&<Button subtle disabled={resending||isSubmitting} onPress={()=>{setMode('reset');setError('');setNotice('');}}>Forgot password?</Button>}
  </Screen>;
}
