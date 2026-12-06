// @expo/metro-runtime powers fast refresh and routing for the web build.
// It is a no-op on native, so it is safe to import unconditionally.
import '@expo/metro-runtime';
import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
