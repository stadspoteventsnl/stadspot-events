# StadSpot source transfer

This repository contains the deployed StadSpot source from ChatGPT Sites.

- Live website: https://stadspot-events.nl
- Original source HEAD: `ee8e0cf3a85c09cafca9186107e3d1fe7306cbfb`
- Original history: 11 commits, preserved in `migration/stadspot-history.bundle`.

GitHub's connected API was used for this transfer. Original commit IDs are preserved inside the bundle; the GitHub import has its own commit IDs.

To inspect the original history after cloning this repository:

```sh
git bundle verify migration/stadspot-history.bundle
git fetch migration/stadspot-history.bundle HEAD:refs/heads/original-sites-history
git log original-sites-history
```

Build and validate:

```sh
npm run build
npm run validate
```

Production runtime configuration is managed separately from source: `EXTERNAL_EVENTS_URL` points to the independent collector feed; `CONTACT_FORM_ENDPOINT` points to the Formspree enquiry endpoint. Runtime values and event snapshots are not migrated as credentials or data.

The independent collection Worker lives under `independent-updater/`. It is deployed separately in the owner's Cloudflare account. See that folder's README for setup details.

Copying code to GitHub does not set up automatic website or updater deployments from GitHub. The existing deployments remain in place.
