"""The library's study rooms, instead of a database. (given)"""

ROOMS = [
    {"id": 1, "name": "Oak", "floor": 1, "seats": 4},
    {"id": 2, "name": "Maple", "floor": 1, "seats": 8},
    {"id": 3, "name": "Tea & Talk", "floor": 2, "seats": 12},
    {"id": 4, "name": "Quiet Corner", "floor": 2, "seats": 1},
    {"id": 5, "name": "Cedar", "floor": 3, "seats": 6},
    {"id": 6, "name": "Little Oak", "floor": 3, "seats": 2},
]

BOOKINGS = {}          # room id -> the name of the person who booked it


def find_room(room_id):
    """The room with this id, or None."""
    return next((room for room in ROOMS if room["id"] == room_id), None)
