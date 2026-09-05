from datetime import datetime

import streamlit as st

from splitwise_app.calculations import split_equal, split_exact, split_percentage, split_shares
from splitwise_app.database import SessionLocal
from splitwise_app.models import Category, Expense, ExpenseParticipant, Group, User
from splitwise_app.utils import format_currency, paise_from_rupees


def _render_edit_form(expense_id, users, groups, categories):
    with SessionLocal() as db:
        expense = db.query(Expense).filter(Expense.id == expense_id).first()
        participant_ids = [item.user_id for item in expense.participants] if expense else []
    if not expense:
        st.session_state.pop("editing_expense_id", None)
        return

    st.markdown(f'<div class="section-heading"><div><span class="eyebrow">EDIT EXPENSE</span><h2>{expense.name}</h2></div></div>', unsafe_allow_html=True)
    with st.form(f"edit_expense_{expense.id}"):
        name = st.text_input("Expense name", value=expense.name)
        amount = st.number_input("Amount (₹)", min_value=0.01, value=expense.amount / 100, step=0.01, format="%.2f")
        expense_date = st.date_input("Expense date", value=(expense.date or expense.created_at or datetime.now()).date(), key=f"edit_date_{expense.id}")
        usernames = [user.username for user in users]
        payer_index = next((index for index, user in enumerate(users) if user.id == expense.paid_by), 0)
        paid_by = st.selectbox("Paid by", usernames, index=payer_index, key=f"edit_payer_{expense.id}")
        group_names = [group.name for group in groups] if groups else ["None"]
        group_index = next((index for index, group in enumerate(groups) if group.id == expense.group_id), 0) if expense.group_id else 0
        group_name = st.selectbox("Group", group_names, index=group_index, key=f"edit_group_{expense.id}")
        category_names = [category.name for category in categories] if categories else ["Other"]
        category_index = next((index for index, category in enumerate(categories) if category.id == expense.category_id), 0) if expense.category_id else 0
        category_name = st.selectbox("Category", category_names, index=category_index, key=f"edit_category_{expense.id}")
        notes = st.text_area("Notes", value=expense.notes or "")
        save, cancel = st.columns(2)
        with save:
            submitted = st.form_submit_button("Save changes", use_container_width=True)
        with cancel:
            cancelled = st.form_submit_button("Cancel", use_container_width=True)
        if cancelled:
            st.session_state.pop("editing_expense_id", None)
            st.rerun()
        if submitted:
            if not name.strip():
                st.error("Expense name is required.")
            elif not participant_ids:
                st.error("This expense has no participants to split between.")
            else:
                with SessionLocal() as db:
                    updated = db.query(Expense).filter(Expense.id == expense.id).first()
                    updated.name = name.strip()
                    updated.amount = paise_from_rupees(amount)
                    updated.date = datetime.combine(expense_date, datetime.now().time())
                    updated.paid_by = next(user.id for user in users if user.username == paid_by)
                    updated.group_id = db.query(Group.id).filter(Group.name == group_name).scalar() if group_name != "None" else None
                    updated.category_id = db.query(Category.id).filter(Category.name == category_name).scalar() if category_name else None
                    updated.notes = notes
                    splits = split_equal(updated.amount, participant_ids)
                    for participant in updated.participants:
                        participant.share_amount = splits.get(participant.user_id, 0)
                    db.commit()
                st.session_state.pop("editing_expense_id", None)
                st.success("Expense updated successfully 🎉")
                st.rerun()


def app(current_user_id=None):
    st.markdown('<span class="eyebrow">SHARED SPENDING</span><h1>Add an expense 💸</h1><p class="page-subtitle">Tell us what you spent on and we will take care of the math.</p>', unsafe_allow_html=True)

    with SessionLocal() as db:
        users = db.query(User).all()
        groups = db.query(Group).all()
        categories = db.query(Category).all()

    if not users:
        st.warning("Create a user before adding expenses.")
        return

    st.markdown('<div class="section-heading"><div><span class="eyebrow">EXPENSE DETAILS</span><h2>Make it count</h2></div><span class="section-note">All amounts are in INR</span></div>', unsafe_allow_html=True)
    if st.session_state.get("editing_expense_id"):
        _render_edit_form(st.session_state.editing_expense_id, users, groups, categories)
        st.divider()

    participant_names = [u.username for u in users]
    participant_state_key = "expense_participants_v2"
    if participant_state_key not in st.session_state:
        st.session_state[participant_state_key] = participant_names

    with st.container():
        name = st.text_input("What did you spend on?", placeholder="🍕 Dinner")
        amount_col, payer_col = st.columns(2)
        with amount_col:
            amount = st.number_input("How much? (₹)", min_value=0.01, step=0.01, format="%.2f")
        with payer_col:
            paid_by = st.selectbox("Paid by", [u.username for u in users], index=0)
        expense_date = st.date_input("Expense date", value=datetime.now().date(), key="new_expense_date")
        group_col, category_col = st.columns(2)
        with group_col:
            group_names = [g.name for g in groups] if groups else ["None"]
            selected_group_id = st.session_state.get("expense_group_id")
            selected_group_index = next((index for index, group in enumerate(groups) if group.id == selected_group_id), 0) if groups else 0
            group_name = st.selectbox("Group", group_names, index=selected_group_index)
        with category_col:
            category_name = st.selectbox("Category", [c.name for c in categories] if categories else ["Other"])
        notes = st.text_area("Notes")
        st.markdown('<div class="split-heading"><span class="eyebrow">PEOPLE</span><b>Who should share this?</b></div>', unsafe_allow_html=True)
        participants = st.multiselect(
            "Participants",
            participant_names,
            key=participant_state_key,
        )
        selected_users = [u for u in users if u.username in participants]
        participant_chips = " ".join(f'<span class="participant-chip"><span>{"".join(part[0] for part in user.full_name.split()[:2]).upper()}</span>{user.full_name}</span>' for user in selected_users)
        st.markdown(f'<div class="participant-summary"><span class="section-note">{len(selected_users)} participant(s) selected</span><div class="participant-chips">{participant_chips or "<span class=\"section-note\">Select at least one person</span>"}</div></div>', unsafe_allow_html=True)
        split_type = st.radio("Split type", ["Equal", "Exact", "Percentage", "Shares"], horizontal=True)

        if split_type == "Exact" and selected_users:
            st.markdown("#### Exact amounts")
            exact_inputs = {}
            for user in selected_users:
                exact_inputs[user.username] = st.number_input(f"{user.username} exact amount (₹)", min_value=0.0, step=0.01, key=f"exact_{user.id}")
        elif split_type == "Percentage" and selected_users:
            st.markdown("#### Percentage split")
            pct_inputs = {}
            for user in selected_users:
                pct_inputs[user.username] = st.number_input(f"{user.username} %", min_value=0.0, max_value=100.0, step=1.0, key=f"pct_{user.id}")
        elif split_type == "Shares" and selected_users:
            st.markdown("#### Shares")
            share_inputs = {}
            for user in selected_users:
                share_inputs[user.username] = st.number_input(f"{user.username} shares", min_value=1, step=1, key=f"shares_{user.id}")

        st.markdown('<div class="form-hint">Choose a split method below. We will calculate everyone\'s share automatically.</div>', unsafe_allow_html=True)
        submit_col, cancel_col = st.columns([3, 1])
        with submit_col:
            submitted = st.button("Add expense →", type="primary", use_container_width=True, key="submit_new_expense")
        with cancel_col:
            cancelled = st.button("Cancel", use_container_width=True, key="cancel_new_expense")

        if cancelled:
            st.session_state.pop("expense_group_id", None)
            st.session_state.pop("editing_expense_id", None)
            st.session_state.navigation = "🏠 Dashboard"
            st.rerun()

        if submitted:
            if not name.strip():
                st.error("Expense name is required.")
            elif not participants:
                st.error("Select at least one participant.")
            else:
                total_paise = paise_from_rupees(amount)
                selected_user_ids = [u.id for u in users if u.username in participants]
                payer_id = next(u.id for u in users if u.username == paid_by)
                try:
                    with SessionLocal() as db:
                        group_id = db.query(Group.id).filter(Group.name == group_name).scalar() if group_name != "None" else None
                        category_id = db.query(Category.id).filter(Category.name == category_name).scalar() if category_name else None
                        if split_type == "Equal":
                            splits = split_equal(total_paise, selected_user_ids)
                        elif split_type == "Exact":
                            exact_values = {}
                            for user in selected_users:
                                exact_values[user.id] = paise_from_rupees(float(st.session_state.get(f"exact_{user.id}", 0)))
                            split_exact(total_paise, exact_values)
                            splits = exact_values
                        elif split_type == "Percentage":
                            pct_values = {}
                            for user in selected_users:
                                pct_values[user.id] = float(st.session_state.get(f"pct_{user.id}", 0.0))
                            splits = split_percentage(total_paise, pct_values)
                        else:
                            share_values = {}
                            for user in selected_users:
                                share_values[user.id] = int(st.session_state.get(f"shares_{user.id}", 1))
                            splits = split_shares(total_paise, share_values)

                        expense = Expense(
                            name=name.strip(),
                            amount=total_paise,
                            paid_by=payer_id,
                            group_id=group_id,
                            category_id=category_id,
                            notes=notes,
                            date=datetime.combine(expense_date, datetime.now().time()),
                        )
                        db.add(expense)
                        db.flush()
                        for user_id, share in splits.items():
                            db.add(ExpenseParticipant(expense_id=expense.id, user_id=user_id, share_amount=share))
                        db.commit()
                    st.session_state.pop("expense_group_id", None)
                    st.success(f"Expense added: {name}")
                except Exception as exc:
                    st.error(f"Could not add expense: {exc}")

    selected_users = [u for u in users if u.username in participants]
    preview_splits = {}
    try:
        if selected_users:
            if split_type == "Equal":
                preview_splits = split_equal(paise_from_rupees(amount), [user.id for user in selected_users])
            elif split_type == "Exact":
                preview_splits = {user.id: paise_from_rupees(float(st.session_state.get(f"exact_{user.id}", 0))) for user in selected_users}
            elif split_type == "Percentage":
                preview_splits = split_percentage(paise_from_rupees(amount), {user.id: float(st.session_state.get(f"pct_{user.id}", 0)) for user in selected_users})
            else:
                preview_splits = split_shares(paise_from_rupees(amount), {user.id: int(st.session_state.get(f"shares_{user.id}", 1)) for user in selected_users})
    except ValueError:
        preview_splits = {}
    preview_rows = "".join(f'<div class="preview-person"><span>{user.full_name}</span><b>{format_currency(preview_splits.get(user.id, 0))}</b></div>' for user in selected_users)
    st.markdown(f'<div class="expense-summary"><span class="eyebrow">LIVE PREVIEW</span><h2>Expense summary</h2><div class="expense-total">{format_currency(paise_from_rupees(amount))}</div><div class="preview-caption">{len(selected_users)} participant(s) · {split_type} split</div>{preview_rows or "<p class=\"section-note\">Choose participants to see the split.</p>"}</div>', unsafe_allow_html=True)

    st.markdown('<div class="section-heading"><div><span class="eyebrow">YOUR LEDGER</span><h2>Expense history</h2></div></div>', unsafe_allow_html=True)
    with SessionLocal() as db:
        expenses = db.query(Expense).order_by(Expense.date.desc()).all()
        users_by_id = {user.id: user for user in db.query(User).all()}
    for expense in expenses:
        payer = users_by_id.get(expense.paid_by)
        timestamp = expense.created_at or expense.date
        added_at = timestamp.strftime("%d %b %Y, %I:%M %p") if timestamp else "Time unavailable"
        st.markdown(f'<div class="activity-card"><div class="activity-avatar">🧾</div><div class="activity-main"><div class="activity-title">{expense.name}</div><div class="activity-meta">Paid by {payer.full_name if payer else "Unknown"} · Added {added_at}</div></div><strong>{format_currency(expense.amount)}</strong></div>', unsafe_allow_html=True)
