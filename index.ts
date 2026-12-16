// Entry point. Notifications are set up first, so a reminder's button works even when the app
// was closed (Android starts the app in the background to run it). Then Expo Router starts.
import './lib/notify';
import 'expo-router/entry';
