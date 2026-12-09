# AxForge voice server on Cloudflare (free)

Same voice rooms server as `app/server`, but running on Cloudflare Workers + one Durable Object:
free plan, no credit card, never sleeps, nothing to maintain.

**Deploy (once):** double-click `deploy.cmd` (needs Node.js LTS). It logs in, uploads, and writes the address into `app\package.json`.
Manual: `npx wrangler@4 login` then `npx wrangler@4 deploy`.

**Check:** open `https://<your-name>.workers.dev/health`.
**Test locally:** `npx wrangler@4 dev` (then use `ws://localhost:8787` in the app's voice settings).

Optional variables (Cloudflare dashboard -> your Worker -> Settings -> Variables): `TURN_URL` `TURN_USER` `TURN_PASS` `NO_PUBLIC_TURN` `ICE_JSON` `MAX_PER_IP`.
Free-plan daily limits (100k requests/day, WebSocket messages count 1/20) reset at 00:00 UTC; a limit never costs money, the server just pauses until the reset.
