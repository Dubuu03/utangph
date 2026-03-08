import { ArrowRight, CheckCircle2, Receipt, Users, Wallet } from 'lucide-react'
import './LandingPage.css'

function LandingPage({ onEnterApp }) {
  return (
    <div className="landing-page">
      <div className="landing-background" aria-hidden="true">
        <div className="bg-orb bg-orb-1" />
        <div className="bg-orb bg-orb-2" />
        <div className="bg-grid" />
      </div>

      <header className="landing-header">
        <div className="landing-brand">
          <Wallet size={22} />
          <span>UtangPH</span>
        </div>
        <button className="enter-app-btn" onClick={onEnterApp}>
          Enter App
        </button>
      </header>

      <main className="landing-main">
        <section className="hero-block">
          <p className="hero-kicker">Shared Expense Tracker</p>
          <h1>Track group expenses without the spreadsheet headache.</h1>
          <p className="hero-copy">
            Organize who paid, who owes, and who is settled in one clean flow for condos,
            roommates, barkadas, or project teams.
          </p>
          <div className="hero-actions">
            <button className="hero-cta" onClick={onEnterApp}>
              Start Tracking <ArrowRight size={18} />
            </button>
          </div>
        </section>

        <section className="feature-grid">
          <article className="feature-card">
            <div className="feature-icon receipt">
              <Receipt size={20} />
            </div>
            <h3>Smart Item Logging</h3>
            <p>Capture items quickly and assign exactly who should split each expense.</p>
          </article>

          <article className="feature-card">
            <div className="feature-icon users">
              <Users size={20} />
            </div>
            <h3>Per-Member Balances</h3>
            <p>See who owes and who gets paid with clear member-level summaries.</p>
          </article>

          <article className="feature-card">
            <div className="feature-icon check">
              <CheckCircle2 size={20} />
            </div>
            <h3>Payment Tracking</h3>
            <p>Mark payments, review archive history, and keep records transparent.</p>
          </article>
        </section>
      </main>
    </div>
  )
}

export default LandingPage
