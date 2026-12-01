from collections import defaultdict
from datetime import timedelta
from statistics import mean

from .reports import FIELDS, rows_for

ANALYTICS_LIMIT = 10_000


def summarize(readings, field, hours, start, end):
    column = list(FIELDS).index(field) + 1
    step = timedelta(hours=1) if hours == 24 else timedelta(days=1)
    values = defaultdict(list)
    truncated = False
    for index, row in enumerate(rows_for(readings)):
        if index == ANALYTICS_LIMIT:
            truncated = True
            break
        if row[column] is not None:
            values[(row[0] - start) // step].append(row[column])
    buckets = []
    for index in range((end - start) // step):
        samples = values[index]
        buckets.append({
            "start": start + step * index,
            "count": len(samples),
            "minimum": min(samples) if samples else None,
            "mean": mean(samples) if samples else None,
            "maximum": max(samples) if samples else None,
        })
    return {"start": start, "end": end, "truncated": truncated, "buckets": buckets}
