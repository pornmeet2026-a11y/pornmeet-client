/**
 * pornmeet — Monetization Module
 * - Token system (buy & spend)
 * - CCBill payment integration
 * - Premium subscription logic
 * - Virtual gifts
 * - Ad slot components (ExoClick / TrafficJunky)
 */

import { useState, useEffect, createContext, useContext } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — replace with your real CCBill & ad network values
// ─────────────────────────────────────────────────────────────────────────────
export const CCBILL_CONFIG = {
  // Get these from your CCBill merchant account at ccbill.com
  clientAccnum: '999999',          // Your CCBill account number
  clientSubacc: '0000',            // Your sub-account
  formName:     'cc',              // Payment form name
  // FlexForms URL (CCBill's hosted payment page)
  flexFormUrl:  'https://api.ccbill.com/wap-frontflex/flexforms/',
}

// ExoClick / TrafficJunky zone IDs — replace with yours after signup
export const AD_CONFIG = {
  exoclick: {
    zone_banner:    '5555555',     // 728x90 banner zone ID
    zone_rectangle: '5555556',     // 300x250 rectangle zone ID
  },
  trafficjunky: {
    zone_id: 'YOUR_TJ_ZONE',
  }
}

// Token packages
export const TOKEN_PACKAGES = [
  { id: 'starter',  tokens: 100,   price_inr: 79,   price_usd: 0.99,  label: 'Starter',  popular: false, bonus: 0 },
  { id: 'basic',    tokens: 300,   price_inr: 199,  price_usd: 2.49,  label: 'Basic',    popular: false, bonus: 0 },
  { id: 'popular',  tokens: 700,   price_inr: 399,  price_usd: 4.99,  label: 'Popular',  popular: true,  bonus: 100 },
  { id: 'pro',      tokens: 1500,  price_inr: 799,  price_usd: 9.99,  label: 'Pro',      popular: false, bonus: 300 },
  { id: 'whale',    tokens: 5000,  price_inr: 2499, price_usd: 29.99, label: 'Mega',     popular: false, bonus: 1500 },
]

// Premium plans
export const PREMIUM_PLANS = [
  {
    id: 'premium_monthly',
    name: 'Premium',
    price_inr: 299,
    price_usd: 3.99,
    period: '/month',
    color: '#e8543a',
    perks: [
      'Gender filter (match only girls/boys)',
      'No advertisements',
      'HD video quality',
      'Unlimited skips',
      '50 free tokens/month',
      'Priority matching (faster)',
    ],
    ccbill_price: '3.99',
    ccbill_period: '30',
  },
  {
    id: 'premium_yearly',
    name: 'Premium Annual',
    price_inr: 2499,
    price_usd: 29.99,
    period: '/year',
    color: '#d4a017',
    perks: [
      'Everything in Premium',
      '2 months free',
      '200 bonus tokens/month',
      'Profile badge',
      'VIP support',
    ],
    ccbill_price: '29.99',
    ccbill_period: '365',
  },
]

// Virtual gifts
export const GIFTS = [
  { id: 'rose',     emoji: '🌹', name: 'Rose',        cost: 5   },
  { id: 'fire',     emoji: '🔥', name: 'Hot',         cost: 10  },
  { id: 'heart',    emoji: '💕', name: 'Love',        cost: 15  },
  { id: 'kiss',     emoji: '💋', name: 'Kiss',        cost: 20  },
  { id: 'diamond',  emoji: '💎', name: 'Diamond',     cost: 50  },
  { id: 'crown',    emoji: '👑', name: 'Crown',       cost: 100 },
  { id: 'rocket',   emoji: '🚀', name: 'Rocket',      cost: 150 },
  { id: 'trophy',   emoji: '🏆', name: 'Trophy',      cost: 200 },
]

// Token cost of premium features
export const FEATURE_COSTS = {
  genderFilter:    0,     // Free with Premium sub
  privateRoom:     50,    // 50 tokens per private room
  superLike:       10,    // Super like / highlight yourself
  skipInstant:     2,     // Instant skip (bypass queue)
  hdUnlock:        0,     // Free with Premium
}

// ─────────────────────────────────────────────────────────────────────────────
// MoneyContext — global state for tokens, premium, purchases
// ─────────────────────────────────────────────────────────────────────────────
const MoneyContext = createContext(null)

export function MoneyProvider({ children }) {
  const [tokens,    setTokens]    = useState(() => parseInt(localStorage.getItem('adv_tokens')    || '0'))
  const [isPremium, setIsPremium] = useState(() => localStorage.getItem('adv_premium') === 'true')
  const [purchases, setPurchases] = useState(() => JSON.parse(localStorage.getItem('adv_purchases') || '[]'))

  // Persist to localStorage
  useEffect(() => { localStorage.setItem('adv_tokens',    tokens)              }, [tokens])
  useEffect(() => { localStorage.setItem('adv_premium',   isPremium)           }, [isPremium])
  useEffect(() => { localStorage.setItem('adv_purchases', JSON.stringify(purchases)) }, [purchases])

  const addTokens = (n) => setTokens(t => t + n)
  const spendTokens = (n) => {
    if (tokens < n) return false
    setTokens(t => t - n)
    return true
  }
  const activatePremium = () => {
    setIsPremium(true)
    addTokens(50) // bonus tokens on signup
    setPurchases(p => [...p, { type: 'premium', date: new Date().toISOString() }])
  }
  const recordPurchase = (pkg) => {
    addTokens(pkg.tokens + pkg.bonus)
    setPurchases(p => [...p, { type: 'tokens', pkg: pkg.id, amount: pkg.tokens + pkg.bonus, date: new Date().toISOString() }])
  }

  return (
    <MoneyContext.Provider value={{ tokens, isPremium, purchases, addTokens, spendTokens, activatePremium, recordPurchase }}>
      {children}
    </MoneyContext.Provider>
  )
}

export const useMoney = () => useContext(MoneyContext)

// ─────────────────────────────────────────────────────────────────────────────
// CCBill Payment — opens hosted payment page
// ─────────────────────────────────────────────────────────────────────────────
export function openCCBillPayment({ price, period = '30', description, onSuccess }) {
  // Build CCBill FlexForms URL
  // In production, this opens CCBill's hosted checkout page
  // CCBill handles card processing, fraud, chargebacks
  const params = new URLSearchParams({
    clientAccnum:  CCBILL_CONFIG.clientAccnum,
    clientSubacc:  CCBILL_CONFIG.clientSubacc,
    formName:      CCBILL_CONFIG.formName,
    initialPrice:  price,
    initialPeriod: period,
    currencyCode:  '840',   // USD
    // In production add your dynamic pricing hash here
    // See: https://ccbill.com/doc/dynamic-pricing
  })

  const url = `${CCBILL_CONFIG.flexFormUrl}?${params}`

  // Open CCBill checkout in popup
  const popup = window.open(url, 'ccbill_checkout', 'width=700,height=600,scrollbars=yes')

  // Listen for CCBill postMessage callback (set up in CCBill dashboard)
  const handler = (event) => {
    if (event.data?.type === 'ccbill_success') {
      window.removeEventListener('message', handler)
      onSuccess?.()
    }
  }
  window.addEventListener('message', handler)

  // Fallback: if popup blocked, open in new tab
  if (!popup) window.open(url, '_blank')
}

// ─────────────────────────────────────────────────────────────────────────────
// Token Purchase Modal
// ─────────────────────────────────────────────────────────────────────────────
export function TokenModal({ onClose }) {
  const { recordPurchase } = useMoney()
  const [selected, setSelected] = useState('popular')
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState(false)

  const pkg = TOKEN_PACKAGES.find(p => p.id === selected)

  const handleBuy = () => {
    setPaying(true)
    // Open CCBill payment
    openCCBillPayment({
      price: pkg.price_usd.toString(),
      period: '2',         // 2-day one-time charge
      description: `${pkg.tokens + pkg.bonus} pornmeet Tokens`,
      onSuccess: () => {
        recordPurchase(pkg)
        setPaying(false)
        setDone(true)
      }
    })
    // For demo/dev: auto-complete after 1.5s
    // Remove this in production and rely on CCBill callback
    if (CCBILL_CONFIG.clientAccnum === '999999') {
      setTimeout(() => {
        recordPurchase(pkg)
        setPaying(false)
        setDone(true)
      }, 1500)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>
        <div className="modal-title">🪙 Buy Tokens</div>
        <div className="modal-sub">Use tokens for gifts, private rooms & premium features</div>

        {done ? (
          <div className="payment-success">
            <div style={{fontSize:52}}>🎉</div>
            <div className="success-title">Tokens Added!</div>
            <div className="success-sub">+{pkg.tokens + pkg.bonus} tokens added to your balance</div>
            <button className="modal-btn" onClick={onClose}>Continue</button>
          </div>
        ) : (
          <>
            <div className="token-packages">
              {TOKEN_PACKAGES.map(p => (
                <div
                  key={p.id}
                  className={`token-pkg ${selected === p.id ? 'sel' : ''} ${p.popular ? 'hot' : ''}`}
                  onClick={() => setSelected(p.id)}
                >
                  {p.popular && <div className="pkg-badge">🔥 BEST</div>}
                  <div className="pkg-tokens">🪙 {(p.tokens + p.bonus).toLocaleString()}</div>
                  {p.bonus > 0 && <div className="pkg-bonus">+{p.bonus} bonus</div>}
                  <div className="pkg-price">₹{p.price_inr}</div>
                  <div className="pkg-usd">${p.price_usd}</div>
                </div>
              ))}
            </div>

            <div className="payment-methods">
              <div className="pm-label">Pay with:</div>
              <div className="pm-icons">
                <span className="pm-icon">💳 Card</span>
                <span className="pm-icon">🏦 Bank</span>
                <span className="pm-icon">📱 UPI</span>
              </div>
            </div>

            <button className="modal-btn" onClick={handleBuy} disabled={paying}>
              {paying ? '⏳ Processing...' : `Buy ${(pkg.tokens + pkg.bonus).toLocaleString()} Tokens — ₹${pkg.price_inr}`}
            </button>

            <div className="modal-secure">🔒 Secure payment via CCBill · No adult charges on statement</div>
          </>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Premium Modal
// ─────────────────────────────────────────────────────────────────────────────
export function PremiumModal({ onClose }) {
  const { activatePremium, isPremium } = useMoney()
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState('premium_monthly')

  const plan = PREMIUM_PLANS.find(p => p.id === selectedPlan)

  const handleUpgrade = () => {
    setPaying(true)
    openCCBillPayment({
      price:  plan.ccbill_price,
      period: plan.ccbill_period,
      description: `pornmeet ${plan.name}`,
      onSuccess: () => {
        activatePremium()
        setPaying(false)
        setDone(true)
      }
    })
    if (CCBILL_CONFIG.clientAccnum === '999999') {
      setTimeout(() => { activatePremium(); setPaying(false); setDone(true) }, 1500)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card premium-modal" onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>

        {done || isPremium ? (
          <div className="payment-success">
            <div style={{fontSize:52}}>⭐</div>
            <div className="success-title">You're Premium!</div>
            <div className="success-sub">Enjoy all premium features + 50 free tokens</div>
            <button className="modal-btn" onClick={onClose}>Start Chatting</button>
          </div>
        ) : (
          <>
            <div className="modal-title" style={{color:'var(--coral)'}}>⭐ Go Premium</div>
            <div className="modal-sub">Unlock gender filter, HD video, no ads & more</div>

            <div className="plan-toggle">
              {PREMIUM_PLANS.map(p => (
                <div
                  key={p.id}
                  className={`plan-tab ${selectedPlan === p.id ? 'active' : ''}`}
                  onClick={() => setSelectedPlan(p.id)}
                >
                  {p.name}
                  {p.id === 'premium_yearly' && <span className="save-badge">Save 37%</span>}
                </div>
              ))}
            </div>

            <div className="plan-price-row">
              <span className="plan-price">₹{plan.price_inr}</span>
              <span className="plan-period">{plan.period}</span>
            </div>

            <div className="perks-list">
              {plan.perks.map(perk => (
                <div key={perk} className="perk-row">
                  <span className="perk-check">✓</span>
                  {perk}
                </div>
              ))}
            </div>

            <button className="modal-btn premium-btn" onClick={handleUpgrade} disabled={paying}>
              {paying ? '⏳ Processing...' : `Upgrade Now — ₹${plan.price_inr}${plan.period}`}
            </button>

            <div className="modal-secure">🔒 Secure · Cancel anytime · CCBill billing</div>
          </>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Gift Panel — shown during chat
// ─────────────────────────────────────────────────────────────────────────────
export function GiftPanel({ onSendGift, onClose }) {
  const { tokens, spendTokens } = useMoney()
  const [sent, setSent] = useState(null)

  const handleGift = (gift) => {
    if (spendTokens(gift.cost)) {
      setSent(gift)
      onSendGift?.(gift)
      setTimeout(() => setSent(null), 2000)
    }
  }

  return (
    <div className="gift-panel">
      <div className="gift-panel-head">
        <span>🎁 Send a Gift</span>
        <span className="gift-balance">🪙 {tokens}</span>
        <button className="gift-close" onClick={onClose}>✕</button>
      </div>
      <div className="gift-grid">
        {GIFTS.map(g => (
          <div
            key={g.id}
            className={`gift-item ${tokens < g.cost ? 'disabled' : ''} ${sent?.id === g.id ? 'sent' : ''}`}
            onClick={() => tokens >= g.cost && handleGift(g)}
          >
            <div className="gift-emoji">{g.emoji}</div>
            <div className="gift-name">{g.name}</div>
            <div className="gift-cost">🪙 {g.cost}</div>
          </div>
        ))}
      </div>
      {sent && <div className="gift-sent-msg">🎉 {sent.emoji} Sent!</div>}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Token Balance Bar — shown at top of chat
// ─────────────────────────────────────────────────────────────────────────────
export function TokenBar({ onBuyTokens, onUpgrade }) {
  const { tokens, isPremium } = useMoney()
  return (
    <div className="token-bar">
      {isPremium && <span className="premium-badge">⭐ Premium</span>}
      <span className="token-bal" onClick={onBuyTokens}>🪙 {tokens}</span>
      <button className="token-buy-btn" onClick={onBuyTokens}>+ Buy</button>
      {!isPremium && (
        <button className="upgrade-btn" onClick={onUpgrade}>⭐ Upgrade</button>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Ad Slots — ExoClick banners
// ─────────────────────────────────────────────────────────────────────────────

// 728x90 leaderboard banner
export function AdBanner() {
  return (
    <div className="ad-banner-wrap">
      {/* Replace inner div with real ExoClick script tag in production */}
      {/* <script async src="//a.magsrv.com/ad-provider.js"></script>
          <ins class="eas6a97888e" data-zoneid="5555555"></ins> */}
      <div className="ad-placeholder ad-leaderboard">
        <span className="ad-label">Advertisement</span>
        <a href="https://exoclick.com" target="_blank" rel="noopener noreferrer"
           className="ad-demo-link">
          📢 Your Ad Here — Sign up at ExoClick.com to earn from this space
        </a>
      </div>
    </div>
  )
}

// 300x250 rectangle
export function AdRectangle() {
  return (
    <div className="ad-rect-wrap">
      {/* Real ExoClick zone in production */}
      <div className="ad-placeholder ad-rectangle">
        <span className="ad-label">Ad</span>
        <div className="ad-demo-content">
          <div style={{fontSize:28,marginBottom:6}}>💰</div>
          <div className="ad-demo-title">Earn from traffic</div>
          <div className="ad-demo-sub">Sign up at ExoClick</div>
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Premium Gate — wraps a feature that requires premium
// ─────────────────────────────────────────────────────────────────────────────
export function PremiumGate({ children, feature, onUpgrade }) {
  const { isPremium } = useMoney()
  if (isPremium) return children

  return (
    <div className="premium-gate" onClick={onUpgrade}>
      <div className="gate-lock">🔒</div>
      <div className="gate-text">Premium feature</div>
      <div className="gate-sub">{feature}</div>
      <div className="gate-btn">Upgrade ⭐</div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Revenue Dashboard (Admin) — shows estimated earnings
// ─────────────────────────────────────────────────────────────────────────────
export function RevenueDashboard() {
  const { purchases } = useMoney()
  const tokenRevenue  = purchases.filter(p => p.type === 'tokens').length * 3.5   // avg $3.5/purchase
  const premiumRev    = purchases.filter(p => p.type === 'premium').length * 3.99

  return (
    <div className="rev-dashboard">
      <div className="rev-title">💰 Your Revenue (Demo)</div>
      <div className="rev-grid">
        <div className="rev-card">
          <div className="rev-label">Token Sales</div>
          <div className="rev-val">${tokenRevenue.toFixed(2)}</div>
        </div>
        <div className="rev-card">
          <div className="rev-label">Subscriptions</div>
          <div className="rev-val">${premiumRev.toFixed(2)}</div>
        </div>
        <div className="rev-card">
          <div className="rev-label">Ad Revenue Est.</div>
          <div className="rev-val">$0.00</div>
          <div className="rev-sub">Add ExoClick code</div>
        </div>
        <div className="rev-card rev-total">
          <div className="rev-label">Total</div>
          <div className="rev-val">${(tokenRevenue + premiumRev).toFixed(2)}</div>
        </div>
      </div>
      <div className="rev-note">
        ⚡ Real revenue starts when you replace CCBill test credentials and add ExoClick ad zones.
      </div>
    </div>
  )
}
