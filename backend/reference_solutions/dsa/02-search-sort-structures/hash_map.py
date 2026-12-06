"""A hash map built from scratch."""


class MyHashMap:
    def __init__(self):
        self.buckets = [[] for _ in range(16)]
        self.size = 0

    def _bucket(self, key):
        return self.buckets[hash(key) % len(self.buckets)]

    def put(self, key, value):
        b = self._bucket(key)
        for i, (k, _) in enumerate(b):
            if k == key:
                b[i] = (key, value)
                return
        b.append((key, value))
        self.size += 1
        if self.size > 0.75 * len(self.buckets):
            items = [p for bucket in self.buckets for p in bucket]
            self.buckets = [[] for _ in range(len(self.buckets) * 2)]
            for k, v in items:
                self._bucket(k).append((k, v))

    def get(self, key):
        for k, v in self._bucket(key):
            if k == key:
                return v
        return -1

    def remove(self, key):
        b = self._bucket(key)
        for i, (k, _) in enumerate(b):
            if k == key:
                b.pop(i)
                self.size -= 1
                return
