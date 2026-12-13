![Jellyfin Rewinded banner](static/media/banner-dark.png)

# Jellyfin Rewinded

Jellyfin Rewinded is a single-server adaptation of [Jellyfin Rewind](https://github.com/Chaphasilor/jellyfin-rewind). It creates a year-in-review of your Jellyfin music listening, with charts and highlights from your library and playback history.

## Rewind vs. Rewinded

Rewinded is designed for a dedicated Jellyfin server rather than as a global, multi-server service:

| | Jellyfin Rewind | Jellyfin Rewinded |
| --- | --- | --- |
| Server | Connect to the Jellyfin server you choose | Each Rewinded instance is configured for one Jellyfin server and can serve its users |
| Sign-in | Sign in to the server you selected | Use username/password or Jellyfin Quick Connect |
| Report history | Download and keep reports yourself | Reports are saved on the server per user and year; the previous year's report loads automatically |
| Server credentials | Connect directly from the browser | A private server-side API key is used for Playback Reporting and Quick Connect operations; it is never sent to the browser |

### Quick Connect and external authentication

Quick Connect lets you authorize Rewinded from a Jellyfin client where you are
already signed in. If your Jellyfin sign-in uses an OIDC or SAML-based
authentication provider, you can authenticate through that existing Jellyfin
flow and then approve Rewinded's Quick Connect code. Rewinded does not implement
OIDC or SAML itself; Quick Connect bridges it to the authenticated Jellyfin
session. Quick Connect must be enabled on the Jellyfin server.

## Self-hosting

A self-hosted instance is configured with runtime environment variables, so the
same prebuilt image can be used with different Jellyfin servers. Set
`JELLYFIN_SERVER_URL` to the URL the app container uses to reach Jellyfin.
Users sign in with their own accounts; they do not need to be Jellyfin
administrators to access their libraries.

The app also shows links to Jellyfin in the user's browser. Set
`PUBLIC_JELLYFIN_SERVER_URL` to the URL reachable from users' browsers. If it is
omitted, the app uses `JELLYFIN_SERVER_URL` for those links, so that value must
also be browser-reachable. For example, `JELLYFIN_SERVER_URL` can be
`http://host.docker.internal:8096` for container-to-host traffic while
`PUBLIC_JELLYFIN_SERVER_URL` is `http://10.10.10.32:8096` for browser access.
Do not use `host.docker.internal` as the public URL unless it resolves from
every user's browser.

Set `JELLYFIN_API_KEY`, `JELLYFIN_SERVER_URL`, and, when needed,
`PUBLIC_JELLYFIN_SERVER_URL` in `.env`. These are read at runtime; changing them
does not require rebuilding the image. To build and run locally:

```sh
docker compose up --build
```

Set `ORIGIN` to the exact browser-facing origin when deploying behind a reverse
proxy or when the public URL differs from the request host seen by the app. For
example, use `ORIGIN=http://10.0.0.64:15980` for that HTTP address, or the
public HTTPS URL when TLS is terminated by a reverse proxy. The Docker Compose
file passes `ORIGIN` through to SvelteKit's Node server for CSRF validation.

The GitHub Actions workflow builds and publishes `ghcr.io/kaufko/jellyfin-rewinded`
for `linux/amd64` and `linux/arm64` when changes reach `main`, and publishes
versioned images for matching version tags. You can also start a build manually
from the repository's **Actions → Build Docker Image → Run workflow** page. To
run the published image instead of building locally:

```sh
docker compose pull
docker compose up -d
```

To test the image directly, build it and pass the runtime settings to the
container:

```sh
docker build -t jellyfin-rewinded .
docker run --rm -p 15980:3000 --env-file .env jellyfin-rewinded
```

Slide visibility is controlled by `rewind-features.json` beside the Compose
file. Edit its boolean values and refresh the report to apply changes. The
skipped-track slides are disabled by default; set `leastSkippedTracks` or
`mostSkippedTracks` to `true` to enable either one. Custom Compose deployments
should mount this file at `/app/rewind-features.json`.

## Saved reports and privacy

Rewinded automatically saves reports on the server, separated by Jellyfin user
and year. Regenerating a report replaces only that user's report for that year.
The previous year's saved report is loaded automatically for year-over-year
comparisons.

With Docker Compose, reports are stored in the persistent `rewind-reports`
volume. Reports contain personal listening data, so keep the volume private and
back it up securely.

## How it works

Rewinded uses your personal Jellyfin session for library access. Playback
Reporting queries and optional offline-play imports go through the Rewinded
server, which associates them with the signed-in user. The shared API key stays
on the server, and Rewinded does not maintain a separate user database.

Most library processing and report generation still happens in your browser.
Jellyfin's built-in statistics and playback history are horrible, so
installing and configuring the Playback Reporting plugin will improve the
results.

## Disclaimer

This is an AI assisted fork, sadly I don't have much time currently.
I do review all code that the AI writes. This fork is still heavily W.I.P.
