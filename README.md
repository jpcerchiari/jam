# Jam

The browser page for guests of a Jam: a shared music queue between friends, each listening on their own service.

The page has no server. It connects directly to the host's computer over encrypted WebRTC; public relays only pass the
encrypted introduction. The invite sits after the `#` in the link, which browsers do not send to the site.

Opening the page without an invite does nothing. Connections use [Trystero](https://github.com/dmotz/trystero) (MIT, in `vendor/`).
