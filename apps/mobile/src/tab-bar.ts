import {BottomTabBarHeightContext} from 'expo-router/tabs';
import {useContext} from 'react';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

export const tabBarGap=8;

export function useTabBarClearance(){
  const height=useContext(BottomTabBarHeightContext);
  const {bottom}=useSafeAreaInsets();
  return height===undefined?0:height+bottom+tabBarGap;
}
