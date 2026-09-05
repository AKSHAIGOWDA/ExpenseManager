from datetime import datetime
import pandas as pd
import plotly.express as px
import streamlit as st

from splitwise_app.calculations import calculate_balances, simplify_debts
from splitwise_app.database import SessionLocal
from splitwise_app.models import Category, Expense, Group, GroupMember, User
from splitwise_app.utils import format_currency


def _initials(name):
    return "".join(part[0] for part in name.split()[:2]).upper() or name[:2].upper()


def _relative_time(value):
    if not value:
        return "Recently"
    seconds = max(0, int((datetime.utcnow() - value).total_seconds()))
    if seconds < 3600:
        return f"{max(1, seconds // 60)}m ago"
    if seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


def _snapshot(user_id):
    with SessionLocal() as db:
        users = {user.id: user for user in db.query(User).all()}
        groups = db.query(Group).order_by(Group.created_at.desc()).all()
        expenses = db.query(Expense).order_by(Expense.date.desc()).all()
        rows = []
        for expense in expenses:
            splits = {item.user_id: item.share_amount for item in expense.participants}
            category = db.query(Category).filter(Category.id == expense.category_id).first()
            group = db.query(Group).filter(Group.id == expense.group_id).first() if expense.group_id else None
            rows.append({"expense": expense, "splits": splits, "category": category.name if category else "Other", "group": group.name if group else "Personal"})
        balances = calculate_balances([
            {"paid_by": row["expense"].paid_by, "amount": row["expense"].amount, "splits": row["splits"]}
            for row in rows
        ])
        group_rows = []
        for group in groups:
            members = db.query(User).join(GroupMember, GroupMember.user_id == User.id).filter(GroupMember.group_id == group.id).all()
            group_expenses = [row for row in rows if row["expense"].group_id == group.id]
            group_balances = calculate_balances([
                {"paid_by": row["expense"].paid_by, "amount": row["expense"].amount, "splits": row["splits"]}
                for row in group_expenses
            ])
            group_rows.append({"group": group, "members": members, "total": sum(row["expense"].amount for row in group_expenses), "balance": group_balances.get(user_id, 0) if user_id else 0})
    return users, groups, balances, rows, group_rows


def _go_to(target):
    st.session_state.navigation_target = target
    st.rerun()


def render_header(username, groups, expenses):
    today = datetime.now()
    date_label = f"{today:%A}, {today:%B} {today.day}, {today.year}"
    left, right = st.columns([1, .28], vertical_alignment="center")
    with left:
        st.markdown(f'<span class="eyebrow">{today.strftime("%A, %d %B %Y").upper()}</span><h1>Good evening, {username} 👋</h1><p class="page-subtitle">Here\'s your shared-expense overview.</p><div class="context-line">{date_label} <span>•</span> {groups} groups <span>•</span> {expenses} expenses</div>', unsafe_allow_html=True)
    with right:
        if st.button("＋ Add expense", type="primary", use_container_width=True, key="header_add_expense"):
            _go_to("💸 Expenses")


def render_summary_cards(user_id, groups, balances, group_rows, rows):
    net = balances.get(user_id, 0) if user_id else 0
    owe = max(0, -net)
    owed = max(0, net)
    debts = simplify_debts(balances)
    owe_people = sum(1 for debtor, _, _ in debts if debtor == user_id)
    owed_people = sum(1 for _, creditor, _ in debts if creditor == user_id)
    member_count = len({member.id for item in group_rows for member in item["members"]})
    cards = [
        ("💸", "You owe", format_currency(owe), f"{owe_people} people", "negative", "View balances →", "⚖️ Balances"),
        ("💰", "You're owed", format_currency(owed), f"{owed_people} people", "positive", "View balances →", "⚖️ Balances"),
        ("📊", "Net balance", format_currency(net), "Overall position", "negative" if net < 0 else "positive" if net > 0 else "neutral", "", ""),
        ("👥", "Groups", str(len(groups)), f"{member_count} members", "neutral", "View groups →", "👥 Groups"),
    ]
    columns = st.columns(4)
    for column, (icon, label, value, detail, state, action, target) in zip(columns, cards):
        with column:
            if target:
                button_label = f"{icon}  {label}\n{value}\n{detail}\n{action}"
                if st.button(button_label, key=f"summary_{label}", use_container_width=True):
                    _go_to(target)
            else:
                st.markdown(f'<div class="dashboard-stat {state}"><div class="dashboard-stat-top"><span class="dashboard-stat-icon">{icon}</span><span class="dashboard-stat-label">{label}</span></div><div class="dashboard-stat-value">{value}</div><div class="dashboard-stat-detail">{detail}</div></div>', unsafe_allow_html=True)


def render_quick_actions():
    st.markdown('<div class="dashboard-section-title"><div><span class="eyebrow">SHORTCUTS</span><h2>Quick actions</h2></div></div>', unsafe_allow_html=True)
    columns = st.columns(3)
    actions = [("Add expense", "＋", "💸 Expenses"), ("Create group", "👥", "👥 Groups"), ("Settle up", "↗", "💸 Settlements")]
    for column, (label, icon, target) in zip(columns, actions):
        with column:
            if st.button(f"{icon}  {label}", use_container_width=True, key=f"dashboard_action_{target}"):
                _go_to(target)


def render_recent_activity(user_id, rows):
    st.markdown('<div class="dashboard-section-title"><div><span class="eyebrow">LATEST</span><h2>Recent activity</h2></div><span class="section-note">Last 5 expenses</span></div>', unsafe_allow_html=True)
    if not rows:
        st.markdown('<div class="empty-state compact"><div class="empty-icon">💸</div><h3>No recent expenses</h3><p>Start tracking shared expenses with your friends.</p></div>', unsafe_allow_html=True)
        if st.button("＋ Add your first expense", key="empty_add_expense"):
            _go_to("💸 Expenses")
        return
    for row in rows[:5]:
        expense = row["expense"]
        payer = row["payer"]
        share = row["splits"].get(user_id, 0)
        st.markdown(f'<div class="dashboard-activity"><div class="activity-avatar">{_initials(payer.full_name if payer else "Unknown")}</div><div class="activity-main"><div class="activity-title">{expense.name}</div><div class="activity-meta">{row["group"]} · {payer.full_name if payer else "Unknown"} paid {format_currency(expense.amount)} · {_relative_time(expense.date)}</div></div><div class="activity-share"><span>Your share</span><b>{format_currency(share)}</b></div></div>', unsafe_allow_html=True)
    if st.button("View all expenses →", key="view_all_expenses"):
        _go_to("💸 Expenses")


def render_balance_overview(user_id, users, balances):
    st.markdown('<div class="dashboard-section-title"><div><span class="eyebrow">WHO OWES WHOM</span><h2>Your balances</h2></div></div>', unsafe_allow_html=True)
    debts = simplify_debts(balances)
    owes = [(users.get(creditor), amount) for debtor, creditor, amount in debts if debtor == user_id]
    owed = [(users.get(debtor), amount) for debtor, creditor, amount in debts if creditor == user_id]
    if not owes and not owed:
        st.markdown('<div class="balance-widget settled"><div class="balance-widget-icon">🎉</div><b>You\'re all settled up!</b><span>No outstanding balances right now.</span></div>', unsafe_allow_html=True)
    else:
        if owes:
            st.markdown('<div class="balance-label negative-text">🔴 You owe</div>', unsafe_allow_html=True)
            for person, amount in owes[:3]:
                st.markdown(f'<div class="balance-person"><span class="person-avatar danger">{_initials(person.full_name if person else "Unknown")}</span><span>{person.full_name if person else "Unknown"}</span><b class="negative-text">{format_currency(amount)}</b></div>', unsafe_allow_html=True)
        if owed:
            st.markdown('<div class="balance-label positive-text">🟢 You\'re owed</div>', unsafe_allow_html=True)
            for person, amount in owed[:3]:
                st.markdown(f'<div class="balance-person"><span class="person-avatar success">{_initials(person.full_name if person else "Unknown")}</span><span>{person.full_name if person else "Unknown"}</span><b class="positive-text">{format_currency(amount)}</b></div>', unsafe_allow_html=True)
    if st.button("View all balances →", key="view_all_balances"):
        _go_to("⚖️ Balances")


def _chart_layout(chart, height=280):
    chart.update_layout(paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="#ffffff", height=height, margin=dict(l=10, r=10, t=45, b=10), font=dict(color="#475467"), legend=dict(font=dict(color="#475467")), hoverlabel=dict(bgcolor="#17213b"))
    chart.update_xaxes(showgrid=False, linecolor="#d0d5dd", tickfont=dict(color="#475467"), title_font=dict(color="#475467"))
    chart.update_yaxes(showgrid=True, gridcolor="#edf0f5", zeroline=False, tickprefix="₹", tickformat="~s", tickfont=dict(color="#475467"), title_font=dict(color="#475467"))
    return chart


def render_analytics(rows):
    st.markdown('<div class="dashboard-section-title"><div><span class="eyebrow">SPENDING INSIGHTS</span><h2>Analytics</h2></div></div>', unsafe_allow_html=True)
    if not rows:
        st.markdown('<div class="empty-state compact"><div class="empty-icon">📊</div><h3>Your analytics will appear here</h3><p>Add expenses across a few dates to see useful trends.</p></div>', unsafe_allow_html=True)
        return
    frame = pd.DataFrame([{"amount": row["expense"].amount / 100, "date": row["expense"].date, "category": row["category"], "name": row["expense"].name} for row in rows])
    frame["date"] = pd.to_datetime(frame["date"])
    frame["month_period"] = frame["date"].dt.to_period("M")
    frame["month_label"] = frame["month_period"].dt.strftime("%B %Y")
    month_totals = frame.groupby(["month_period", "month_label"], as_index=False)["amount"].sum().sort_values("month_period")
    current_period = pd.Period(datetime.now(), freq="M")
    previous_period = current_period - 1
    this_month = float(month_totals.loc[month_totals["month_period"] == current_period, "amount"].sum())
    last_month = float(month_totals.loc[month_totals["month_period"] == previous_period, "amount"].sum())
    change = ((this_month - last_month) / last_month * 100) if last_month else None
    average = float(frame["amount"].mean())
    largest = frame.sort_values("amount", ascending=False).iloc[0]
    cards = [("This month", format_currency(int(this_month * 100)), f"{abs(change):.0f}% {'up' if change and change > 0 else 'down'} vs last month" if change is not None else "No comparison yet", "negative" if change and change > 0 else "positive"), ("Average expense", format_currency(int(average * 100)), f"Across {len(frame)} expenses", "neutral"), ("Largest expense", format_currency(int(largest["amount"] * 100)), str(largest["name"]), "neutral")]
    columns = st.columns(3)
    for column, (label, value, detail, state) in zip(columns, cards):
        with column:
            st.markdown(f'<div class="analytics-stat {state}"><span>{label}</span><b>{value}</b><small>{detail}</small></div>', unsafe_allow_html=True)
    st.markdown('<div class="chart-card"><div class="chart-title">Monthly spending</div>', unsafe_allow_html=True)
    chart = px.bar(month_totals, x="month_label", y="amount", color_discrete_sequence=["#4f46e5"], labels={"month_label": "", "amount": ""}, category_orders={"month_label": month_totals["month_label"].tolist()}, template="simple_white")
    chart = _chart_layout(chart)
    chart.update_traces(hovertemplate="%{x}<br>₹%{y:,.0f}<extra></extra>")
    st.plotly_chart(chart, use_container_width=True, config={"displayModeBar": False})
    st.markdown('</div>', unsafe_allow_html=True)
    left, right = st.columns([1, 1])
    with left:
        st.markdown('<div class="chart-card"><div class="chart-title">Spending by category</div>', unsafe_allow_html=True)
        category = frame.groupby("category", as_index=False)["amount"].sum().sort_values("amount", ascending=False)
        pie = px.pie(category, names="category", values="amount", hole=.62, color_discrete_sequence=["#4f46e5", "#0ea5e9", "#14b8a6", "#f59e0b"], template="simple_white")
        pie.update_layout(paper_bgcolor="rgba(0,0,0,0)", height=290, margin=dict(l=5, r=5, t=10, b=10), showlegend=True, font=dict(color="#475467"), legend=dict(font=dict(color="#475467")))
        st.plotly_chart(pie, use_container_width=True, config={"displayModeBar": False})
        st.markdown('</div>', unsafe_allow_html=True)
    with right:
        st.markdown('<div class="chart-card"><div class="chart-title">Top expenses</div>', unsafe_allow_html=True)
        for _, item in frame.nlargest(5, "amount").iterrows():
            st.markdown(f'<div class="top-expense"><span>{item["name"]}</span><b>{format_currency(int(item["amount"] * 100))}</b></div>', unsafe_allow_html=True)
        st.markdown('</div>', unsafe_allow_html=True)


def render_group_overview(group_rows):
    st.markdown('<div class="dashboard-section-title"><div><span class="eyebrow">YOUR CIRCLES</span><h2>Groups</h2></div><span class="section-note">Shared spaces</span></div>', unsafe_allow_html=True)
    if not group_rows:
        st.markdown('<div class="empty-state compact"><div class="empty-icon">👥</div><h3>No groups yet</h3><p>Create a group for your next trip or shared home.</p></div>', unsafe_allow_html=True)
        return
    columns = st.columns(min(3, len(group_rows)))
    for index, item in enumerate(group_rows[:3]):
        with columns[index % len(columns)]:
            group = item["group"]
            state = "positive-text" if item["balance"] > 0 else "negative-text" if item["balance"] < 0 else ""
            st.markdown(f'<div class="dashboard-group"><div class="dashboard-group-title">🌴 {group.name}</div><span>{len(item["members"])} members · {format_currency(item["total"])} spent</span><div class="dashboard-group-balance">Your balance <b class="{state}">{format_currency(item["balance"])}</b></div><div class="dashboard-group-link">Open group →</div></div>', unsafe_allow_html=True)


def app(username="there", user_id=None):
    users, groups, balances, raw_rows, group_rows = _snapshot(user_id)
    rows = [{**row, "payer": users.get(row["expense"].paid_by)} for row in raw_rows]
    render_header(username, len(groups), len(raw_rows))
    render_summary_cards(user_id, groups, balances, group_rows, raw_rows)
    render_quick_actions()
    left, right = st.columns([1.45, 1], gap="large")
    with left:
        render_recent_activity(user_id, rows)
    with right:
        render_balance_overview(user_id, users, balances)
    render_analytics(raw_rows)
    render_group_overview(group_rows)


def analytics(user_id=None):
    _, _, _, rows, _ = _snapshot(user_id)
    render_analytics(rows)
