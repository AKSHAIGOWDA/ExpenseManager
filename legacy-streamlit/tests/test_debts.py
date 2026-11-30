from splitwise_app.calculations import simplify_debts


def test_simplify_debts():
    balances = {1: -50000, 2: 20000, 3: 30000}
    result = simplify_debts(balances)
    total = sum(amount for _, _, amount in result)
    assert total == 50000
