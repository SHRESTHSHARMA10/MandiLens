"""Compare all raw prices, including reports that did not survive validation."""

import re, itertools, difflib
from collections import defaultdict
from functools import lru_cache


@lru_cache(None)
def fingerprint(name):
    rest, n = re.subn(r"\bapmc\b", "", name.casefold())
    return "".join(c for c in rest if c.isalnum()), n


def agree(a, b):
    left, right = defaultdict(set), defaultdict(set)
    for p, v in a:
        left[p].add(v)
    for p, v in b:
        right[p].add(v)
    common = left.keys() & right.keys()
    return bool(common) and all(
        len(left[p]) == 1 and left[p] == right[p] for p in common
    )


class Review:
    def __init__(self):
        self.labels = set()
        self.daily = defaultdict(lambda: defaultdict(set))
        self.invalid = set()

    def observe(self, day, market, product, values, label):
        self.labels.add((market, label))
        if values is None:
            self.invalid.add((market, day))
        self.daily[market][day].add((product, values))

    def check_active(self, db):
        """Only revoke on partial evidence. New approvals require a full review."""
        ids = {
            (s, d, m): i
            for i, s, d, m in db.execute(
                "select id,state_key,district_key,name from market"
            )
        }
        names = {i: m for m, i in ids.items()}
        db.cursor().executemany(
            "insert into original_name values(%s,%s) on conflict do nothing",
            [(ids[m], label) for m, label in self.labels if m in ids],
        )
        groups = defaultdict(set)
        for alias, root in db.execute(
            "select alias_id,canonical_id from market_alias where active"
        ):
            groups[root].update((root, alias))
        changed = False
        for root, group in groups.items():
            for i, j in itertools.combinations(sorted(group), 2):
                a, b = names[i], names[j]
                x, y = self.daily[a], self.daily[b]
                if any(
                    (a, d) in self.invalid
                    or (b, d) in self.invalid
                    or not agree(x[d], y[d])
                    for d in x.keys() & y.keys()
                ):
                    db.execute(
                        "update market_alias set active=false where canonical_id=%s",
                        (root,),
                    )
                    db.execute(
                        "update alias_review set decision='new conflict' where a=%s and b=%s",
                        (i, j),
                    )
                    changed = True
                    break
        return changed

    def publish(self, db):
        ids = {
            (s, d, m): i
            for i, s, d, m in db.execute(
                "select id,state_key,district_key,name from market"
            )
        }
        groups = defaultdict(list)
        for m in ids:
            groups[m[0]].append(m)
        reviews = {}
        eligible = defaultdict(list)
        for ms in groups.values():
            for a, b in itertools.combinations(sorted(ms, key=ids.get), 2):
                x, n = fingerprint(a[2])
                y, k = fingerprint(b[2])
                if not x or not y:
                    continue
                if x != y and (
                    a[1] != b[1]
                    or min(len(x), len(y)) < 5
                    or difflib.SequenceMatcher(None, x, y).ratio() < 0.88
                ):
                    continue
                da, dbb = self.daily[a], self.daily[b]
                common = da.keys() & dbb.keys()
                if a[1] != b[1]:
                    reason = "district differs"
                elif x != y:
                    reason = "spelling or qualifier"
                elif n != k:
                    reason = "APMC added or removed"
                elif not common:
                    reason = "no shared date"
                elif any(
                    (a, d) in self.invalid
                    or (b, d) in self.invalid
                    or not agree(da[d], dbb[d])
                    for d in common
                ):
                    reason = "price or product evidence differs"
                else:
                    reason = "eligible"
                    eligible[a[0], a[1], x, n].extend([a, b])
                reviews[ids[a], ids[b]] = [len(common), reason]
        links = {}
        for members in eligible.values():
            members = sorted(set(map(ids.get, members)))
            # No transitive approvals without direct evidence for every pair.
            pairs = list(itertools.combinations(members, 2))
            ok = all(reviews[p][1] == "eligible" for p in pairs)
            for p in pairs:
                if reviews[p][1] == "eligible":
                    reviews[p][1] = "approved" if ok else "incomplete group evidence"
            if ok:
                links.update(dict.fromkeys(members[1:], members[0]))
        cur = db.cursor()
        cur.execute("delete from alias_review")
        cur.executemany(
            "insert into alias_review values(%s,%s,%s,%s)",
            [(a, b, *v) for (a, b), v in reviews.items()],
        )
        cur.executemany(
            "insert into original_name values(%s,%s) on conflict do nothing",
            [(ids[m], l) for m, l in self.labels if m in ids],
        )
        old = dict(
            db.execute("select alias_id,canonical_id from market_alias where active")
        )
        for a, b in old.items():
            if links.get(a) != b:
                cur.execute(
                    "update market_alias set active=false where alias_id=%s", (a,)
                )
        cur.executemany(
            "insert into market_alias(alias_id,canonical_id) values(%s,%s) on conflict do nothing",
            list(links.items()),
        )
        return old != dict(
            db.execute("select alias_id,canonical_id from market_alias where active")
        )
