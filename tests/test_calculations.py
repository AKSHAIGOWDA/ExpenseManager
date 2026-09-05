from splitwise_app.calculations import split_equal, split_percentage, split_shares


def test_equal_split():
    result = split_equal(240000, [1, 2, 3, 4])
    assert sum(result.values()) == 240000
    assert result[1] == 60000


def test_percentage_split():
    result = split_percentage(100000, {1: 50, 2: 30, 3: 20})
    assert sum(result.values()) == 100000


def test_share_split():
    result = split_shares(300000, {1: 2, 2: 1, 3: 1})
    assert sum(result.values()) == 300000
