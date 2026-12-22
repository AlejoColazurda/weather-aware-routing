"""Choose complete itineraries by forecast risk and actual road overlap."""

from itertools import pairwise

from .risk import rank
from .sampling import arc


def _priority(route):
    # Keep blocked and incomplete options available for inspection, never
    # ahead of an eligible route or as the recommendation.
    if route["unknownMiles"]:
        return (2, route["unknownMiles"], route["durationSeconds"])
    if route["riskMiles"]["NO_TRAVEL"]:
        return (1, route["riskMiles"]["NO_TRAVEL"], *rank(route))
    return (0, *rank(route))


def _roads(route):
    # Valhalla uses the same six-decimal road vertices for shared segments.
    coords = route["geometry"]["coordinates"]
    edges = {}
    for a, b in pairwise(coords):
        edge = (tuple(a), tuple(b))
        edges[edge] = edges.get(edge, 0) + arc(a, b)
    return edges, sum(edges.values())


def _similar(a, b):
    edges, total = a
    other, length = b
    if len(edges) > len(other):
        edges, other = other, edges
    shared = sum(min(weight, other.get(edge, 0)) for edge, weight in edges.items())
    return shared >= 0.97 * max(total, length)


def select_routes(routes):
    selected = []
    roads = []
    for route in sorted(routes, key=_priority):
        path = _roads(route)
        if any(_similar(path, previous) for previous in roads):
            continue
        roads.append(path)
        selected.append(route)
        if len(selected) == 3:
            break
    return selected
