"""Fetch my recent Chess.com games, review new ones with Stockfish, and write JSON for the site.

Only games without a data/games/<id>.json file are analyzed, so reruns are cheap.
The static pages (index.html, game.html, assets/) read the JSON in the browser.

Local run (TOOL_DIR defaults to the local tintins-chess-analysis checkout):
    uv run --directory C:/Users/antho/tools/tintins-chess-analysis python C:/Users/antho/tools/chess-site/build.py Anthony_Ven 20
"""
import glob
import json
import os
import sys

TOOL_DIR = os.environ.get("TOOL_DIR", "C:/Users/antho/tools/tintins-chess-analysis")
sys.path.insert(0, TOOL_DIR)

import chess  # noqa: E402
import chess.svg  # noqa: E402
from server.core import chesscom, engine  # noqa: E402
from server.core.game_analysis import analyze_game  # noqa: E402

OUT = os.path.dirname(os.path.abspath(__file__))
GAMES_DIR = os.path.join(OUT, "data", "games")
PIECES_DIR = os.path.join(OUT, "assets", "pieces")
NODE_KEYS = ("node", "fen", "win_white", "mate_white", "ply", "move_san", "move_uci", "best_uci",
             "best_san", "classification", "win_drop", "comment", "best_line", "move_number",
             "color")


def write_pieces():
    """Piece SVGs (cburnett set, as shipped with python-chess) for the board renderer."""
    os.makedirs(PIECES_DIR, exist_ok=True)
    for color in (chess.WHITE, chess.BLACK):
        for pt in chess.PIECE_TYPES:
            p = chess.Piece(pt, color)
            path = os.path.join(PIECES_DIR, ("w" if color else "b") + p.symbol().upper() + ".svg")
            if not os.path.exists(path):
                svg = chess.svg.piece(p, size=45)
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(svg)


def review(g, me):
    """Analyze both sides; merge per-move classifications and comments into one timeline."""
    sides = {s: analyze_game(g.pgn, player=s) for s in ("white", "black")}
    timeline = sides[me].timeline
    for s in sides.values():
        by_ply = {m.ply: m for m in s.all_moves}
        for node in timeline:
            m = by_ply.get(node.get("ply"))
            if m:
                node["classification"] = m.classification
                node["win_drop"] = round(m.win_swing, 1)
                node["comment"] = m.comment or ""
                node["best_line"] = m.best_line_san[:6]
    w = sides["white"]
    return {
        "id": g.game_id, "url": g.url, "date": g.date, "end_time": g.end_time,
        "speed": g.speed, "opening": g.opening, "result": g.result, "me": me,
        "white": {"name": g.white, "elo": g.white_elo, "accuracy": round(w.accuracy_white, 1)},
        "black": {"name": g.black, "elo": g.black_elo, "accuracy": round(w.accuracy_black, 1)},
        "timeline": [{k: n[k] for k in NODE_KEYS if n.get(k) is not None} for n in timeline],
    }


def main():
    user, count = sys.argv[1], int(sys.argv[2])
    os.makedirs(GAMES_DIR, exist_ok=True)
    write_pieces()
    new = 0
    for g in chesscom.fetch_user_games(user, max=count):
        path = os.path.join(GAMES_DIR, f"{g.game_id}.json")
        if os.path.exists(path):
            continue
        me = "white" if g.white.lower() == user.lower() else "black"
        print(f"analyzing {g.white} vs {g.black} ({g.date})", flush=True)
        data = review(g, me)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, separators=(",", ":"))
        new += 1
    summary = []
    for path in glob.glob(os.path.join(GAMES_DIR, "*.json")):
        with open(path, encoding="utf-8") as fh:
            d = json.load(fh)
        counts = {}
        for n in d["timeline"]:
            if n.get("color") == d["me"] and n.get("classification"):
                counts[n["classification"]] = counts.get(n["classification"], 0) + 1
        keep = ("id", "url", "date", "end_time", "speed", "opening", "result", "me", "white", "black")
        summary.append({k: d[k] for k in keep} | {"counts": counts})
    summary.sort(key=lambda d: d["end_time"], reverse=True)
    with open(os.path.join(OUT, "data", "index.json"), "w", encoding="utf-8") as fh:
        json.dump({"user": user, "games": summary}, fh, separators=(",", ":"))
    print(f"{new} new game(s), {len(summary)} total")


if __name__ == "__main__":
    try:
        main()
    finally:
        engine.shutdown()  # engine pool threads otherwise keep the process alive
