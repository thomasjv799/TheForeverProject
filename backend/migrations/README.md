# Migrations

Forward-only SQL files, applied once each in name order by `python -m forever_api.migrate` (reads `DATABASE_URL`). Name them `NNNN_what_it_does.sql`, never edit one that has reached dev, and add a new file to change the schema. CI applies them to dev before deploying the code.
