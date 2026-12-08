# Chess games

My Chess.com games, reviewed move by move by Stockfish 18:
https://anthonyolivefiu.github.io/chess-games/

## How it updates

`.github/workflows/update.yml` runs every 15 minutes. It fetches my latest Chess.com games,
analyzes any game it has not seen (both sides, so every move gets a classification), commits the
JSON under `data/`, and redeploys the site. Run it by hand from the Actions tab
("Update games" > "Run workflow").

## Layout

- `build.py`: fetch + analyze, writes `data/index.json` and `data/games/<id>.json`. Uses
  [tintins-chess-analysis](https://github.com/Chess-analysis-mcp/tintins-chess-analysis) (pinned commit).
- `index.html`, `game.html`, `assets/`: static pages that render the JSON (no build step).
- Piece images: the cburnett set as shipped with python-chess.

## Run locally

    uv run --directory C:/Users/antho/tools/tintins-chess-analysis python build.py Anthony_Ven 20
    python -m http.server 8000
