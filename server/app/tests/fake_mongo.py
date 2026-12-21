"""A tiny in-memory stand-in for the Motor collections used by the quota and queue code.

It implements only what those modules use, with Mongo's semantics for them:
query operators ($lt, $lte, $gt, $gte, $in, $ne, $not, $or, $regex), array fields, missing fields, update
operators ($set, $unset, $inc), single-stage update pipelines ($cond, $add, $subtract,
$max, $lte), sort/skip/limit, return_document, a unique _id, and async cursors. Each call is applied
in one step, like a single Mongo operation on one document.
"""

import asyncio
import copy
import re
from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

_MISSING = object()


def _norm(value):
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _get(doc, field):
    return doc.get(field, _MISSING)


def _cmp(op, actual, expected):
    if actual is _MISSING or actual is None:
        return False
    a, b = _norm(actual), _norm(expected)
    try:
        return {"$lt": a < b, "$lte": a <= b, "$gt": a > b, "$gte": a >= b}[op]
    except TypeError:
        return False


def _match_value(actual, cond):
    if isinstance(cond, dict) and cond and all(k.startswith("$") for k in cond):
        for op, expected in cond.items():
            if op == "$options":
                continue
            if op == "$regex":
                flags = re.IGNORECASE if "i" in cond.get("$options", "") else 0
                values = actual if isinstance(actual, list) else [actual]  # any array element
                if not any(isinstance(v, str) and re.search(expected, v, flags) for v in values):
                    return False
            elif op in ("$lt", "$lte", "$gt", "$gte"):
                if not _cmp(op, actual, expected):
                    return False
            elif op == "$in":
                if actual is _MISSING or _norm(actual) not in [_norm(e) for e in expected]:
                    return False
            elif op == "$ne":
                if actual is not _MISSING and _norm(actual) == _norm(expected):
                    return False
            elif op == "$not":
                if _match_value(actual, expected):
                    return False
            else:
                raise NotImplementedError(op)
        return True
    if actual is _MISSING:
        return cond is None
    if isinstance(actual, list) and not isinstance(cond, list):
        return any(_norm(v) == _norm(cond) for v in actual)  # an array matches its elements
    return _norm(actual) == _norm(cond)


def matches(doc, flt):
    for key, cond in (flt or {}).items():
        if key == "$or":
            if not any(matches(doc, sub) for sub in cond):
                return False
        elif not _match_value(_get(doc, key), cond):
            return False
    return True


def _eval(expr, doc):
    if isinstance(expr, str) and expr.startswith("$"):
        value = doc.get(expr[1:])
        return value
    if isinstance(expr, dict) and len(expr) == 1:
        (op, args), = expr.items()
        if op == "$cond":
            return _eval(args[1], doc) if _eval(args[0], doc) else _eval(args[2], doc)
        vals = [_norm(_eval(a, doc)) for a in args]
        if op == "$add":
            return sum(vals)
        if op == "$subtract":
            return vals[0] - vals[1]
        if op == "$max":
            return max(vals)
        if op == "$lte":
            return vals[0] is not None and vals[0] <= vals[1]
        raise NotImplementedError(op)
    return expr


def _apply(doc, update):
    if isinstance(update, list):  # update pipeline: each $set stage sees its input document
        for stage in update:
            (op, fields), = stage.items()
            assert op == "$set"
            snapshot = dict(doc)
            for field, expr in fields.items():
                doc[field] = _eval(expr, snapshot)
        return
    for op, fields in update.items():
        for field, value in fields.items():
            if op == "$set":
                doc[field] = value
            elif op == "$unset":
                doc.pop(field, None)
            elif op == "$inc":
                doc[field] = doc.get(field, 0) + value
            else:
                raise NotImplementedError(op)


class _Result:
    def __init__(self, matched=0, modified=0, deleted=0):
        self.matched_count, self.modified_count, self.deleted_count = matched, modified, deleted


class _Cursor:
    def __init__(self, docs):
        self._docs = docs

    def sort(self, key, direction=1):
        # One key, or a list of (key, direction) like Motor. Missing/None sorts first
        # ascending (last descending), as in Mongo.
        keys = key if isinstance(key, list) else [(key, direction)]
        for k, d in reversed(keys):  # stable sorts, least significant key first
            missing = [doc for doc in self._docs if doc.get(k) is None]
            present = [doc for doc in self._docs if doc.get(k) is not None]
            present.sort(key=lambda doc: _norm(doc.get(k)), reverse=d == -1)
            self._docs = missing + present if d == 1 else present + missing
        return self

    def skip(self, n):
        self._docs = self._docs[n:]
        return self

    def limit(self, n):
        if n:  # 0 means no limit, as in Mongo
            self._docs = self._docs[:n]
        return self

    async def to_list(self, length=None):
        return self._docs[:length] if length else list(self._docs)

    def __aiter__(self):
        self._it = iter(self._docs)
        return self

    async def __anext__(self):
        try:
            return next(self._it)
        except StopIteration:
            raise StopAsyncIteration


class FakeCollection:
    def __init__(self):
        self.docs = []

    def _find(self, flt):
        return [d for d in self.docs if matches(d, flt)]

    def find(self, flt=None, projection=None):
        return _Cursor([copy.deepcopy(d) for d in self._find(flt)])

    async def find_one(self, flt=None, projection=None):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        return copy.deepcopy(found[0]) if found else None

    async def find_one_and_update(self, flt, update, sort=None, return_document=False, upsert=False):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        if sort:
            key, direction = sort[0]
            found.sort(key=lambda d: _norm(d.get(key)), reverse=direction == -1)
        if not found:
            return None
        doc = found[0]
        before = copy.deepcopy(doc)
        _apply(doc, update)
        return copy.deepcopy(doc) if return_document else before

    async def find_one_and_delete(self, flt):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        if not found:
            return None
        self.docs.remove(found[0])
        return copy.deepcopy(found[0])

    async def update_one(self, flt, update, upsert=False):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        if not found:
            return _Result()
        _apply(found[0], update)
        return _Result(1, 1)

    async def update_many(self, flt, update):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        for doc in found:
            _apply(doc, update)
        return _Result(len(found), len(found))

    async def insert_one(self, doc):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        if "_id" in doc and any(d.get("_id") == doc["_id"] for d in self.docs):
            raise DuplicateKeyError("duplicate _id")
        self.docs.append(copy.deepcopy(doc))
        return _Result()

    async def delete_one(self, flt):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        if found:
            self.docs.remove(found[0])
        return _Result(deleted=len(found[:1]))

    async def delete_many(self, flt):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        found = self._find(flt)
        for doc in found:
            self.docs.remove(doc)
        return _Result(deleted=len(found))

    async def count_documents(self, flt, limit=None):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        n = len(self._find(flt))
        return min(n, limit) if limit else n

    async def distinct(self, field, flt=None):
        await asyncio.sleep(0)  # let other coroutines run, as a real round trip would
        seen = []
        for d in self._find(flt):
            if d.get(field) not in seen:
                seen.append(d.get(field))
        return seen


class FakeDB:
    def __init__(self):
        self._cols = {}

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return self._cols.setdefault(name, FakeCollection())
