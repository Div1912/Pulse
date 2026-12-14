const { withAndroidManifest, withMainActivity } = require('expo/config-plugins')

function addShareIntentFilters(androidManifest) {
  const mainApp = androidManifest.manifest.application?.[0]
  const mainActivity = mainApp?.activity?.find((a) => a.$?.['android:name'] === '.MainActivity')
  if (!mainActivity) return androidManifest

  mainActivity['intent-filter'] = mainActivity['intent-filter'] || []
  const filters = mainActivity['intent-filter']

  const hasSendMime = (mime) =>
    filters.some(
      (f) =>
        f.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.SEND') &&
        f.data?.some((d) => d.$?.['android:mimeType'] === mime),
    )

  if (!hasSendMime('text/plain')) {
    filters.push({
      action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'text/plain' } }],
    })
  }

  if (!hasSendMime('image/*')) {
    filters.push({
      action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'image/*' } }],
    })
  }

  return androidManifest
}

const KOTLIN_IMPORTS = `import android.content.Intent
import android.net.Uri
import java.io.File`

const KOTLIN_HELPER = `
  private fun normalizeLensShareIntent(incoming: Intent?) {
    if (incoming == null || incoming.action != Intent.ACTION_SEND) return
    val mime = incoming.type ?: return
    try {
      if (mime == "text/plain") {
        val text = incoming.getStringExtra(Intent.EXTRA_TEXT)?.trim()
        if (!text.isNullOrEmpty()) {
          incoming.action = Intent.ACTION_VIEW
          incoming.data = Uri.parse("pulse://lens?text=" + Uri.encode(text))
        }
      } else if (mime.startsWith("image/")) {
        @Suppress("DEPRECATION")
        val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          incoming.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          incoming.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
        }
        if (streamUri != null) {
          val outFile = File(cacheDir, "lens-shared-signal.jpg")
          contentResolver.openInputStream(streamUri)?.use { input ->
            outFile.outputStream().use { output ->
              input.copyTo(output)
            }
          }
          incoming.action = Intent.ACTION_VIEW
          incoming.data = Uri.parse("pulse://lens?imageUri=" + Uri.encode(Uri.fromFile(outFile).toString()))
        }
      }
    } catch (_: Exception) {
      // Leave intent unchanged if the shared stream cannot be read.
    }
  }

  override fun onNewIntent(intent: Intent) {
    normalizeLensShareIntent(intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }
`

function patchMainActivityKotlin(src) {
  if (src.includes('normalizeLensShareIntent')) return src

  let next = src
  if (!next.includes('import android.content.Intent')) {
    next = next.replace('import android.os.Bundle', `import android.os.Bundle\n${KOTLIN_IMPORTS}`)
  }

  next = next.replace('super.onCreate(null)', 'normalizeLensShareIntent(intent)\n    super.onCreate(null)')

  const lastBrace = next.lastIndexOf('}')
  if (lastBrace !== -1) {
    next = `${next.slice(0, lastBrace)}${KOTLIN_HELPER}\n}\n`
  }
  return next
}

module.exports = function withLensShareIntent(config) {
  config = withAndroidManifest(config, (mod) => {
    mod.modResults = addShareIntentFilters(mod.modResults)
    return mod
  })

  config = withMainActivity(config, (mod) => {
    if (mod.modResults.language === 'kt') {
      mod.modResults.contents = patchMainActivityKotlin(mod.modResults.contents)
    }
    return mod
  })

  return config
}
