import { FlexWidget, TextWidget } from 'react-native-android-widget'

import {
  DEFAULT_WIDGET_PREFS,
  type WidgetMode,
  type WidgetPrefs,
  type WidgetSnapshot,
} from '@/features/widget/widget-snapshot'

// Pure flat Pulse obsidian palette (no gradients, no glow, no decorative clutter).
const BG = '#0D0F13'
const SURFACE = '#151921'
const SURFACE_ALT = '#1C212B'
const BORDER = '#252A34'
const TEXT = '#F4F3EF'
const MUTED = '#9A9EA8'
const FAINT = '#666B77'
const UP = '#5CE887'
const DOWN = '#F86274'
const ACCENT = '#61EE81'
const ACCENT_INK = '#0C1A10'
const UP_BG = '#13271B'
const DOWN_BG = '#2A151A'

const MODES: readonly { id: WidgetMode; label: string }[] = [
  { id: 'overview', label: 'Home' },
  { id: 'versus', label: 'Versus' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'calc', label: 'Calc' },
]

const RISK_OPTIONS = [5, 10, 25, 50] as const
const LEV_OPTIONS = [1, 2, 3, 5] as const

const fmtTime = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const fmtSignedUsd = (v: number) => {
  const abs = Math.abs(v)
  const d = abs > 0 && abs < 0.01 ? 4 : 2
  return `${v >= 0 ? '+' : '−'}$${abs.toFixed(d)}`
}

const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`

/**
 * Responsive Android Home Widget (Compact / Standard / Expanded) with 4 interactive views:
 * Home Overview, Versus Pair, Market Matrix (relative strength), and Risk Trade Calculator.
 *
 * Strictly read-only & deep-link only: zero direct financial execution from the widget.
 * `'use no memo'` prevents React 19 Compiler from injecting hooks into headless Android rendering.
 */
export function PulseWidget({
  height = 200,
  prefs = DEFAULT_WIDGET_PREFS,
  snapshot,
  width = 300,
}: {
  height?: number
  prefs?: WidgetPrefs
  snapshot: WidgetSnapshot | null
  width?: number
}) {
  'use no memo'

  const compact = height < 145 || width < 220
  const expanded = height >= 245
  const hide = prefs.privacy
  const mode = prefs.mode
  const syncLabel = snapshot ? `Synced ${fmtTime(snapshot.at)}` : 'Tap to sync'
  const moveColor = snapshot?.up === true ? UP : snapshot?.up === false ? DOWN : MUTED

  // --- COMPACT LAYOUT (2x2 / 4x1) ---
  if (compact) {
    const headline = hide ? '••••' : (snapshot?.netWorth ?? snapshot?.today ?? 'Open Pulse')
    const sub = hide
      ? snapshot?.todayPct
        ? `${snapshot.todayPct} · 24h`
        : 'Privacy on'
      : snapshot?.versus
        ? `${snapshot.versus.longSymbol}/${snapshot.versus.shortSymbol} ${fmtSignedUsd(snapshot.versus.totalPnlUsd)}`
        : (snapshot?.today ?? syncLabel)

    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          backgroundColor: BG,
          borderColor: BORDER,
          borderRadius: 20,
          borderWidth: 1,
          flexDirection: 'column',
          height: 'match_parent',
          justifyContent: 'space-between',
          padding: 13,
          width: 'match_parent',
        }}
      >
        <FlexWidget
          style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}
        >
          <TextWidget style={{ color: TEXT, fontSize: 12, fontWeight: '700' }} text="Pulse" />
          <FlexWidget
            clickAction="TOGGLE_PRIVACY"
            style={{ backgroundColor: SURFACE_ALT, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}
          >
            <TextWidget style={{ color: MUTED, fontSize: 10, fontWeight: '600' }} text={hide ? 'Show' : 'Hide'} />
          </FlexWidget>
        </FlexWidget>

        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          <TextWidget style={{ color: TEXT, fontSize: 22, fontWeight: '700' }} text={headline} />
          <TextWidget style={{ color: moveColor, fontSize: 12, fontWeight: '600' }} text={sub} />
        </FlexWidget>

        <FlexWidget
          style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}
        >
          <TextWidget style={{ color: FAINT, fontSize: 10 }} text={syncLabel} />
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: 'pulse://versus' }}
            style={{ backgroundColor: ACCENT, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}
          >
            <TextWidget style={{ color: ACCENT_INK, fontSize: 11, fontWeight: '700' }} text="Versus" />
          </FlexWidget>
        </FlexWidget>
      </FlexWidget>
    )
  }

  // --- CALCULATOR MATH (for Calc mode) ---
  const riskUsd = prefs.calcRiskUsd
  const lev = prefs.calcLeverage
  const stopPct = prefs.calcStopPct
  const positionUsd = Math.round(riskUsd / (stopPct / 100))
  const marginUsd = positionUsd / lev
  const estFeeUsd = positionUsd * 0.0005

  // --- STANDARD & EXPANDED LAYOUTS ---
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        backgroundColor: BG,
        borderColor: BORDER,
        borderRadius: 22,
        borderWidth: 1,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding: 14,
        width: 'match_parent',
      }}
    >
      {/* Top Bar: Mode Switcher + Privacy Toggle */}
      <FlexWidget
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}
      >
        <FlexWidget
          style={{
            backgroundColor: SURFACE,
            borderColor: BORDER,
            borderRadius: 10,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 2,
          }}
        >
          {MODES.map((m) => {
            const active = mode === m.id
            return (
              <FlexWidget
                key={m.id}
                clickAction="SET_MODE"
                clickActionData={{ mode: m.id }}
                style={{
                  backgroundColor: active ? SURFACE_ALT : SURFACE,
                  borderRadius: 8,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                }}
              >
                <TextWidget
                  style={{ color: active ? TEXT : MUTED, fontSize: 11, fontWeight: active ? '700' : '500' }}
                  text={m.label}
                />
              </FlexWidget>
            )
          })}
        </FlexWidget>

        <FlexWidget
          clickAction="TOGGLE_PRIVACY"
          style={{
            backgroundColor: SURFACE,
            borderColor: BORDER,
            borderRadius: 10,
            borderWidth: 1,
            paddingHorizontal: 8,
            paddingVertical: 5,
          }}
        >
          <TextWidget
            style={{ color: hide ? ACCENT : MUTED, fontSize: 10, fontWeight: '600' }}
            text={hide ? 'Hidden' : 'Privacy'}
          />
        </FlexWidget>
      </FlexWidget>

      {/* BODY BY ACTIVE MODE */}
      {mode === 'overview' ? (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          {/* Portfolio Hero Row */}
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: 'pulse://portfolio' }}
            style={{
              alignItems: 'flex-end',
              flexDirection: 'row',
              justifyContent: 'space-between',
              width: 'match_parent',
            }}
          >
            <FlexWidget style={{ flexDirection: 'column' }}>
              <TextWidget style={{ color: MUTED, fontSize: 11 }} text="Portfolio" />
              <TextWidget
                style={{ color: TEXT, fontSize: 28, fontWeight: '700' }}
                text={hide ? '••••' : (snapshot?.netWorth ?? 'Open Pulse')}
              />
            </FlexWidget>
            <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
              <TextWidget
                style={{ color: moveColor, fontSize: 13, fontWeight: '700' }}
                text={
                  hide
                    ? (snapshot?.todayPct ?? '')
                    : [snapshot?.today, snapshot?.todayPct ? `(${snapshot.todayPct})` : null].filter(Boolean).join(' ')
                }
              />
              <TextWidget style={{ color: FAINT, fontSize: 10 }} text={syncLabel} />
            </FlexWidget>
          </FlexWidget>

          {/* Status Strip: Active Versus Pair > Active Watch > Top Mover */}
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: snapshot?.versus ? 'pulse://versus' : 'pulse://portfolio' }}
            style={{
              backgroundColor: SURFACE,
              borderColor: BORDER,
              borderRadius: 12,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginTop: 8,
              paddingHorizontal: 11,
              paddingVertical: 8,
              width: 'match_parent',
            }}
          >
            {snapshot?.versus ? (
              <>
                <FlexWidget style={{ flexDirection: 'column' }}>
                  <TextWidget
                    style={{ color: TEXT, fontSize: 12, fontWeight: '700' }}
                    text={`Versus · ${snapshot.versus.longSymbol} / ${snapshot.versus.shortSymbol}`}
                  />
                  <TextWidget
                    style={{ color: MUTED, fontSize: 11 }}
                    text={hide ? 'Pair open' : `$${snapshot.versus.collateralUsd.toFixed(2)} margin`}
                  />
                </FlexWidget>
                <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
                  <TextWidget
                    style={{ color: snapshot.versus.up ? UP : DOWN, fontSize: 12, fontWeight: '700' }}
                    text={hide ? fmtPct(snapshot.versus.totalPnlPct) : fmtSignedUsd(snapshot.versus.totalPnlUsd)}
                  />
                  <TextWidget
                    style={{ color: snapshot.versus.up ? UP : DOWN, fontSize: 10 }}
                    text={fmtPct(snapshot.versus.totalPnlPct)}
                  />
                </FlexWidget>
              </>
            ) : snapshot?.watch ? (
              <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
                <TextWidget style={{ color: UP, fontSize: 11, fontWeight: '700' }} text={snapshot.watch.headline} />
                <TextWidget style={{ color: MUTED, fontSize: 11 }} text={snapshot.watch.detail} />
              </FlexWidget>
            ) : (
              <FlexWidget
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  width: 'match_parent',
                }}
              >
                <TextWidget
                  style={{ color: TEXT, fontSize: 12, fontWeight: '600' }}
                  text={snapshot?.mover ?? 'Open Pulse to sync markets'}
                />
                <TextWidget
                  style={{ color: MUTED, fontSize: 11 }}
                  text={snapshot ? `${snapshot.holdingsCount} assets` : ''}
                />
              </FlexWidget>
            )}
          </FlexWidget>

          {expanded && snapshot?.latestAlert ? (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'pulse://alerts' }}
              style={{
                backgroundColor: SURFACE,
                borderColor: BORDER,
                borderRadius: 12,
                borderWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginTop: 6,
                paddingHorizontal: 11,
                paddingVertical: 7,
                width: 'match_parent',
              }}
            >
              <TextWidget style={{ color: MUTED, fontSize: 11 }} text={`Radar · ${snapshot.latestAlert}`} />
            </FlexWidget>
          ) : null}
        </FlexWidget>
      ) : mode === 'versus' ? (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          {snapshot?.versus ? (
            <>
              <FlexWidget
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  width: 'match_parent',
                }}
              >
                <TextWidget
                  style={{ color: TEXT, fontSize: 16, fontWeight: '700' }}
                  text={`${snapshot.versus.longSymbol} / ${snapshot.versus.shortSymbol}`}
                />
                <TextWidget
                  style={{ color: snapshot.versus.up ? UP : DOWN, fontSize: 16, fontWeight: '700' }}
                  text={hide ? fmtPct(snapshot.versus.totalPnlPct) : fmtSignedUsd(snapshot.versus.totalPnlUsd)}
                />
              </FlexWidget>
              <FlexWidget
                style={{
                  backgroundColor: SURFACE,
                  borderColor: BORDER,
                  borderRadius: 12,
                  borderWidth: 1,
                  flexDirection: 'column',
                  marginTop: 8,
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  width: 'match_parent',
                }}
              >
                <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
                  <TextWidget
                    style={{ color: UP, fontSize: 12, fontWeight: '600' }}
                    text={`Long ${snapshot.versus.longSymbol}`}
                  />
                  <TextWidget
                    style={{ color: snapshot.versus.longPnlUsd >= 0 ? UP : DOWN, fontSize: 12, fontWeight: '600' }}
                    text={hide ? '••••' : fmtSignedUsd(snapshot.versus.longPnlUsd)}
                  />
                </FlexWidget>
                <FlexWidget
                  style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, width: 'match_parent' }}
                >
                  <TextWidget
                    style={{ color: DOWN, fontSize: 12, fontWeight: '600' }}
                    text={`Short ${snapshot.versus.shortSymbol}`}
                  />
                  <TextWidget
                    style={{ color: snapshot.versus.shortPnlUsd >= 0 ? UP : DOWN, fontSize: 12, fontWeight: '600' }}
                    text={hide ? '••••' : fmtSignedUsd(snapshot.versus.shortPnlUsd)}
                  />
                </FlexWidget>
              </FlexWidget>
            </>
          ) : (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: 'pulse://versus' }}
              style={{
                backgroundColor: SURFACE,
                borderColor: BORDER,
                borderRadius: 12,
                borderWidth: 1,
                flexDirection: 'column',
                paddingHorizontal: 12,
                paddingVertical: 11,
                width: 'match_parent',
              }}
            >
              <TextWidget style={{ color: TEXT, fontSize: 14, fontWeight: '700' }} text="No open Versus pair" />
              <TextWidget
                style={{ color: MUTED, fontSize: 11 }}
                text="Open a Long / Short pair atomically in one Phoenix transaction."
              />
            </FlexWidget>
          )}
        </FlexWidget>
      ) : mode === 'matrix' ? (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
            {(snapshot?.matrix.slice(0, 2) ?? []).map((item) => (
              <FlexWidget
                key={item.symbol}
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'pulse://versus' }}
                style={{
                  backgroundColor: item.up ? UP_BG : DOWN_BG,
                  borderColor: BORDER,
                  borderRadius: 12,
                  borderWidth: 1,
                  flex: 1,
                  flexDirection: 'column',
                  marginRight: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
                  <TextWidget style={{ color: TEXT, fontSize: 12, fontWeight: '700' }} text={item.symbol} />
                  <TextWidget
                    style={{ color: item.up ? UP : DOWN, fontSize: 11, fontWeight: '700' }}
                    text={fmtPct(item.changePct)}
                  />
                </FlexWidget>
                <TextWidget style={{ color: MUTED, fontSize: 11 }} text={item.price} />
              </FlexWidget>
            ))}
          </FlexWidget>
          <FlexWidget
            style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, width: 'match_parent' }}
          >
            {(snapshot?.matrix.slice(2, 4) ?? []).map((item) => (
              <FlexWidget
                key={item.symbol}
                clickAction="OPEN_URI"
                clickActionData={{ uri: 'pulse://versus' }}
                style={{
                  backgroundColor: item.up ? UP_BG : DOWN_BG,
                  borderColor: BORDER,
                  borderRadius: 12,
                  borderWidth: 1,
                  flex: 1,
                  flexDirection: 'column',
                  marginRight: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
                  <TextWidget style={{ color: TEXT, fontSize: 12, fontWeight: '700' }} text={item.symbol} />
                  <TextWidget
                    style={{ color: item.up ? UP : DOWN, fontSize: 11, fontWeight: '700' }}
                    text={fmtPct(item.changePct)}
                  />
                </FlexWidget>
                <TextWidget style={{ color: MUTED, fontSize: 11 }} text={item.price} />
              </FlexWidget>
            ))}
          </FlexWidget>
        </FlexWidget>
      ) : (
        /* INTERACTIVE TRADE CALCULATOR */
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          <FlexWidget
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              width: 'match_parent',
            }}
          >
            <TextWidget style={{ color: MUTED, fontSize: 11 }} text="Risk" />
            <FlexWidget style={{ flexDirection: 'row' }}>
              {RISK_OPTIONS.map((amt) => (
                <FlexWidget
                  key={amt}
                  clickAction="CALC_RISK"
                  clickActionData={{ value: amt }}
                  style={{
                    backgroundColor: riskUsd === amt ? SURFACE_ALT : SURFACE,
                    borderColor: riskUsd === amt ? TEXT : BORDER,
                    borderRadius: 8,
                    borderWidth: 1,
                    marginLeft: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                  }}
                >
                  <TextWidget
                    style={{ color: riskUsd === amt ? TEXT : MUTED, fontSize: 11, fontWeight: '600' }}
                    text={`$${amt}`}
                  />
                </FlexWidget>
              ))}
            </FlexWidget>
          </FlexWidget>

          <FlexWidget
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginTop: 6,
              width: 'match_parent',
            }}
          >
            <TextWidget style={{ color: MUTED, fontSize: 11 }} text="Leverage" />
            <FlexWidget style={{ flexDirection: 'row' }}>
              {LEV_OPTIONS.map((l) => (
                <FlexWidget
                  key={l}
                  clickAction="CALC_LEV"
                  clickActionData={{ value: l }}
                  style={{
                    backgroundColor: lev === l ? SURFACE_ALT : SURFACE,
                    borderColor: lev === l ? TEXT : BORDER,
                    borderRadius: 8,
                    borderWidth: 1,
                    marginLeft: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                  }}
                >
                  <TextWidget
                    style={{ color: lev === l ? TEXT : MUTED, fontSize: 11, fontWeight: '600' }}
                    text={`${l}x`}
                  />
                </FlexWidget>
              ))}
            </FlexWidget>
          </FlexWidget>

          <FlexWidget
            style={{
              backgroundColor: SURFACE,
              borderColor: BORDER,
              borderRadius: 12,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginTop: 7,
              paddingHorizontal: 11,
              paddingVertical: 7,
              width: 'match_parent',
            }}
          >
            <FlexWidget style={{ flexDirection: 'column' }}>
              <TextWidget style={{ color: FAINT, fontSize: 10 }} text={`Size (${stopPct}% SL)`} />
              <TextWidget style={{ color: TEXT, fontSize: 13, fontWeight: '700' }} text={`$${positionUsd}`} />
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'column' }}>
              <TextWidget style={{ color: FAINT, fontSize: 10 }} text="Margin" />
              <TextWidget style={{ color: TEXT, fontSize: 13, fontWeight: '700' }} text={`$${marginUsd.toFixed(0)}`} />
            </FlexWidget>
            <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
              <TextWidget style={{ color: FAINT, fontSize: 10 }} text="Est. fee" />
              <TextWidget style={{ color: MUTED, fontSize: 12, fontWeight: '600' }} text={`$${estFeeUsd.toFixed(2)}`} />
            </FlexWidget>
          </FlexWidget>
        </FlexWidget>
      )}

      {/* Bottom Action Bar: Honest Timestamp + Deep-link Review Shortcuts (No Direct Execution) */}
      <FlexWidget
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}
      >
        <FlexWidget style={{ alignItems: 'center', flexDirection: 'row' }}>
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: 'pulse://lens' }}
            style={{
              backgroundColor: SURFACE,
              borderColor: BORDER,
              borderRadius: 10,
              borderWidth: 1,
              marginRight: 6,
              paddingHorizontal: 9,
              paddingVertical: 5,
            }}
          >
            <TextWidget style={{ color: MUTED, fontSize: 11, fontWeight: '600' }} text="Lens" />
          </FlexWidget>
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: 'pulse://alerts' }}
            style={{
              backgroundColor: SURFACE,
              borderColor: BORDER,
              borderRadius: 10,
              borderWidth: 1,
              paddingHorizontal: 9,
              paddingVertical: 5,
            }}
          >
            <TextWidget
              style={{ color: (snapshot?.alerts ?? 0) > 0 ? ACCENT : MUTED, fontSize: 11, fontWeight: '600' }}
              text={(snapshot?.alerts ?? 0) > 0 ? `Radar (${snapshot?.alerts})` : 'Radar'}
            />
          </FlexWidget>
        </FlexWidget>

        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{
            uri:
              mode === 'versus' || mode === 'matrix'
                ? 'pulse://versus'
                : mode === 'calc'
                  ? 'pulse://trade'
                  : 'pulse://portfolio',
          }}
          style={{
            backgroundColor: ACCENT,
            borderRadius: 12,
            paddingHorizontal: 13,
            paddingVertical: 6,
          }}
        >
          <TextWidget
            style={{ color: ACCENT_INK, fontSize: 11, fontWeight: '700' }}
            text={
              mode === 'calc' ? 'Review trade' : mode === 'versus' || mode === 'matrix' ? 'Open Versus' : 'Open Pulse'
            }
          />
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  )
}
