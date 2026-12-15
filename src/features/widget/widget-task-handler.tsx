import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { PulseWidget } from '@/features/widget/pulse-widget'
import {
  readWidgetPrefs,
  readWidgetSnapshot,
  WIDGET_NAME,
  writeWidgetPrefs,
  type WidgetMode,
  type WidgetPrefs,
} from '@/features/widget/widget-snapshot'

/**
 * Headless Android widget task handler.
 * Handles add, periodic update, resize (Compact/Standard/Expanded), mode switching,
 * privacy toggle, and interactive Trade Calculator taps — zero financial execution.
 */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  'use no memo'
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return

  const { height, width } = props.widgetInfo
  let prefs = readWidgetPrefs()

  if (props.widgetAction === 'WIDGET_CLICK') {
    const action = props.clickAction
    const data = props.clickActionData as { mode?: unknown; value?: unknown } | undefined

    if (action === 'TOGGLE_PRIVACY') {
      prefs = writeWidgetPrefs({ privacy: !prefs.privacy })
    } else if (action === 'SET_MODE' && typeof data?.mode === 'string') {
      const next = data.mode as WidgetMode
      if (next === 'overview' || next === 'versus' || next === 'matrix' || next === 'calc') {
        prefs = writeWidgetPrefs({ mode: next })
      }
    } else if (action === 'CALC_RISK' && typeof data?.value === 'number') {
      const v = data.value as WidgetPrefs['calcRiskUsd']
      if (v === 5 || v === 10 || v === 25 || v === 50) {
        prefs = writeWidgetPrefs({ calcRiskUsd: v })
      }
    } else if (action === 'CALC_LEV' && typeof data?.value === 'number') {
      const v = data.value as WidgetPrefs['calcLeverage']
      if (v === 1 || v === 2 || v === 3 || v === 5) {
        prefs = writeWidgetPrefs({ calcLeverage: v })
      }
    }
    props.renderWidget(<PulseWidget height={height} prefs={prefs} snapshot={readWidgetSnapshot()} width={width} />)
    return
  }

  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<PulseWidget height={height} prefs={prefs} snapshot={readWidgetSnapshot()} width={width} />)
      break
    default:
      break
  }
}
