from utils import money


def total(orders):
    # TODO: skip cancelled orders
    return sum(o["qty"] * o["price"] for o in orders)


if __name__ == "__main__":
    print(money(total([{"qty": 2, "price": 9.5}])))
