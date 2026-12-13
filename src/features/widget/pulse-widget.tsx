import { FlexWidget, TextWidget } from 'react-native-android-widget'

import type { WidgetSnapshot } from '@/features/widget/widget-snapshot'

// Widgets render outside React Native, so colours are plain hex values (same as src/shared/tokens).
const BG = '#131314'
const TEXT = '#F4F3EF'
const MUTED = '#9E9D99'
const UP = '#87DB7F'
const DOWN = '#F75F6E'
const ACCENT = '#61EE81'

const time = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** "Pulse · today live": today's profit, the biggest mover, streak and unread alerts. Tapping opens the app. */
export function PulseWidget({ snapshot }: { snapshot: WidgetSnapshot | null }) {
  const color = snapshot?.up === true ? UP : snapshot?.up === false ? DOWN : TEXT
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        backgroundColor: BG,
        borderRadius: 24,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding: 16,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget style={{ color: ACCENT, fontSize: 13, fontWeight: '600' }} text="Pulse · today live" />
        <TextWidget style={{ color: MUTED, fontSize: 12 }} text={snapshot ? time(snapshot.at) : ''} />
      </FlexWidget>
      <TextWidget style={{ color, fontSize: 30, fontWeight: '700' }} text={snapshot?.today ?? 'Open Pulse to load'} />
      {snapshot?.detail ? <TextWidget style={{ color: MUTED, fontSize: 13 }} text={snapshot.detail} /> : null}
      {snapshot?.mover ? <TextWidget style={{ color: TEXT, fontSize: 13 }} text={snapshot.mover} /> : null}
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget
          style={{ color: MUTED, fontSize: 12 }}
          text={
            snapshot
              ? `Streak ${snapshot.streak} · ${snapshot.alerts} ${snapshot.alerts === 1 ? 'alert' : 'alerts'}`
              : ''
          }
        />
        <TextWidget style={{ color: MUTED, fontSize: 11 }} text="Data by CoinGecko" />
      </FlexWidget>
    </FlexWidget>
  )
}
