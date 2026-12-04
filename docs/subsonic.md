# OpenSubsonic API

Nada exposes a JSON OpenSubsonic-compatible API so third-party clients can
connect to your library.

## Server URL

```text
https://media.faruzaan.web.id/rest
```

Use the client's OpenSubsonic / Subsonic server type.

## Authentication

Two methods are supported:

1. **API key as password** — recommended
   - Generate a key in **Settings → Subsonic API**.
   - Use your Nada username.
   - Use the API key as the password.
   - Both legacy `p` and token (`t` + `s`) authentication work with this key.
2. **Account password** — legacy
   - Use the normal Nada password with `p` authentication.
   - Token authentication is not possible with the account password because
     Nada stores passwords as bcrypt hashes.

The API key is stored per user and can be rotated or revoked at any time.

## Supported methods

- `ping`
- `getLicense`
- `getMusicFolders`
- `getIndexes`
- `getArtists`
- `getArtist`
- `getMusicDirectory`
- `getAlbum`
- `getAlbumList2`
- `getSong`
- `search3`
- `getCoverArt`
- `stream`
- `download`
- `getPlaylists`
- `getPlaylist`
- `createPlaylist`
- `updatePlaylist`
- `deletePlaylist`
- `star` / `unstar`
- `getStarred2`
- `scrobble`
- `getScanStatus`
- `startScan`

Responses are JSON. Clients that request `f=json` work best. IDs use prefixes:

```text
ar-<id>   artist
al-<id>   album
tr-<id>   track
pl-<id>   playlist
```

## Notes

- `getStarred2` currently returns starred songs. Album and artist stars can be
  added later without changing the API shape.
- `createPlaylist` creates a private playlist.
- `updatePlaylist` supports `name`, `comment`, `public`, `songIdToAdd`, and
  `songIndexToRemove`.
- `getCoverArt` serves the cached WebP artwork.
- `stream` and `download` support HTTP Range requests.
- The API is read-heavy and intended for personal use. Add rate limiting if you
  expose it beyond your own network.

## Test

```bash
curl "https://media.faruzaan.web.id/rest/ping?u=USERNAME&p=API_KEY&v=1.16.1&c=nada&f=json"
```

Expected:

```json
{"subsonic-response":{"status":"ok","version":"1.16.1","type":"nada","serverVersion":"..."}}
```
