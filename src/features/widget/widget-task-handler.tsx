import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { PulseWidget } from '@/features/widget/pulse-widget'
import { readWidgetSnapshot, WIDGET_NAME } from '@/features/widget/widget-snapshot'

/** Runs headless when Android asks the widget to draw (added, resized, every 30 min). Reads the saved snapshot only. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<PulseWidget snapshot={readWidgetSnapshot()} />)
      break
    default:
      break
  }
}
