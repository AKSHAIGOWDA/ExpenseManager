import streamlit as st

from splitwise_app.calculations import calculate_balances, simplify_debts
from splitwise_app.database import SessionLocal
from splitwise_app.models import Expense, User
from splitwise_app.utils import format_currency


def _initials(name):
    return "".join(part[0] for part in name.split()[:2]).upper() or name[:2].upper()


def app(current_user_id=None):
    st.markdown('<span class="eyebrow">CLEAR THE AIR</span><h1>Balances</h1><p class="page-subtitle">See exactly who owes whom and settle up with confidence.</p>', unsafe_allow_html=True)
    with SessionLocal() as db:
        users = {user.id: user for user in db.query(User).all()}
        expenses = []
        for expense in db.query(Expense).all():
            expenses.append({"paid_by": expense.paid_by, "amount": expense.amount, "splits": {item.user_id: item.share_amount for item in expense.participants}})
    balances = calculate_balances(expenses)
    net = balances.get(current_user_id, 0) if current_user_id else 0
    st.markdown(f'<div class="balance-banner"><div><span class="eyebrow">YOUR NET POSITION</span><div class="balance-total {"positive-text" if net >= 0 else "negative-text"}">{format_currency(net)}</div></div><div class="balance-banner-copy">{"You are owed overall" if net > 0 else "You owe overall" if net < 0 else "You are all settled up"}</div></div>', unsafe_allow_html=True)
    debts = simplify_debts(balances)
    owes = [item for item in debts if item[0] == current_user_id] if current_user_id else []
    owed = [item for item in debts if item[1] == current_user_id] if current_user_id else []
    left, right = st.columns(2)
    with left:
        st.markdown('<div class="section-heading"><div><span class="eyebrow">OUTGOING</span><h2>You owe</h2></div></div>', unsafe_allow_html=True)
        if owes:
            for debtor, creditor, amount in owes:
                person = users.get(creditor)
                st.markdown(f'<div class="person-card"><div class="person-avatar danger">{_initials(person.full_name if person else "Unknown")}</div><div class="person-main"><b>{person.full_name if person else "Unknown"}</b><span>{person.username if person else ""}</span></div><strong class="negative-text">{format_currency(amount)}</strong></div>', unsafe_allow_html=True)
        else:
            st.markdown('<div class="empty-state compact"><div class="empty-icon">✨</div><h3>Nothing to pay</h3><p>You are all settled up.</p></div>', unsafe_allow_html=True)
    with right:
        st.markdown('<div class="section-heading"><div><span class="eyebrow">INCOMING</span><h2>You are owed</h2></div></div>', unsafe_allow_html=True)
        if owed:
            for debtor, creditor, amount in owed:
                person = users.get(debtor)
                st.markdown(f'<div class="person-card"><div class="person-avatar success">{_initials(person.full_name if person else "Unknown")}</div><div class="person-main"><b>{person.full_name if person else "Unknown"}</b><span>{person.username if person else ""}</span></div><strong class="positive-text">{format_currency(amount)}</strong></div>', unsafe_allow_html=True)
        else:
            st.markdown('<div class="empty-state compact"><div class="empty-icon">💚</div><h3>Nothing outstanding</h3><p>No one owes you right now.</p></div>', unsafe_allow_html=True)
    st.markdown('<div class="section-heading"><div><span class="eyebrow">ALL MEMBERS</span><h2>Net balances</h2></div></div>', unsafe_allow_html=True)
    for user_id, amount in balances.items():
        person = users.get(user_id)
        if person:
            state = "positive-text" if amount > 0 else "negative-text" if amount < 0 else ""
            st.markdown(f'<div class="balance-row"><span class="person-avatar small">{_initials(person.full_name)}</span><span class="person-main"><b>{person.full_name}</b><span>@{person.username}</span></span><strong class="{state}">{format_currency(amount)}</strong></div>', unsafe_allow_html=True)
