export function accountInitials(username){
  const account=String(username??'').trim()
  const local=account.includes('\\')?account.slice(account.lastIndexOf('\\')+1):account.split('@')[0]
  const words=local.split(/[^a-z0-9]+/i).filter(Boolean)
  if(words.length>1)return words.slice(0,2).map((word)=>word[0]).join('').toUpperCase()
  return local.slice(0,2).toUpperCase()||'—'
}

export async function initialisePlatformHeader() {}

export function syncThemeControl(theme){
  const button=document.getElementById('theme')
  if(!button)return
  const dark=theme==='dark'
  button.setAttribute('aria-pressed',String(dark))
  const icon=button.querySelector('[data-theme-icon]')
  const label=button.querySelector('[data-theme-label]')
  if(icon)icon.textContent=dark?'☀':'◐'
  if(label)label.textContent=dark?'Light theme':'Dark theme'
}
