/** Reads text aloud with the browser's built-in voices, preferring Indian English or Hindi. */
export function speak(text: string, lang: 'en' | 'hi') {
  if (!text || !('speechSynthesis' in window)) return
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  const wanted = lang === 'hi' ? 'hi-IN' : 'en-IN'
  u.lang = wanted
  const voices = synth.getVoices()
  const voice =
    voices.find((v) => v.lang === wanted) ??
    voices.find((v) => v.lang.startsWith(lang)) ??
    null
  if (voice) u.voice = voice
  u.rate = 0.95
  synth.speak(u)
}
