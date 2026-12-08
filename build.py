"""Build a static GitHub Pages site of my recent Chess.com games, reviewed by Stockfish.

Run from the analysis tool's env so `server` and python-chess import:
    uv run --directory C:/Users/antho/tools/tintins-chess-analysis python C:/Users/antho/tools/chess-site/build.py Anthony_Ven 10
"""
import html
import io
import os
import sys

import chess
import chess.pgn
import chess.svg

sys.path.insert(0, "C:/Users/antho/tools/tintins-chess-analysis")
from server.core import chesscom, engine  # noqa: E402
from server.core.game_analysis import analyze_game  # noqa: E402

OUT = os.path.dirname(os.path.abspath(__file__))
CSS = """
body{font:16px/1.5 system-ui,sans-serif;max-width:900px;margin:0 auto;padding:24px;background:#f6f4ef;color:#222}
a{color:#2b6a3d}h1{margin-bottom:4px}.sub{color:#666;margin-top:0}
table{border-collapse:collapse;width:100%;background:#fff}td,th{padding:8px 10px;border-bottom:1px solid #e4e0d8;text-align:left}
th{background:#ece8df}.win{color:#2b6a3d;font-weight:600}.loss{color:#a33;font-weight:600}
.m{display:flex;gap:20px;background:#fff;padding:16px;margin:16px 0;border-radius:8px;flex-wrap:wrap}
.m svg{width:320px;height:320px;flex:none}.tag{display:inline-block;padding:2px 8px;border-radius:10px;color:#fff;font-size:13px}
.blunder{background:#c0392b}.mistake{background:#e67e22}.inaccuracy{background:#c9a227}
.moves{background:#fff;padding:16px;border-radius:8px;font-family:ui-monospace,monospace}
"""


def page(title, body):
    return (f"<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'>"
            f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>{html.escape(title)}</title><style>{CSS}</style></head><body>{body}</body></html>")


def outcome(result, side):
    if result == "1/2-1/2":
        return "Draw", ""
    won = (result == "1-0") == (side == "white")
    return ("Win", "win") if won else ("Loss", "loss")


def mistake_html(m, flip):
    board = chess.Board(m.fen_before)
    played = chess.Move.from_uci(m.move_uci)
    arrows = [chess.svg.Arrow(played.from_square, played.to_square, color="#c0392b")]
    if m.best_move_san:
        best = board.parse_san(m.best_move_san)
        arrows.append(chess.svg.Arrow(best.from_square, best.to_square, color="#2b6a3d"))
    svg = chess.svg.board(board, arrows=arrows, flipped=flip, size=320)
    dots = "." if m.color == "white" else "..."
    return (f"<div class='m'>{svg}<div><h3>{m.move_number}{dots} {html.escape(m.move_san)} "
            f"<span class='tag {m.classification}'>{m.classification}</span></h3>"
            f"<p>Better: <b>{html.escape(m.best_move_san or '?')}</b> (green arrow). "
            f"You played the red arrow.</p><p>{html.escape(m.comment or '')}</p></div></div>")


def main():
    user, count = sys.argv[1], int(sys.argv[2])
    os.makedirs(os.path.join(OUT, "games"), exist_ok=True)
    rows = []
    games = chesscom.fetch_user_games(user, max=count)
    for i, g in enumerate(games, 1):
        side = "white" if g.white.lower() == user.lower() else "black"
        print(f"[{i}/{len(games)}] {g.white} vs {g.black} ({g.date}) as {side}", flush=True)
        s = analyze_game(g.pgn, player=side)
        res, cls = outcome(g.result, side)
        acc = s.accuracy_white if side == "white" else s.accuracy_black
        opp = g.black if side == "white" else g.white
        moves = chess.Board().variation_san(
            chess.pgn.read_game(io.StringIO(g.pgn)).mainline_moves())
        body = (f"<p><a href='../index.html'>&larr; All games</a></p>"
                f"<h1>{html.escape(g.white)} vs {html.escape(g.black)}</h1>"
                f"<p class='sub'>{g.date} &middot; {g.speed} &middot; {html.escape(g.opening or '')} &middot; "
                f"<span class='{cls}'>{res}</span> as {side} &middot; accuracy {acc:.1f}% &middot; "
                f"<a href='{html.escape(g.url)}'>view on Chess.com</a></p>"
                f"<h2>{len(s.mistakes)} flagged moves</h2>"
                + "".join(mistake_html(m, side == "black") for m in s.mistakes)
                + f"<h2>Moves</h2><div class='moves'>{html.escape(moves)}</div>")
        with open(os.path.join(OUT, "games", f"{g.game_id}.html"), "w", encoding="utf-8") as fh:
            fh.write(page(f"{g.white} vs {g.black}", body))
        rows.append(f"<tr><td>{g.date}</td><td><a href='games/{g.game_id}.html'>vs {html.escape(opp)}</a></td>"
                    f"<td>{side}</td><td>{g.speed}</td><td class='{cls}'>{res}</td><td>{acc:.1f}%</td>"
                    f"<td>{len(s.mistakes)}</td></tr>")
    body = (f"<h1>{html.escape(user)}'s chess games</h1>"
            f"<p class='sub'>Last {len(rows)} Chess.com games, reviewed by Stockfish 18.</p>"
            "<div style='overflow-x:auto'><table><tr><th>Date</th><th>Game</th><th>Color</th><th>Speed</th><th>Result</th>"
            "<th>Accuracy</th><th>Flagged</th></tr>" + "".join(rows) + "</table></div>")
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as fh:
        fh.write(page(f"{user}'s chess games", body))


if __name__ == "__main__":
    try:
        main()
    finally:
        engine.shutdown()  # engine pool threads otherwise keep the process alive
