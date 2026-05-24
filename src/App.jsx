/**
 * pornmeet — Real WebRTC Adult Video Chat
 * With full monetization: tokens, CCBill, premium, gifts, ads
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { io } from 'socket.io-client'
import './styles.css'
import './money.css'
import {
  MoneyProvider, useMoney,
  TokenModal, PremiumModal, GiftPanel,
  TokenBar, AdBanner, AdRectangle,
  PremiumGate, RevenueDashboard,
  GIFTS,
} from './monetization.jsx'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001'

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
}

// ─── WebRTC hook ──────────────────────────────────────────────────────────────
function useWebRTC({ onMessage, onStatusChange, onPartnerMeta, onOnlineCount, onGiftReceived }) {
  const socketRef   = useRef(null)
  const pcRef       = useRef(null)
  const localStream = useRef(null)
  const roomIdRef   = useRef(null)

  const getMedia = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    localStream.current = stream
    return stream
  }, [])

  const createPC = useCallback((remoteVideoEl) => {
    if (pcRef.current) { pcRef.current.close(); pcRef.current = null }
    const pc = new RTCPeerConnection(ICE_SERVERS)
    pcRef.current = pc
    localStream.current?.getTracks().forEach(t => pc.addTrack(t, localStream.current))
    pc.ontrack = (e) => { if (remoteVideoEl) remoteVideoEl.srcObject = e.streams[0] }
    pc.onicecandidate = (e) => {
      if (e.candidate && roomIdRef.current)
        socketRef.current?.emit('ice_candidate', { roomId: roomIdRef.current, candidate: e.candidate })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected')         onStatusChange?.('chatting')
      if (['disconnected','failed','closed'].includes(pc.connectionState)) onStatusChange?.('partner_left')
    }
    return pc
  }, [onStatusChange])

  const connectSocket = useCallback((localVideoEl, remoteVideoEl) => {
    if (socketRef.current) return
    const socket = io(SERVER_URL, { transports: ['websocket','polling'] })
    socketRef.current = socket

    socket.on('online_count', n => onOnlineCount?.(n))
    socket.emit('get_count')
    socket.on('waiting', () => onStatusChange?.('waiting'))

    socket.on('matched', async ({ roomId, role, partnerMeta }) => {
      roomIdRef.current = roomId
      onPartnerMeta?.(partnerMeta)
      onStatusChange?.('connecting')
      const pc = createPC(remoteVideoEl)
      if (role === 'caller') {
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true })
        await pc.setLocalDescription(offer)
        socket.emit('offer', { roomId, offer })
      }
    })

    socket.on('offer', async ({ offer }) => {
      const pc = pcRef.current; if (!pc) return
      await pc.setRemoteDescription(new RTCSessionDescription(offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      socket.emit('answer', { roomId: roomIdRef.current, answer })
    })

    socket.on('answer', async ({ answer }) => {
      await pcRef.current?.setRemoteDescription(new RTCSessionDescription(answer))
    })

    socket.on('ice_candidate', async ({ candidate }) => {
      try { await pcRef.current?.addIceCandidate(new RTCIceCandidate(candidate)) } catch {}
    })

    socket.on('chat_message', ({ message }) => {
      onMessage?.({ text: message, from: 'them', time: new Date().toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' }) })
    })

    socket.on('gift_received', ({ gift }) => onGiftReceived?.(gift))

    socket.on('partner_left', () => {
      onStatusChange?.('partner_left')
      if (pcRef.current) { pcRef.current.close(); pcRef.current = null }
      roomIdRef.current = null
    })

    socket.on('connect', () => {
      if (localVideoEl && localStream.current) localVideoEl.srcObject = localStream.current
    })
  }, [createPC, onStatusChange, onPartnerMeta, onMessage, onOnlineCount, onGiftReceived])

  const findPartner = useCallback((meta) => {
    socketRef.current?.emit('find_partner', meta)
    onStatusChange?.('waiting')
  }, [onStatusChange])

  const skip = useCallback(() => {
    if (pcRef.current) { pcRef.current.close(); pcRef.current = null }
    roomIdRef.current = null
    socketRef.current?.emit('skip')
    onStatusChange?.('waiting')
  }, [onStatusChange])

  const stop = useCallback(() => {
    if (pcRef.current) { pcRef.current.close(); pcRef.current = null }
    roomIdRef.current = null
    socketRef.current?.emit('stop')
  }, [])

  const sendMessage = useCallback((text) => {
    if (roomIdRef.current) socketRef.current?.emit('chat_message', { roomId: roomIdRef.current, message: text })
  }, [])

  const sendGift = useCallback((gift) => {
    if (roomIdRef.current) socketRef.current?.emit('send_gift', { roomId: roomIdRef.current, gift })
  }, [])

  const toggleTrack = useCallback((kind) => {
    localStream.current?.getTracks().filter(t => t.kind === kind).forEach(t => { t.enabled = !t.enabled })
  }, [])

  const disconnect = useCallback(() => {
    stop()
    socketRef.current?.disconnect(); socketRef.current = null
    localStream.current?.getTracks().forEach(t => t.stop()); localStream.current = null
  }, [stop])

  return { getMedia, connectSocket, findPartner, skip, stop, sendMessage, sendGift, toggleTrack, disconnect }
}

// ─── Age Gate ─────────────────────────────────────────────────────────────────
function AgeGate({ onEnter }) {
  return (
    <div className="agegate">
      <div className="ag-card fade-up">
        <div className="ag-logo">pornmeet</div>
        <div className="ag-emoji">🔞</div>
        <h2 className="ag-title">Adults Only</h2>
        <p className="ag-sub">This site contains adult content. You must be 18 or older to enter.</p>
        <button className="ag-yes" onClick={onEnter}>✓ I am 18 or older — Enter</button>
        <button className="ag-no" onClick={() => (window.location.href = 'https://google.com')}>✗ Leave</button>
        <p className="ag-legal">By entering you agree to our Terms of Use & Privacy Policy. All persons are 18+. 18 U.S.C. 2257.</p>
      </div>
    </div>
  )
}

// ─── Onboard Card ─────────────────────────────────────────────────────────────
function OnboardCard({ onStart }) {
  const [step, setStep]     = useState(0)
  const [gender, setGender] = useState(null)
  const [age, setAge]       = useState('25')
  const [prefs, setPrefs]   = useState([])

  const togglePref = p => setPrefs(ps => ps.includes(p) ? ps.filter(x => x !== p) : [...ps, p])
  const canContinue = step === 0 ? !!gender : step === 1 ? true : prefs.length > 0

  const GENDERS = [
    { val:'male',    emoji:'👨', label:'Male'    },
    { val:'female',  emoji:'👩', label:'Female'  },
    { val:'couple',  emoji:'👫', label:'Couple'  },
    { val:'friends', emoji:'👥', label:'Friends' },
  ]

  return (
    <div className="onboard-card fade-up">
      <div className="progress-dots">
        {[0,1,2].map(i => <div key={i} className={`pdot ${i===step?'active':i<step?'done':''}`} />)}
      </div>

      {step===0 && (
        <div className="step fade-up">
          <div className="step-label">Step 1 of 3</div>
          <div className="step-q">What are you?</div>
          <div className="gender-grid">
            {GENDERS.map(g => (
              <div key={g.val} className={`gender-opt ${gender===g.val?'sel':''}`} onClick={() => setGender(g.val)}>
                <span className="g-emoji">{g.emoji}</span>{g.label}
              </div>
            ))}
          </div>
        </div>
      )}
      {step===1 && (
        <div className="step fade-up">
          <div className="step-label">Step 2 of 3</div>
          <div className="step-q">How old are you?</div>
          <div className="age-wrap">
            <select className="age-select" value={age} onChange={e => setAge(e.target.value)}>
              {Array.from({length:53},(_,i)=>18+i).map(a => <option key={a}>{a} years</option>)}
            </select>
            <span className="age-arrow">▾</span>
          </div>
        </div>
      )}
      {step===2 && (
        <div className="step fade-up">
          <div className="step-label">Step 3 of 3</div>
          <div className="step-q">Who do you want to meet?</div>
          <div className="pref-row">
            {[{v:'girls',e:'👩'},{v:'boys',e:'👨'},{v:'both',e:'❤️'}].map(p => (
              <div key={p.v} className={`pref-btn ${prefs.includes(p.v)?'sel':''}`} onClick={() => togglePref(p.v)}>
                {p.e}<br/>{p.v.charAt(0).toUpperCase()+p.v.slice(1)}
              </div>
            ))}
          </div>
        </div>
      )}

      <button className="start-btn" disabled={!canContinue}
        onClick={() => step < 2 ? setStep(s=>s+1) : onStart({gender, age, prefs})}>
        {step < 2 ? 'Continue →' : '🎥 Start Chat Now'}
      </button>
    </div>
  )
}

// ─── Landing ──────────────────────────────────────────────────────────────────
function Landing({ onStart, onlineCount, onShowRevenue }) {
  const { isPremium } = useMoney()
  return (
    <div>
      <nav className="nav">
        <div className="nav-logo">pornmeet</div>
        <div className="nav-links">
          <a className="nav-link" href="#features">Features</a>
          {isPremium && <span className="nav-link" style={{color:'#d4a017'}}>⭐ Premium</span>}
          <button className="nav-cta" onClick={() => onStart({})}>Start Chat</button>
        </div>
      </nav>

      {/* Ad banner at top */}
      <AdBanner />

      <section className="hero">
        <div className="hero-left">
          <div className="hero-badge"><div className="badge-dot" /> Live Now</div>
          <h1 className="hero-title">Free Adult<br /><span className="accent">Video Chat</span> 💋</h1>
          <p className="hero-sub">Chat live with adults from all over the world. No registration. Instant matching.</p>
          <div className="online-counter">
            <div className="green-dot" />
            <span><span className="online-num">{onlineCount.toLocaleString()}</span> people online right now</span>
          </div>
        </div>
        <OnboardCard onStart={onStart} />
      </section>

      <section className="features" id="features">
        <h2 className="section-title">Why pornmeet?</h2>
        <p className="section-sub">Real people. Real video. No fake profiles.</p>
        <div className="features-grid">
          {[
            { icon:'🎥', title:'Real HD Video',      desc:'Peer-to-peer WebRTC video. Direct connection, no lag.' },
            { icon:'🔒', title:'100% Anonymous',     desc:'Zero registration. We never store video or chat data.' },
            { icon:'🌍', title:'Global People',      desc:'Meet adults from 190+ countries instantly.' },
            { icon:'⚡', title:'Instant Match',      desc:'Matched with someone new in under 2 seconds.' },
            { icon:'🎁', title:'Send Gifts',         desc:'Send virtual gifts with tokens. Make it fun!' },
            { icon:'⭐', title:'Premium Features',   desc:'Gender filter, HD, no ads — upgrade anytime.' },
          ].map(f => (
            <div key={f.title} className="feature-card">
              <div className="feature-icon">{f.icon}</div>
              <div className="feature-title">{f.title}</div>
              <div className="feature-desc">{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="cta-banner">
        <h2>Ready For Some Fun? 🔥</h2>
        <p>Join thousands of adults live right now.</p>
        <button className="banner-btn" onClick={() => onStart({})}>Start Free Chat</button>
      </div>

      {/* Revenue dashboard for site owner */}
      <div style={{maxWidth:900,margin:'0 auto 60px',padding:'0 36px'}}>
        <RevenueDashboard />
      </div>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-top">
            <div>
              <div className="footer-logo">pornmeet</div>
              <div className="footer-tagline">Free adult video chat worldwide.</div>
            </div>
            <div>
              <div className="footer-col-title">Earn</div>
              <a className="footer-link" href="https://exoclick.com"  target="_blank" rel="noopener">ExoClick Ads</a>
              <a className="footer-link" href="https://crakrevenue.com" target="_blank" rel="noopener">CrakRevenue</a>
              <a className="footer-link" href="https://ccbill.com"    target="_blank" rel="noopener">CCBill Payments</a>
            </div>
            <div>
              <div className="footer-col-title">Legal</div>
              <a className="footer-link" href="#">Terms of Use</a>
              <a className="footer-link" href="#">Privacy Policy</a>
              <a className="footer-link" href="#">2257 Statement</a>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© 2025 pornmeet · All rights reserved · 18 U.S.C. 2257</span>
            <div className="flags">
              {['🇬🇧 EN','🇩🇪 DE','🇫🇷 FR','🇪🇸 ES'].map(l => (
                <span key={l} className="flag-btn">{l}</span>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

// ─── Chat Room ─────────────────────────────────────────────────────────────────
function ChatRoom({ config, onExit }) {
  const localVideoRef  = useRef(null)
  const remoteVideoRef = useRef(null)
  const msgEndRef      = useRef(null)

  const [status,       setStatus]      = useState('init')
  const [messages,     setMessages]    = useState([])
  const [input,        setInput]       = useState('')
  const [micOn,        setMicOn]       = useState(true)
  const [camOn,        setCamOn]       = useState(true)
  const [onlineCount,  setOnlineCount] = useState(0)
  const [skipCount,    setSkipCount]   = useState(0)
  const [partnerMeta,  setPartnerMeta] = useState(null)
  const [mediaError,   setMediaError]  = useState(null)
  const [showGifts,    setShowGifts]   = useState(false)
  const [showTokens,   setShowTokens]  = useState(false)
  const [showPremium,  setShowPremium] = useState(false)
  const [giftPopup,    setGiftPopup]   = useState(null)  // incoming gift display
  const [genderFilter, setGenderFilter]= useState(config?.prefs?.[0] || null)

  const { isPremium, tokens } = useMoney()

  const addSysMsg  = t  => setMessages(m => [...m, { id:Date.now(), type:'system', text:t }])
  const addChatMsg = useCallback(msg => setMessages(m => [...m, { id:Date.now(), type:'chat', ...msg }]), [])

  const showGift = (gift) => {
    setGiftPopup(gift)
    setTimeout(() => setGiftPopup(null), 3000)
  }

  const { getMedia, connectSocket, findPartner, skip, stop, sendMessage, sendGift, toggleTrack, disconnect } = useWebRTC({
    onMessage:      addChatMsg,
    onGiftReceived: showGift,
    onStatusChange: (s) => {
      setStatus(s)
      if (s === 'partner_left') { addSysMsg('Stranger disconnected.'); setPartnerMeta(null); if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null }
      if (s === 'waiting')      { addSysMsg('Finding a stranger...'); setPartnerMeta(null); if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null }
      if (s === 'chatting')     { addSysMsg('Connected! Say hi 👋') }
    },
    onPartnerMeta:  m  => setPartnerMeta(m),
    onOnlineCount:  n  => setOnlineCount(n),
  })

  useEffect(() => {
    let ok = true
    ;(async () => {
      try {
        await getMedia()
        if (!ok) return
        if (localVideoRef.current && localVideoRef.current.srcObject === null) {
          // will be set by connectSocket
        }
        connectSocket(localVideoRef.current, remoteVideoRef.current)
        findPartner({ ...config, genderFilter: isPremium ? genderFilter : null })
      } catch (err) {
        setMediaError(err.name === 'NotAllowedError'
          ? 'Camera access denied. Please allow camera & mic and try again.'
          : 'Could not access camera/microphone: ' + err.message)
      }
    })()
    return () => { ok = false; disconnect() }
  }, [])

  useEffect(() => { msgEndRef.current?.scrollIntoView({ behavior:'smooth' }) }, [messages])

  const handleSkip = () => { setMessages([]); setSkipCount(c=>c+1); skip() }
  const handleStop = () => { stop(); onExit() }
  const handleSend = () => {
    if (!input.trim() || status !== 'chatting') return
    addChatMsg({ text:input, from:'me', time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}) })
    sendMessage(input)
    setInput('')
  }
  const handleGiftSend = (gift) => { sendGift(gift); setShowGifts(false) }

  if (mediaError) return (
    <div className="chatroom" style={{display:'flex',alignItems:'center',justifyContent:'center'}}>
      <div style={{textAlign:'center',padding:40}}>
        <div style={{fontSize:52,marginBottom:16}}>📷</div>
        <h2 style={{color:'#fff',marginBottom:10}}>Camera Access Required</h2>
        <p style={{color:'rgba(255,255,255,.5)',marginBottom:24,maxWidth:380}}>{mediaError}</p>
        <button className="cr-cta-btn" onClick={onExit}>← Go Back</button>
      </div>
    </div>
  )

  return (
    <div className="chatroom">
      {/* Modals */}
      {showTokens  && <TokenModal   onClose={() => setShowTokens(false)} />}
      {showPremium && <PremiumModal onClose={() => setShowPremium(false)} />}

      {/* Incoming gift popup */}
      {giftPopup && (
        <div className="gift-incoming">
          <span className="gift-incoming-emoji">{giftPopup.emoji}</span>
          <span>Stranger sent you a {giftPopup.name}!</span>
        </div>
      )}

      {/* NAV */}
      <div className="cr-nav">
        <div className="cr-logo">pornmeet</div>
        <div className="cr-nav-info">
          <div className="green-dot" style={{width:8,height:8,borderRadius:'50%',background:'#22c55e',flexShrink:0}} />
          <span className="cr-online-num">{onlineCount.toLocaleString()}</span> online
          &nbsp;·&nbsp; chats: {skipCount}
        </div>
        <TokenBar
          onBuyTokens={() => setShowTokens(true)}
          onUpgrade={() => setShowPremium(true)}
        />
        <button className="cr-exit-btn" onClick={handleStop}>← Exit</button>
      </div>

      <div className="cr-body">
        {/* VIDEOS */}
        <div className="cr-videos">
          {/* Stranger */}
          <div className="video-panel vp-stranger">
            <video ref={remoteVideoRef} autoPlay playsInline className="video-el" style={{transform:'none'}} />
            {(status==='waiting'||status==='connecting'||status==='init') && (
              <div className="conn-overlay">
                <div className="conn-spinner" />
                <div className="conn-text">{status==='waiting'?'Finding someone...':'Connecting...'}</div>
                <div className="conn-sub">Usually takes a few seconds</div>
              </div>
            )}
            {status==='partner_left' && (
              <div className="conn-overlay">
                <div style={{fontSize:42,marginBottom:12}}>👋</div>
                <div className="conn-text">Stranger left</div>
                <button className="cr-cta-btn" style={{marginTop:8}} onClick={handleSkip}>Find Next</button>
              </div>
            )}
            <div className="video-label">
              {partnerMeta ? `${partnerMeta.gender||'Stranger'}, ${partnerMeta.age||'?'}` : status==='chatting'?'Stranger':'...'}
            </div>
          </div>

          {/* Self */}
          <div className="video-panel vp-self">
            <video ref={localVideoRef} autoPlay playsInline muted className={`video-el ${!camOn?'cam-off':''}`} />
            {!camOn && (
              <div className="cam-off-overlay"><span style={{fontSize:36}}>📷</span><span>Camera off</span></div>
            )}
            <div className="video-label">
              You · {config?.gender||'guest'}
              {!micOn && <span className="mute-badge">🔇</span>}
              {isPremium && <span style={{color:'#d4a017',marginLeft:4}}>⭐</span>}
            </div>
          </div>
        </div>

        {/* SIDEBAR */}
        <div className="cr-sidebar">
          <div className="cr-sidebar-head">💬 Chat</div>

          {/* Premium gender filter */}
          <div className="gender-filter-bar">
            <span className="gf-label">Show me:</span>
            {['anyone','girls','boys'].map(g => (
              isPremium
                ? <button
                    key={g}
                    className={`gf-btn ${genderFilter===g||(!genderFilter&&g==='anyone')?'gf-active':''}`}
                    onClick={() => setGenderFilter(g==='anyone'?null:g)}
                  >{g}</button>
                : <button key={g} className="gf-btn gf-locked" onClick={() => setShowPremium(true)}>
                    {g==='anyone'?g:<>🔒{g}</>}
                  </button>
            ))}
          </div>

          {partnerMeta && (
            <div className="partner-pill">
              <span className="partner-pill-dot" />
              {partnerMeta.gender||'Stranger'}, {partnerMeta.age||'?'}
            </div>
          )}

          <div className="cr-messages">
            {messages.length===0 && <div className="sys-msg" style={{marginTop:24}}>Waiting...</div>}
            {messages.map(m =>
              m.type==='system'
                ? <div key={m.id} className="sys-msg">{m.text}</div>
                : <div key={m.id} className={`cr-msg ${m.from}`}>
                    <div className="cr-bubble">{m.text}</div>
                    <div className="cr-meta">{m.from==='me'?'You':'Stranger'} · {m.time}</div>
                  </div>
            )}
            <div ref={msgEndRef} />
          </div>

          {/* Gift panel */}
          {showGifts && (
            <GiftPanel
              onSendGift={handleGiftSend}
              onClose={() => setShowGifts(false)}
            />
          )}

          {!showGifts && (
            <div style={{padding:'8px 12px',borderTop:'1px solid rgba(255,255,255,.06)',display:'flex',gap:8,alignItems:'center'}}>
              <button
                className="gift-toggle-btn"
                onClick={() => tokens>0 ? setShowGifts(true) : setShowTokens(true)}
                title="Send a gift"
              >🎁</button>
              <span style={{fontSize:11,color:'rgba(255,255,255,.3)'}}>🪙 {tokens}</span>
            </div>
          )}

          <div className="cr-input-row">
            <input
              className="cr-input"
              placeholder={status==='chatting'?'Type a message...':'Connecting...'}
              value={input}
              disabled={status!=='chatting'}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key==='Enter' && handleSend()}
            />
            <button className="cr-send" onClick={handleSend} disabled={status!=='chatting'}>➤</button>
          </div>

          {/* Sidebar ad (shown to non-premium only) */}
          {!isPremium && <AdRectangle />}
        </div>
      </div>

      {/* CONTROLS */}
      <div className="cr-controls">
        <button className={`ctrl-btn ${micOn?'':'ctrl-off'}`} onClick={() => { toggleTrack('audio'); setMicOn(m=>!m) }}>
          <span className="ci">{micOn?'🎤':'🔇'}</span>{micOn?'Mute':'Unmute'}
        </button>
        <button className={`ctrl-btn ${camOn?'':'ctrl-off'}`} onClick={() => { toggleTrack('video'); setCamOn(c=>!c) }}>
          <span className="ci">📷</span>{camOn?'Cam Off':'Cam On'}
        </button>
        <button className="ctrl-btn" onClick={() => setShowGifts(s=>!s)}>
          <span className="ci">🎁</span>Gift
        </button>
        <button className="ctrl-btn ctrl-next" onClick={handleSkip}>
          <span className="ci">⏭️</span>Next
        </button>
        <button className="ctrl-btn ctrl-stop" onClick={handleStop}>
          <span className="ci">⏹️</span>Stop
        </button>
        {!isPremium && (
          <button className="ctrl-btn ctrl-upgrade" onClick={() => setShowPremium(true)}>
            <span className="ci">⭐</span>Premium
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Root ─────────────────────────────────────────────────────────────────────
function AppInner() {
  const [screen, setScreen] = useState('age')
  const [config, setConfig] = useState({})
  const [onlineCount, setOnlineCount] = useState(0)

  useEffect(() => {
    if (screen !== 'landing') return
    const socket = io(SERVER_URL, { transports: ['websocket','polling'] })
    socket.on('online_count', setOnlineCount)
    socket.emit('get_count')
    return () => socket.disconnect()
  }, [screen])

  return (
    <>
      {screen==='age'     && <AgeGate onEnter={() => setScreen('landing')} />}
      {screen==='landing' && <Landing onStart={cfg => { setConfig(cfg||{}); setScreen('chat') }} onlineCount={onlineCount} />}
      {screen==='chat'    && <ChatRoom config={config} onExit={() => setScreen('landing')} />}
    </>
  )
}

export default function App() {
  return (
    <MoneyProvider>
      <AppInner />
    </MoneyProvider>
  )
}
