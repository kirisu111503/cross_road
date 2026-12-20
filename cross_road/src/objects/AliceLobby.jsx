import { useEffect, useRef } from 'react'
import PropTypes from 'prop-types'
import { createAliceVoice, createTalkPicker } from '../aliceVoice'

export default function AliceLobby({ volume, voiceRef }) {
  const talk = useRef(null)
  useEffect(() => {
    const audio = new Audio()
    const voice = createAliceVoice(audio)
    voiceRef.current = voice
    const pick = createTalkPicker()
    voice.sync(volume, false, false)
    let timer
    function schedule() {
      clearTimeout(timer)
      if (!document.hidden && document.hasFocus()) {
        timer = setTimeout(speak, 25000 + Math.random() * 20000)
      } else voice.stop()
    }
    function speak() {
      if (!document.hidden && document.hasFocus() && (audio.paused || audio.ended)) {
        voice.say(pick())
      }
      schedule()
    }
    talk.current = speak
    schedule()
    window.addEventListener('blur', schedule)
    window.addEventListener('focus', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      voice.stop()
      voiceRef.current = null
      window.removeEventListener('blur', schedule)
      window.removeEventListener('focus', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [volume, voiceRef])

  return (
    <button className="alice-talk" aria-label="Talk to Alice" title="Talk to Alice" onClick={() => talk.current?.()} />
  )
}

AliceLobby.propTypes = {
  volume: PropTypes.number.isRequired,
  voiceRef: PropTypes.object.isRequired,
}
