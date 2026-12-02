import { useEffect, useRef, useState, type FormEvent } from 'react'
import DustbinMascot, { type MascotState } from './DustbinMascot'
import './SwachAssistant.css'

export type AssistantActionType = 'garbage' | 'drainage' | 'road' | 'toilet' | 'track' | 'map'

export type MascotSignal = {
  state: MascotState
  message?: string
  seq: number
} | null

type Language = 'en' | 'gu' | 'hi'

type ChatMessage = {
  id: string
  sender: 'bot' | 'user'
  text: string
  actionLabel?: string
  actionType?: AssistantActionType
}

type SwachAssistantProps = {
  onTriggerAction: (action: AssistantActionType) => void
  externalSignal?: MascotSignal
}

const STATE_LABELS: Record<MascotState, string> = {
  idle: 'Idle & Blinking',
  welcome: 'Waving Hello',
  thinking: 'Thinking...',
  cleaning: 'Picking Up Waste',
  throwing: 'Throwing in Bin',
  success: 'Thumbs-Up!',
  greeting: 'Clean Navsari',
  concerned: 'Needs Attention',
}

const STORY_SEQUENCE: { state: MascotState; durationMs: number }[] = [
  { state: 'welcome', durationMs: 1800 },
  { state: 'thinking', durationMs: 2000 },
  { state: 'cleaning', durationMs: 2600 },
  { state: 'throwing', durationMs: 2800 },
  { state: 'success', durationMs: 2400 },
  { state: 'greeting', durationMs: 2400 },
]

const STORY_STATE_BUTTONS: { state: MascotState; label: string }[] = [
  { state: 'idle', label: 'Idle' },
  { state: 'welcome', label: 'Wave' },
  { state: 'thinking', label: 'Think' },
  { state: 'cleaning', label: 'Clean' },
  { state: 'throwing', label: 'Throw' },
  { state: 'success', label: 'Success' },
  { state: 'greeting', label: 'Clean Navsari' },
]

const COPY: Record<
  Language,
  {
    title: string
    bubbleTitle: string
    bubbleBody: string
    placeholder: string
    send: string
    greeting: string
    watchStory: string
    stopStory: string
    chips: { id: string; label: string; prompt: string; action?: AssistantActionType }[]
  }
> = {
  en: {
    title: 'SWACH Dustbin Assistant',
    bubbleTitle: 'Hi Navsari! Ready to help',
    bubbleBody: 'Tap me to report garbage, check your ward, or watch my cleanup animations.',
    placeholder: 'Ask about wards, garbage pickup, or tracking...',
    send: 'Send',
    greeting:
      'Namaste! I am the official S.W.A.C.H. Navsari mascot. I can help you submit a cleanliness complaint, detect your municipal ward on the 2D/3D map, or guide you through waste segregation.',
    watchStory: 'Watch Story',
    stopStory: 'Stop Story',
    chips: [
      { id: 'garbage', label: 'Report Garbage', prompt: 'How do I report overflowing garbage?', action: 'garbage' },
      { id: 'map', label: 'Detect My Ward', prompt: 'Show my current ward on the Navsari map', action: 'map' },
      { id: 'track', label: 'Track Complaint', prompt: 'How can I track my complaint ID?', action: 'track' },
      { id: 'drain', label: 'Drainage Issue', prompt: 'Report blocked drainage or waterlogging', action: 'drainage' },
    ],
  },
  gu: {
    title: 'સ્વચ્છ નવસારી સહાયક',
    bubbleTitle: 'નમસ્તે નવસારી!',
    bubbleBody: 'ફરિયાદ નોંધાવવા, વોર્ડ શોધવા અથવા એનિમેશન જોવા માટે મને ટેપ કરો.',
    placeholder: 'વોર્ડ, કચરો ઉપાડવો કે ફરિયાદ વિશે પૂછો...',
    send: 'મોકલો',
    greeting:
      'નમસ્તે! હું S.W.A.C.H. નવસારીનો સત્તાવાર મેસ્કોટ છું. કચરો, ગટર, રસ્તા કે જાહેર શૌચાલયની ફરિયાદ નોંધાવવામાં અને નકશા પર વોર્ડ શોધવામાં હું મદદ કરીશ.',
    watchStory: 'સ્ટોરી જુઓ',
    stopStory: 'રોકો',
    chips: [
      { id: 'garbage', label: 'કચરાની ફરિયાદ', prompt: 'કચરાની ફરિયાદ કેવી રીતે નોંધાવવી?', action: 'garbage' },
      { id: 'map', label: 'મારો વોર્ડ શોધો', prompt: 'નવસારી નકશા પર મારો વોર્ડ બતાવો', action: 'map' },
      { id: 'track', label: 'ફરિયાદ ટ્રેક', prompt: 'મારી ફરિયાદનું સ્ટેટસ કેવી રીતે જોવું?', action: 'track' },
    ],
  },
  hi: {
    title: 'स्वच्छ नवसारी सहायक',
    bubbleTitle: 'नमस्ते नवसारी!',
    bubbleBody: 'कचरा शिकायत दर्ज करने, वार्ड देखने या एनीमेशन देखने के लिए मुझ पर क्लिक करें।',
    placeholder: 'वार्ड, कचरा या शिकायत स्टेटस पूछें...',
    send: 'भेजें',
    greeting:
      'नमस्ते! मैं S.W.A.C.H. नवसारी का आधिकारिक शुभंकर हूँ। मैं आपको स्वच्छता शिकायत दर्ज करने, 2D/3D मानचित्र पर वार्ड पहचानने और शिकायत ट्रैक करने में मदद कर सकता हूँ।',
    watchStory: 'कहानी देखें',
    stopStory: 'रोकें',
    chips: [
      { id: 'garbage', label: 'कचरा शिकायत', prompt: 'कचरे की शिकायत कैसे दर्ज करें?', action: 'garbage' },
      { id: 'map', label: 'वार्ड देखें', prompt: 'नवसारी मैप पर मेरा वार्ड दिखाएँ', action: 'map' },
      { id: 'track', label: 'स्टेटस ट्रैक', prompt: 'अपनी शिकायत कैसे ट्रैक करें?', action: 'track' },
    ],
  },
}

function resolveReply(
  query: string,
  lang: Language,
): { text: string; mascotState: MascotState; actionType?: AssistantActionType; actionLabel?: string } {
  const q = query.toLowerCase()

  if (q.includes('map') || q.includes('ward') || q.includes('gps') || q.includes('location') || q.includes('વોર્ડ') || q.includes('वार्ड')) {
    return {
      mascotState: 'greeting',
      actionType: 'map',
      actionLabel: lang === 'gu' ? '2D/3D નકશો ખોલો' : lang === 'hi' ? 'मैप खोलें' : 'Open 2D/3D Map',
      text:
        lang === 'gu'
          ? 'તમે 2D/3D નકશા પર "Use My Current Location" વડે તમારો વોર્ડ અને વિસ્તાર આપોઆપ શોધી શકો છો.'
          : lang === 'hi'
            ? 'आप 2D/3D मैप पर "Use My Current Location" से अपना वार्ड और क्षेत्र स्वतः पहचान सकते हैं।'
            : 'Click "Use My Current Location" on the interactive 2D/3D Navsari map to auto-detect your official municipal ward and locality.',
    }
  }

  if (q.includes('drain') || q.includes('water') || q.includes('gutter') || q.includes('ગટર')) {
    return {
      mascotState: 'cleaning',
      actionType: 'drainage',
      actionLabel: lang === 'gu' ? 'ગટર ફરિયાદ ખોલો' : lang === 'hi' ? 'ड्रेनेज फॉर्म खोलें' : 'Open Drainage Report',
      text:
        lang === 'gu'
          ? 'ગટર કે પાણી ભરાવાની ફરિયાદ માટે તરત જ ડ્રેનેજ રિપોર્ટ ફોર્મમાં ફોટો અને GPS લોકેશન ઉમેરો.'
          : lang === 'hi'
            ? 'जलभराव या बंद नाले की शिकायत के लिए ड्रेनेज रिपोर्ट फॉर्म में फोटो और लोकेशन जोड़ें।'
            : 'Let me help clean that up! Use the Drainage & Waterlogging report form with your live GPS ward to dispatch the monsoon crew.',
    }
  }

  if (q.includes('road') || q.includes('pothole') || q.includes('street') || q.includes('debris')) {
    return {
      mascotState: 'throwing',
      actionType: 'road',
      actionLabel: 'Open Road Sweep Report',
      text: 'You can report road dust, construction debris, or un-swept streets using the Road & Street Cleaning form linked to all Navsari wards.',
    }
  }

  if (q.includes('toilet') || q.includes('washroom') || q.includes('sanitation')) {
    return {
      mascotState: 'greeting',
      actionType: 'toilet',
      actionLabel: 'Open Public Toilet Report',
      text: 'Help keep Navsari hygienic! Submit a Public Toilet Hygiene check so our ward sanitation supervisor can inspect and clean it promptly.',
    }
  }

  if (q.includes('track') || q.includes('status') || q.includes('id') || q.includes('ટ્રેક') || q.includes('ट्रैक')) {
    return {
      mascotState: 'success',
      actionType: 'track',
      actionLabel: lang === 'gu' ? 'ટ્રેકર ખોલો' : lang === 'hi' ? 'ट्रैकर खोलें' : 'Track Complaint ID',
      text:
        lang === 'gu'
          ? 'તમારો SW- ID દાખલ કરીને ફરિયાદનું લાઇવ સ્ટેટસ (Reported → Resolved) જોઈ શકો છો.'
          : lang === 'hi'
            ? 'अपना SW- आईडी दर्ज करके शिकायत का लाइव स्टेटस देख सकते हैं।'
            : 'Enter your SW- complaint ID in the Citizen Tracker to see live status updates, assigned officer, worker progress, and before/after proof.',
    }
  }

  if (q.includes('story') || q.includes('clean') || q.includes('throw') || q.includes('garbage') || q.includes('waste') || q.includes('કચર') || q.includes('कचर')) {
    return {
      mascotState: 'throwing',
      actionType: 'garbage',
      actionLabel: lang === 'gu' ? 'કચરાની ફરિયાદ નોંધાવો' : lang === 'hi' ? 'कचरा शिकायत दर्ज करें' : 'Open Garbage Report',
      text:
        lang === 'gu'
          ? 'હું કચરો ઉપાડીને લીલા ડસ્ટબિનમાં નાખું છું! તમારા વિસ્તારમાં કચરો જમા થયો હોય તો ફોર્મ ભરો.'
          : lang === 'hi'
            ? 'मैं कचरा उठाकर हरे डस्टबिन में डाल रहा हूँ! अपने क्षेत्र में सफाई के लिए गार्बेज रिपोर्ट खोलें।'
            : 'I pick up litter and toss it straight into the green bin! Keep Navsari spotless — tap below to submit a Garbage & Waste Dump report in seconds.',
    }
  }

  return {
    mascotState: 'greeting',
    actionType: 'garbage',
    actionLabel: 'Report Waste Issue',
    text:
      lang === 'gu'
        ? 'તમે કચરો, ગટર, રસ્તા અથવા જાહેર શૌચાલયની ફરિયાદ નોંધાવી શકો છો અથવા નવસારીના તમામ વોર્ડ નકશા પર જોઈ શકો છો.'
        : lang === 'hi'
          ? 'आप कचरा, ड्रेनेज, सड़क सफाई या पब्लिक टॉयलेट की शिकायत दर्ज कर सकते हैं या 2D/3D मैप पर अपना वार्ड देख सकते हैं।'
          : 'You can file a specialized report for Garbage, Drainage, Road Cleaning, or Public Toilets, or click any state button above to see my cleanup animations!',
  }
}

export default function SwachAssistant({ onTriggerAction, externalSignal }: SwachAssistantProps) {
  const [open, setOpen] = useState(false)
  const [language, setLanguage] = useState<Language>('en')
  const [mascotState, setMascotState] = useState<MascotState>('welcome')
  const [showBubble, setShowBubble] = useState(true)
  const [playingStory, setPlayingStory] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      sender: 'bot',
      text: COPY.en.greeting,
      actionLabel: 'Report Garbage',
      actionType: 'garbage',
    },
  ])

  const resetTimerRef = useRef<number | null>(null)
  const storyTimersRef = useRef<number[]>([])
  const msgEndRef = useRef<HTMLDivElement | null>(null)
  const lastSignalSeqRef = useRef<number>(0)

  const clearStateTimers = () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
  }

  const clearStoryTimers = () => {
    storyTimersRef.current.forEach((id) => window.clearTimeout(id))
    storyTimersRef.current = []
  }

  const scheduleReturnToIdle = (delayMs: number) => {
    clearStateTimers()
    resetTimerRef.current = window.setTimeout(() => {
      setMascotState('idle')
    }, delayMs)
  }

  // Initial welcome wave -> settle into calm idle breathing/blinking
  useEffect(() => {
    const idleTimer = window.setTimeout(() => {
      setMascotState((prev) => (prev === 'welcome' ? 'idle' : prev))
    }, 3400)
    const bubbleTimer = window.setTimeout(() => {
      setShowBubble(false)
    }, 7500)
    return () => {
      window.clearTimeout(idleTimer)
      window.clearTimeout(bubbleTimer)
    }
  }, [])

  // React to app-wide events (complaint submitted, validation error, form opened)
  useEffect(() => {
    if (!externalSignal || externalSignal.seq === lastSignalSeqRef.current) {
      return
    }
    lastSignalSeqRef.current = externalSignal.seq
    const t = window.setTimeout(() => {
      storyTimersRef.current.forEach((id) => window.clearTimeout(id))
      storyTimersRef.current = []
      setPlayingStory(false)
      setMascotState(externalSignal.state)
      if (externalSignal.message) {
        setMessages((prev) => [
          ...prev,
          {
            id: `ext-${externalSignal.seq}`,
            sender: 'bot',
            text: externalSignal.message!,
          },
        ])
      }
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
      resetTimerRef.current = window.setTimeout(() => {
        setMascotState('idle')
      }, externalSignal.state === 'success' ? 4200 : 3200)
    }, 0)
    return () => window.clearTimeout(t)
  }, [externalSignal])

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  useEffect(() => {
    return () => {
      clearStateTimers()
      clearStoryTimers()
    }
  }, [])

  const t = COPY[language]

  const toggleOpen = () => {
    clearStoryTimers()
    setPlayingStory(false)
    if (open) {
      setOpen(false)
      clearStateTimers()
      setMascotState('idle')
      return
    }
    setShowBubble(false)
    setOpen(true)
    setMascotState('greeting')
    scheduleReturnToIdle(3200)
  }

  const switchLanguage = (nextLang: Language) => {
    setLanguage(nextLang)
    setMascotState('welcome')
    setMessages((prev) => [
      {
        id: `greet-${nextLang}-${prev.length + 1}`,
        sender: 'bot',
        text: COPY[nextLang].greeting,
        actionLabel: COPY[nextLang].chips[0]?.label,
        actionType: COPY[nextLang].chips[0]?.action,
      },
    ])
    scheduleReturnToIdle(2800)
  }

  const playCleanupStory = () => {
    clearStateTimers()
    clearStoryTimers()
    if (playingStory) {
      setPlayingStory(false)
      setMascotState('idle')
      return
    }

    setPlayingStory(true)
    setMessages((prev) => [
      ...prev,
      {
        id: `story-${prev.length + 1}`,
        sender: 'bot',
        text: 'Watch my cleanup sequence: Greeting -> Thinking -> Picking up waste -> Throwing in green bin -> Thumbs-up -> Clean Navsari!',
      },
    ])

    let elapsed = 0
    STORY_SEQUENCE.forEach((step) => {
      const id = window.setTimeout(() => {
        setMascotState(step.state)
      }, elapsed)
      storyTimersRef.current.push(id)
      elapsed += step.durationMs
    })

    const finishId = window.setTimeout(() => {
      setPlayingStory(false)
      setMascotState('idle')
    }, elapsed + 400)
    storyTimersRef.current.push(finishId)
  }

  const selectManualState = (nextState: MascotState) => {
    clearStoryTimers()
    setPlayingStory(false)
    setMascotState(nextState)
    if (nextState !== 'idle') {
      scheduleReturnToIdle(5500)
    } else {
      clearStateTimers()
    }
  }

  const submitQuery = (rawText: string) => {
    const clean = rawText.trim()
    if (!clean) {
      setMascotState('concerned')
      scheduleReturnToIdle(2200)
      return
    }

    clearStoryTimers()
    clearStateTimers()
    setPlayingStory(false)
    setInput('')

    setMessages((prev) => [
      ...prev,
      { id: `u-${prev.length + 1}`, sender: 'user', text: clean },
    ])

    setMascotState('thinking')

    resetTimerRef.current = window.setTimeout(() => {
      const reply = resolveReply(clean, language)
      setMascotState(reply.mascotState)
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${prev.length + 1}`,
          sender: 'bot',
          text: reply.text,
          actionLabel: reply.actionLabel,
          actionType: reply.actionType,
        },
      ])
      scheduleReturnToIdle(3800)
    }, 650)
  }

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault()
    submitQuery(input)
  }

  const handleActionTrigger = (actionType: AssistantActionType) => {
    setMascotState('success')
    scheduleReturnToIdle(2400)
    onTriggerAction(actionType)
  }

  return (
    <div className="swach-assistant-root" aria-live="polite">
      {open && (
        <section className="swach-chat-panel" aria-label={t.title}>
          <header className="swach-chat-header">
            <div className="swach-header-stage">
              <DustbinMascot state={mascotState} trackCursor={false} />
            </div>
            <div className="swach-header-meta">
              <h3 className="swach-header-title">{t.title}</h3>
              <span className="swach-header-status">
                <span className="swach-status-dot" aria-hidden="true" />
                {STATE_LABELS[mascotState]}
              </span>
            </div>
            <div className="swach-header-actions">
              <div className="swach-lang-row" role="group" aria-label="Assistant language">
                {(['en', 'gu', 'hi'] as Language[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`swach-lang-btn ${language === code ? 'active' : ''}`}
                    onClick={() => switchLanguage(code)}
                  >
                    {code === 'en' ? 'EN' : code === 'gu' ? 'ગુજ' : 'हिं'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="swach-close-btn"
                onClick={toggleOpen}
                aria-label="Close assistant"
              >
                ×
              </button>
            </div>
          </header>

          <div className="swach-story-strip" role="toolbar" aria-label="Mascot animation states">
            <button
              type="button"
              className="swach-story-btn primary"
              onClick={playCleanupStory}
            >
              {playingStory ? `■ ${t.stopStory}` : `▶ ${t.watchStory}`}
            </button>
            {STORY_STATE_BUTTONS.map((btn) => (
              <button
                key={btn.state}
                type="button"
                className={`swach-story-btn ${mascotState === btn.state ? 'active' : ''}`}
                aria-pressed={mascotState === btn.state}
                onClick={() => selectManualState(btn.state)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="swach-messages">
            {messages.map((msg) => (
              <div key={msg.id} className={`swach-msg ${msg.sender}`}>
                <div>{msg.text}</div>
                {msg.actionType && msg.actionLabel && (
                  <button
                    type="button"
                    className="swach-msg-cta"
                    onClick={() => handleActionTrigger(msg.actionType!)}
                  >
                    {msg.actionLabel} →
                  </button>
                )}
              </div>
            ))}
            <div ref={msgEndRef} />
          </div>

          <div className="swach-chips">
            {t.chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="swach-chip"
                onClick={() => submitQuery(chip.prompt)}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <form className="swach-input-bar" onSubmit={handleFormSubmit}>
            <input
              type="text"
              className="swach-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
            />
            <button type="submit" className="swach-send-btn" disabled={!input.trim()}>
              {t.send}
            </button>
          </form>
        </section>
      )}

      {!open && showBubble && (
        <div className="swach-welcome-bubble" role="status">
          <strong>{t.bubbleTitle}</strong>
          <span>{t.bubbleBody}</span>
          <button
            type="button"
            className="swach-bubble-close"
            onClick={() => setShowBubble(false)}
            aria-label="Dismiss greeting"
          >
            ×
          </button>
        </div>
      )}

      <button
        type="button"
        className="swach-fab"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-label={open ? 'Close SWACH Dustbin Assistant' : 'Open SWACH Dustbin Assistant'}
      >
        <span className="swach-fab-mascot">
          <DustbinMascot state={mascotState} trackCursor={!open} />
        </span>
        <span className="swach-fab-pill">{open ? 'Hide' : 'Ask SWACH'}</span>
      </button>
    </div>
  )
}
