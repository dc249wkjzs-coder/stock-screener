import { useEffect, useState } from 'react'
import { Languages } from 'lucide-react'
import { getLang, setLang, onLang } from '@/lib/i18n'

// English / 한국어 switch: top bar next to the cart, and the top right of the sign-in page. Never translated itself.
export default function LangSwitch({ className = '', compact = false }) {
  const [lang, set] = useState(getLang())
  useEffect(() => onLang(set), [])
  const opt = (code, label) => (
    <button type="button" onClick={() => setLang(code)} aria-pressed={lang === code}
      className={`rounded-full px-2.5 py-1 text-[12.5px] ${lang === code ? 'bg-fg text-bg font-semibold' : 'text-muted hover:text-fg'}`}>{label}</button>
  )
  return (
    <div translate="no" className={`notranslate inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-0.5 shadow-sm ${className}`} title="Language / 언어">
      {!compact && <Languages size={14} className="mx-1.5 text-muted" aria-hidden />}
      {opt('en', compact ? 'EN' : 'English')}
      {opt('ko', '한국어')}
    </div>
  )
}

// Re-draws its children when the language changes, so dates and times switch format too (data stays loaded).
export function LangKey({ children }) {
  const [lang, set] = useState(getLang())
  useEffect(() => onLang(set), [])
  return <div key={lang} className="contents">{children}</div>
}
