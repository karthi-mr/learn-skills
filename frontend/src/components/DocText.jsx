// A docstring (and a signature) formatted like VS Code's hover (docView.js), for React views — the notebook's Shift+Tab help.
import { useEffect, useRef } from 'react'
import { renderDoc, renderSignature } from './docView'

export default function DocText({ text, className = '' }) {
  const box = useRef(null)
  useEffect(() => { box.current?.replaceChildren(renderDoc(text)) }, [text])
  return <div ref={box} className={className} />
}

/** A signature the way the editor's cards show it: one parameter per line when there are several. */
export function SignatureText({ code, className = '' }) {
  const box = useRef(null)
  useEffect(() => { box.current?.replaceChildren(renderSignature(code)) }, [code])
  return <div ref={box} className={className} />
}
