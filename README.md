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

### Passwordles login (OIDC | SAML)

You can log into jellyfin rewinded using the quick connect button.

## Installation

Grab `docker-compose.yml`, `rewind-features.json`, and `.env.example` from the repo. 
Set the `PUBLIC_JELLYFIN_SERVER_URL` to a URL the user can access and `JELLYFIN_SERVER_URL` to the internal, if public isn't set the server will instead use the internal one. You can toggle features on and off in `rewind-features.json`. The `requireOfflineImportUserIdMatch` setting defaults to `true` and rejects Finamp imports whose user ID does not match the signed-in Jellyfin user; set it to `false` to disable this check.
Don't forget to set an API key, it is used instead of logging in with an admin account. 
And then run the usual
```bash
docker compose pull && docker compose up -d
```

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
