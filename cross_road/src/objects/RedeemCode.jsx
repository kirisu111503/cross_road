import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { Icon } from './Controls'
import './RedeemCode.css'

export default function RedeemCode({ redeem, close }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null)
  useEffect(() => {
    const panel = dialog.current
    panel.showModal()
    return () => panel.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (checking) return
    const field = input.current
    if (!field.value.trim()) {
      setResult({ error: 'Enter a code first.' })
      field.focus()
      return
    }
    setChecking(true)
    try {
      const response = await redeem(field.value)
      setResult(response)
      if (response.message) field.value = ''
      else field.select()
    } catch {
      setResult({ error: 'Could not check the code. Please try again.' })
    } finally {
      setChecking(false)
    }
  }

  return (
    <dialog
      className="pixel redeem-panel"
      ref={dialog}
      aria-labelledby="redeem-title"
      onCancel={event => checking ? event.preventDefault() : close()}
    >
      <form onSubmit={submit} autoComplete="off">
        <h2 id="redeem-title"><Icon name="gift" />Redeem code</h2>
        <p id="redeem-help">Each code works once per browser save.</p>
        <input
          ref={input}
          aria-label="Reward code"
          aria-describedby="redeem-help"
          placeholder="Enter your code"
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={128}
          readOnly={checking}
          onChange={() => setResult(null)}
        />
        <p role="status" className={result?.error ? 'error' : ''}>
          {checking ? 'Checking…' : result?.error || result?.message}
        </p>
        <footer>
          <button type="button" className="pixel" disabled={checking} onClick={close}>Done</button>
          <button className="pixel primary" disabled={checking}>Redeem</button>
        </footer>
      </form>
    </dialog>
  )
}

RedeemCode.propTypes = {
  redeem: PropTypes.func.isRequired,
  close: PropTypes.func.isRequired,
}
