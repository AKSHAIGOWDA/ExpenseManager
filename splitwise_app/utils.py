def paise_from_rupees(amount: float) -> int:
    return int(round(amount * 100))


def format_currency(amount_paise: int) -> str:
    """Format Indian Rupee amounts in paise as ₹-style strings."""
    if amount_paise == 0:
        return "₹0"

    sign = "-" if amount_paise < 0 else ""
    value = abs(amount_paise) // 100

    if value < 1000:
        formatted = str(value)
    else:
        s = str(value)
        if len(s) <= 3:
            formatted = s
        else:
            last_three = s[-3:]
            rest = s[:-3]
            groups = []
            while len(rest) > 2:
                groups.append(rest[-2:])
                rest = rest[:-2]
            if rest:
                groups.append(rest)
            formatted = ",".join(reversed(groups)) + "," + last_three

    return f"{sign}₹{formatted}"
