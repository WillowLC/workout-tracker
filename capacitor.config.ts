// The native iPhone app: the same Jim web build, wrapped by Capacitor.
// Build and copy into the Xcode project with `npm run ios:sync`, then open
// ios/App/App.xcworkspace (or App.xcodeproj) in Xcode. See docs/native-ios.md.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Bundle ID: placeholder, free to change until the app is created in
  // App Store Connect, fixed after that. Deliberately not tied to a person.
  appId: 'app.jimlog.ios',
  appName: 'Jim',
  webDir: 'dist',
  ios: {
    // Jim draws its own safe-area padding (viewport-fit=cover + env(safe-area-inset-*)).
    contentInset: 'never',
    backgroundColor: '#141517',
  },
  plugins: {
    LocalNotifications: { presentationOptions: ['sound', 'banner'] },
  },
};

export default config;
