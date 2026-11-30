# Splitwise-style Expense Sharing App

A polished Streamlit expense-sharing application inspired by Splitwise. It includes authentication, group management, expense tracking, balances, settlements, analytics, and a demo dataset.

## Features

- User sign up and login
- Group creation and member management
- Expense creation with equal, exact, percentage, and share-based splits
- Net balance tracking and debt simplification
- Settlement recording and history
- Expense analytics charts
- SQLite persistence
- Demo data for quick testing

## Project structure

```text
Splitwise/
├── app.py
├── README.md
├── requirements.txt
├── .gitignore
├── splitwise_app/
│   ├── __init__.py
│   ├── auth.py
│   ├── calculations.py
│   ├── database.py
│   ├── demo_data.py
│   ├── models.py
│   ├── utils.py
│   ├── static/
│   │   └── style.css
│   └── pages/
│       ├── __init__.py
│       ├── dashboard.py
│       ├── groups.py
│       ├── expenses.py
│       ├── balances.py
│       ├── settlements.py
│       └── profile.py
├── tests/
│   ├── test_calculations.py
│   ├── test_debts.py
│   └── test_expenses.py
└── data/
    └── splitwise.db
```

## Installation

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Run

```bash
streamlit run app.py
```

## Demo credentials

- Username: `akshai`
- Password: `demo123`

## Testing

```bash
pytest
```

## Notes

- Money is stored in paise to avoid floating-point precision issues.
- Default currency is Indian Rupees (`₹`).
