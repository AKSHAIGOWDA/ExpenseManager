from splitwise_app.calculations import calculate_balances


def test_calculate_balances():
    expenses = [
        {"paid_by": 1, "amount": 200000, "splits": {1: 50000, 2: 50000, 3: 50000, 4: 50000}}
    ]
    result = calculate_balances(expenses)
    assert result[1] == 150000
    assert result[2] == -50000
