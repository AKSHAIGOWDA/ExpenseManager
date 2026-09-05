import streamlit as st

from splitwise_app.database import SessionLocal
from splitwise_app.models import Settlement, User
from splitwise_app.utils import format_currency, paise_from_rupees


def _initials(name):
    return "".join(part[0] for part in name.split()[:2]).upper() or name[:2].upper()


def app(current_user_id=None):
    st.markdown('<span class="eyebrow">CLOSE THE LOOP</span><h1>Settlements</h1><p class="page-subtitle">Record payments and keep every shared expense tidy.</p>', unsafe_allow_html=True)
    with SessionLocal() as db:
        users = db.query(User).all()
    if not users:
        st.info("Create a user before recording a settlement.")
        return
    with st.container():
        st.markdown('<div class="form-panel"><h2>Record a payment</h2><p>Keep your group balances up to date.</p>', unsafe_allow_html=True)
        with st.form("settlement_form"):
            names = [user.username for user in users]
            default_payer = next((index for index, user in enumerate(users) if user.id == current_user_id), 0)
            payer = st.selectbox("Who paid?", names, index=default_payer)
            receiver = st.selectbox("Who received?", names, index=1 if len(names) > 1 and default_payer == 0 else 0)
            amount = st.number_input("Amount (₹)", min_value=0.01, step=0.01, format="%.2f")
            notes = st.text_area("Notes", placeholder="Dinner split, trip refund...")
            submitted = st.form_submit_button("Record settlement →", use_container_width=True)
            if submitted:
                with SessionLocal() as db:
                    payer_id = db.query(User.id).filter(User.username == payer).scalar()
                    receiver_id = db.query(User.id).filter(User.username == receiver).scalar()
                    if payer_id == receiver_id:
                        st.error("Choose two different people.")
                    elif payer_id and receiver_id:
                        db.add(Settlement(payer_id=payer_id, receiver_id=receiver_id, amount=paise_from_rupees(amount), notes=notes))
                        db.commit()
                        st.success("Settlement recorded 🎉")
        st.markdown('</div>', unsafe_allow_html=True)
    st.markdown('<div class="section-heading"><div><span class="eyebrow">PAYMENT HISTORY</span><h2>Recent settlements</h2></div></div>', unsafe_allow_html=True)
    with SessionLocal() as db:
        settlements = db.query(Settlement).order_by(Settlement.date.desc()).all()
        users_by_id = {user.id: user for user in db.query(User).all()}
    if not settlements:
        st.markdown('<div class="empty-state"><div class="empty-icon">💳</div><h3>No settlements yet</h3><p>Payments you record will appear here.</p></div>', unsafe_allow_html=True)
    for settlement in settlements:
        payer = users_by_id.get(settlement.payer_id)
        receiver = users_by_id.get(settlement.receiver_id)
        st.markdown(f'<div class="settlement-card"><div class="person-avatar success">{_initials(payer.full_name if payer else "Unknown")}</div><div class="person-main"><b>{payer.full_name if payer else "Unknown"} paid {receiver.full_name if receiver else "Unknown"}</b><span>{settlement.notes or "Settlement recorded"}</span></div><strong class="positive-text">{format_currency(settlement.amount)}</strong></div>', unsafe_allow_html=True)
