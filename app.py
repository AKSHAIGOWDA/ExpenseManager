import streamlit as st

from splitwise_app.auth import authenticate, hash_password
from splitwise_app.database import init_db
from splitwise_app.demo_data import load_demo_data
from splitwise_app.models import Base, User
from splitwise_app.pages import balances, dashboard, expenses, groups, profile, settlements
from splitwise_app.database import SessionLocal


st.set_option("client.showErrorDetails", False)


def _apply_base_theme():
    st.markdown(
        """
        <style>
        :root { --navy:#17213b; --muted:#667085; --blue:#4f46e5; --cyan:#0ea5e9; --line:#e4e9f2; --card:#ffffff; --green:#087f5b; --red:#c2414b; }
        .stApp { background: radial-gradient(circle at 10% 5%, rgba(99,102,241,.14), transparent 30%), radial-gradient(circle at 90% 16%, rgba(14,165,233,.12), transparent 28%), #f5f7fb; color:var(--navy); }
        .block-container { max-width: 1240px; padding-top: 2rem; padding-bottom: 4rem; }
        [data-testid="stSidebar"] { background:linear-gradient(180deg,#111a31 0%,#17213b 100%); color:white; border-right:1px solid rgba(255,255,255,.08); }
        [data-testid="stSidebar"] * { color:#e8edf8; }
        [data-testid="stSidebar"] label,
        [data-testid="stSidebar"] label p,
        [data-testid="stSidebar"] label span,
        [data-testid="stSidebar"] [data-testid="stMarkdownContainer"] p,
        [data-testid="stSidebar"] [data-testid="stMarkdownContainer"] *,
        [data-testid="stSidebar"] [data-testid="stWidgetLabel"] *,
        [data-testid="stSidebar"] [data-testid="stRadio"] *,
        [data-testid="stSidebar"] [data-testid="stButton"] button,
        [data-testid="stSidebar"] [data-testid="stButton"] button p,
        [data-testid="stSidebar"] [data-testid="stButton"] button span { color:#e8edf8 !important; }
        [data-testid="stSidebar"] [data-testid="stButton"] button { border-color:rgba(232,237,248,.25); background:rgba(255,255,255,.02); }
        [data-testid="stSidebar"] [data-testid="stRadio"] label { border-radius:12px; padding:.45rem .65rem; }
        .stApp h1,.stApp h2,.stApp h3,.stApp h4,.stApp p,.stApp label,.stApp [data-testid="stCaptionContainer"] { color:var(--navy); }
        .stApp [data-baseweb="tab"] { color:#64748b; transition:all .2s ease; }
        .stApp [data-baseweb="tab"][aria-selected="true"] { color:var(--blue); }
        .stApp input,.stApp textarea { color:#17213b !important; background:#fff !important; border-color:#d9e1ee !important; caret-color:var(--blue); }
        .stApp input:focus,.stApp textarea:focus { border-color:var(--blue) !important; box-shadow:0 0 0 3px rgba(79,70,229,.12) !important; }
        .stApp input::placeholder,.stApp textarea::placeholder { color:#98a2b3 !important; }
        .stApp [data-testid="stFormSubmitButton"] button,.stApp [data-testid="stButton"] button { border-radius:12px; min-height:44px; transition:transform .2s ease, box-shadow .2s ease; }
        .stApp [data-testid="stFormSubmitButton"] button:hover,.stApp [data-testid="stButton"] button:hover { transform:translateY(-2px); box-shadow:0 8px 20px rgba(23,33,59,.14); }
        .stApp [data-testid="stFormSubmitButton"] button,.stApp [data-testid="stFormSubmitButton"] button p,.stApp [data-testid="stFormSubmitButton"] button span { background:var(--navy); color:#fff !important; }
        .stApp [data-testid="stButton"] button,.stApp [data-testid="stButton"] button p,.stApp [data-testid="stButton"] button span { background:var(--navy); color:#fff !important; }
        .stApp [data-testid="stButton"] button p { white-space:pre-line; line-height:1.45; }
        .feature-badge { display:inline-block; background:#e0e7ff; color:#3730a3 !important; padding:7px 11px; border-radius:999px; font-size:12px; font-weight:800; letter-spacing:.04em; }
        .brand-lockup { display:flex; align-items:center; gap:10px; margin-top:.75rem; margin-bottom:1rem; }
        .brand-mark { width:40px; height:40px; display:grid; place-items:center; border-radius:13px; background:linear-gradient(135deg,#4f46e5,#0ea5e9); color:white; font-size:22px; box-shadow:0 8px 18px rgba(79,70,229,.28); }
        .brand-name { color:var(--navy); font-size:20px; font-weight:800; line-height:1; }
        .brand-subtitle { color:#7b879b; font-size:11px; margin-top:4px; }
        .auth-hero { padding:1.25rem .25rem 1rem 0; }
        .auth-hero h1 { font-size:clamp(2.4rem,5vw,4rem); line-height:1.04; letter-spacing:-.04em; margin:.8rem 0 1rem; }
        .auth-hero > p { max-width:540px; color:#667085 !important; font-size:1.08rem; line-height:1.6; }
        .feature-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin:1.5rem 0; }
        .feature-card { background:rgba(255,255,255,.7); border:1px solid rgba(220,226,238,.9); border-radius:15px; padding:14px; min-height:112px; transition:transform .2s ease, box-shadow .2s ease; }
        .feature-card:hover,.expense-preview:hover { transform:translateY(-3px); box-shadow:0 14px 28px rgba(23,33,59,.1); }
        .feature-card b { display:block; color:var(--navy); margin:7px 0 4px; }
        .feature-card span { color:#738096; font-size:12px; line-height:1.4; }
        .expense-preview { background:linear-gradient(135deg,#fff 0%,#eef2ff 100%); border:1px solid #dfe5f1; border-radius:20px; padding:1.1rem 1.25rem; max-width:430px; box-shadow:0 12px 30px rgba(39,52,91,.1); transition:transform .2s ease, box-shadow .2s ease; }
        .preview-top,.preview-row { display:flex; align-items:center; justify-content:space-between; gap:12px; }
        .preview-top strong { color:var(--navy); font-size:1.05rem; }.preview-muted { color:#8792a7; font-size:12px; }.preview-amount { color:var(--navy); font-size:1.65rem; font-weight:800; }
        .preview-row { border-top:1px solid #e4e8f0; margin-top:11px; padding-top:11px; color:#59657a; font-size:13px; }.preview-row b { color:var(--navy); }
        .auth-card { background:rgba(255,255,255,.85); border:1px solid rgba(220,226,238,.95); border-radius:22px; padding:1.5rem; box-shadow:0 20px 55px rgba(31,43,72,.11); }
        .auth-card h2 { margin:.2rem 0 .25rem; }.auth-card .helper { color:#7b879b !important; margin-bottom:1.25rem; }
        .page-subtitle { color:#7b879b !important; margin-top:-.7rem; margin-bottom:1.6rem; }
        .eyebrow { color:#7b879b !important; font-size:11px; font-weight:800; letter-spacing:.1em; }
        .section-heading { display:flex; align-items:end; justify-content:space-between; margin:2rem 0 .8rem; }.section-heading h2 { margin:.25rem 0 0; font-size:1.35rem; }.section-note { color:#98a2b3; font-size:12px; }
        .stat-card { background:rgba(255,255,255,.9); border:1px solid var(--line); border-radius:18px; padding:1rem 1.1rem; min-height:128px; box-shadow:0 8px 24px rgba(31,43,72,.05); transition:transform .2s ease,box-shadow .2s ease; }.stat-card:hover { transform:translateY(-3px); box-shadow:0 14px 30px rgba(31,43,72,.1); }.stat-icon { font-size:20px; }.stat-label { color:#7b879b; font-size:13px; margin-top:15px; }.stat-value { color:var(--navy); font-size:1.45rem; font-weight:800; margin-top:4px; }.stat-card.positive { border-top:3px solid #31a77b; }.stat-card.negative { border-top:3px solid #df6670; }.stat-card.neutral { border-top:3px solid #8ea0bf; }
        .activity-card { display:flex; align-items:center; gap:14px; background:rgba(255,255,255,.88); border:1px solid var(--line); border-radius:16px; padding:1rem; margin:.65rem 0; transition:transform .2s ease,box-shadow .2s ease; }.activity-card:hover { transform:translateX(3px); box-shadow:0 10px 24px rgba(31,43,72,.08); }.activity-avatar { display:grid; place-items:center; width:42px; height:42px; border-radius:13px; background:#e0e7ff; color:#3730a3; font-weight:800; }.activity-main { flex:1; }.activity-title { color:var(--navy); font-weight:750; }.activity-meta { color:#8994a8; font-size:12px; margin-top:4px; }.activity-values { display:flex; gap:24px; }.activity-values span { display:block; color:#98a2b3; font-size:11px; }.activity-values b { color:var(--navy); display:block; margin-top:4px; }.positive-text { color:var(--green) !important; }.empty-state { text-align:center; background:rgba(255,255,255,.7); border:1px dashed #cbd5e1; border-radius:18px; padding:2.5rem 1rem; margin:1rem 0; }.empty-icon { font-size:2rem; }.empty-state h3 { margin:.5rem 0 .25rem; }.empty-state p { color:#7b879b !important; margin:0; }
        .form-panel,.expense-summary { background:rgba(255,255,255,.88); border:1px solid var(--line); border-radius:20px; padding:1.25rem; box-shadow:0 8px 24px rgba(31,43,72,.05); }.form-panel h2,.expense-summary h2 { margin:.25rem 0 .35rem; }.form-panel > p { color:#7b879b !important; }.expense-summary { margin:1.2rem 0; background:linear-gradient(135deg,#fff,#eef2ff); }.expense-total { color:var(--navy); font-size:2rem; font-weight:850; margin:.8rem 0 1rem; }.preview-person,.balance-row { display:flex; align-items:center; gap:12px; border-top:1px solid #e7ebf2; padding:.75rem 0; }.preview-person b,.balance-row strong { margin-left:auto; color:var(--navy); }.group-card { background:rgba(255,255,255,.9); border:1px solid var(--line); border-top:4px solid; border-radius:17px; padding:1.15rem; margin-bottom:1rem; box-shadow:0 8px 24px rgba(31,43,72,.05); transition:transform .2s ease,box-shadow .2s ease; }.group-card:hover { transform:translateY(-3px); box-shadow:0 15px 30px rgba(31,43,72,.1); }.group-title { display:flex; align-items:center; gap:9px; }.group-title h3 { margin:0; }.group-meta { color:#7b879b; font-size:13px; margin:.55rem 0 1rem; }.avatar-row { display:flex; align-items:center; min-height:30px; }.mini-avatar,.person-avatar { display:grid; place-items:center; width:30px; height:30px; border-radius:50%; background:#e0e7ff; color:#3730a3; border:2px solid white; font-size:10px; font-weight:800; margin-right:-5px; }.group-footer { display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e7ebf2; padding-top:.8rem; margin-top:1rem; color:#7b879b; font-size:12px; }.group-footer b { color:var(--blue); }.balance-banner { display:flex; justify-content:space-between; align-items:center; background:linear-gradient(135deg,#17213b,#283a68); border-radius:20px; padding:1.35rem 1.5rem; color:#fff; margin-bottom:1rem; }.balance-banner .eyebrow,.balance-banner-copy { color:#bec9df !important; }.balance-total { font-size:2rem; font-weight:850; margin-top:.35rem; }.balance-banner-copy { font-size:13px; }.person-card,.settlement-card { display:flex; align-items:center; gap:12px; background:rgba(255,255,255,.9); border:1px solid var(--line); border-radius:15px; padding:.9rem 1rem; margin:.65rem 0; }.person-avatar { width:40px; height:40px; margin:0; }.person-avatar.danger { background:#ffe4e6; color:#be123c; }.person-avatar.success { background:#dff7ed; color:#087f5b; }.person-avatar.small { width:32px; height:32px; font-size:10px; }.person-main { flex:1; }.person-main b,.person-main span { display:block; }.person-main span { color:#8994a8; font-size:12px; margin-top:3px; }.empty-state.compact { padding:1.4rem .8rem; }
        [data-testid="stForm"] { max-width:980px; background:rgba(255,255,255,.65); border:1px solid var(--line); border-radius:20px; padding:1rem 1.15rem; box-shadow:0 10px 28px rgba(31,43,72,.045); }.stApp [data-testid="stTextInput"] input,.stApp [data-testid="stNumberInput"] input,.stApp [data-testid="stDateInput"] input { min-height:38px; height:38px; }.stApp [data-testid="stTextArea"] textarea { min-height:72px; height:72px; }.split-heading { display:flex; align-items:center; gap:9px; margin:.65rem 0 .25rem; color:var(--navy); }.split-heading b { font-size:13px; }.form-hint { color:#8792a7; font-size:12px; margin:.4rem 0 .65rem; }.preview-caption { color:#8792a7; font-size:12px; margin:-.55rem 0 .6rem; }.participant-summary { margin:.45rem 0 .65rem; }.participant-chips { display:flex; flex-wrap:wrap; gap:7px; margin-top:.45rem; }.participant-chip { display:inline-flex; align-items:center; gap:6px; background:#eef2ff; border:1px solid #dfe5ff; border-radius:999px; color:#3730a3; font-size:11px; font-weight:700; padding:5px 9px 5px 5px; }.participant-chip span { display:grid; place-items:center; width:21px; height:21px; border-radius:50%; background:#4f46e5; color:#fff; font-size:9px; }
        .insight-strip { display:grid; grid-template-columns:repeat(3,1fr); gap:1px; background:#dfe5ef; border:1px solid #dfe5ef; border-radius:17px; overflow:hidden; margin:.5rem 0 1rem; }.insight-strip > div { background:rgba(255,255,255,.9); padding:1rem 1.1rem; }.insight-strip span { display:block; color:#8792a7; font-size:12px; }.insight-strip b { display:block; color:var(--navy); font-size:1.15rem; margin-top:.45rem; }
        .context-line { color:#8792a7; font-size:12px; margin-top:.35rem; }.context-line span { padding:0 .4rem; color:#c0c8d5; }
        .dashboard-stat-link-wrap { display:block; color:inherit !important; text-decoration:none !important; cursor:pointer; }
        .dashboard-stat-link-wrap:hover { text-decoration:none !important; }
        .expense-row-content { display:flex; align-items:center; gap:12px; min-height:48px; padding:.1rem 0; }.expense-row-content .activity-main { flex:1; }.expense-row-content > strong { color:var(--navy); white-space:nowrap; }
        [data-testid="stButton"] button[title="Edit expense"], [data-testid="stButton"] button[title="Delete expense"] { min-width:38px; width:38px; padding:0; font-size:1rem; }
        .dashboard-section-title { display:flex; align-items:end; justify-content:space-between; margin:1.8rem 0 .75rem; }.dashboard-section-title h2 { margin:.2rem 0 0; font-size:1.35rem; }.dashboard-stat { background:#fff; border:1px solid var(--line); border-radius:16px; padding:1rem; min-height:145px; box-shadow:0 7px 20px rgba(31,43,72,.045); transition:transform .2s ease,box-shadow .2s ease; }.dashboard-stat:hover { transform:translateY(-3px); box-shadow:0 13px 28px rgba(31,43,72,.1); }.dashboard-stat.positive { border-top:3px solid #38a979; }.dashboard-stat.negative { border-top:3px solid #e06a70; }.dashboard-stat.neutral { border-top:3px solid #7184b4; }.dashboard-stat-top { display:flex; align-items:center; gap:8px; }.dashboard-stat-icon { font-size:19px; }.dashboard-stat-label { color:#748096; font-size:11px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; }.dashboard-stat-value { color:var(--navy); font-size:1.55rem; font-weight:850; margin-top:1.25rem; }.dashboard-stat-detail { color:#8792a7; font-size:12px; margin-top:.35rem; }.dashboard-stat-link { color:var(--blue); font-size:11px; font-weight:750; margin-top:.85rem; }.dashboard-activity { display:flex; align-items:center; gap:12px; background:#fff; border-bottom:1px solid #edf0f5; padding:1rem .25rem; }.dashboard-activity:first-of-type { border-top:1px solid #edf0f5; }.dashboard-activity .activity-main { min-width:0; }.dashboard-activity .activity-title { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }.dashboard-activity .activity-meta { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }.activity-share { text-align:right; min-width:78px; }.activity-share span { display:block; color:#98a2b3; font-size:10px; }.activity-share b { display:block; color:var(--navy); font-size:13px; margin-top:4px; }.balance-widget { background:#fff; border:1px solid var(--line); border-radius:17px; padding:1rem; box-shadow:0 7px 20px rgba(31,43,72,.045); }.balance-widget-icon { font-size:1.8rem; margin-bottom:.4rem; }.balance-widget b,.balance-widget span { display:block; }.balance-widget span { color:#8792a7; font-size:12px; margin-top:.25rem; }.balance-label { font-size:11px; font-weight:800; letter-spacing:.06em; margin:.85rem 0 .25rem; text-transform:uppercase; }.balance-person { display:flex; align-items:center; gap:9px; border-bottom:1px solid #edf0f5; padding:.7rem .1rem; color:var(--navy); font-size:13px; }.balance-person b { margin-left:auto; }.chart-card { background:#fff; border:1px solid var(--line); border-radius:17px; padding:1rem; margin-top:.75rem; box-shadow:0 7px 20px rgba(31,43,72,.045); }.chart-title { color:var(--navy); font-size:14px; font-weight:800; margin:.15rem 0 .35rem; }.analytics-stat { background:#fff; border:1px solid var(--line); border-radius:15px; padding:.85rem 1rem; min-height:100px; }.analytics-stat b,.analytics-stat span,.analytics-stat small { display:block; }.analytics-stat span { color:#748096; font-size:11px; font-weight:750; }.analytics-stat b { color:var(--navy); font-size:1.35rem; margin:.5rem 0 .25rem; }.analytics-stat small { color:#8792a7; font-size:11px; }.analytics-stat.positive { border-left:3px solid #38a979; }.analytics-stat.negative { border-left:3px solid #e06a70; }.top-expense { display:flex; justify-content:space-between; border-bottom:1px solid #edf0f5; padding:.7rem 0; color:#667085; font-size:13px; }.top-expense b { color:var(--navy); }.dashboard-group { background:#fff; border:1px solid var(--line); border-radius:16px; padding:1rem; box-shadow:0 7px 20px rgba(31,43,72,.045); }.dashboard-group-title { color:var(--navy); font-weight:800; }.dashboard-group > span { display:block; color:#8792a7; font-size:12px; margin:.45rem 0 1rem; }.dashboard-group-balance { display:flex; justify-content:space-between; border-top:1px solid #edf0f5; padding-top:.75rem; color:#8792a7; font-size:12px; }.dashboard-group-balance b { font-size:13px; }.dashboard-group-link { color:var(--blue); font-size:12px; font-weight:750; margin-top:.85rem; }
        @media (max-width: 700px) { .block-container { padding-top:3rem !important; }.block-container h1 { font-size:2.15rem !important; line-height:1.1; overflow-wrap:anywhere; }.activity-card { align-items:flex-start; flex-wrap:wrap; }.activity-values { width:100%; justify-content:space-between; gap:8px; }.stat-value { font-size:1.15rem; }.insight-strip { grid-template-columns:1fr; }.dashboard-activity { align-items:flex-start; flex-wrap:wrap; }.activity-share { margin-left:52px; text-align:left; }.dashboard-stat-value { font-size:1.2rem; } }
        @media (max-width: 800px) { .feature-grid { grid-template-columns:1fr; }.auth-hero h1 { font-size:2.7rem; }.block-container { padding:2rem 1rem 1rem; }.brand-lockup { margin-top:1.25rem; } }
        </style>
        """,
        unsafe_allow_html=True,
    )


def render_login_or_signup():
    _apply_base_theme()
    st.markdown('<div class="brand-lockup"><div class="brand-mark">💸</div><div><div class="brand-name">Splitly</div><div class="brand-subtitle">Smart expense sharing</div></div></div>', unsafe_allow_html=True)
    left, right = st.columns([1.15, .85], gap="large")
    with left:
        st.markdown(
            """
            <div class="auth-hero">
            <span class="feature-badge">EXPENSES, WITHOUT THE FRICTION</span>
            <h1>Smart expense sharing.<br>Less awkward math.</h1>
            <p>Split expenses. Settle faster. Stay friends. Track shared expenses, know exactly who owes whom, and settle up without spreadsheets.</p>
            <div class="feature-grid">
              <div class="feature-card"><div>💰</div><b>Smart splits</b><span>Automatically calculate everyone's share.</span></div>
              <div class="feature-card"><div>👥</div><b>Group expenses</b><span>Trips, roommates, friends, teams.</span></div>
              <div class="feature-card"><div>⚡</div><b>Instant balances</b><span>See who owes whom at a glance.</span></div>
            </div>
            <div class="expense-preview">
              <div class="preview-top"><div><strong>🍽️ Dinner</strong><div class="preview-muted">4 people · You paid</div></div><div class="preview-amount">₹2,400</div></div>
              <div class="preview-row"><span>Your share</span><b>₹600</b></div>
              <div class="preview-row"><span>You are owed</span><b style="color:#087f5b">₹1,800</b></div>
            </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with right:
        st.markdown('<div class="auth-card"><h2>Welcome back 👋</h2><p class="helper">Sign in to continue managing your expenses.</p>', unsafe_allow_html=True)
        tab1, tab2 = st.tabs(["Login", "Create account"])

        with tab1:
            with st.form("login_form"):
                username = st.text_input("Username", placeholder="Enter your username")
                password = st.text_input("Password", type="password", placeholder="Enter your password")
                remember = st.checkbox("Remember me")
                submitted = st.form_submit_button("Continue →", use_container_width=True)
                if submitted:
                    with SessionLocal() as db:
                        user = authenticate(db, username.strip(), password)
                    if user:
                        st.session_state.user_id = user.id
                        st.session_state.username = user.username
                        st.success("Logged in successfully")
                        st.rerun()
                    else:
                        st.error("Invalid username or password")

            st.markdown('<div style="text-align:center;color:#98a2b3;font-size:12px;margin:14px 0">──────── or ────────</div>', unsafe_allow_html=True)
            if st.button("✨ Continue with demo account", use_container_width=True):
                with SessionLocal() as db:
                    user = db.query(User).filter(User.username == "akshai").first()
                if user:
                    st.session_state.user_id = user.id
                    st.session_state.username = user.username
                    st.success("Demo account loaded")
                    st.rerun()

        with tab2:
            with st.form("signup_form"):
                full_name = st.text_input("Full name", placeholder="How should we call you?")
                username = st.text_input("New username", placeholder="Choose a username")
                password = st.text_input("Password", type="password", placeholder="Create a password")
                submitted = st.form_submit_button("Create my account →", use_container_width=True)
                if submitted:
                    if not username.strip() or not password:
                        st.error("Username and password are required")
                    else:
                        with SessionLocal() as db:
                            exists = db.query(User).filter(User.username == username.strip()).first()
                            if exists:
                                st.error("Username already exists")
                            else:
                                user = User(
                                    username=username.strip(),
                                    full_name=full_name.strip() or username.strip(),
                                    password_hash=hash_password(password),
                                )
                                db.add(user)
                                db.commit()
                                st.success("Account created. Please log in.")
                    st.markdown('</div>', unsafe_allow_html=True)


def main():
    st.set_page_config(page_title="Splitly", page_icon="💸", layout="wide", initial_sidebar_state="expanded")
    if "user_id" not in st.session_state:
        st.session_state.user_id = None
    if "username" not in st.session_state:
        st.session_state.username = None

    init_db(Base)
    with SessionLocal() as db:
        load_demo_data(db)

    if not st.session_state.user_id:
        render_login_or_signup()
        return

    _apply_base_theme()
    st.sidebar.markdown('<div class="brand-lockup"><div class="brand-mark">💸</div><div><div class="brand-name" style="color:#fff">Splitly</div><div class="brand-subtitle" style="color:#aeb9cf">Smart expense sharing</div></div></div>', unsafe_allow_html=True)
    st.sidebar.markdown(f"<div style='color:#aeb9cf;font-size:12px;margin:10px 0 16px'>Good to see you, {st.session_state.username}</div>", unsafe_allow_html=True)
    menu = [
        "🏠 Dashboard",
        "👥 Groups",
        "💸 Expenses",
        "⚖️ Balances",
        "💸 Settlements",
        "📊 Analytics",
        "⚙️ Profile",
    ]
    query_navigation = st.query_params.get("nav")
    if query_navigation:
        st.session_state.navigation_target = query_navigation
        st.query_params.clear()
    if st.session_state.get("navigation_target"):
        st.session_state.navigation = st.session_state.pop("navigation_target")
    choice = st.sidebar.radio("Navigation", menu, key="navigation")

    st.sidebar.markdown("<div style='height:12rem'></div>", unsafe_allow_html=True)
    if st.sidebar.button("🚪 Logout", use_container_width=True):
        st.session_state.user_id = None
        st.session_state.username = None
        st.rerun()

    if choice == "🏠 Dashboard":
        dashboard.app(st.session_state.username, st.session_state.user_id)
    elif choice == "👥 Groups":
        groups.app(st.session_state.user_id)
    elif choice == "💸 Expenses":
        expenses.app(st.session_state.user_id)
    elif choice == "⚖️ Balances":
        balances.app(st.session_state.user_id)
    elif choice == "💸 Settlements":
        settlements.app(st.session_state.user_id)
    elif choice == "📊 Analytics":
        dashboard.analytics(st.session_state.user_id)
    elif choice == "⚙️ Profile":
        profile.app()


if __name__ == "__main__":
    main()
