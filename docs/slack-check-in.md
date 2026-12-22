# Slack check-in

A bot asks each Partner about their Forever Challenge once a day, in a direct message. They answer in their own words, and it logs the day and says what it logged (#64, stories 6 to 15). It is off until its three secrets are set, and each Partner turns it on for themselves by linking their Slack account.

- **Code:** `backend/src/forever_api/slack.py` (signature, links, sending), `checkins.py` (the question, reading an answer, the replies) and `POST /slack/events` in `routes.py`. Tests: `backend/tests/test_slack_check_in.py`.
- **Without Slack:** Claude can do the same through MCP with `get_my_challenge` and `log_challenge_day` ([api/mcp.md](api/mcp.md)).

## Setting it up

Dev and prod need a Slack app each, because an app has one Request URL and one set of secrets. Do these steps once for each. The origin is `https://forever-api-dev.<subdomain>.workers.dev` for dev, and prod's own for prod.

1. **Create the app.** At [api.slack.com/apps](https://api.slack.com/apps), choose **Create New App → From a manifest**, pick your Slack workspace, and paste the manifest below with your origin in `request_url`. For dev, change both names to "The Forever Project (dev)".
2. **Copy the signing secret** from **Basic Information → App Credentials**.
3. **Install it** from **Install App**, then copy the **Bot User OAuth Token** (it starts with `xoxb-`).
4. **Make an OpenRouter key** at [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys). Give it a small credit limit: a check-in costs a small fraction of a rupee.
5. **Add them as GitHub secrets**:

   | Dev | Prod |
   |---|---|
   | `SLACK_BOT_TOKEN` | `PROD_SLACK_BOT_TOKEN` |
   | `SLACK_SIGNING_SECRET` | `PROD_SLACK_SIGNING_SECRET` |
   | `OPENROUTER_API_KEY` | `PROD_OPENROUTER_API_KEY` |

6. **Deploy** (a push to main for dev, a `v*` tag for prod). The secrets go up with the Worker ([ADR 0002](adr/0002-worker-secrets-ship-with-each-deploy.md)).
7. **Verify the Request URL.** In the Slack app, open **Event Subscriptions**. If the URL isn't marked **Verified**, choose **Retry**. This only works after the deploy, because the server has to know the signing secret to answer.
8. **Link yourself.** In the app, open **Members & settings → Slack check-in → Link Slack**, and send the message it shows to the bot. The bot is under **Apps** in Slack's sidebar.

To turn it off, delete the secrets in GitHub and deploy.

### The manifest

```yaml
display_information:
  name: The Forever Project
  description: Asks about your day and logs your Forever Challenge.
features:
  app_home:
    home_tab_enabled: false
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  bot_user:
    display_name: The Forever Project
    always_online: false
oauth_config:
  scopes:
    bot:
      - chat:write
      - im:history
settings:
  event_subscriptions:
    request_url: https://YOUR-ORIGIN/api/v1/slack/events
    bot_events:
      - message.im
  org_deploy_enabled: false
  socket_mode_enabled: false
  token_rotation_enabled: false
```

It has two scopes: `im:history` to receive what people write to the bot, and `chat:write` to answer. `im:write` isn't needed, because the bot never opens a conversation: it writes only in the one the person started when they sent their code. It has no channel scopes, so Slack never sends it a channel's messages, and the server ignores them if it did.

## What it does

- **Linking.** `link CODE` in a direct message links that Slack account to the Partner who made the code. A code works once, for 15 minutes, and only its hash is stored. One Slack account can't be linked to both Partners. `stop` unlinks, and `help` explains. A Partner whose role changes is unlinked too.
- **Asking.** At the Partner's hour (9 PM to begin with, India time) it asks about the day and lists the rules still to do. It doesn't ask on a day outside the challenge, or when everything is done.
- **The day ends at 4 AM.** Before that, "today" is the evening just gone, both for the question and for answers. The reply always names the date. "Yesterday" could mean either evening then, so the bot asks which. The app and MCP go by the calendar day.
- **Answering the next morning.** If a message names no day, the last question was about yesterday, and the message is about something still to log for that day, the bot logs nothing and asks which day it was. Otherwise a message with no day is for today.
- **Answering.** "Another 500 ml" adds to the day's water, and "2 litres today" sets it. "Did everything" brings the water up to its target and never lowers it. A note is saved only if the person asks for one, in their own words, below any note already there. "Yesterday" logs yesterday.
- **Unclear answers log nothing.** The bot says so and asks again. The same goes for a model that fails or takes over 18 seconds.
- **Someone who hasn't linked** gets linking instructions, and their message goes nowhere.

## What the language model gets

The message, the ids and labels of the rules in force that day, the water logged so far, and the water target. It never gets a name, a Slack id, a weight or note already logged, the Journal, or anything of the other Partner's.

Its answer is JSON in a fixed shape, and the server checks all of it: only the sender's own rule ids, amounts within limits that agree with what's to be done with them, and a note only if those words are in the message. If one part doesn't check out, nothing is logged. The bot's replies are written by the server from what was saved, so nothing the model writes is ever sent to anyone. A message that tries to give the model orders can therefore do no more than log the sender's own day.

### The model

The default is `openai/gpt-oss-120b`. Every request sets `data_collection: "deny"` (only providers that don't collect prompts) and `require_parameters: true` (only providers that honour the JSON schema and temperature), and a model needs providers that meet both. From OpenRouter's public model and endpoint lists on 22 December 2026:

| Model | Price per million tokens, in / out (cheapest) | Zero-retention endpoints with structured outputs and temperature |
|---|---|---|
| `openai/gpt-oss-120b` | $0.03 / $0.15 | 13, from 11 providers |
| `mistralai/mistral-small-3.2-24b-instruct` | $0.06 / $0.16 | 4, from 2 providers |
| `z-ai/glm-5.3:free` | free | 1 |
| `openai/gpt-6-luna` | $0.05 / $0.25 | none (no temperature setting) |

A free model would save almost nothing (a check-in is about a thousand tokens), and it would stop working whenever its only provider did. To use another, set `OPENROUTER_MODEL`. It has to support `structured_outputs`, `temperature` and `max_tokens` with a provider that doesn't collect data. If none does, OpenRouter refuses the request and the bot says it couldn't read the message.

## Answering Slack in time

Slack wants an answer within three seconds, and sends the event again if it doesn't get one. A model can take longer, so the server checks the signature, answers, and does the rest afterwards.

On Workers, "afterwards" is `ctx.waitUntil`, which `worker.py` passes in as `Settings.defer`. FastAPI's `BackgroundTasks` isn't safe there: the ASGI adapter waits for the whole app call before it hands over a plain response. Measured with `pywrangler dev` (the real Workers runtime, on this machine) and six seconds of work after the response:

| How the work was started | Response arrived after | Work finished |
|---|---|---|
| `BackgroundTasks` | 6.02 s | yes |
| `BackgroundTasks`, behind an HTTP middleware | 0.06 s | yes |
| `waitUntil` | 0.01 s | yes |
| A bare `asyncio` task | 0.01 s | **no**, it was cancelled |

The app has such a middleware today, but only by chance does it turn responses into streams, so nothing relies on that. A plain Python server uses `BackgroundTasks`, which works as documented there.

`waitUntil` allows 30 seconds, hence the 18 for the model. Before anything else, the work records the event's id, so an event sent again does nothing and the same water is never logged twice. The price is that work cut off halfway isn't tried again: the person gets no reply, and sends their message again.

`/slack/events` has no session. A request without Slack's signature, or signed over five minutes ago, is refused before any database query. It counts towards the write limit of its IP (300 a minute).
