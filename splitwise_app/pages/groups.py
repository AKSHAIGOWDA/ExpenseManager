import streamlit as st

from splitwise_app.auth import hash_password
from splitwise_app.database import SessionLocal
from splitwise_app.models import Expense, Group, GroupMember, User
from splitwise_app.utils import format_currency


def _initials(name):
    return "".join(part[0] for part in name.split()[:2]).upper() or name[:2].upper()


def _render_create_form(current_user_id):
    st.markdown('<div class="section-heading"><div><span class="eyebrow">GET STARTED</span><h2>Create a group</h2></div></div>', unsafe_allow_html=True)
    with st.form("create_group_form"):
        name = st.text_input("Group name", placeholder="Goa trip, roommates, Friday dinners...")
        submitted = st.form_submit_button("Create group →", use_container_width=True)
        if submitted:
            if not name.strip():
                st.error("Give your group a name first.")
            elif not current_user_id:
                st.error("Please sign in before creating a group.")
            else:
                with SessionLocal() as db:
                    group = Group(name=name.strip(), created_by=current_user_id)
                    db.add(group)
                    db.flush()
                    db.add(GroupMember(group_id=group.id, user_id=current_user_id))
                    db.commit()
                st.success("Group created successfully 🎉")
                st.rerun()


def _render_group_detail(group_id, current_user_id):
    with SessionLocal() as db:
        group = db.query(Group).filter(Group.id == group_id).first()
        members = db.query(User).join(GroupMember, GroupMember.user_id == User.id).filter(GroupMember.group_id == group_id).all() if group else []
        expenses = db.query(Expense).filter(Expense.group_id == group_id).order_by(Expense.date.desc()).all() if group else []
        users = {user.id: user for user in db.query(User).all()}
    if not group:
        st.session_state.pop("selected_group_id", None)
        st.rerun()
    if st.button("← Back to groups", key="back_to_groups"):
        st.session_state.pop("selected_group_id", None)
        st.rerun()
    header_col, action_col = st.columns([4, 1], vertical_alignment="center")
    with header_col:
        st.markdown(f'<span class="eyebrow">GROUP SPACE</span><h1>🌴 {group.name}</h1><p class="page-subtitle">Everything shared by this group, in one place.</p>', unsafe_allow_html=True)
    with action_col:
        if st.button("＋ Add member", type="primary", use_container_width=True, key=f"add_member_button_{group_id}"):
            st.session_state[f"_show_add_member_{group_id}"] = True
            st.rerun()
    member_names = " · ".join(member.full_name for member in members) or "No members yet"
    st.markdown(f'<div class="form-panel"><p><b>Members:</b> {member_names}</p><p><b>Total shared:</b> {format_currency(sum(expense.amount for expense in expenses))}</p></div>', unsafe_allow_html=True)
    if st.button("＋ Add expense to this group", type="primary", use_container_width=True, key=f"add_expense_group_{group_id}"):
        st.session_state.expense_group_id = group_id
        st.session_state.navigation_target = "💸 Expenses"
        st.rerun()
    member_ids = {member.id for member in members}
    available_users = [user for user in users.values() if user.id not in member_ids]
    if available_users:
        if st.session_state.get(f"_show_add_member_{group_id}"):
            st.markdown('<div class="section-heading"><div><span class="eyebrow">PEOPLE</span><h2>Add members</h2></div></div>', unsafe_allow_html=True)
            with st.form(f"add_members_{group_id}"):
                user_options = {f"{user.full_name} (@{user.username})": user.id for user in available_users}
                selected_options = st.multiselect("Choose people to add", list(user_options), key=f"member_picker_{group_id}")
                submitted = st.form_submit_button("Add selected members →", use_container_width=True)
                if submitted:
                    selected_ids = {user_options[label] for label in selected_options}
                    if not selected_ids:
                        st.error("Choose at least one person to add.")
                    else:
                        with SessionLocal() as db:
                            existing_ids = {row.user_id for row in db.query(GroupMember).filter(GroupMember.group_id == group_id).all()}
                            for user_id in selected_ids - existing_ids:
                                db.add(GroupMember(group_id=group_id, user_id=user_id))
                            db.commit()
                        st.session_state.pop(f"_show_add_member_{group_id}", None)
                        st.success(f"Added {len(selected_ids)} member(s) to {group.name}.")
                        st.rerun()
    else:
        st.caption("All current users are already members of this group.")
        if st.session_state.get(f"_show_add_member_{group_id}"):
            st.markdown('<div class="section-heading"><div><span class="eyebrow">PEOPLE</span><h2>Create new member</h2></div></div>', unsafe_allow_html=True)
            with st.form(f"create_member_{group_id}"):
                member_name = st.text_input("Member name")
                member_username = st.text_input("Username")
                member_password = st.text_input("Temporary password", type="password")
                create_member = st.form_submit_button("Create and add member →", use_container_width=True)
                if create_member:
                    if not member_name.strip() or not member_username.strip() or not member_password:
                        st.error("Name, username, and password are required.")
                    else:
                        with SessionLocal() as db:
                            exists = db.query(User).filter(User.username == member_username.strip()).first()
                            if exists:
                                st.error("That username already exists.")
                            else:
                                new_user = User(
                                    full_name=member_name.strip(),
                                    username=member_username.strip(),
                                    password_hash=hash_password(member_password),
                                )
                                db.add(new_user)
                                db.flush()
                                db.add(GroupMember(group_id=group_id, user_id=new_user.id))
                                db.commit()
                                st.session_state.pop(f"_show_add_member_{group_id}", None)
                                st.success(f"Added {new_user.full_name} to {group.name}.")
                                st.rerun()
    st.markdown('<div class="section-heading"><div><span class="eyebrow">GROUP LEDGER</span><h2>Expenses</h2></div></div>', unsafe_allow_html=True)
    if expenses:
        for expense in expenses:
            payer = users.get(expense.paid_by)
            with st.form(f"expense_card_{expense.id}", border=True):
                expense_col, edit_col, delete_col = st.columns([5.8, .34, .34], gap="small", vertical_alignment="center")
                with expense_col:
                    timestamp = expense.created_at or expense.date
                    added_at = timestamp.strftime("%d %b %Y, %I:%M %p") if timestamp else "Time unavailable"
                    st.markdown(f'<div class="expense-row-content"><div class="activity-avatar">🧾</div><div class="activity-main"><div class="activity-title">{expense.name}</div><div class="activity-meta">{payer.full_name if payer else "Unknown"} paid · Added {added_at}</div></div><strong>{format_currency(expense.amount)}</strong></div>', unsafe_allow_html=True)
                with edit_col:
                    edit_clicked = st.form_submit_button("✎", help="Edit expense", key=f"group_edit_expense_{expense.id}")
                    if edit_clicked:
                        st.session_state.editing_expense_id = expense.id
                        st.session_state.navigation_target = "💸 Expenses"
                        st.rerun()
                with delete_col:
                    delete_clicked = st.form_submit_button("🗑", help="Delete expense", key=f"group_delete_expense_{expense.id}")
                    if delete_clicked:
                        with SessionLocal() as db:
                            expense_to_delete = db.query(Expense).filter(Expense.id == expense.id).first()
                            if expense_to_delete:
                                db.delete(expense_to_delete)
                                db.commit()
                        st.success("Expense deleted.")
                        st.rerun()
    else:
        st.markdown('<div class="empty-state compact"><div class="empty-icon">💸</div><h3>No expenses in this group</h3><p>Add an expense and choose this group to start tracking it.</p></div>', unsafe_allow_html=True)


def app(current_user_id=None):
    selected_group_id = st.session_state.get("selected_group_id")
    if selected_group_id:
        _render_group_detail(selected_group_id, current_user_id)
        return

    header_col, action_col = st.columns([4, 1], vertical_alignment="center")
    with header_col:
        st.markdown('<span class="eyebrow">YOUR CIRCLES</span><h1>Groups</h1><p class="page-subtitle">Keep trips, dinners, and shared homes beautifully organized.</p>', unsafe_allow_html=True)
    with action_col:
        if st.button("＋ Create group", type="primary", use_container_width=True, key="create_group_button"):
            st.session_state._show_create_group = True
            st.rerun()
    if st.session_state.get("_show_create_group"):
        _render_create_form(current_user_id)
    st.markdown('<div class="section-heading"><div><span class="eyebrow">YOUR SPACES</span><h2>All groups</h2></div><span class="section-note">Shared spaces</span></div>', unsafe_allow_html=True)
    with SessionLocal() as db:
        groups = (
            db.query(Group)
            .outerjoin(GroupMember, GroupMember.group_id == Group.id)
            .filter((GroupMember.user_id == current_user_id) | (Group.created_by == current_user_id))
            .distinct()
            .order_by(Group.created_at.desc())
            .all()
        )
        group_data = []
        for group in groups:
            members = db.query(User).join(GroupMember, GroupMember.user_id == User.id).filter(GroupMember.group_id == group.id).all()
            total = sum(item.amount for item in db.query(Expense).filter(Expense.group_id == group.id).all())
            group_data.append((group, members, total))
    if not group_data:
        st.markdown('<div class="empty-state"><div class="empty-icon">👥</div><h3>No groups yet</h3><p>Create a group for your next trip, dinner, or roommate expenses.</p></div>', unsafe_allow_html=True)
    else:
        columns = st.columns(2)
        accents = ["#4f46e5", "#0ea5e9", "#0f9f79", "#f59e0b"]
        for index, (group, members, total) in enumerate(group_data):
            with columns[index % 2]:
                avatars = " ".join(f'<span class="mini-avatar">{_initials(member.full_name)}</span>' for member in members[:5]) or '<span class="section-note">No members yet</span>'
                st.markdown(f'<div class="group-card" style="border-top-color:{accents[index % len(accents)]}"><div class="group-title"><span>🌴</span><h3>{group.name}</h3></div><div class="group-meta">{len(members)} members · {format_currency(total)} total</div><div class="avatar-row">{avatars}</div><div class="group-footer"><span>{"You are included" if current_user_id and any(member.id == current_user_id for member in members) else "Shared group"}</span></div></div>', unsafe_allow_html=True)
                if st.button("Open group →", key=f"open_group_{group.id}", use_container_width=True):
                    st.session_state.selected_group_id = group.id
                    st.rerun()

