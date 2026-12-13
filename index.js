// index.js
import './polyfill'
import 'expo-router/entry'

// Home-screen widget (plan §05): Android calls this headless to draw it.
import { registerWidgetTaskHandler } from 'react-native-android-widget'
import { widgetTaskHandler } from './src/features/widget/widget-task-handler'

registerWidgetTaskHandler(widgetTaskHandler)
