import { Stack } from "expo-router";
import { Text, View, StyleSheet } from "react-native";

export default function RootLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="index" options={{title: "智慧過街系統", 
          headerTitleStyle: {fontSize: 20,fontWeight: "bold",},
        }}
      />
      <Stack.Screen
        name="history" options={{title: "歷史資料查詢",headerTitleStyle: {fontSize: 20, fontWeight: "bold"},
        }}
      />
    </Stack>
  );
}