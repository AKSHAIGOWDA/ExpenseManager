from datetime import datetime

from splitwise_app.auth import hash_password
from splitwise_app.models import Category, Expense, ExpenseParticipant, Group, GroupMember, User


def load_demo_data(db):
    if db.query(User).count() > 0:
        return

    users = [
        {"username": "akshai", "full_name": "Akshai", "password": "demo123"},
        {"username": "rahul", "full_name": "Rahul", "password": "demo123"},
        {"username": "karthik", "full_name": "Karthik", "password": "demo123"},
        {"username": "arjun", "full_name": "Arjun", "password": "demo123"},
        {"username": "priya", "full_name": "Priya", "password": "demo123"},
    ]

    user_map = {}
    for entry in users:
        user = User(
            username=entry["username"],
            full_name=entry["full_name"],
            password_hash=hash_password(entry["password"]),
        )
        db.add(user)
        db.flush()
        user_map[entry["username"]] = user.id

    group_names = ["Goa Trip", "Office Lunch", "Apartment", "Weekend Friends"]
    group_map = {}
    for name in group_names:
        group = Group(name=name, created_by=user_map["akshai"])
        db.add(group)
        db.flush()
        group_map[name] = group.id
        for user_id in user_map.values():
            db.add(GroupMember(group_id=group.id, user_id=user_id))

    categories = [
        ("Food", "🍔"),
        ("Transport", "🚕"),
        ("Hotel", "🏨"),
        ("Travel", "✈️"),
        ("Shopping", "🛒"),
        ("Rent", "🏠"),
        ("Utilities", "💡"),
        ("Entertainment", "🎬"),
        ("Medical", "💊"),
        ("Other", "📦"),
    ]

    for name, emoji in categories:
        db.add(Category(name=name, emoji=emoji))

    # Example expenses
    expense_specs = [
        ("Hotel", 800000, "akshai", "Goa Trip", "Hotel", "Trip stay"),
        ("Dinner", 240000, "rahul", "Goa Trip", "Food", "Dinner at BBQ"),
        ("Uber", 60000, "karthik", "Goa Trip", "Transport", "Airport ride"),
        ("Flights", 1500000, "arjun", "Goa Trip", "Travel", "Flight tickets"),
        ("Groceries", 320000, "priya", "Apartment", "Shopping", "Monthly groceries"),
    ]

    for name, amount, paid_by, group_name, category_name, notes in expense_specs:
        category = db.query(Category).filter(Category.name == category_name).first()
        group_id = group_map[group_name]
        expense = Expense(
            name=name,
            amount=amount,
            paid_by=user_map[paid_by],
            group_id=group_id,
            category_id=category.id if category else None,
            notes=notes,
            date=datetime.utcnow(),
        )
        db.add(expense)
        db.flush()

        participant_ids = list(user_map.values())
        per_person = amount // len(participant_ids)
        for uid in participant_ids:
            db.add(ExpenseParticipant(expense_id=expense.id, user_id=uid, share_amount=per_person))

    db.commit()
