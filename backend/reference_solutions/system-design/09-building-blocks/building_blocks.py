"""Building Blocks Lab — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   ids.py                 Unique IDs: Snowflake
#   base62.py              Base62 encoding
#   probabilistic.py       Probabilistic structures: Bloom filter, Count-Min sketch
#   search_index.py        An inverted index
#   geo.py                 Geohashes and distances

from ids import TWITTER_EPOCH, ClockMovedBackwards, Snowflake, parse_snowflake
from base62 import BASE62, _B62_INDEX, base62_encode, base62_decode
from probabilistic import bloom_parameters, BloomFilter, CountMinSketch
from search_index import _terms, InvertedIndex
from geo import GEOHASH32, geohash_encode, haversine_km, nearby

__all__ = [
    "TWITTER_EPOCH",
    "ClockMovedBackwards",
    "Snowflake",
    "parse_snowflake",
    "BASE62",
    "_B62_INDEX",
    "base62_encode",
    "base62_decode",
    "bloom_parameters",
    "BloomFilter",
    "CountMinSketch",
    "_terms",
    "InvertedIndex",
    "GEOHASH32",
    "geohash_encode",
    "haversine_km",
    "nearby",
]
