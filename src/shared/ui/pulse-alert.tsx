import { useStore } from '@nanostores/react'
import { CheckCircle2, Info, ShieldAlert, type LucideIcon } from 'lucide-react-native'
import { atom } from 'nanostores'
import { Alert, ScrollView, Text, View, type AlertButton, type AlertOptions } from 'react-native'

import { colors, fonts, radius, text } from '@/shared/tokens'
import { GlassButton } from '@/shared/ui/glass-button'
import { GlassModal, type GlassModalTone } from '@/shared/ui/glass-modal'

type PulseAlertEntry = {
  buttons: AlertButton[]
  cancelable: boolean
  eyebrow: string
  Icon: LucideIcon
  message?: string
  onDismiss?: () => void
  title: string
  tone: GlassModalTone
}

const $alertQueue = atom<PulseAlertEntry[]>([])

const DANGER_RE =
  /couldn['’]?t|could not|cannot|can['’]?t|fail|expired|did not|error|limit|turn off|reset|remove|delete|not confirmed/i
const SUCCESS_RE = /added|opened|placed|tracking|saved|done|ready|confirmed/i

function inferMeta(title: string, buttons: AlertButton[]): { eyebrow: string; Icon: LucideIcon; tone: GlassModalTone } {
  const hasDestructive = buttons.some((b) => b.style === 'destructive')
  if (hasDestructive || DANGER_RE.test(title)) {
    return { eyebrow: 'Attention', Icon: ShieldAlert, tone: 'danger' }
  }
  if (SUCCESS_RE.test(title)) {
    return { eyebrow: 'Done', Icon: CheckCircle2, tone: 'accent' }
  }
  return { eyebrow: 'Pulse', Icon: Info, tone: 'accent' }
}

/**
 * Enqueues a themed Pulse obsidian Liquid Glass popup matching `Alert.alert(title, message, buttons, options)`.
 * Used globally across the entire app so native OS alert boxes never appear.
 */
export function showPulseAlert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
  const normalizedButtons: AlertButton[] = buttons && buttons.length > 0 ? buttons : [{ style: 'default', text: 'OK' }]
  const meta = inferMeta(title, normalizedButtons)

  $alertQueue.set([
    ...$alertQueue.get(),
    {
      buttons: normalizedButtons,
      cancelable: options?.cancelable ?? true,
      eyebrow: meta.eyebrow,
      Icon: meta.Icon,
      message,
      onDismiss: options?.onDismiss,
      title,
      tone: meta.tone,
    },
  ])
}

let alertPatched = false

/** Redirects React Native `Alert.alert` globally into Pulse's obsidian Liquid Glass popup queue. */
export function installGlobalPulseAlert() {
  if (alertPatched) return
  alertPatched = true
  ;(Alert as { alert: typeof showPulseAlert }).alert = showPulseAlert
}

function dismissCurrent(runOnDismiss: boolean) {
  const queue = $alertQueue.get()
  const current = queue[0]
  if (!current) return
  $alertQueue.set(queue.slice(1))
  if (runOnDismiss) current.onDismiss?.()
}

/** Root overlay host rendering queued `Alert.alert` / `showPulseAlert` dialogs inside `GlassModal`. */
export function PulseAlertHost() {
  const queue = useStore($alertQueue)
  const entry = queue[0] ?? null
  if (!entry) return null

  const { buttons, cancelable, Icon, message, title, tone } = entry
  const isDanger = tone === 'danger'
  const sideBySide = buttons.length === 2

  return (
    <GlassModal
      animationType="fade"
      onClose={() => {
        if (!cancelable) return
        const cancelBtn = buttons.find((b) => b.style === 'cancel')
        dismissCurrent(true)
        cancelBtn?.onPress?.()
      }}
      placement="center"
      tone={tone}
      visible
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: isDanger ? colors.dangerBg : colors.accentTint,
            borderColor: isDanger ? 'rgba(248,98,116,0.34)' : 'rgba(97,238,129,0.28)',
            borderRadius: 14,
            borderWidth: 1,
            height: 44,
            justifyContent: 'center',
            width: 44,
          }}
        >
          <Icon color={isDanger ? colors.dangerFg : colors.accent} size={21} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              color: isDanger ? colors.dangerFg : colors.accent,
              fontFamily: fonts.bold,
              fontSize: 10.5,
              letterSpacing: 1.2,
              textTransform: 'uppercase',
            }}
          >
            {entry.eyebrow}
          </Text>
          <Text style={[text.title, { color: colors.text, fontSize: 18, lineHeight: 23 }]}>{title}</Text>
        </View>
      </View>

      {message ? (
        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 200 }}>
          <Text style={[text.body, { color: colors.textMuted, lineHeight: 21 }]}>{message}</Text>
        </ScrollView>
      ) : null}

      <View
        style={{
          flexDirection: sideBySide ? 'row' : 'column',
          gap: 10,
          marginTop: 4,
        }}
      >
        {buttons.map((btn, index) => {
          const isCancel = btn.style === 'cancel'
          const isDestructive = btn.style === 'destructive'
          const isLastPrimary = !isCancel && !isDestructive && (buttons.length === 1 || index === buttons.length - 1)
          return (
            <GlassButton
              key={`${btn.text ?? 'btn'}-${index}`}
              label={btn.text ?? 'OK'}
              labelStyle={isDestructive ? { color: colors.dangerFg } : undefined}
              onPress={() => {
                dismissCurrent(false)
                btn.onPress?.()
              }}
              style={
                isDestructive
                  ? {
                      backgroundColor: 'rgba(248,98,116,0.16)',
                      borderColor: 'rgba(248,98,116,0.36)',
                      borderRadius: radius.pill,
                      height: 48,
                    }
                  : { height: 48 }
              }
              tintColor={isDestructive ? 'rgba(248,98,116,0.2)' : undefined}
              variant={isCancel ? 'secondary' : isDestructive ? 'secondary' : isLastPrimary ? 'primary' : 'secondary'}
              wrapperStyle={sideBySide ? { flex: 1 } : undefined}
            />
          )
        })}
      </View>
    </GlassModal>
  )
}
