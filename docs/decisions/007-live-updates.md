# 007: WebSocket and Redis for live updates

**Problem.** The dashboard must change by itself when a vehicle moves. The worker receives the news, but the browser is connected to the API, which is another program.

**Choice.** The worker saves first and then publishes the changed vehicles to a Redis channel, one per company. The API passes them on to that company's open dashboards over a WebSocket, a connection that stays open so the server can speak first.

The browser sends its login token as the first message, because an address with a token in it would end up in logs. The connection ends when the token expires, and the dashboard comes back with a new one.

**Redis holds no data.** The newest state of each vehicle is one row in PostgreSQL. If a message gets lost, the dashboard loads the full list on its next connection. `technical-notes.md` suggested Redis for the newest state too. We left that out, so there is only one truth. If reading it ever becomes slow, a copy in Redis can be added.

**Alternative.** Asking the API every few seconds (polling) is simpler, but slower to react and wasteful with many dashboards. PostgreSQL can also announce changes (LISTEN/NOTIFY), but its messages are limited to about 8 KB.

**Cost.** Lost connections must be handled: the dashboard says "Live updates are paused" and tries again.
