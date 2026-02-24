import React, { useEffect, useMemo, useState } from 'react'
import { addEvent, getAllEvents, getSettings, updateSettings } from '../db/queries'
import { db } from '../db/db'
import { clamp, daysBetween } from '../lib/time'
import { sha256Hex } from '../lib/crypto'

type Mode = 'strict'|'admin'
type Tab = 'agora'|'biblioteca'|'relatorios'|'config'

function fmt(sec:number){ const m=Math.floor(sec/60), s=sec%60; return `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}` }

export default function App(){
  const [loaded,setLoaded]=useState(false)
  const [settings,setSettings]=useState<any>(null)
  const [mode,setMode]=useState<Mode>('strict')
  const [tab,setTab]=useState<Tab>('agora')

  const [secLeft,setSecLeft]=useState(25*60)
  const [running,setRunning]=useState(false)

  const [pin,setPin]=useState('')
  const [pinMsg,setPinMsg]=useState('')

  const [audioUrl,setAudioUrl]=useState<string|null>(null)
  const [audioEl,setAudioEl]=useState<HTMLAudioElement|null>(null)
  const [audioStatus,setAudioStatus]=useState<'idle'|'blocked'|'playing'>('idle')

  const [libraryInfo,setLibraryInfo]=useState<any>({loaded:false})
  const [libraryText,setLibraryText]=useState<string>('')

  const contractOk = useMemo(()=>{
    const signed=settings?.contractSignedAt
    if(!signed) return false
    return daysBetween(signed,Date.now()) < (settings?.contractRenewEveryDays ?? 90)
  },[settings])

  useEffect(()=>{(async()=>{
    const url=new URL(window.location.href)
    if(url.searchParams.has('p')){
      window.history.replaceState({}, '', window.location.pathname)
    }
    const s=await getSettings()
    setSettings(s)
    setMode(s.strictMode?'strict':'admin')
    await addEvent('app_opened',{})
    const a=await db.audio.get('main')
    if(a){ setAudioUrl(URL.createObjectURL(a.blob)) }
    setLoaded(true)
  })()},[])

  useEffect(()=>{
    if(!loaded || !audioUrl) return
    const el=new Audio(audioUrl); el.loop=true; el.volume=0.6
    setAudioEl(el)
    ;(async()=>{
      if((settings?.audioEnabled ?? true) && (settings?.audioArmed ?? false)){
        try{ await el.play(); setAudioStatus('playing') } catch { setAudioStatus('blocked') }
      }
    })()
    return ()=>{ el.pause(); try{ URL.revokeObjectURL(audioUrl) }catch{} }
  },[loaded,audioUrl])

  useEffect(()=>{
    if(!running) return
    const t=setInterval(()=>{
      setSecLeft((s)=>{ if(s<=1){ setRunning(false); addEvent('timer_completed',{}); return 0 } return s-1 })
    },1000)
    return ()=>clearInterval(t)
  },[running])

  async function startStop(){ setRunning(r=>!r); await addEvent('block_started',{running:!running}) }
  function reset(){ setRunning(false); setSecLeft(25*60) }

  async function critical(kind:'pornografia'|'aposta'){
    const penalty=settings?.criticalPenalty ?? 30
    const newHonor=clamp((settings?.honor ?? 100)-penalty,0,100)
    await updateSettings({ honor:newHonor, strictMode:true })
    const s2=await getSettings(); setSettings(s2); setMode('strict')
    await addEvent('critical_violation',{kind,penalty})
  }

  async function tryExitStrict(){
    if(!settings?.strictPinHash){ setPinMsg('Defina um PIN no Admin.'); return }
    const h=await sha256Hex(pin)
    if(h===settings.strictPinHash){
      await updateSettings({ strictMode:false })
      const s2=await getSettings(); setSettings(s2); setMode('admin'); setPin(''); setPinMsg('')
      await addEvent('strict_mode_changed',{enabled:false})
    } else setPinMsg('PIN incorreto.')
  }

  async function setStrictPin(newPin:string){
    if(!/^[0-9]{4,8}$/.test(newPin)){ setPinMsg('PIN 4–8 dígitos.'); return }
    await updateSettings({ strictPinHash: await sha256Hex(newPin) })
    setSettings(await getSettings()); setPinMsg('PIN definido.')
  }
  async function enableStrict(){
    await updateSettings({ strictMode:true })
    const s2=await getSettings(); setSettings(s2); setMode('strict')
    await addEvent('strict_mode_changed',{enabled:true})
  }

  async function uploadAudio(file:File){
    await db.audio.put({ id:'main', mime:file.type||'audio/mpeg', blob:file, updatedAt:Date.now() })
    setAudioUrl(URL.createObjectURL(file))
    setAudioStatus('idle')
  }
  async function armAudio(){
    if(!audioEl) return
    try{ await audioEl.play(); setAudioStatus('playing'); await updateSettings({audioArmed:true}); setSettings(await getSettings()) }
    catch{ setAudioStatus('blocked') }
  }
  async function toggleAudio(){
    if(!audioEl) return
    const enabled=!(settings?.audioEnabled ?? true)
    await updateSettings({audioEnabled:enabled})
    const s2=await getSettings(); setSettings(s2)
    if(!enabled){ audioEl.pause(); setAudioStatus('idle') }
    else if(s2.audioArmed){ try{ await audioEl.play(); setAudioStatus('playing') } catch { setAudioStatus('blocked') } }
  }

  async function loadLibrary(){
    if(libraryInfo.loaded) return
    const t0=performance.now()
    // Big assets under public/data are cached by SW.
    const [meals, mentor, kb] = await Promise.all([
      fetch('./data/meals_big.json').then(r=>r.json()),
      fetch('./data/mentor_dialog_big.json').then(r=>r.json()),
      fetch('./data/knowledge_base_big.txt').then(r=>r.text())
    ])
    const t1=performance.now()
    setLibraryInfo({
      loaded:true,
      mealsCount: meals.items.length,
      mentorCount: mentor.items.length,
      kbChars: kb.length,
      loadMs: Math.round(t1-t0)
    })
    setLibraryText(kb.slice(0, 2400))
  }

  async function exportEvents(){
    const ev=await getAllEvents()
    const blob=new Blob([JSON.stringify(ev)],{type:'application/json'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download='high-aura-events.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if(!loaded) return <div className="container"><div className="card">Carregando...</div></div>

  const tabs: {id:Tab; label:string}[] = [
    {id:'agora',label:'AGORA'},
    {id:'biblioteca',label:'BIBLIOTECA'},
    {id:'relatorios',label:'RELATÓRIOS'},
    {id:'config',label:'CONFIG'},
  ]

  return (
    <div className="container">
      <div className="topbar">
        <div>
          <div style={{fontWeight:900, letterSpacing:'.12em', textTransform:'uppercase'}}>High Aura</div>
          <div className="small">Privado • Offline • Militar • V3 (MBs)</div>
        </div>
        <div className="row">
          <div className="badge"><strong>HONRA</strong> {settings.honor}/100</div>
          <div className="badge"><strong>MODO</strong> {settings.strictMode?'ESTRITO':'ADMIN'}</div>
        </div>
      </div>

      {mode==='admin' && (
        <div className="row" style={{marginTop:12}}>
          {tabs.map(t=>(
            <button key={t.id} className="btn" onClick={()=>{ setTab(t.id); if(t.id==='biblioteca') loadLibrary() }}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="card" style={{marginTop:14}}>
        <h3 style={{margin:'0 0 10px 0', letterSpacing:'.10em', textTransform:'uppercase'}}>O que fazer</h3>
        <div className="npc"><div style={{fontWeight:900,letterSpacing:'.10em',textTransform:'uppercase',fontSize:12,marginBottom:6}}>Mentor</div>
          <div>{running ? 'Executa. Um minuto por vez.' : (secLeft===0 ? 'Acabou. Registra e segue.' : 'Só o próximo passo. O resto é ruído.')}</div>
        </div>
        <div className="hr"></div>
        <div className="row" style={{justifyContent:'space-between'}}>
          <div>
            <div className="small">Timer</div>
            <div style={{fontSize:44,fontWeight:950}}>{fmt(secLeft)}</div>
            <div className="small">{running?'Rodando':'Parado'}</div>
          </div>
          <div style={{minWidth:240}}>
            <button className="big" onClick={startStop}>{running?'PAUSAR':'INICIAR'}</button>
            <div style={{height:10}}/>
            <button className="btn" style={{width:'100%'}} onClick={reset}>RESET</button>
          </div>
        </div>
        <div className="hr"></div>
        <div className="row">
          <button className="btn" onClick={()=>critical('pornografia')}>Falha crítica: Pornografia</button>
          <button className="btn" onClick={()=>critical('aposta')}>Falha crítica: Aposta</button>
        </div>

        <div className="hr"></div>

        <div className="row" style={{justifyContent:'space-between'}}>
          <div className="small">Áudio offline</div>
          <button className="btn" onClick={toggleAudio}>{settings.audioEnabled?'DESLIGAR':'LIGAR'}</button>
        </div>
        <input type="file" accept="audio/*" onChange={e=>{const f=e.target.files?.[0]; if(f) uploadAudio(f)}} />
        <div className="row" style={{marginTop:8}}>
          <button className="btn" onClick={armAudio} disabled={!audioEl || !settings.audioEnabled}>ARMAR ÁUDIO</button>
          <div className="small">Status: {audioStatus}</div>
        </div>

        {mode==='strict' ? (
          <>
            <div className="hr"></div>
            <div className="small">Saída só por PIN</div>
            <div className="row" style={{marginTop:8}}>
              <input type="password" placeholder="PIN" value={pin} onChange={e=>setPin(e.target.value)} />
              <button className="btn" onClick={tryExitStrict}>SAIR</button>
            </div>
            <div className="small">{pinMsg}</div>
          </>
        ) : (
          <>
            <div className="hr"></div>
            {!contractOk ? (
              <div>
                <div className="small">Sem contrato você não acessa módulos. Corta fuga.</div>
                <button className="btn" onClick={async()=>{ await updateSettings({contractSignedAt:Date.now()}); setSettings(await getSettings()); await addEvent('contract_signed',{}) }}>ACEITO O CONTRATO</button>
              </div>
            ) : <div className="small">Contrato ok.</div>}

            <div className="hr"></div>
            <div className="row">
              <input type="password" placeholder="Novo PIN (4–8 dígitos)" value={pin} onChange={e=>setPin(e.target.value)} />
              <button className="btn" onClick={()=>setStrictPin(pin)}>SALVAR PIN</button>
              <button className="btn" onClick={enableStrict}>ATIVAR ESTRITO</button>
            </div>
            <div className="small">{pinMsg}</div>
          </>
        )}
      </div>

      {mode==='admin' && tab==='biblioteca' && (
        <div className="card" style={{marginTop:14}}>
          <h3 style={{margin:'0 0 10px 0', letterSpacing:'.10em', textTransform:'uppercase'}}>Biblioteca offline (MBs)</h3>
          {!libraryInfo.loaded ? (
            <div className="small">Carregando biblioteca...</div>
          ) : (
            <>
              <div className="row">
                <div className="badge"><strong>Refeições</strong> {libraryInfo.mealsCount}</div>
                <div className="badge"><strong>Diálogos Mentor</strong> {libraryInfo.mentorCount}</div>
                <div className="badge"><strong>Base (chars)</strong> {libraryInfo.kbChars}</div>
                <div className="badge"><strong>Load</strong> {libraryInfo.loadMs} ms</div>
              </div>
              <div className="hr"></div>
              <pre>{libraryText}</pre>
            </>
          )}
        </div>
      )}

      {mode==='admin' && tab==='relatorios' && (
        <div className="card" style={{marginTop:14}}>
          <h3 style={{margin:'0 0 10px 0', letterSpacing:'.10em', textTransform:'uppercase'}}>Relatórios</h3>
          <div className="small">Exporta eventos (debug/backup leve).</div>
          <button className="btn" onClick={exportEvents}>EXPORTAR EVENTOS</button>
        </div>
      )}

      {mode==='admin' && tab==='config' && (
        <div className="card" style={{marginTop:14}}>
          <h3 style={{margin:'0 0 10px 0', letterSpacing:'.10em', textTransform:'uppercase'}}>Config</h3>
          <div className="small">Aqui você ajusta sem virar fuga.</div>
          <div className="hr"></div>
          <div className="row">
            <label style={{flex:1}}>
              <div className="small">Penalidade falha crítica</div>
              <input type="number" value={settings.criticalPenalty} onChange={async e=>{ await updateSettings({criticalPenalty:Number(e.target.value)}); setSettings(await getSettings()) }} />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
