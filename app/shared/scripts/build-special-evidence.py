"""Rebuild the bundled TVDB episode index from pinned, language-independent release metadata."""
import json
import re
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

ANIMAP = "https://github.com/cplieger/animap/releases/download/v2026.11.30/animap.json"
FORMATS = "https://github.com/manami-project/anime-offline-database/releases/download/2026-27/anime-offline-database-minified.json"
BRIDGE = "https://raw.githubusercontent.com/eliasbenb/PlexAniBridge-Mappings/9e193ae7f030a93c5816d15bf77900ee0472591b/mappings.json"
OUTPUT = Path(__file__).resolve().parents[1] / "lib/catalog/specialEvidence.json"
ANCILLARY = {"picture drama", "promotional", "commercial", "commercials", "shorts", "short movie", "short episodes"}


def fetch(url):
    with urlopen(url, timeout=120) as response:
        return json.load(response)


def build(animap, formats, bridge):
    if animap["version"] != 2:
        raise ValueError("Unsupported animap schema")
    releases = {
        int(source.split("/")[-1]): row
        for row in formats["data"] for source in row["sources"]
        if re.fullmatch(r"https://anilist\.co/anime/\d+", source)
    }
    parts = defaultdict(list)
    for entry in animap["entries"]:
        release = releases.get(entry["anilist_id"])
        if not release or release["type"] not in {"OVA", "SPECIAL"}:
            continue
        duration = release.get("duration", {})
        seconds = duration["value"] if duration.get("unit") == "SECONDS" else 0
        if ANCILLARY.intersection(release["tags"]) or 0 < seconds < 600:
            continue
        full_length_ova = release["type"] == "OVA" and seconds >= 1200
        for part in entry.get("parts", []):
            start = part.get("start", 1)
            end = part.get("end", start + release["episodes"] - 1)
            parts[part["anidb_id"], part["kind"]].append((start, end, full_length_ova))

    movies, specials, full_ovas, recap_movies = set(), set(), set(), set()
    aired_ids = {}
    for anime in animap["anime"]:
        for run in anime.get("episodes", []):
            for target in run.get("tvdb", []):
                if target["season"] != 0:
                    continue
                for offset, episode_id in enumerate(target.get("episode_ids", [])):
                    series = target.get("series", anime.get("tvdb_id"))
                    aired_ids[series, target["episode"] + offset] = episode_id
                    if target.get("default"):
                        continue  # An inferred offset is insufficient evidence of format.
                    number = run["start"] + offset
                    if anime.get("type") == "MOVIE" and run["kind"] in {"regular", "other"}:
                        movies.add(episode_id)
                        if run["kind"] == "other":
                            recap_movies.add(episode_id)
                    for start, end, full_ova in parts[anime["anidb_id"], run["kind"]]:
                        if start <= number <= end:
                            specials.add(episode_id)
                            if full_ova:
                                full_ovas.add(episode_id)

    # Some theatrical compilations are filed only as recaps on TVDB. Require a
    # single explicit aired coordinate and an independently typed movie release.
    for anilist_id, mapping in bridge.items():
        release = releases.get(int(anilist_id))
        if not release or release["type"] != "MOVIE" or not mapping.get("tmdb_movie_id"):
            continue
        match = re.fullmatch(r"e(\d+)", mapping.get("tvdb_mappings", {}).get("s0", ""))
        if match:
            episode_id = aired_ids.get((mapping.get("tvdb_id"), int(match[1])))
            if episode_id:
                movies.add(episode_id)
                recap_movies.add(episode_id)
    return {
        "sources": [ANIMAP, FORMATS, BRIDGE],
        "attribution": animap["attribution"],
        "formatLicense": formats["license"],
        "movie": sorted(movies),
        "recapMovies": sorted(recap_movies),
        "fullLengthOvas": sorted(full_ovas - movies),
        "special": sorted(specials - movies),
    }


if __name__ == "__main__":
    index = build(fetch(ANIMAP), fetch(FORMATS), fetch(BRIDGE))
    OUTPUT.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n")
